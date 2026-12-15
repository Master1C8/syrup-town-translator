#!/usr/bin/env python3
"""Bind the verified archive's raster paths to hashes and decoded metadata."""

from collections import Counter
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys

from PIL import Image, UnidentifiedImageError, __version__ as pillow_version


def main(manifest_path, artwork, output):
    manifest_bytes = manifest_path.read_bytes()
    manifest_hash = sha256(manifest_bytes).hexdigest()
    if manifest_hash != "86838126b4885eb7442c42595702d3d0117ac71e9bbe27910db01ab0e541925c":
        raise ValueError("Expected the pinned v14 desktop archive inventory")
    manifest = json.loads(manifest_bytes)
    rows = [row for row in manifest["files"] if row["family"] == "image"]
    expected = {row["path"] for row in rows}
    actual = set()
    for file in artwork.rglob("*"):
        if file.is_symlink() or not (file.is_file() or file.is_dir()):
            raise ValueError(f"Unexpected artwork tree member: {file}")
        if file.is_file():
            actual.add(file.relative_to(artwork).as_posix())
    if len(expected) != len(rows) or actual != expected:
        raise ValueError(f"Artwork paths differ from the archive selection: {sorted(actual ^ expected)[:10]}")

    entries = []
    representatives = {}
    for row in rows:
        path = row["path"]
        data = (artwork / path).read_bytes()
        if len(data) != row["bytes"]:
            raise ValueError(f"Artwork size differs from the archive inventory: {path}")
        fingerprint = sha256(data).hexdigest()
        previous = representatives.get(fingerprint)
        if previous is not None:
            entries.append({**previous, "path": path, "reviewRepresentative": previous["path"]})
            continue
        entry = {"path": path, "sha256": fingerprint, "bytes": len(data), "reviewRepresentative": path}
        try:
            with Image.open(BytesIO(data)) as image:
                entry.update(format=image.format, width=image.width, height=image.height, mode=image.mode,
                             frames=getattr(image, "n_frames", 1))
                image.verify()
        except (UnidentifiedImageError, ValueError, OSError) as error:
            entry["decodeError"] = type(error).__name__
        representatives[fingerprint] = entry
        entries.append(entry)
    report = {
        "schemaVersion": 1,
        "archiveSha256": manifest["archiveSha256"],
        "archiveInventorySha256": manifest_hash,
        "pillow": pillow_version,
        "counts": {
            "paths": len(entries),
            "uniqueBytes": len(representatives),
            "decodeErrors": sum("decodeError" in entry for entry in entries),
            "formats": dict(sorted(Counter(entry.get("format", "unidentified") for entry in entries).items())),
        },
        "entries": entries,
    }
    with output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps(report["counts"]))


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Usage: python3 tools/audit-raster-artwork.py <archive-inventory.json> <artwork-root> <report.json>")
    main(*map(Path, sys.argv[1:]))
