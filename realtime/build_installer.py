"""Freeze the desktop launcher on the target OS and package it for distribution."""

import argparse
from pathlib import Path
import platform
import shutil
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

from launch import VERSION


ROOT = Path(__file__).resolve().parent
APP = "Syrup Town Translator"
IDENTIFIER = "fun.vnrevival.syrup-town-translator"


def run(*args):
    subprocess.run([str(part) for part in args], check=True)


def freeze(output):
    from PyInstaller.__main__ import run as pyinstaller

    if sys.platform not in {"darwin", "win32"}:
        raise ValueError("Freeze the launcher on macOS or Windows.")
    upstream = ROOT / "upstream"
    with TemporaryDirectory(prefix="syrup-freeze-") as scratch:
        temporary = Path(scratch)
        for name, source, target in (
            ("generate-languages-js.py", "languages.json", "languages.js"),
            ("generate-openai-config.py", "openai-compatible.json", "openai-config.js"),
        ):
            run(sys.executable, upstream / name, upstream / source, temporary / target)
        data = [(ROOT / name, ".") for name in ("game.json", "adapter.js", "glossary-ru.txt")]
        # PyInstaller imports local_service as a top-level module.
        data.append((upstream / "openai-compatible.json", "."))
        data.extend((file, "upstream") for file in sorted(upstream.glob("*.js")))
        data.append((upstream / "LICENSE", "upstream"))
        data.extend((file, "generated") for file in sorted(temporary.glob("*.js")))
        args = [
            "--noconfirm", "--windowed", "--onedir", "--noupx", "--name", APP,
            "--distpath", str(output), "--workpath", str(temporary / "work"), "--specpath", scratch,
            "--paths", str(upstream), "--osx-bundle-identifier", IDENTIFIER,
        ]
        for file, destination in data:
            args.extend(("--add-data", f"{file}:{destination}"))
        pyinstaller([*args, str(ROOT / "desktop.py")])


def make_macos_package(frozen, output):
    app = frozen / f"{APP}.app"
    if not app.is_dir():
        raise ValueError(f"Missing frozen macOS launcher at {app}")
    artifact = output / f"Syrup-Town-v14-Translator-{VERSION}-macOS-{platform.machine()}.pkg"
    if artifact.exists():
        raise FileExistsError(artifact)
    with TemporaryDirectory(prefix="syrup-pkg-") as scratch:
        folder = Path(scratch)
        payload = folder / "payload"
        payload.mkdir()
        run("ditto", app, payload / app.name)
        component = folder / "launcher.pkg"
        run("pkgbuild", "--root", payload, "--identifier", IDENTIFIER, "--version", VERSION,
            "--install-location", "/Applications", component)
        distribution = folder / "Distribution.xml"
        distribution.write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
    <title>{APP}</title>
    <domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="false"/>
    <options customize="never" require-scripts="false" hostArchitectures="{platform.machine()}"/>
    <choices-outline><line choice="launcher"/></choices-outline>
    <choice id="launcher" title="{APP}" visible="false"><pkg-ref id="{IDENTIFIER}"/></choice>
    <pkg-ref id="{IDENTIFIER}" version="{VERSION}">launcher.pkg</pkg-ref>
</installer-gui-script>
''', encoding="utf-8")
        run("productbuild", "--distribution", distribution, "--package-path", folder, artifact)
    print(artifact)


def make_windows_package(frozen, output):
    app = frozen / APP
    executable = app / f"{APP}.exe"
    if not executable.is_file():
        raise ValueError(f"Missing frozen Windows launcher at {app}")
    with executable.open("rb") as binary:
        binary.seek(0x3C)
        offset, = struct.unpack("<I", binary.read(4))
        binary.seek(offset)
        if binary.read(6) != b"PE\0\0\x64\x86":
            raise ValueError("The frozen Windows launcher must be built with x64 Python.")
    makensis = shutil.which("makensis")
    if makensis is None:
        raise ValueError("Install NSIS to package the frozen Windows launcher.")
    artifact = output / f"Syrup-Town-v14-Translator-{VERSION}-Windows-x64-Setup.exe"
    if artifact.exists():
        raise FileExistsError(artifact)
    switch = "/" if sys.platform == "win32" else "-"
    run(makensis, f"{switch}DAPP_DIR={app}", f"{switch}DPACKAGE_PATH={artifact}",
        f"{switch}DVERSION={VERSION}", ROOT / "installer.nsi")
    print(artifact)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("freeze", "macos", "windows"))
    parser.add_argument("output", type=Path)
    parser.add_argument("--frozen", type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if args.action == "freeze":
        freeze(output)
    elif args.frozen is None:
        parser.error("Provide the target platform's frozen directory with --frozen.")
    elif args.action == "macos":
        make_macos_package(args.frozen.resolve(), output)
    else:
        make_windows_package(args.frozen.resolve(), output)


if __name__ == "__main__":
    main()
