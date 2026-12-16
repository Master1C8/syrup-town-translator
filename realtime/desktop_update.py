"""Install public desktop releases from the author's Syrup Town feed."""

import argparse
from base64 import b64decode
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import dataclass
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unicodedata
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

from launch import validate_game_folder


ROOT = Path(__file__).resolve().parent
CHANNEL = "https://subscribestar.adult/noodle-jacuzzi?tag="
ARCHIVE_ROOT = "Syrup Town"
VERSION = r"[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}"
LINK = re.compile(r"https://mega\.nz/file/([\w-]{8})#[\w-]{43}", re.ASCII)
ARCHIVE = re.compile(rf"Syrup Town v({VERSION}) WEBP\.rar", re.IGNORECASE)
MANAGED = re.compile(rf"v({VERSION})-([\w-]{{8}})", re.ASCII)
GAME_VERSION = re.compile(rf"""^\s*(?:var|let|const)\s+version\s*=\s*(['"]?)v?({VERSION})\1\s*;""", re.MULTILINE)
TAR_ROW = re.compile(r"([d-])\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+.*?\s(Syrup Town(?:/.*)?)")
UNSAFE_NAME = re.compile(r'[<>:"\\|?*\x00-\x1f]|^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)', re.I)
SPAWN_FLAGS = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0


class ReleaseLinks(HTMLParser):
    def __init__(self, page):
        super().__init__(convert_charrefs=True)
        self.links = {}
        self.depth = 0
        self.feed(page)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "div":
            if self.depth:
                self.depth += 1
            elif "post-body" in attrs.get("class", "").split():
                self.depth = 1
            return
        if tag != "a" or not self.depth:
            return
        url = attrs.get("href", "")
        if url.startswith("/away?"):
            encoded = parse_qs(urlsplit(url).query).get("url", [""])[0]
            try:
                url = b64decode("".join(encoded.split()), validate=True).decode("ascii")
            except ValueError:
                return
        if LINK.fullmatch(url):
            self.links[url] = None

    def handle_endtag(self, tag):
        if tag == "div" and self.depth:
            self.depth -= 1


def links_for_tag(tag):
    url = CHANNEL + tag
    request = Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; Syrup Town Translator)"})
    with urlopen(request, timeout=8) as response:
        if response.geturl() != url:
            raise ValueError("The author's release feed redirected to another page.")
        page = response.read(2 * 1024 * 1024 + 1)
    if len(page) > 2 * 1024 * 1024:
        raise ValueError("The author's release feed exceeded its expected size.")
    return ReleaseLinks(page.decode("utf-8", errors="replace")).links


def channel_links():
    links = {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        indexes = [pool.submit(links_for_tag, tag) for tag in ("SyrupTown", "Release")]
        for index in indexes:
            try:
                links.update(index.result())
            except (OSError, ValueError):
                continue
    if not links:
        raise ValueError("The author's release feed has no public desktop download links.")
    return list(links)[:32]


def version_key(version):
    return tuple(int(part) for part in (version.split(".") + ["0"] * 4)[:4])


@dataclass(frozen=True)
class Release:
    version: str
    link: str
    size: int

    @property
    def folder(self):
        return f"v{self.version}-{LINK.fullmatch(self.link)[1]}"


def mega(action, payload):
    frozen = getattr(sys, "frozen", False)
    node = ROOT / "downloader" / ("node.exe" if sys.platform == "win32" else "node") if frozen else "node"
    helper = ROOT / "downloader" / "desktop-download.mjs" if frozen else ROOT / "desktop-download.mjs"
    result = subprocess.run(
        [str(node), str(helper), action], input=json.dumps(payload), capture_output=True, text=True,
        encoding="utf-8", creationflags=SPAWN_FLAGS,
    )
    if result.returncode:
        raise OSError(result.stderr.strip()[:350] or "The game download could not be completed.")
    return json.loads(result.stdout)


def latest_release():
    releases = []
    for item in mega("catalog", channel_links()):
        archive = ARCHIVE.fullmatch(item["name"])
        link, size = item["url"], item["size"]
        if archive and LINK.fullmatch(link) and 0 < size <= 10 * 1024**3:
            releases.append(Release(archive[1], link, size))
    if not releases:
        raise ValueError("The author's release feed has no available full desktop archive.")
    # With matching versions, the newer post's link appears first in the feed.
    return max(releases, key=lambda release: version_key(release.version))


def game_version(root):
    validate_game_folder(root)
    with (root / "scripts" / "index.js").open(encoding="utf-8-sig") as stream:
        match = GAME_VERSION.search(stream.read(128 * 1024))
    if not match:
        raise ValueError("The desktop game's version could not be read.")
    return version_key(match[2])


def local_games(games, remembered):
    candidates = []
    for directory in games.iterdir():
        name = MANAGED.fullmatch(directory.name)
        if name and directory.is_dir():
            candidates.append((directory / ARCHIVE_ROOT, version_key(name[1]), directory))
    if remembered:
        candidates.append((remembered, None, None))
    valid = []
    for folder, expected, directory in candidates:
        try:
            folder = folder.resolve()
            version = game_version(folder)
            order = directory.stat().st_mtime_ns if directory else 0
        except (ValueError, OSError):
            continue
        if expected is None or expected == version:
            valid.append((version, order, folder))
    return max(valid, default=(None, None, None))


@contextmanager
def update_lock(games):
    # The OS releases the lock even if a previous download was interrupted.
    with (games / ".update-lock").open("ab") as stream:
        try:
            if sys.platform == "win32":
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise OSError("Syrup Town is already being prepared in another launcher.") from error
        yield


def tar(*args):
    executable = (Path(os.environ["SystemRoot"]) / "System32" / "tar.exe"
                  if sys.platform == "win32" else Path("/usr/bin/tar"))
    command = [str(executable), *map(str, args)]
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=SPAWN_FLAGS)
    if result.returncode:
        raise ValueError("The desktop archive could not be read or unpacked.")
    return result.stdout


def extract(archive, stage, release):
    seen = set()
    expanded_bytes = 0
    for line in tar("-tvf", archive).decode("utf-8").splitlines():
        entry = TAR_ROW.fullmatch(line)
        if not entry:
            raise ValueError("The desktop archive contains an unexpected file type or path.")
        kind, size, name = entry.groups()
        parts = name.rstrip("/").split("/")
        normalized = unicodedata.normalize("NFC", "/".join(parts)).casefold()
        if (parts[0] != ARCHIVE_ROOT or (kind == "-" and len(parts) < 2)
                or any(not part or part.endswith((".", " ")) or UNSAFE_NAME.search(part) for part in parts)
                or " link to " in name or normalized in seen):
            raise ValueError("The desktop archive contains an unexpected or duplicate path.")
        seen.add(normalized)
        expanded_bytes += int(size)
    if not {"syrup town/index.html", "syrup town/scripts/index.js"}.issubset(seen):
        raise ValueError("The desktop archive is missing the game's entry files.")
    if expanded_bytes > shutil.disk_usage(stage).free:
        raise OSError("Free up space to unpack Syrup Town.")
    tar("--no-same-owner", "--no-same-permissions", "-xf", archive, "-C", stage)
    if game_version(stage / ARCHIVE_ROOT) != version_key(release.version):
        raise ValueError("The unpacked game's version differs from the advertised release.")


def update_game(data_dir, remembered, report):
    games = data_dir / "games"
    games.mkdir(parents=True, exist_ok=True)
    try:
        with update_lock(games):
            installed, _, fallback = local_games(games, remembered)
            release = latest_release()
            target = games / release.folder
            if fallback and (installed > version_key(release.version) or (
                installed == version_key(release.version)
                and (fallback.parent == target or not fallback.is_relative_to(games))
            )):
                return fallback
            partial = games / f".{release.folder}.rar.part"
            remaining = release.size - (partial.stat().st_size if partial.is_file() else 0)
            if remaining > shutil.disk_usage(games).free:
                raise OSError("Free up space to download Syrup Town.")
            report(f"Downloading Syrup Town v{release.version}…", partial, release.size)
            mega("download", {"url": release.link, "size": release.size, "path": str(partial)})
            report(f"Unpacking Syrup Town v{release.version}…", None, 0)
            with TemporaryDirectory(dir=games, prefix=".unpacking-") as directory:
                stage = Path(directory) / "release"
                stage.mkdir()
                extract(partial, stage, release)
                invalid = stage.with_name("invalid")
                if target.exists():
                    target.rename(invalid)
                try:
                    stage.rename(target)
                except OSError:
                    if invalid.exists():
                        invalid.rename(target)
                    raise
            try:
                partial.unlink()
            except OSError:
                pass
            return target / ARCHIVE_ROOT
    except (ValueError, OSError) as error:
        _, _, fallback = local_games(games, remembered)
        if fallback:
            return fallback
        raise OSError(f"Could not install Syrup Town. {error}") from error


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path, help="User data directory")
    args = parser.parse_args()
    print(update_game(args.data.resolve(), None, lambda message, *_: print(message, flush=True)))
