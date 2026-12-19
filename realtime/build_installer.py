"""Freeze the desktop launcher on the target OS and package it for distribution."""

import argparse
import hashlib
import json
from pathlib import Path
import platform
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

from launch import GAME_ICON, VERSION


ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
APP = "Syrup Town Translator"
IDENTIFIER = "fun.vnrevival.syrup-town-translator"
NODE_VERSION = "22.23.3"
NODE_DOWNLOADS = {
    "darwin": ("darwin-arm64", "tar.gz", "23b25245dcfb9af7262f8ff142e9e2e0af025368117329e7a7458a51e5922f53"),
    "win32": ("win-x64", "zip", "2b0ff57b049cda1bbcea2240eec20467018713c1efe1f7360c2681859b90ed71"),
}


def run(*args):
    subprocess.run([str(part) for part in args], check=True)


def bundle_downloader(temporary):
    target, extension, checksum = NODE_DOWNLOADS[sys.platform]
    stem = f"node-v{NODE_VERSION}-{target}"
    url = f"https://nodejs.org/dist/v{NODE_VERSION}/{stem}.{extension}"
    archive = temporary / f"node.{extension}"
    with urlopen(url, timeout=30) as response, archive.open("wb") as file:
        shutil.copyfileobj(response, file)
    with archive.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != checksum:
            raise ValueError("The bundled Node.js runtime failed its expected SHA-256.")

    binary = temporary / ("node.exe" if sys.platform == "win32" else "node")
    license_file = temporary / "NODE-LICENSE"
    if sys.platform == "win32":
        with ZipFile(archive) as files:
            for member, destination in (("node.exe", binary), ("LICENSE", license_file)):
                with files.open(f"{stem}/{member}") as source, destination.open("wb") as file:
                    shutil.copyfileobj(source, file)
    else:
        with tarfile.open(archive, "r:gz") as files:
            for member, destination in (("bin/node", binary), ("LICENSE", license_file)):
                with files.extractfile(f"{stem}/{member}") as source, destination.open("wb") as file:
                    shutil.copyfileobj(source, file)
        binary.chmod(0o755)

    packages = json.loads((PROJECT / "package-lock.json").read_text(encoding="utf-8"))["packages"]
    pending = {"megajs"}
    data = [(ROOT / "desktop-download.mjs", "downloader"), (license_file, "downloader")]
    bundled = set()
    while pending:
        name = pending.pop()
        bundled.add(name)
        relative = f"node_modules/{name}"
        module = PROJECT / relative
        attributes = json.loads((module / "package.json").read_text(encoding="utf-8"))
        if attributes["version"] != packages[relative]["version"]:
            raise ValueError(f"Use npm ci to install the locked {name} dependency before freezing.")
        data.append((module, f"downloader/{relative}"))
        pending.update(set(packages[relative].get("dependencies", {})) - bundled)
    return binary, sorted(data)


def check_discord(upstream):
    run(sys.executable, ROOT / "check_discord.py", upstream / "panel-view.js",
        upstream / "translator-runtime.js", ROOT / "upstream/local_service.py")


def freeze(output):
    check_discord(ROOT / "upstream")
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
        node, downloader = bundle_downloader(temporary)
        data.extend(downloader)
        icon = GAME_ICON
        if sys.platform == "darwin":
            icon = temporary / "syrup-town.icns"
            run("sips", "-s", "format", "icns", GAME_ICON, "--out", icon)
        else:
            data.append((GAME_ICON, "assets"))
        args = [
            "--noconfirm", "--windowed", "--onedir", "--noupx", "--name", APP,
            "--distpath", str(output), "--workpath", str(temporary / "work"), "--specpath", scratch,
            "--paths", str(upstream), "--osx-bundle-identifier", IDENTIFIER, "--icon", str(icon),
            "--add-binary", f"{node}:downloader",
        ]
        for file, destination in data:
            args.extend(("--add-data", f"{file}:{destination}"))
        pyinstaller([*args, str(ROOT / "desktop.py")])


def make_macos_package(frozen, output):
    app = frozen / f"{APP}.app"
    if not app.is_dir():
        raise ValueError(f"Missing frozen macOS launcher at {app}")
    check_discord(app / "Contents/Resources/upstream")
    artifact = output / f"Syrup-Town-Translator-{VERSION}-macOS-{platform.machine()}.pkg"
    if artifact.exists():
        raise FileExistsError(artifact)
    with TemporaryDirectory(prefix="syrup-pkg-") as scratch:
        folder = Path(scratch)
        payload = folder / "payload"
        payload.mkdir()
        run("ditto", app, payload / app.name)
        components = folder / "Components.plist"
        components.write_bytes(plistlib.dumps([{
            "RootRelativeBundlePath": app.name,
            "BundleIsRelocatable": False,
        }]))
        component = folder / "launcher.pkg"
        run("pkgbuild", "--root", payload, "--component-plist", components,
            "--identifier", IDENTIFIER, "--version", VERSION,
            "--install-location", "/Applications", "--scripts", ROOT / "macos-scripts", component)
        distribution = folder / "Distribution.xml"
        distribution.write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
    <title>{APP}</title>
    <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
    <options customize="never" require-scripts="false" hostArchitectures="{platform.machine()}"/>
    <choices-outline><line choice="launcher"/></choices-outline>
    <choice id="launcher" title="{APP}" visible="false"><pkg-ref id="{IDENTIFIER}"/></choice>
    <pkg-ref id="{IDENTIFIER}" version="{VERSION}">launcher.pkg</pkg-ref>
    <pkg-ref id="{IDENTIFIER}"><must-close><app id="{IDENTIFIER}"/></must-close></pkg-ref>
</installer-gui-script>
''', encoding="utf-8")
        run("productbuild", "--distribution", distribution, "--package-path", folder, artifact)
    return artifact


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
    check_discord(app / "_internal/upstream")
    makensis = shutil.which("makensis")
    if makensis is None:
        raise ValueError("Install NSIS to package the frozen Windows launcher.")
    artifact = output / f"Syrup-Town-Translator-{VERSION}-Windows-x64-Setup.exe"
    if artifact.exists():
        raise FileExistsError(artifact)
    switch = "/" if sys.platform == "win32" else "-"
    run(makensis, f"{switch}DAPP_DIR={app}", f"{switch}DPACKAGE_PATH={artifact}",
        f"{switch}DVERSION={VERSION}", f"{switch}DAPP_ICON={GAME_ICON}", ROOT / "installer.nsi")
    return artifact


def site_release_manifest(platform_name, build_commit):
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=PROJECT, text=True).strip()

    head = git("rev-parse", "HEAD")
    if build_commit != head or git("status", "--porcelain", "--untracked-files=all"):
        raise ValueError("Package the frozen build from its matching clean source commit.")
    remote = git("remote", "get-url", "origin")
    match = re.fullmatch(r"(?:https://github\.com/|git@github\.com:)(Master1C8/[A-Za-z0-9_.-]+?)(?:\.git)?/?", remote)
    if match is None:
        raise ValueError("The site ZIP requires the verified Master1C8 GitHub origin.")
    return {
        "schemaVersion": 1, "gameSlug": "syrup-town", "platform": platform_name, "version": VERSION,
        "repositoryUrl": f"https://github.com/{match[1]}", "sourceCommit": build_commit, "sourceTreeClean": True,
    }


def make_site_zip(installer, manifest):
    archive = installer.with_suffix(".zip")
    with ZipFile(archive, "x", compression=ZIP_DEFLATED) as release:
        release.write(installer, installer.name)
        release.writestr("vnrevival-release.json", json.dumps(manifest, indent=2) + "\n")
    return archive


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("freeze", "macos", "windows"))
    parser.add_argument("output", type=Path)
    parser.add_argument("--frozen", type=Path)
    parser.add_argument("--site-commit", help="Build a VN Revival ZIP using the verified frozen build's source commit")
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if args.action == "freeze":
        if args.site_commit is not None:
            parser.error("Pass --site-commit when packaging the frozen build.")
        freeze(output)
        return
    if args.frozen is None:
        parser.error("Provide the target platform's frozen directory with --frozen.")
    manifest = site_release_manifest(args.action, args.site_commit) if args.site_commit else None
    package = make_macos_package if args.action == "macos" else make_windows_package
    installer = package(args.frozen.resolve(), output)
    print(make_site_zip(installer, manifest) if manifest else installer)


if __name__ == "__main__":
    main()
