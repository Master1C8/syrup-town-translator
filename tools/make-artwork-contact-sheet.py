#!/usr/bin/env python3
"""Prepare a bounded contact sheet and keep each tile tied to the original bytes."""

from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont


def main(manifest, root, prefix, page, output):
    if page < 1:
        raise ValueError("Page numbers start at 1")
    rows = [row for row in json.loads(manifest.read_text())["entries"] if row["path"].startswith(prefix)]
    selected = rows[(page - 1) * 16:page * 16]
    if not selected:
        raise ValueError("The selection contains no rasters on this page")
    sheet = Image.new("RGB", (1240, 852), "#141a20")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("/System/Library/Fonts/SFNSMono.ttf", 14)
    records = []
    for index, row in enumerate(selected):
        path = row["path"]
        data = (root / path).read_bytes()
        if sha256(data).hexdigest() != row["sha256"]:
            raise ValueError(f"Artwork differs from the raster inventory: {path}")
        x, y = (index % 4) * 310, (index // 4) * 213
        draw.rectangle((x + 5, y + 5, x + 304, y + 184), fill="#28343c")
        with Image.open(BytesIO(data)) as source:
            tile = source.convert("RGBA")
        tile.thumbnail((292, 175), Image.Resampling.LANCZOS)
        left, top = x + (310 - tile.width) // 2, y + 6 + (178 - tile.height) // 2
        sheet.paste(tile, (left, top), tile)
        draw.text((x + 10, y + 191), Path(path).name, fill="white", font=font)
        records.append({"path": path, "sha256": row["sha256"], "sheetBounds": [left, top, tile.width, tile.height]})
    output.mkdir()
    sheet.save(output / "contact-sheet.png")
    (output / "contact-sheet.json").write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 6:
        raise SystemExit("Usage: python3 tools/make-artwork-contact-sheet.py <raster-manifest.json> <artwork-root> <prefix> <page> <new-folder>")
    main(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]), Path(sys.argv[5]))
