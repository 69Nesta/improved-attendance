#!/usr/bin/env python3
"""Generate the extension icons (a progress ring in the 42 Lyon brand gradient).

No dependencies: writes PNG files by hand with zlib.
Usage: python3 scripts/make-icons.py
"""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "extension" / "icons"
SIZES = (16, 32, 48, 128)
SS = 4  # supersampling for anti-aliasing

C1 = (0x17, 0x0D, 0x7A)  # #170d7a
C2 = (0x00, 0xBA, 0xBC)  # #00babc
BG = (0x12, 0x12, 0x16)


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def pixel(x, y):
    """RGBA of the icon at (x, y) in [0, 1] coordinates."""
    # rounded square background
    r = 0.22
    dx = max(abs(x - 0.5) - (0.5 - r), 0)
    dy = max(abs(y - 0.5) - (0.5 - r), 0)
    if dx * dx + dy * dy > r * r:
        return (0, 0, 0, 0)

    cx, cy = x - 0.5, y - 0.5
    dist = math.hypot(cx, cy)
    angle = (math.degrees(math.atan2(cx, -cy)) + 360) % 360  # 0 at top, clockwise

    if 0.24 <= dist <= 0.36:
        if angle <= 290:  # progress part of the ring
            return (*lerp(C1, C2, angle / 290), 255)
        return (0x3A, 0x3A, 0x44, 255)  # track
    if dist <= 0.07:  # centre dot
        return (*C2, 255)
    return (*BG, 255)


def render(size):
    rows = []
    n = size * SS
    for py in range(size):
        row = bytearray([0])  # filter type: none
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    r, g, b, a = pixel((px * SS + sx + 0.5) / n, (py * SS + sy + 0.5) / n)
                    acc[0] += r * a
                    acc[1] += g * a
                    acc[2] += b * a
                    acc[3] += a
            a = acc[3]
            if a:
                row += bytes((round(acc[0] / a), round(acc[1] / a), round(acc[2] / a), round(a / SS / SS)))
            else:
                row += b"\0\0\0\0"
        rows.append(bytes(row))
    return b"".join(rows)


def png(size, raw):
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        path = OUT / f"icon-{size}.png"
        path.write_bytes(png(size, render(size)))
        print(f"wrote {path.relative_to(OUT.parent.parent)}")


if __name__ == "__main__":
    main()
