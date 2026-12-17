"""Build the Windows Gull Friday game folder with its private Tryll runtime."""

from importlib.metadata import distribution
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
DIST = ROOT / "dist"
NAME = "GullFriday"
VERSION = "0.11.0"

# Game files deployed beside the executable, and packages frozen into it.
SIDE_BY_SIDE_ASSETS = ("web",)
GAME_PACKAGES = ("friday",)

MODELS = {
    "LFM3 1.7B QAD (Q4_0)": (
        "LiquidAI--LFM3-1.7B-GGUF", "LFM3-1.7B-QAD-Q4_0.gguf",
    ),
    "All-MiniLM-L6-v2 (Q4_K_M)": (
        "second-state--All-MiniLM-L6-v2-Embedding-GGUF", "all-MiniLM-L6-v2-Q4_K_M.gguf",
    ),
}


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def stage_server(source: Path, target: Path) -> None:
    prod_exe = source / "tryll_server_client_prod.exe"
    prod_manifest = source / "tryll_server_client_prod.build.json"

    def ignored(folder: str, names: list[str]) -> set[str]:
        relative = Path(folder).relative_to(source).as_posix()
        skipped = {".gitignore", "readme.md"}
        if relative == "data":
            skipped.update((".app-data", ".models"))
        elif relative == ".":
            skipped.update(("manifest.json", "tryll-build.json"))
        return {
            name for name in names
            if name.lower() in skipped or name.lower().endswith((".exe", ".build.json"))
        }

    shutil.copytree(source, target, ignore=ignored)
    shutil.copy2(prod_exe, target / "tryll_server.exe")
    shutil.copy2(prod_manifest, target / "tryll_server.build.json")
    config_path = target / "data" / "server-config.json"
    config = read_json(config_path)
    config.update(log_mode="production", log_level="info",
                  telemetry={"enabled": False, "level": "off"})
    write_json(config_path, config)


def stage_models(source: Path, target: Path) -> None:
    registry = read_json(source / "downloads.json")
    entries = {entry["name"]: entry for entry in registry["downloads"]}
    downloads = []
    for name, (folder, filename) in MODELS.items():
        entry = entries[name]
        model = source / folder / filename
        if (entry["folder"] != folder or entry["files"] != [filename]
                or entry["total_bytes"] != model.stat().st_size):
            raise ValueError(f"Model files do not match the download registry: {model}")
        dest = target / folder
        dest.mkdir(parents=True, exist_ok=True)
        shutil.copy2(model, dest / filename)
        downloads.append(entry)
    write_json(target / "downloads.json", {"downloads": downloads, "assets": []})


def stage_licenses(server: Path, models: Path, target: Path) -> None:
    target.mkdir()
    shutil.copytree(server / "third-party-licenses", target / "Tryll-third-party")
    shutil.copytree(server / "data" / "third-party-licenses", target / "Tryll-data-third-party")
    shutil.copy2(server / "LICENSE.md", target / "Tryll-Engine-LICENSE.md")
    shutil.copy2(server / "THIRD_PARTY_NOTICES.md", target / "Tryll-THIRD_PARTY_NOTICES.md")

    for name in ("pywebview", "pythonnet", "clr-loader", "bottle"):
        package = distribution(name)
        for filename in package.metadata.get_all("License-File", []):
            candidates = [
                file for file in package.files or ()
                if ".dist-info/" in file.as_posix() and file.as_posix().endswith("/" + filename)
            ]
            if len(candidates) != 1:
                raise FileNotFoundError(f"Cannot locate {name} licence {filename}")
            shutil.copy2(package.locate_file(candidates[0]), target / f"{name}-{Path(filename).name}")

    third = ROOT / "third_party"
    for src, name in ((third / "lfm" / "LICENSE.txt", "LFM-Open-License-v1.0.txt"), (third / "LFM-NOTICE.txt", "LFM-NOTICE.txt"),
                      (third / "MiniLM-NOTICE.txt", "MiniLM-NOTICE.txt"),
                      (third / "apache" / "LICENSE-2.0.txt", "Apache-License-2.0.txt")):
        if src.exists():
            shutil.copy2(src, target / name)
    if (target / "LFM-Open-License-v1.0.txt").exists():
        return
    lfm_folder = next(iter(MODELS.values()))[0]
    for folder in (models / lfm_folder, server / "data" / "third-party-licenses"):
        for file in folder.rglob("*"):
            if (file.is_file() and file.suffix.lower() != ".gguf"
                    and ("license" in file.name.lower() or file.suffix.lower() in (".md", ".txt"))
                    and "lfm open license" in file.read_text(encoding="utf-8", errors="ignore").lower()):
                shutil.copy2(file, target / "LFM-Open-License-v1.0.txt")
                return
    (target / "LFM-Open-License-v1.0-MISSING.txt").write_text(
        "The LFM Open License v1.0 text was absent from the local model and "
        "server licence folders. Add the official text before distributing Gull Friday.\n",
        encoding="utf-8",
    )


def icon_args() -> list[str]:
    """Friday's face as the exe icon."""
    ico = ROOT / "art" / "out" / "icon.ico"
    return ["--icon", str(ico)] if ico.exists() else []


def build() -> None:
    server = Path(os.environ["LOCALAPPDATA"]) / "Tryll" / "server" / VERSION / "lite"
    models = ROOT / "TryllStorage" / "models"
    generated = Path(distribution("tryll-client").locate_file(
        "tryll_client/_generated/Tryll/__init__.py",
    ))
    staging = BUILD / "staging"
    for folder in (BUILD, staging, staging / NAME, DIST):
        if folder.resolve() != folder:
            raise RuntimeError(f"Refusing to use redirected build folder: {folder}")
    BUILD.mkdir(exist_ok=True)
    pyinstaller = [
        sys.executable, "-m", "PyInstaller", "--noconfirm", "--onedir", "--windowed",
        "--name", NAME, "--distpath", str(staging), "--workpath", str(BUILD / "pyinstaller"),
        "--specpath", str(BUILD), "--paths", str(ROOT), "--noupx",
        "--collect-submodules", "tryll_client._generated.Tryll",
        # The SDK checks the physical existence of this package directory at import time.
        "--add-data", f"{generated}:tryll_client/_generated/Tryll",
    ]
    for package in GAME_PACKAGES:
        if (ROOT / package).is_dir():
            pyinstaller.extend(("--collect-submodules", package))
    subprocess.run(
        [*pyinstaller, *icon_args(), str(ROOT / "run_game.py")],
        cwd=ROOT,
        env={**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONDONTWRITEBYTECODE": "1",
             "PYINSTALLER_CONFIG_DIR": str(BUILD / "pyinstaller-cache")},
        check=True,
    )

    package = staging / NAME
    stage_server(server, package / "Server")
    stage_models(models, package / "Tryll" / "models")
    stage_licenses(server, models, package / "LICENSES")
    for doc in ("README.txt", "PLAYER-TERMS.txt"):
        shutil.copy2(ROOT / doc, package / doc)
    for asset in SIDE_BY_SIDE_ASSETS:
        if (ROOT / asset).is_dir():
            shutil.copytree(ROOT / asset, package / asset, ignore=shutil.ignore_patterns("__pycache__", "dev"))

    DIST.mkdir(exist_ok=True)
    destination = DIST / NAME
    if destination.exists():
        if destination.resolve() != DIST.resolve() / NAME:
            raise RuntimeError(f"Refusing to replace redirected build folder: {destination}")
        shutil.rmtree(destination)
    package.rename(destination)
    print(f"Built {destination / (NAME + '.exe')}")


if __name__ == "__main__":
    build()
