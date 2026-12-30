# SPDX-License-Identifier: GPL-2.0-or-later
"""Theme packs for the 3DS Theme Shop: the add-on (DLC) title that holds our themes, and its ticket.

A pack (0004008C00008F0N in the Americas, 980N in Europe and Australia, 820N in Japan; N = theme id // 1000000) has content 0, the index with names and icons, and one
content per theme (index = theme id % 1000000) with body_LZ.bin and maybe bgm.bcstm. Nothing is encrypted and the
signatures are empty: Luma3DS allows both, as for any homebrew.

RomFS, NCCH, TMD and LZ11 code: Copyright (C) 2026 BadgeCade (neotechspurts), from
github.com/Home-Arcade/badgecade-themeshop (tools/theme_pack.py, make_theme.py), GPL-2.0-or-later. The rest is eShop-U's.
"""
import hashlib
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
MEDIA = 0x200
BLOCK_LOG2 = 12
REGIONS = ("JPN", "USA", "EUR", "AUS", "CHN", "KOR", "TWN")
LANGUAGES = ("ja", "en", "fr", "de", "it", "es", "zh", "ko", "nl", "pt", "ru", "tw")
# each region's HOME menu: its packs' base, the last letter of their product code and the lists of names it reads
PACKS = {
    "USA": (0x0004008C00008F00, "E", {"USA": ("en", "es", "fr", "pt")}),
    "EUR": (0x0004008C00009800, "P", {"EUR": ("en", "fr", "de", "it", "es", "nl", "pt", "ru"), "AUS": ("en",)}),
    "JPN": (0x0004008C00008200, "J", {"JPN": ("ja",)}),
}


def certs():
    """The public certificates every homebrew CIA carries (CA, XS, CP)."""
    import dsi3ds
    data = dsi3ds.certificates()
    ca, xs, cp = data[:0x400], data[0x400:0x700], data[0x700:0xA00]
    assert ca[0x284:0x28E] == b"CA00000003" and xs[0x184:0x18E] == b"XS0000000c" and cp[0x184:0x18E] == b"CP0000000b"
    return {"ca": ca, "xs": xs, "tmd": cp + ca}


def _align(value: int, to: int) -> int:
    return (value + to - 1) // to * to


# --- RomFS (level 3 file system + IVFC hash tree) ---

def _name_hash(parent: int, name: str) -> int:
    h = parent ^ 123456789
    for unit in struct.unpack(f"<{len(name.encode('utf-16-le')) // 2}H", name.encode("utf-16-le")):
        h = ((h >> 5) | (h << 27)) & 0xFFFFFFFF
        h ^= unit
    return h


def _buckets(count: int) -> int:
    if count < 3:
        return 3
    if count < 19:
        return count | 1
    while any(count % p == 0 for p in (2, 3, 5, 7, 11, 13, 17)):
        count += 1
    return count


def romfs_level3(files: dict[str, bytes]) -> bytes:
    """A RomFS file system holding `files` ({"icons/1.icn": data, ...})."""
    # directory tree
    dirs: dict[str, dict] = {"": {"name": "", "parent": "", "dirs": [], "files": []}}
    for path in sorted(files):
        parts = path.split("/")
        for depth in range(1, len(parts)):
            d = "/".join(parts[:depth])
            if d not in dirs:
                parent = "/".join(parts[:depth - 1])
                dirs[d] = {"name": parts[depth - 1], "parent": parent, "dirs": [], "files": []}
                dirs[parent]["dirs"].append(d)
        dirs["/".join(parts[:-1])]["files"].append(path)

    # lay out directory entries breadth-first, files in directory order
    order, queue = [], [""]
    while queue:
        d = queue.pop(0)
        order.append(d)
        queue.extend(dirs[d]["dirs"])
    dir_off, at = {}, 0
    for d in order:
        dir_off[d] = at
        at += 0x18 + _align(len(dirs[d]["name"].encode("utf-16-le")), 4)
    dir_meta_size = at
    file_order = [f for d in order for f in dirs[d]["files"]]
    file_off, data_off, at, data_at = {}, {}, 0, 0
    for f in file_order:
        file_off[f] = at
        at += 0x20 + _align(len(f.rsplit("/", 1)[-1].encode("utf-16-le")), 4)
        data_off[f] = data_at
        data_at = _align(data_at + len(files[f]), 0x10)
    file_meta_size = at

    dir_buckets, file_buckets = _buckets(len(order)), _buckets(len(file_order))
    dir_table = [0xFFFFFFFF] * dir_buckets
    file_table = [0xFFFFFFFF] * file_buckets
    dir_next: dict[str, int] = {}
    for d in order:
        b = _name_hash(dir_off[dirs[d]["parent"]], dirs[d]["name"]) % dir_buckets
        dir_next[d] = dir_table[b]
        dir_table[b] = dir_off[d]
    file_next: dict[str, int] = {}
    for f in file_order:
        parent = f.rsplit("/", 1)[0] if "/" in f else ""
        b = _name_hash(dir_off[parent], f.rsplit("/", 1)[-1]) % file_buckets
        file_next[f] = file_table[b]
        file_table[b] = file_off[f]

    dir_meta = bytearray()
    for d in order:
        info = dirs[d]
        siblings = dirs[info["parent"]]["dirs"] if d else []
        nxt = siblings[siblings.index(d) + 1] if d and siblings.index(d) + 1 < len(siblings) else None
        name = info["name"].encode("utf-16-le")
        dir_meta += struct.pack(
            "<6I", dir_off[info["parent"]], dir_off[nxt] if nxt is not None else 0xFFFFFFFF,
            dir_off[info["dirs"][0]] if info["dirs"] else 0xFFFFFFFF,
            file_off[info["files"][0]] if info["files"] else 0xFFFFFFFF,
            dir_next[d], len(name)) + name.ljust(_align(len(name), 4), b"\0")
    file_meta = bytearray()
    for f in file_order:
        parent = f.rsplit("/", 1)[0] if "/" in f else ""
        siblings = dirs[parent]["files"]
        nxt = siblings[siblings.index(f) + 1] if siblings.index(f) + 1 < len(siblings) else None
        name = f.rsplit("/", 1)[-1].encode("utf-16-le")
        file_meta += struct.pack(
            "<IIQQII", dir_off[parent], file_off[nxt] if nxt is not None else 0xFFFFFFFF,
            data_off[f], len(files[f]), file_next[f], len(name)) + name.ljust(_align(len(name), 4), b"\0")
    assert len(dir_meta) == dir_meta_size and len(file_meta) == file_meta_size

    header_size = 0x28
    dir_hash_off = header_size
    dir_meta_off = dir_hash_off + dir_buckets * 4
    file_hash_off = dir_meta_off + dir_meta_size
    file_meta_off = file_hash_off + file_buckets * 4
    data_start = _align(file_meta_off + file_meta_size, 0x10)
    header = struct.pack("<10I", header_size, dir_hash_off, dir_buckets * 4, dir_meta_off, dir_meta_size,
                         file_hash_off, file_buckets * 4, file_meta_off, file_meta_size, data_start)
    out = bytearray(header)
    out += struct.pack(f"<{dir_buckets}I", *dir_table) + dir_meta
    out += struct.pack(f"<{file_buckets}I", *file_table) + file_meta
    out += b"\0" * (data_start - len(out))
    for f in file_order:
        out += b"\0" * (data_start + data_off[f] - len(out))
        out += files[f]
    return bytes(out)


def _hash_level(data: bytes) -> bytes:
    block = 1 << BLOCK_LOG2
    return b"".join(hashlib.sha256(data[i:i + block].ljust(block, b"\0")).digest()
                    for i in range(0, max(len(data), 1), block))


def romfs(files: dict[str, bytes]) -> tuple[bytes, int]:
    """IVFC-wrapped RomFS image, and the size of its hashed header region."""
    block = 1 << BLOCK_LOG2
    level3 = romfs_level3(files)
    level2 = _hash_level(level3)
    level1 = _hash_level(level2)
    master = _hash_level(level1)
    l1_off = 0
    l2_off = _align(l1_off + len(level1), block)
    l3_off = _align(l2_off + len(level2), block)
    header = struct.pack(
        "<4sII" + "QQII" * 3 + "II", b"IVFC", 0x10000, len(master),
        l1_off, len(level1), BLOCK_LOG2, 0,
        l2_off, len(level2), BLOCK_LOG2, 0,
        l3_off, len(level3), BLOCK_LOG2, 0,
        0x5C, 0)
    head = header.ljust(0x60, b"\0") + master
    hashed_region = len(head)
    image = bytearray(head)
    image += b"\0" * (_align(len(image), block) - len(image))
    image += level3
    image += b"\0" * (_align(len(image), block) - len(image))
    image += level1
    image += b"\0" * (_align(len(image), block) - len(image))
    image += level2
    image += b"\0" * (_align(len(image), block) - len(image))
    return bytes(image), hashed_region


# --- NCCH (CFA: data only, RomFS, no encryption) ---

def ncch(title_id: int, files: dict[str, bytes], product_code: str = "CTR-N-BCTH") -> bytes:
    image, hashed = romfs(files)
    romfs_offset = 1  # media units, right after the header
    romfs_units = _align(len(image), MEDIA) // MEDIA
    hashed_units = _align(hashed, MEDIA) // MEDIA
    total_units = romfs_offset + romfs_units
    header = bytearray(0x200)
    header[0x100:0x104] = b"NCCH"
    struct.pack_into("<I", header, 0x104, total_units)
    struct.pack_into("<Q", header, 0x108, title_id)          # partition id
    header[0x110:0x112] = b"00"                                # maker code
    struct.pack_into("<H", header, 0x112, 2)                   # NCCH version
    struct.pack_into("<Q", header, 0x118, title_id)          # program id
    header[0x150:0x160] = product_code.encode("ascii").ljust(0x10, b"\0")
    flags = bytearray(8)
    flags[4] = 1     # content platform: CTR
    flags[5] = 0x01  # content type: data
    flags[6] = 0     # content unit size 0x200
    flags[7] = 0x04  # NoCrypto
    header[0x188:0x190] = flags
    struct.pack_into("<IIII", header, 0x1B0, romfs_offset, romfs_units, hashed_units, 0)
    header[0x1E0:0x200] = hashlib.sha256(image[:hashed_units * MEDIA]).digest()
    return bytes(header) + image.ljust(romfs_units * MEDIA, b"\0")


# --- TMD ---

class Later:
    """A content that is not here: only what the lists say about it. Its bytes are brought when a console asks for them."""

    def __init__(self, theme, facts):
        self.theme, self.id, self.sha, self.size = theme, int(facts["id"], 16), bytes.fromhex(facts["sha"]), int(facts["size"])

    def __len__(self):
        return self.size


def sha(data) -> bytes:
    return data.sha if isinstance(data, Later) else hashlib.sha256(data).digest()


def content_id(index: int, data) -> int:
    """A content's id follows its data: a theme that didn't change keeps its id
    in a new pack version, so a console updating the pack keeps the installed
    file (a new id for every content removed every downloaded theme, and the
    HOME Menu dropped the theme in use whenever the pack was republished). A
    changed content gets a new id (the console skips a content whose id it
    already has). Top bit set: never an old (version << 16 | index) id, nor a
    by-index file name."""
    if isinstance(data, Later):
        return data.id
    digest = hashlib.sha256(index.to_bytes(2, "big") + data).digest()
    return int.from_bytes(digest[:4], "big") | 0x80000000


def tmd(title_id: int, version: int, contents: list[tuple[int, bytes]], required: set[int] = frozenset(),
        flagged: set[int] = frozenset()) -> bytes:
    """contents: [(index, data)], not encrypted. Content 0 (the pack's control
    content) and the contents in ``required`` are required, so the console
    installs them with the pack; other themes are optional (DLC) contents."""
    # ``flagged``: marked encrypted (0x1) without being encrypted, for testing
    chunks = b"".join(struct.pack(">IHHQ", content_id(index, data), index, (0x4000 if index and index not in required else 0) | (1 if index in flagged else 0), len(data)) + sha(data)
                      for index, data in contents)
    info = struct.pack(">HH", 0, len(contents)) + hashlib.sha256(chunks).digest()
    info_records = info + b"\0" * (0x24 * 63)
    header = bytearray(0xC4)
    header[0x00:0x40] = b"Root-CA00000003-CP0000000b".ljust(0x40, b"\0")
    header[0x40] = 1                                  # TMD version
    struct.pack_into(">Q", header, 0x4C, title_id)
    struct.pack_into(">I", header, 0x54, 0x40)        # title type
    struct.pack_into(">H", header, 0x9C, version)
    struct.pack_into(">H", header, 0x9E, len(contents))
    struct.pack_into(">H", header, 0xA0, 0)           # boot content
    header[0xA4:0xC4] = hashlib.sha256(info_records).digest()
    signature = struct.pack(">I", 0x00010004) + b"\0" * 0x100 + b"\0" * 0x3C
    return signature + bytes(header) + info_records + chunks + certs()["tmd"]


# --- LZ11 ---

def lz11_compress(data: bytes) -> bytes:
    out = bytearray(b"\x11" + struct.pack("<I", len(data))[:3])
    if len(data) > 0xFFFFFF:
        raise ValueError("too big for LZ11")
    heads: dict[bytes, list[int]] = {}
    at = 0
    while at < len(data):
        flag_at = len(out)
        out.append(0)
        for bit in range(8):
            if at >= len(data):
                break
            best_len = best_disp = 0
            key = data[at:at + 3]
            if len(key) == 3:
                for start in reversed(heads.get(key, [])[-8:]):
                    disp = at - start
                    if disp > 0x1000:
                        break
                    length = 3
                    limit = min(0x10110, len(data) - at)
                    while length < limit and data[start + length] == data[at + length]:
                        length += 1
                    if length > best_len:
                        best_len, best_disp = length, disp
                        if length == limit:
                            break
            if best_len >= 3:
                out[flag_at] |= 0x80 >> bit
                d = best_disp - 1
                if best_len <= 0x10:
                    out += bytes((((best_len - 1) << 4) | (d >> 8), d & 0xFF))
                elif best_len <= 0x110:
                    n = best_len - 0x11
                    out += bytes((n >> 4, ((n & 0xF) << 4) | (d >> 8), d & 0xFF))
                else:
                    n = best_len - 0x111
                    out += bytes((0x10 | (n >> 12), (n >> 4) & 0xFF, ((n & 0xF) << 4) | (d >> 8), d & 0xFF))
                step = best_len
            else:
                out.append(data[at])
                step = 1
            for i in range(at, at + step):
                heads.setdefault(data[i:i + 3], []).append(i)
            at += step
    while len(out) % 4:
        out.append(0)
    return bytes(out)


def lz11_decompress(data: bytes) -> bytes:
    size = int.from_bytes(data[1:4], "little")
    out, at = bytearray(), 4
    while len(out) < size:
        flags = data[at]
        at += 1
        for bit in range(8):
            if len(out) >= size:
                break
            if flags & (0x80 >> bit):
                b0 = data[at]
                kind = b0 >> 4
                if kind == 0:
                    length = (((b0 & 0xF) << 4) | (data[at + 1] >> 4)) + 0x11
                    disp = ((data[at + 1] & 0xF) << 8) | data[at + 2]
                    at += 3
                elif kind == 1:
                    length = (((b0 & 0xF) << 12) | (data[at + 1] << 4) | (data[at + 2] >> 4)) + 0x111
                    disp = ((data[at + 2] & 0xF) << 8) | data[at + 3]
                    at += 4
                else:
                    length = kind + 1
                    disp = ((b0 & 0xF) << 8) | data[at + 1]
                    at += 2
                for _ in range(length):
                    out.append(out[-disp - 1])
            else:
                out.append(data[at])
                at += 1
    return bytes(out)


# --- eShop-U's part ---

def _ascii(text, size):
    data = text.encode("utf-8")[:size - 1]
    return data.decode("utf-8", "ignore").encode("utf-8").ljust(size, b"\0")


def index_files(themes, icon, shop="USA"):
    """Content 0: {index: theme} -> the list of names and the icons. Entry N of the list is content N."""
    total = max(themes) + 1
    lists = PACKS[shop][2]
    pairs = [(region, lang) for region, langs in lists.items() for lang in langs]
    meta = bytearray(0x34 + 4 * len(pairs))
    struct.pack_into("<IIIII", meta, 0, 1, total - 1, total, 0x300030, 0xDEADBEEF)
    for r, region in enumerate(REGIONS):
        struct.pack_into("<HH", meta, 0x14 + 4 * r, *((1, 0 if region == "JPN" else 1) if region in lists else (0xFFFF, 0xFFFF)))
    struct.pack_into("<I", meta, 0x30, len(pairs))
    for n, (region, lang) in enumerate(pairs):
        struct.pack_into("<HH", meta, 0x34 + 4 * n, REGIONS.index(region), LANGUAGES.index(lang))
    rows = struct.pack("<II", 1, total - 1) + _ascii("DummyTitle", 0x40) + _ascii("DummyDescription", 0x80) + bytes(8)
    files = {"MetaDataContentHeader.bin": bytes(meta)}
    for index in range(1, total):
        theme = themes.get(index)
        if not theme:
            rows += bytes(0xC0) + struct.pack("<II", index, 0)
            continue
        rows += _ascii(theme["name"], 0x40) + _ascii(theme.get("description", ""), 0x80) + struct.pack("<II", index, 1)
        files[f"icons/{index}.icn"] = icon(theme)
    for region, lang in pairs:
        files[f"ContentInfoArchive_{region}_{lang}.bin"] = rows
    return files


def ticket(title_id, ticket_id, indexes):
    """A ticket for any console (no console or account id in it) that owns the contents in indexes (0-1023)."""
    out = bytearray(0x350)
    struct.pack_into(">I", out, 0, 0x00010004)
    out[0x140:0x15A] = b"Root-CA00000003-XS0000000c"
    out[0x1BC] = 1                                       # ticket version
    struct.pack_into(">Q", out, 0x1D0, ticket_id)
    struct.pack_into(">Q", out, 0x1DC, title_id)
    out[0x221] = 1                                       # audit
    # the rights: one record of the content index block, a bit per content
    struct.pack_into(">HHIIHHIIIII", out, 0x2A4, 1, 0x14, 0xAC, 0x14, 1, 0x14, 0, 0x28, 1, 0x84, 0x84)
    struct.pack_into(">HH", out, 0x2C8, 3, 0)
    for index in indexes:
        out[0x2D0 + index // 8] |= 1 << (index % 8)
    return bytes(out)
