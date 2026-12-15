#!/usr/bin/env python3
"""Inspect replacement bytes without writing a texture or a game file."""

from hashlib import sha256
from io import BytesIO
import json
import sys

from PIL import Image


def digest(data):
    return sha256(data).hexdigest() if data else None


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


if __name__ == "__main__":
    try:
        inspect(sys.stdin.buffer.read(), json.loads(sys.argv[1]))
    except (OSError, ValueError) as error:
        sys.exit(str(error))
