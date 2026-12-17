"""Gull Friday: the game window and Friday's brain.

    python -m friday.app                 game window (dev: Tryll in client-dev mode)
    python -m friday.app --browser       open the page in the default browser instead
    python -m friday.app --no-window     only serve (prints the URL), for tests
    python -m friday.app --mock          no Tryll at all, the page uses its built-in fake brain

The page (web/) talks to this process over a token-protected HTTP server on 127.0.0.1.
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
import secrets
import sys
import threading
import time
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

MODEL = "LFM3 1.7B QAD (Q4_0)"
FROZEN = getattr(sys, "frozen", False)
APP_DIR = Path(sys.executable).resolve().parent if FROZEN else Path(__file__).resolve().parent.parent
WEB = APP_DIR / "web"
if FROZEN and not WEB.exists():
    WEB = Path(getattr(sys, "_MEIPASS", APP_DIR)) / "web"

NAMES = {"tailor": "Hikmet the tailor", "barber": "Cemal the barber", "watchmaker": "Agop the watchmaker",
         "carpet": "Riza the carpet seller", "bookseller": "Nadire the bookseller"}
MANNER = {"money": "make him pay", "quiet": "be very quiet", "noeat": "do not eat the food",
          "brave": "do not fear the cat"}
VERBS = {"go": "fly the tray to %s", "glasses": "fetch the empty glasses from %s", "say": "carry a message to %s"}

LOG_DIR = Path(os.environ.get("LOCALAPPDATA", str(APP_DIR))) / "GullFriday" / "logs"


# what the player types and what Friday answers stay out of the log unless this is set
LOG_TEXT = os.environ.get("GULL_LOG_TEXT") == "1"


def private(text):
    return repr(text) if LOG_TEXT else "(%d characters)" % len(text or "")


def log(*a):
    line = time.strftime("%H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        with open(LOG_DIR / "game.log", "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


def understood(p, text: str) -> str:
    from .understand import FLAGS
    if p.kind == "order":
        u = ", then ".join(VERBS[v] % NAMES[s] for v, s in p.steps)
        if p.flags:
            u += " (" + ", ".join(MANNER[f] for f in FLAGS if f in p.flags) + ")"
        return u
    if p.kind == "learn":
        return 'a new belief: "%s". You believe it completely now' % text.strip()
    if p.kind == "back":
        return "come back to the counter at once"
    return "just talk"


class Brain:
    """Starts Tryll in a background thread and answers the page's requests."""

    def __init__(self, dev: bool, mock: bool):
        self.dev, self.mock = dev, mock
        self.status = {"state": "mock" if mock else "starting", "stage": "Waking Friday up", "backend": "", "error": ""}
        self.lock = threading.Lock()
        self.client = self.handle = self.ears = self.mouth = None
        self.seen = time.time()           # last request from the page

    def start(self):
        if not self.mock:
            threading.Thread(target=self._boot, daemon=True).start()

    def _stage(self, s):
        self.status["stage"] = s
        log("brain:", s)

    def _boot(self):
        try:
            os.environ.setdefault("GGML_VK_DISABLE_COOPMAT", "1")
            os.environ.setdefault("GGML_VK_DISABLE_COOPMAT2", "1")
            self._stage("Starting the Tryll engine")
            t0 = time.time()
            from . import tryll_host
            # always the Client Prod server (telemetry compiled out); from source it is the one in dist\GullFriday
            self.client, self.handle = tryll_host.start(dev=False, backend="auto", log=log)
            self.status["backend"] = getattr(self.handle, "backend", "")
            self._stage("Teaching Friday the shop names")
            from .mouth import Mouth
            from .understand import Ears
            self.ears = Ears(self.client, MODEL)
            self.mouth = Mouth(self.client, MODEL)
            self._stage("Friday is stretching his wings")
            self.ears.plan("take this to the barber")
            self.mouth.reply("take this to the barber", "fly the tray to Cemal the barber")
            self.status["state"] = "ready"
            self._stage("Ready in %.0f s" % (time.time() - t0))
        except Exception as e:
            log(traceback.format_exc())
            # the page only gets the kind of error: the full text (with folder names) is in the log
            missing = isinstance(e, ModuleNotFoundError) or "Build Gull Friday first" in str(e)
            self.status.update(state="error", error="this is only the source code. Play the game from "
                               "emre-or.itch.io/gull-friday, or build it first (README.md)" if missing
                               else type(e).__name__)

    def stop(self):
        try:
            if self.client is not None or self.handle is not None:
                from . import tryll_host
                tryll_host.stop(self.client, self.handle)
        except Exception:
            log(traceback.format_exc())

    # ---- requests from the page -------------------------------------------------
    def _state(self, req):
        beliefs = "; ".join(b.get("words", "") for b in req.get("beliefs", []) if b.get("words"))
        events = "; ".join(req.get("events", [])[-3:]) or "nothing yet"
        self.mouth.set_state(beliefs=beliefs, events=events, mood=req.get("mood") or "calm")

    def hear(self, req):
        text = (req.get("text") or "").strip()[:300]
        from .understand import Plan, english
        foreign = not english(text)
        if foreign:
            # Friday only understands English: other languages must not become orders or beliefs
            p = Plan("chat", raw="(not English)", fixed=True)
        else:
            with self.lock:
                p = self.ears.plan(text)
        plan = {"kind": p.kind, "steps": [list(s) for s in p.steps], "flags": sorted(p.flags), "topic": p.topic,
                "raw": p.raw, "fixed": p.fixed, "ms": p.ms, "text": p.text()}
        log("hear %s -> %s (%s ms, model: %s)" % (private(text), p.text(), p.ms, p.raw))
        yield {"plan": plan}
        if foreign:
            hint = str(req.get("hint") or "").strip()[:60] or "take this to Hikmet"
            line = "Kyaa? I only speak English and seagull, boss. Try: %s." % hint
            log("reply (not English)")
            yield {"reply": line}
            return
        t0 = time.time()
        with self.lock:
            self._state(req)
            line = self.mouth.reply(text, understood(p, text))
        log("reply %s (%d ms)" % (private(line), 1000 * (time.time() - t0)))
        yield {"reply": line}

    def relay(self, req):
        with self.lock:
            return {"line": self.mouth.relay(NAMES.get(req.get("shop"), "the customer"), (req.get("message") or "")[:300])}

    def event(self, req):
        with self.lock:
            self._state(req)
            return {"line": self.mouth.event((req.get("what") or "")[:400])}

    def diary(self, req):
        with self.lock:
            self._state(req)
            return {"line": self.mouth.diary((req.get("summary") or "")[:500])}

    def ending(self, req):
        with self.lock:
            self._state(req)
            beliefs = [b.get("words", "") for b in req.get("beliefs", []) if b.get("words")]
            choice, line = self.mouth.ending((req.get("text") or "")[:300], int(req.get("trust", 50)),
                                             beliefs[-1][:160] if beliefs else "")
        log("ending %s -> %s: %s" % (private(req.get("text")), choice, private(line)))
        return {"choice": choice, "line": line}


def unblock(root: Path) -> int:
    """Removes the "downloaded from the internet" mark (the Zone.Identifier stream) from the game's own files.
    Windows adds it to every file when the player unpacks the downloaded zip, and .NET then refuses to load
    the window's DLLs. It is what the player would do by hand with Properties -> Unblock."""
    n = 0
    for f in root.rglob("*"):
        if f.suffix.lower() in (".dll", ".exe", ".pyd", ".config", ".json") and f.is_file():
            try:
                os.remove(str(f) + ":Zone.Identifier")
                n += 1
            except OSError:
                pass
    return n


def make_handler(brain: Brain, token: str, window_api=None):
    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.0"

        def log_message(self, *a):
            pass

        def _json(self, obj, code=200):
            data = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _local(self):
            """Only the game's own address may be used: a web page whose name points at 127.0.0.1 is refused."""
            port = self.server.server_address[1]
            if self.headers.get("Host") in ("127.0.0.1:%d" % port, "localhost:%d" % port):
                return True
            self._json({"error": "bad host"}, 403)
            return False

        def do_GET(self):
            if not self._local():
                return
            brain.seen = time.time()
            path = unquote(urlparse(self.path).path)
            if path == "/api/status":
                return self._json(brain.status)
            if path == "/":
                path = "/index.html"
            # no drives, network paths or streams: Windows would already contact them while resolving
            if "\\" in path or ":" in path or "\0" in path or path.startswith("//"):
                return self._json({"error": "not found"}, 404)
            f = (WEB / path.lstrip("/")).resolve()
            if WEB.resolve() not in f.parents or not f.is_file():
                return self._json({"error": "not found"}, 404)
            data = f.read_bytes()
            ctype = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            if f.suffix == ".js":
                ctype = "text/javascript"
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            if not self._local():
                return
            brain.seen = time.time()
            path = urlparse(self.path).path
            if self.headers.get("X-Token") != token:
                return self._json({"error": "bad token"}, 403)
            n = int(self.headers.get("Content-Length") or 0)
            try:
                req = json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                return self._json({"error": "bad json"}, 400)
            if path == "/api/window":
                if window_api:
                    window_api(req.get("do"))
                return self._json({"ok": True})
            if brain.status["state"] != "ready":
                return self._json({"error": "brain not ready", "status": brain.status}, 503)
            try:
                if path == "/api/hear":
                    self.send_response(200)
                    self.send_header("Content-Type", "application/x-ndjson")
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    for part in brain.hear(req):
                        self.wfile.write((json.dumps(part) + "\n").encode("utf-8"))
                        self.wfile.flush()
                    return
                fn = {"/api/relay": brain.relay, "/api/event": brain.event, "/api/diary": brain.diary,
                      "/api/ending": brain.ending}.get(path)
                if not fn:
                    return self._json({"error": "unknown"}, 404)
                return self._json(fn(req))
            except Exception as e:
                log(traceback.format_exc())
                try:
                    return self._json({"error": type(e).__name__}, 500)
                except OSError:
                    pass

    return H


def in_browser(url, brain, quit_now):
    """Plays in the default browser. Ends with the page's Quit button, or a few minutes after the tab is
    closed (the page checks in every 15 seconds)."""
    webbrowser.open(url)
    while not quit_now.is_set() and time.time() - brain.seen < 300:
        time.sleep(1)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--browser", action="store_true")
    ap.add_argument("--no-window", action="store_true")
    ap.add_argument("--mock", action="store_true")
    ap.add_argument("--port", type=int, default=0)
    a = ap.parse_args(argv)
    mimetypes.add_type("font/ttf", ".ttf")
    mimetypes.add_type("image/webp", ".webp")

    brain = Brain(dev=not FROZEN, mock=a.mock)
    token = secrets.token_urlsafe(16)
    window = {"w": None}
    quit_now = threading.Event()
    brain.seen = time.time()

    def window_api(what):
        w = window["w"]
        if w is None:
            if what == "quit":
                quit_now.set()
            return
        if what == "fullscreen":
            w.toggle_fullscreen()
        elif what == "quit":
            w.destroy()

    srv = ThreadingHTTPServer(("127.0.0.1", a.port), make_handler(brain, token, window_api))
    srv.daemon_threads = True
    url = "http://127.0.0.1:%d/index.html?t=%s%s" % (srv.server_address[1], token, "&mock=1" if a.mock else "")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log("Gull Friday at port", srv.server_address[1])
    if a.no_window:
        print(url, flush=True)      # for tests; the address holds the token, so it never goes into the log file
    brain.start()
    try:
        if a.no_window:
            while True:
                time.sleep(1)
        elif a.browser:
            in_browser(url, brain, quit_now)
        else:
            if FROZEN:
                log("unblocked %d downloaded files" % unblock(APP_DIR))
            try:
                import webview
                # opens maximized (fits any screen and DPI); 1280x720 is the size it restores to
                window["w"] = webview.create_window("Gull Friday", url, width=1280, height=720, min_size=(960, 540),
                                                    background_color="#14344a", text_select=False, maximized=True)
                webview.start(private_mode=True)
            except Exception:
                # no game window on this PC (for example .NET refused it): play in the default browser instead
                log("window failed, opening the browser instead\n" + traceback.format_exc())
                window["w"] = None
                in_browser(url, brain, quit_now)
    except KeyboardInterrupt:
        pass
    finally:
        srv.shutdown()
        brain.stop()


if __name__ == "__main__":
    main()
