#!/usr/bin/env python3
"""Dark-theme versions of the native eShop sprite sheets (side menu and top bar).

The original icons are drawn for a light page: dark grey glyphs with a white sticker outline.
On the dark theme that outline shows as a white or grey rim. Here only the neutral (grey/white)
pixels of the icons are changed: their lightness is inverted into a dark-theme range, so the white
outline becomes a soft dark rim and the grey glyph becomes light grey. Accent-coloured pixels
(the selected/pressed icons in orange, blue, green, purple or red) are left exactly as they are.

The pagination arrows are not changed here: they are large light shapes that already read well.

Usage:  python tools/dark_sprites.py     (reads and writes shop/ninja/img/geisha/{menu,top}[-accent][-dark].png)
These images derive from Nintendo's eShop; see tools/get_assets.py for where they come from.
"""
import os
import struct
import zlib

GEISHA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "shop", "ninja", "img", "geisha")
ACCENTS = ("", "-blue", "-green", "-pretendo", "-protarium")
MENU_ICONS_FROM_ROW = 386  # rows above are the large side-button art, already dark


def decode(png):
    if png[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    p, ihdr, comp = 8, None, []
    while p + 12 <= len(png):
        n = struct.unpack(">I", png[p:p + 4])[0]
        tag, data = png[p + 4:p + 8], png[p + 8:p + 8 + n]
        if tag == b"IHDR":
            ihdr = data
        elif tag == b"IDAT":
            comp.append(data)
        elif tag == b"IEND":
            break
        p += n + 12
    if not ihdr or ihdr[8:13] != bytes((8, 6, 0, 0, 0)):
        raise ValueError("sprite must be non-interlaced RGBA8")
    w, h = struct.unpack(">II", ihdr[:8])
    raw, stride, bpp = zlib.decompress(b"".join(comp)), w * 4, 4
    px = bytearray(h * stride)
    for y in range(h):
        s = y * (stride + 1)
        f, r, d, pv = raw[s], s + 1, y * stride, (y - 1) * stride
        for i in range(stride):
            a = px[d + i - bpp] if i >= bpp else 0
            b = px[pv + i] if y else 0
            c = px[pv + i - bpp] if y and i >= bpp else 0
            v = raw[r + i]
            if f == 1:
                v += a
            elif f == 2:
                v += b
            elif f == 3:
                v += (a + b) // 2
            elif f == 4:
                q = a + b - c
                pa, pb, pc = abs(q - a), abs(q - b), abs(q - c)
                v += a if pa <= pb and pa <= pc else (b if pb <= pc else c)
            elif f != 0:
                raise ValueError("unsupported PNG filter")
            px[d + i] = v & 255
    return w, h, ihdr, px


def encode(w, h, ihdr, px):
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    st = w * 4
    lines = b"".join(b"\0" + bytes(px[y * st:(y + 1) * st]) for y in range(h))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(lines, 9)) + chunk(b"IEND", b"")


def dark_grey(lum):
    v = 46 + (255 - lum) * (226 - 46) // 255  # white -> 46 (soft rim), black -> 226 (light glyph)
    return (max(0, v - 4), v, min(255, v + 6))  # slightly cool, like the dark UI


def accent_colour(px, w, first_row, h):
    """The sheet's main accent colour: the median of its strongly coloured opaque pixels."""
    cols = []
    for i in range(first_row * w * 4, h * w * 4, 4):
        r, g, b, a = px[i:i + 4]
        if a == 255 and max(r, g, b) - min(r, g, b) > 100:
            cols.append((r, g, b))
    if not cols:
        return None
    return tuple(sorted(c[k] for c in cols)[len(cols) // 2] for k in range(3))


def dark_sprite(png, first_row=0):
    w, h, ihdr, px = decode(png)
    src = bytes(px)
    neutral = bytearray(w * h)
    for y in range(first_row, h):
        for x in range(w):
            i = (y * w + x) * 4
            r, g, b, a = src[i:i + 4]
            if a and max(r, g, b) - min(r, g, b) <= 40:
                neutral[y * w + x] = 1
                px[i:i + 3] = bytes(dark_grey((r * 30 + g * 59 + b * 11) // 100))
    # Accent pixels that blend into a white detail (the anti-aliased edge of the lines inside an icon) are
    # part accent, part white: swap that white part for the dark grey too, or they stay as a light fringe.
    acc = accent_colour(src, w, first_row, h)
    if acc:
        white, dark = (255, 255, 255), dark_grey(255)
        span = sum((white[k] - acc[k]) ** 2 for k in range(3)) or 1

        def whiteness(i):
            t = sum((src[i + k] - acc[k]) * (white[k] - acc[k]) for k in range(3)) / span
            return max(0.0, min(1.0, t))

        # The white details are the neutral pixels plus the light accent pixels joined to them (a flood fill), so
        # a light pixel that is part of a white line is found even when no neutral pixel is right next to it.
        # A light area not joined to any white detail (the glow of the light icon) is kept.
        mark = bytearray(neutral)
        stack = [n for n in range(w * h) if neutral[n]]
        while stack:
            n = stack.pop()
            y, x = divmod(n, w)
            for yy in range(max(first_row, y - 1), min(h, y + 2)):
                for xx in range(max(0, x - 1), min(w, x + 2)):
                    m = yy * w + xx
                    if not mark[m] and src[m * 4 + 3] and whiteness(m * 4) > 0.2:
                        mark[m] = 1
                        stack.append(m)
        for y in range(first_row, h):
            for x in range(w):
                n = y * w + x
                i = n * 4
                if not src[i + 3] or neutral[n]:
                    continue
                if not mark[n] and not any(mark[yy * w + xx] for yy in range(max(first_row, y - 2), min(h, y + 3))
                                           for xx in range(max(0, x - 2), min(w, x + 3))):
                    continue
                t = whiteness(i)
                if t > 0:
                    px[i:i + 3] = bytes(max(0, min(255, round(src[i + k] - t * (white[k] - dark[k])))) for k in range(3))
    return encode(w, h, ihdr, px)


def main():
    n = 0
    for acc in ACCENTS:
        for kind, first in (("menu", MENU_ICONS_FROM_ROW), ("top", 0)):
            src = os.path.join(GEISHA, "%s%s.png" % (kind, acc))
            if not os.path.exists(src):
                continue
            with open(src, "rb") as f:
                out = dark_sprite(f.read(), first)
            with open(os.path.join(GEISHA, "%s%s-dark.png" % (kind, acc)), "wb") as f:
                f.write(out)
            n += 1
    print("dark sprites written:", n)


if __name__ == "__main__":
    main()
