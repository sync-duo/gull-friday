"""Own the private Tryll server for a Gull Friday game process."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
from datetime import datetime
import os
from pathlib import Path
import socket
import subprocess
import sys
from time import monotonic, sleep
from typing import Callable

from tryll_client import TryllClient, TryllError
from tryll_client.graph import GenerateParams, GraphDescription, SamplingOverrides
from tryll_client.managed_server import (
    ServerProcessExitedError,
    stop_server_process,
)


MODEL = "LFM3 1.7B QAD (Q4_0)"
START_TIMEOUT = 60.0
HOST = "127.0.0.1"


def app_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1] / "dist" / "GullFriday"


def user_dir() -> Path:
    return Path(os.environ["LOCALAPPDATA"]) / "GullFriday"


def generate_graph(system_prompt: str, max_tokens: int) -> GraphDescription:
    return (
        GraphDescription()
        .add_generate("reply", GenerateParams(
            model_name=MODEL,
            context_size=2048,
            system_prompt=system_prompt,
            sampling=SamplingOverrides(max_tokens=max_tokens),
        ))
        .set_start_node("reply")
    )


# JOBOBJECT_EXTENDED_LIMIT_INFORMATION, in native Windows layout.
class _JobLimits(ctypes.Structure):
    _fields_ = [
        ("per_process_user_time", ctypes.c_longlong),
        ("per_job_user_time", ctypes.c_longlong),
        ("flags", wintypes.DWORD),
        ("min_working_set", ctypes.c_size_t),
        ("max_working_set", ctypes.c_size_t),
        ("active_process_limit", wintypes.DWORD),
        ("affinity", ctypes.c_size_t),
        ("priority_class", wintypes.DWORD),
        ("scheduling_class", wintypes.DWORD),
    ]


class _JobInfo(ctypes.Structure):
    _fields_ = [
        ("basic", _JobLimits),
        ("io_counters", ctypes.c_ulonglong * 6),
        ("process_memory_limit", ctypes.c_size_t),
        ("job_memory_limit", ctypes.c_size_t),
        ("peak_process_memory", ctypes.c_size_t),
        ("peak_job_memory", ctypes.c_size_t),
    ]


def _job_for_pid(pid: int):
    """Attach the child to a job whose only handle belongs to the game."""
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.argtypes = (ctypes.c_void_p, wintypes.LPCWSTR)
    kernel.CreateJobObjectW.restype = wintypes.HANDLE
    kernel.SetInformationJobObject.argtypes = (
        wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD,
    )
    kernel.SetInformationJobObject.restype = wintypes.BOOL
    kernel.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.AssignProcessToJobObject.argtypes = (wintypes.HANDLE, wintypes.HANDLE)
    kernel.AssignProcessToJobObject.restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
    kernel.CloseHandle.restype = wintypes.BOOL

    job = kernel.CreateJobObjectW(None, None)
    if not job:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        info = _JobInfo()
        info.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not kernel.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):
            raise ctypes.WinError(ctypes.get_last_error())
        process = kernel.OpenProcess(0x0100 | 0x0001, False, pid)  # SET_QUOTA | TERMINATE
        if not process:
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            if not kernel.AssignProcessToJobObject(job, process):
                raise ctypes.WinError(ctypes.get_last_error())
        finally:
            kernel.CloseHandle(process)
    except BaseException:
        kernel.CloseHandle(job)
        raise
    return job, kernel.CloseHandle


class ServerHandle:
    def __init__(self, proc, backend: str, log_dir: Path) -> None:
        self.proc = proc
        self.backend = backend
        self.log_dir = log_dir
        self._job = None
        try:
            self._job = _job_for_pid(proc.pid)
        except BaseException:
            stop_server_process(proc)
            raise

    def stop(self) -> None:
        try:
            stop_server_process(self.proc)
        finally:
            if self._job is not None:
                job, close_handle = self._job
                self._job = None
                close_handle(job)


def stop(client: TryllClient | None, server_handle: ServerHandle | None) -> None:
    """Close the session first, then reap the private server."""
    try:
        if client is not None:
            client.shutdown()
    finally:
        if server_handle is not None:
            server_handle.stop()


def _remaining(deadline: float) -> float:
    remaining = deadline - monotonic()
    if remaining <= 0:
        raise TimeoutError(f"Tryll did not warm up within {START_TIMEOUT:.0f} seconds")
    return remaining


def _wait_for_port(proc, port: int, deadline: float) -> None:
    # The SDK's public wait_for_tcp extends its deadline for a live child.
    while True:
        exit_code = proc.poll()
        if exit_code is not None:
            raise ServerProcessExitedError(exit_code)
        try:
            with socket.create_connection((HOST, port), timeout=min(0.2, _remaining(deadline))):
                return
        except (ConnectionRefusedError, socket.timeout):
            sleep(min(0.05, _remaining(deadline)))


def _spawn(exe: Path, flags: list[str], env: dict[str, str], log_dir: Path):
    with socket.socket() as listener:
        listener.bind((HOST, 0))
        port = listener.getsockname()[1]
    command = [str(exe), "--port", str(port), "--launcher", "python",
               "--idle-shutdown-timeout", "60", *flags]
    with (
        (log_dir / "server_stdout.txt").open("wb") as stdout,
        (log_dir / "server_stderr.txt").open("wb") as stderr,
    ):
        proc = subprocess.Popen(
            command, cwd=exe.parent, env=env, stdin=subprocess.DEVNULL,
            stdout=stdout, stderr=stderr, creationflags=subprocess.CREATE_NO_WINDOW,
        )
    return proc, port


def _start_backend(backend: str, log: Callable[[str], None]) -> tuple[TryllClient, ServerHandle]:
    root = app_dir()
    exe = root / "Server" / "tryll_server.exe"
    storage = root / "Tryll"
    registry = storage / "models" / "downloads.json"
    if not exe.is_file() or not registry.is_file():
        raise FileNotFoundError(f"Build Gull Friday first. Expected {exe} and {registry}")

    run_id = f"{datetime.now():%Y%m%d-%H%M%S-%f}-{os.getpid()}-{backend}"
    log_dir = user_dir() / "logs" / run_id
    project = user_dir() / "project"
    saves = project / "saves"
    log_dir.mkdir(parents=True)
    saves.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env.update(GGML_VK_DISABLE_COOPMAT="1", GGML_VK_DISABLE_COOPMAT2="1")
    flags = [
        "--mode", "client-prod",
        "--llama-backend", backend,
        "--allow-absolute-save-paths",
        "--project-name", "Gull Friday",
        "--project-dir", str(project),
        "--storage-root", str(storage),
        "--save-root", str(saves),
        "--log-dir", str(log_dir),
    ]
    started = monotonic()
    deadline = started + START_TIMEOUT
    handle = None
    client = None
    try:
        proc, port = _spawn(exe, flags, env, log_dir)
        handle = ServerHandle(proc, backend, log_dir)
        log(f"Tryll {backend} server PID {proc.pid}, port {port}. Logs: {log_dir}")
        _wait_for_port(proc, port, deadline)
        client = TryllClient.connect(HOST, port, timeout=_remaining(deadline))
        if client.server_exe_path and Path(client.server_exe_path).resolve() != exe:
            raise RuntimeError(f"Unexpected Tryll server: {client.server_exe_path}")
        client.create_session(timeout=_remaining(deadline))
        ready = monotonic()
        loaded = client.load_model(MODEL, timeout=_remaining(deadline))
        if loaded.backend != backend:
            resolved = loaded.backend or "unknown"
            raise RuntimeError(f"Tryll requested {backend} but loaded {MODEL} on {resolved}")
        agent = client.create_agent(
            generate_graph("Reply with just one word: Ready.", 4),
            timeout=_remaining(deadline),
        )
        answer = agent.send_message("Ready?", timeout=_remaining(deadline))
        _remaining(deadline)
        if not answer.strip():
            raise RuntimeError("Tryll warm-up returned an empty answer")
        agent.destroy(timeout=_remaining(deadline))
        log(f"Tryll ready on {backend}: connection/session {ready - started:.2f}s, "
            f"warm-up {monotonic() - ready:.2f}s, total {monotonic() - started:.2f}s")
        return client, handle
    except BaseException:
        stop(client, handle)
        raise


def start(dev: bool, backend: str = "auto", log=print) -> tuple[TryllClient, ServerHandle]:
    """Start a server, open a session and verify that generation works."""
    if dev:
        raise RuntimeError(
            "Tryll 0.11.0 Client Dev requires operational telemetry. "
            "Use Client Prod to run Gull Friday with telemetry off."
        )
    override = os.environ.get("GULL_BACKEND")
    if override is not None and override not in ("vulkan", "cpu"):
        raise ValueError("GULL_BACKEND must be vulkan or cpu")
    chosen = override if override is not None else backend
    if chosen not in ("auto", "vulkan", "cpu"):
        raise ValueError("backend must be auto, vulkan or cpu")
    if chosen != "auto":
        return _start_backend(chosen, log)
    started = monotonic()
    try:
        return _start_backend("vulkan", log)
    except (OSError, RuntimeError, TryllError) as exc:
        log(f"Tryll Vulkan failed after {monotonic() - started:.2f}s: {exc}. Trying CPU.")
    return _start_backend("cpu", log)
