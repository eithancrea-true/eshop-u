"""HOME Menu themes for the 3DS Theme Shop, as theme managers share them: a .zip with body_LZ.bin, info.smdh, preview.png
and, if it has music, bgm.bcstm. The panel stores the theme's own files in files/theme-<mark>.zip and its pictures in
img/theme-<mark>/; the 3DS server (plugin3ds/tools/paneltheme3ds.py) takes them from there.
"""
import hashlib
import io
import os
import re
import zipfile

import cia3ds

BODY_MAX, MUSIC_MAX = 0x2B0000, 3371008     # what the HOME menu has room for (unpacked body, music)
LIMITS = {"body_lz.bin": 4 << 20, "bgm.bcstm": MUSIC_MAX, "info.smdh": 0x8000, "preview.png": 8 << 20}
FIRST, LAST = 9000031, 9001023              # the numbers for the panel's themes; the ones before are for tools/themes/
MARK = re.compile(r"theme-[0-9a-f]{12}")


def unpacked(data):
    """An LZ11 file's content."""
    size, out, at = int.from_bytes(data[1:4], "little"), bytearray(), 4
    while len(out) < size:
        flags, at = data[at], at + 1
        for bit in range(7, -1, -1):
            if len(out) >= size:
                break
            if not flags >> bit & 1:
                out.append(data[at])
                at += 1
                continue
            kind = data[at] >> 4
            if kind == 0:
                length, back, step = ((data[at] & 15) << 4 | data[at + 1] >> 4) + 0x11, (data[at + 1] & 15) << 8 | data[at + 2], 3
            elif kind == 1:
                length = ((data[at] & 15) << 12 | data[at + 1] << 4 | data[at + 2] >> 4) + 0x111
                back, step = (data[at + 2] & 15) << 8 | data[at + 3], 4
            else:
                length, back, step = kind + 1, (data[at] & 15) << 8 | data[at + 1], 2
            at += step
            if back >= len(out):
                raise IndexError("before the start")
            for _ in range(min(length, size - len(out))):
                out.append(out[-back - 1])
    return bytes(out)


def known(path):
    """{file name in lower case: bytes} of a .zip, only a theme's files, wherever they are in it."""
    found = {}
    try:
        with zipfile.ZipFile(path) as z:
            for info in z.infolist():
                name = info.filename.replace("\\", "/").rsplit("/", 1)[-1].lower()
                if name in LIMITS and name not in found:
                    if info.file_size > LIMITS[name]:
                        raise ValueError(name + " is too large.")
                    with z.open(info) as f:
                        found[name] = f.read(LIMITS[name] + 1)
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError, OSError):
        raise ValueError("The .zip is damaged, or it has a password.") from None
    return found


def check(files):
    """The body and the music are what the HOME menu expects, or ValueError."""
    missing = [n for n in ("body_lz.bin", "info.smdh", "preview.png") if n not in files]
    if missing:
        raise ValueError("Missing in the .zip: %s." % ", ".join(missing))
    body = files["body_lz.bin"]
    if body[:1] != b"\x11" or not 0xD0 <= int.from_bytes(body[1:4], "little") <= BODY_MAX:
        raise ValueError("body_LZ.bin is not a theme, or it is too large.")
    try:
        plain = unpacked(body)
    except IndexError:
        raise ValueError("body_LZ.bin is cut short.") from None
    if plain[:4] != b"\1\0\0\0":
        raise ValueError("body_LZ.bin is not a theme.")
    if "bgm.bcstm" in files and files["bgm.bcstm"][:4] != b"CSTM":
        raise ValueError("bgm.bcstm is not valid music.")


def screens(data):
    """{"top.png", "bottom.png"} from a picture with both screens (400x480, or 412x480 as Anemone's)."""
    try:
        from PIL import Image
    except ImportError:
        raise ValueError("The panel needs Pillow for this: run  python -m pip install pillow  and open the panel again.") from None
    try:
        im = Image.open(io.BytesIO(data))
        if not (400 <= im.width <= 1024 and 480 <= im.height <= 1024):
            raise ValueError("The preview must have both screens (400x480 or 412x480).")
        im = im.convert("RGB")
    except (OSError, SyntaxError, Image.DecompressionBombError):
        raise ValueError("The preview is not a valid picture.") from None
    mid, out = im.width // 2, {}
    for name, box in (("top.png", (mid - 200, 0, mid + 200, 240)), ("bottom.png", (mid - 160, im.height - 240, mid + 160, im.height))):
        f = io.BytesIO()
        im.crop(box).save(f, "PNG", optimize=True)
        out[name] = f.getvalue()
    return out


def read(path):
    """What a theme's .zip has: {name, description, author, music, mark, pack (its own files, zipped again), pictures}."""
    files = known(path)
    check(files)
    smdh = files["info.smdh"]
    if smdh[:4] != b"SMDH" or len(smdh) < 0x36C0:
        raise ValueError("info.smdh is not valid.")
    word = lambda at, size: smdh[at:at + size].decode("utf-16-le", "ignore").split("\0")[0].strip()
    at = next((8 + n * 0x200 for n in (1, 5, 0, *range(16)) if word(8 + n * 0x200, 0x80)), 8 + 0x200)
    pictures = screens(files["preview.png"])
    pictures["icon.png"] = cia3ds.png(48, 48, cia3ds.icon_rgb(smdh[0x24C0:0x36C0]))
    pack = io.BytesIO()
    with zipfile.ZipFile(pack, "w") as z:           # always the same bytes for the same theme
        for name, shown in (("body_lz.bin", "body_LZ.bin"), ("bgm.bcstm", "bgm.bcstm")):
            if name in files:
                z.writestr(zipfile.ZipInfo(shown), files[name])
    mark = hashlib.sha256(pack.getvalue() + b"".join(pictures[n] for n in sorted(pictures))).hexdigest()[:12]
    return {"name": word(at, 0x80), "description": word(at + 0x80, 0x100), "author": word(at + 0x180, 0x80),
            "music": "bgm.bcstm" in files, "mark": "theme-" + mark, "pack": pack.getvalue(), "pictures": pictures}


def offered(items):
    """The themes that leave the panel: the ones shown, and the ones hidden after consoles could already have them."""
    return [t for t in items if t.get("permission") and (not t.get("off") or t.get("was"))]


def sweep(shop, items, older):
    """Deletes the files of themes that are no longer in the panel (uploads never saved: after a day)."""
    used = {m for t in items for k in ("file", "top", "bottom", "icon") for m in MARK.findall(str(t.get(k) or ""))}
    for sub in ("files", "img"):
        folder = os.path.join(shop, sub)
        for name in os.listdir(folder) if os.path.isdir(folder) else []:
            path, m = os.path.join(folder, name), re.fullmatch(MARK.pattern + (r"\.zip" if sub == "files" else ""), name)
            if not m or name[:18] in used or os.path.getmtime(path) > older:
                continue
            for n in os.listdir(path) if os.path.isdir(path) else []:
                os.remove(os.path.join(path, n))
            os.rmdir(path) if os.path.isdir(path) else os.remove(path)
