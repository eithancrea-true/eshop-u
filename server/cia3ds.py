"""Reads what the admin portal needs from a Nintendo 3DS .cia: title id, version, name, author and icon.

Only the headers are read (nothing is decrypted): the title id comes from the TMD, and the name, author and
48x48 icon from the SMDH in the CIA's meta section.
"""
import struct
import zlib

SIG_LEN = {0x10000: 0x23C, 0x10001: 0x13C, 0x10002: 0x7C, 0x10003: 0x23C, 0x10004: 0x13C, 0x10005: 0x7C}
SMDH_LEN = 0x36C0
APP = 0x00040000           # title id high word of an application (updates, DLC and system titles are others)


def align(n):
    return (n + 63) & ~63


def text(raw):
    return " ".join(raw.decode("utf-16-le", "ignore").split("\0")[0].split())


def png(width, height, rgb):
    """Minimal PNG (8-bit RGB) without extra libraries."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = b"".join(b"\0" + rgb[y * width * 3:(y + 1) * width * 3] for y in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def icon_rgb(data, size=48):
    """SMDH large icon: RGB565 pixels in 8x8 tiles, in Morton order inside each tile."""
    out = bytearray(size * size * 3)
    i = 0
    for ty in range(0, size, 8):
        for tx in range(0, size, 8):
            for m in range(64):
                x = tx + ((m & 1) | (m >> 1 & 2) | (m >> 2 & 4))
                y = ty + ((m >> 1 & 1) | (m >> 2 & 2) | (m >> 3 & 4))
                v = data[i] | data[i + 1] << 8
                i += 2
                r, g, b = v >> 11, v >> 5 & 63, v & 31
                o = (y * size + x) * 3
                out[o:o + 3] = bytes((r << 3 | r >> 2, g << 2 | g >> 4, b << 3 | b >> 2))
    return bytes(out)


def smdh(raw):
    """Name, author and icon (PNG) of an SMDH; {} when it is not one."""
    if len(raw) < SMDH_LEN or raw[:4] != b"SMDH":
        return {}
    names = [raw[8 + i * 0x200:8 + (i + 1) * 0x200] for i in range(16)]
    pick = next((n for n in [names[1]] + names if text(n[:0x80])), names[1])      # English, or the first one set
    return {"name": text(pick[:0x80]), "publisher": text(pick[0x180:0x200]),
            "icon_png": png(48, 48, icon_rgb(raw[0x24C0:0x24C0 + 0x1200]))}


def read(path):
    """{"title_id", "title_version", "name", "publisher", "icon_png"}; ValueError when it is not a usable CIA."""
    with open(path, "rb") as f:
        head = f.read(0x20)
        if len(head) < 0x20 or struct.unpack_from("<I", head)[0] != 0x2020:
            raise ValueError("This is not a valid .cia file.")
        cert, ticket, tmd, meta = struct.unpack_from("<IIII", head, 8)
        content = struct.unpack_from("<Q", head, 24)[0]
        at_tmd = align(0x2020) + align(cert) + align(ticket)
        f.seek(at_tmd)
        t = f.read(min(tmd, 0x400))
        sig = SIG_LEN.get(struct.unpack_from(">I", t)[0]) if len(t) >= 4 else None
        if sig is None or len(t) < 4 + sig + 0x9E:
            raise ValueError("This .cia is damaged (no title information).")
        body = 4 + sig
        tid = struct.unpack_from(">Q", t, body + 0x4C)[0]
        if tid >> 32 != APP:
            raise ValueError("Only applications can be added (not updates, DLC or system titles).")
        out = {"title_id": "%016X" % tid, "title_version": struct.unpack_from(">H", t, body + 0x9C)[0],
               "name": "", "publisher": "", "icon_png": b""}
        if meta >= 0x400 + SMDH_LEN:
            f.seek(at_tmd + align(tmd) + align(content) + 0x400)
            out.update(smdh(f.read(SMDH_LEN)))
        return out
