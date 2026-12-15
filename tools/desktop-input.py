#!/usr/bin/env python3
"""Inventory the pinned desktop RAR and extract its text-bearing source files."""
from collections import Counter
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile

SIZE = 1171792475
ROOT_NAME = "Syrup Town"
SOURCE_EXTENSIONS = {".htm", ".html", ".js", ".css", ".json", ".md", ".txt", ".svg", ".vtt", ".srt"}
IMAGE_EXTENSIONS = {".webp", ".png", ".jpg", ".jpeg", ".gif", ".ico", ".avif"}
AUDIO_EXTENSIONS = {".mp3", ".ogg", ".wav", ".m4a", ".opus", ".flac"}
VIDEO_EXTENSIONS = {".mp4", ".webm"}
FONT_EXTENSIONS = {".woff2", ".woff", ".ttf", ".otf"}
ROW = re.compile(r"^([d-])\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+.*?\s(Syrup Town(?:/.*)?)$")

def describe(path):
    extension = path.suffix.lower()
    if extension in IMAGE_EXTENSIONS:
        return "image"
    if extension in AUDIO_EXTENSIONS:
        return "audio"
    if extension in VIDEO_EXTENSIONS:
        return "video"
    if extension in FONT_EXTENSIONS:
        return "font"
    if extension in SOURCE_EXTENSIONS and path.parts[0] in {"images-webp", "images-png", "sound"}:
        return "media-sidecar"
    if extension in SOURCE_EXTENSIONS:
        return "text-source"
    return "other"

def checksum(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()

def main(archive, destination, expected_sha256):
    if archive.stat().st_size != SIZE or checksum(archive) != expected_sha256.lower():
        raise SystemExit("Archive size or pinned SHA-256 mismatch")
    if destination.exists():
        raise SystemExit("Choose a new extraction directory")

    output = subprocess.check_output(["tar", "-tvf", str(archive)], text=True)
    inventory = []
    seen = set()
    selected = []
    for line in output.splitlines():
        match = ROW.fullmatch(line)
        if not match:
            raise ValueError(f"Unrecognized or non-regular archive entry: {line[:120]}")
        raw_path = match[3]
        path = PurePosixPath(raw_path)
        if path.parts[0] != ROOT_NAME or ".." in path.parts or "\\" in raw_path:
            raise ValueError(f"Unexpected archive path: {raw_path}")
        if match[1] == "d":
            continue
        if len(path.parts) < 2 or path in seen:
            raise ValueError(f"Duplicate or malformed archive path: {raw_path}")
        seen.add(path)
        relative = path.relative_to(ROOT_NAME)
        family = describe(relative)
        inventory.append({"path": relative.as_posix(), "bytes": int(match[2]), "family": family})
        if family in {"text-source", "font"}:
            selected.append(raw_path)

    if not {f"{ROOT_NAME}/index.html", f"{ROOT_NAME}/scripts/index.js"}.issubset(selected):
        raise ValueError("Desktop entry points are missing")
    destination.mkdir(parents=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8") as listing:
        listing.write("\n".join(selected) + "\n")
        listing.flush()
        subprocess.run([
            "tar", "--no-same-owner", "--no-same-permissions", "-xf", str(archive),
            "-C", str(destination), "-T", listing.name,
        ], check=True)
    actual = {file.relative_to(destination).as_posix() for file in destination.rglob("*") if file.is_file()}
    if actual != set(selected):
        raise ValueError(f"Extracted source paths differ from resolved inventory: {sorted(actual ^ set(selected))[:20]}")
    game_root = destination / ROOT_NAME
    for row in inventory:
        if row["family"] in {"text-source", "font"}:
            path = game_root / row["path"]
            if row["bytes"] != path.stat().st_size:
                raise ValueError(f"Extracted size differs: {row['path']}")
            row["sha256"] = checksum(path)

    counts = Counter(row["family"] for row in inventory)
    manifest = {
        "archive": archive.name, "archiveSha256": expected_sha256.lower(),
        "archiveBytes": SIZE, "counts": dict(sorted(counts.items())),
        "files": sorted(inventory, key=lambda row: row["path"]),
    }
    (destination / "archive-inventory.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest["counts"]))

if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Usage: python3 tools/desktop-input.py <RAR> <output-directory> <verified-sha256>")
    main(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), sys.argv[3])
