#!/usr/bin/env python3
"""Inspect replacement bytes without writing a texture or a game file."""

from hashlib import sha256
from io import BytesIO
import json
import sys

from PIL import Image


def digest(data):
    return sha256(data).hexdigest() if data else None


def outside_editable_digest(image, regions):
    masked = image.copy()
    for x, y, width, height in regions:
        masked.paste(0, (x, y, x + width, y + height))
    return digest(masked.tobytes())


def inspect(data, expected):
    image = Image.open(BytesIO(data))
    shape = {
        "format": image.format,
        "width": image.width,
        "height": image.height,
        "mode": image.mode,
        "frames": getattr(image, "n_frames", 1),
    }
    for field, value in shape.items():
        if value != expected[field]:
            raise ValueError(f"Texture {field} differs: expected {expected[field]}, got {value}")
    image.load()
    metadata = {
        "alphaSha256": digest(image.getchannel("A").tobytes()) if image.mode == "RGBA" else None,
        "exifSha256": digest(image.info.get("exif")),
        "iccSha256": digest(image.info.get("icc_profile")),
    }
    for field, value in metadata.items():
        if value != expected[field]:
            raise ValueError(f"Texture {field} differs from the original")
    for region in expected.get("protectedRegions", []):
        x, y, width, height = region["bounds"]
        pixels = image.crop((x, y, x + width, y + height))
        if digest(pixels.tobytes()) != region["pixelSha256"]:
            raise ValueError(f"Protected pixels differ in {region['label']}")
    if "editableRegions" in expected:
        actual = outside_editable_digest(image, expected["editableRegions"])
        if actual != expected["outsideEditableSha256"]:
            raise ValueError("Protected pixels differ outside the editable regions")


if __name__ == "__main__":
    try:
        inspect(sys.stdin.buffer.read(), json.loads(sys.argv[1]))
    except (OSError, ValueError) as error:
        sys.exit(str(error))
