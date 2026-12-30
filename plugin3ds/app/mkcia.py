#!/usr/bin/env python3
"""eshopu-config.cia from the built app, without makerom or bannertool: python mkcia.py

Takes eshopu-config.elf, eshopu-config.smdh and romfs/ (make), cia/banner.bnr (HOME menu banner and jingle), and
cia/base.bin: what never changes in the .cia (access rights from eshopu-config.rsf, homebrew logo, certificates, ticket),
kept from a .cia that makerom made. `mkcia.py --base <file.cia>` makes it again after a change in the .rsf.
"""
import hashlib, os, re, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools'))
BASE = os.path.join(HERE, 'cia', 'base.bin')
NCCH_HEAD = 21 * 0x200            # header, extended header and access descriptor, logo
SERVICES = (b'am:net', b'am:u', b'am:app', b'csnd:SND')   # its sounds, and to install its own updates (Luma3DS does not check them; other systems may)
PAGE, MEDIA = 0x1000, 0x200


def align(n, to):
    return -(-n // to) * to


def pad(data, to):
    return data.ljust(align(len(data), to), b'\0')


def sha(data):
    return hashlib.sha256(data).digest()


def read(*path):
    with open(os.path.join(HERE, *path), 'rb') as f:
        return f.read()


def pieces(cia):
    """Where a .cia's parts are: certificates, ticket, tmd, content, meta."""
    head, _, _, certs, ticket, tmd, meta, content = struct.unpack_from('<IHHIIIIQ', cia)
    at, out = align(head, 64), {}
    for name, size in (('certs', certs), ('ticket', ticket), ('tmd', tmd), ('content', content), ('meta', meta)):
        out[name] = (at, size)
        at = align(at + size, 64)
    return out


def make_base(path):
    cia = read(os.path.abspath(path))
    where = pieces(cia)
    part = lambda name: cia[where[name][0]:where[name][0] + where[name][1]]
    os.makedirs(os.path.dirname(BASE), exist_ok=True)
    rows = [cia[:0x2020], part('certs'), part('ticket'), part('tmd'), part('content')[:NCCH_HEAD], part('meta')]
    with open(BASE, 'wb') as f:
        for row in rows:
            f.write(struct.pack('<I', len(row)) + row)


def load_base():
    data, at, rows = read(BASE), 0, []
    while at < len(data):
        n = struct.unpack_from('<I', data, at)[0]
        rows.append(bytearray(data[at + 4:at + 4 + n]))
        at += 4 + n
    return rows


def segments(elf):
    """[(address, bytes, size in memory)] of the program: code, constants, data."""
    assert elf[:4] == b'\x7fELF'
    at, size, count = struct.unpack_from('<I', elf, 28)[0], *struct.unpack_from('<HH', elf, 42)
    rows = []
    for n in range(count):
        kind, offset, address, _, there, memory, _, _ = struct.unpack_from('<8I', elf, at + n * size)
        if kind == 1 and memory:
            rows.append((address, elf[offset:offset + there], memory))
    assert len(rows) == 3 and rows[0][0] == 0x100000 and all(a % PAGE == 0 for a, _, _ in rows), [hex(r[0]) for r in rows]
    return rows


def exefs(files):
    head, body = bytearray(0x200), b''
    for n, (name, data) in enumerate(files):
        struct.pack_into('<8sII', head, n * 16, name, len(body), len(data))
        head[0x200 - 32 * (n + 1):0x200 - 32 * n] = sha(data)
        body += pad(data, MEDIA)
    return bytes(head) + body


def app_files():
    out = {}
    for folder, _, names in os.walk(os.path.join(HERE, 'romfs')):
        for name in names:
            path = os.path.join(folder, name)
            out[os.path.relpath(path, os.path.join(HERE, 'romfs')).replace(os.sep, '/')] = read(path)
    return out


def setting(name):
    return re.search(name + r' \?= ([\d.]+)', read('Makefile').decode()).group(1)


def ncch(head):
    import themepack3ds
    text, consts, data = segments(read('eshopu-config.elf'))
    code = b''
    for here, after in ((text, consts), (consts, data)):      # the pages of each part follow the last one's
        assert here[0] + align(here[2], PAGE) == after[0], 'the parts are not together'
        code += here[1].ljust(align(here[2], PAGE), b'\0')
    code += pad(data[1], PAGE)
    ext = head[0x200:0xA00]
    ext[0x0D] &= ~1                                           # the code is not compressed
    pages = lambda n: align(n, PAGE) // PAGE
    struct.pack_into('<III', ext, 0x10, text[0], pages(len(text[1])), len(text[1]))
    struct.pack_into('<III', ext, 0x20, consts[0], pages(len(consts[1])), len(consts[1]))
    struct.pack_into('<IIII', ext, 0x30, data[0], pages(len(data[1])), len(data[1]), data[2] - len(data[1]))
    for start in (0x250, 0x650):                              # what it asks for, and what it may ask for
        names = [bytes(ext[start + i * 8:start + i * 8 + 8]).rstrip(b'\0') for i in range(32)]
        names = [n for n in names if n] + [s for s in SERVICES if s not in names]
        assert len(names) <= 32
        ext[start:start + 256] = b''.join(n.ljust(8, b'\0') for n in names).ljust(256, b'\0')
    head[0x200:0xA00] = ext
    exe = exefs([(b'.code', code), (b'banner', read('cia', 'banner.bnr')), (b'icon', read('eshopu-config.smdh'))])
    rom, hashed = themepack3ds.romfs(app_files())
    rom = pad(rom, MEDIA)
    exe_at = NCCH_HEAD // MEDIA
    rom_at = align(exe_at + len(exe) // MEDIA, 8)
    struct.pack_into('<I', head, 0x104, rom_at + len(rom) // MEDIA)
    head[0x160:0x180] = sha(ext[:0x400])
    struct.pack_into('<III', head, 0x1A0, exe_at, len(exe) // MEDIA, 1)
    struct.pack_into('<III', head, 0x1B0, rom_at, len(rom) // MEDIA, align(hashed, MEDIA) // MEDIA)
    head[0x1C0:0x1E0] = sha(exe[:0x200])
    head[0x1E0:0x200] = sha(rom[:align(hashed, MEDIA)])
    return (bytes(head) + exe).ljust(rom_at * MEDIA, b'\0') + rom


def main():
    if sys.argv[1:2] == ['--base']:
        return make_base(sys.argv[2])
    head, certs, ticket, tmd, start, meta = load_base()
    content = ncch(start)
    struct.pack_into('>H', tmd, 0x1DC, int(setting('APP_BUILD')))
    chunk = 0x140 + 0xC4 + 0x24 * 64                           # the one content's record
    # Its own id for each build: the console refuses an update (C8E083FC, already exists) that repeats the installed one.
    tmd[chunk:chunk + 4] = sha(content)[:4]
    struct.pack_into('>Q', tmd, chunk + 8, len(content))
    tmd[chunk + 16:chunk + 48] = sha(content)
    struct.pack_into('>HH', tmd, 0x204, 0, 1)
    tmd[0x208:0x228] = sha(tmd[chunk:chunk + 48])
    tmd[0x1E4:0x204] = sha(tmd[0x204:0x204 + 0x24 * 64])
    icon = read('eshopu-config.smdh')
    meta[0x400:0x400 + len(icon)] = icon
    struct.pack_into('<Q', head, 24, len(content))
    out = pad(bytes(head), 64) + pad(bytes(certs), 64) + pad(bytes(ticket), 64) + pad(bytes(tmd), 64) + pad(content, 64) + bytes(meta)
    with open(os.path.join(HERE, 'eshopu-config.cia'), 'wb') as f:
        f.write(out)
    with open(os.path.join(HERE, 'eshopu-config.version'), 'w') as f:      # for the server (tools/selfapp3ds.py)
        f.write(setting('APP_VERSION'))
    print(f"eshopu-config.cia: {len(out)} bytes, version {setting('APP_VERSION')}, build {setting('APP_BUILD')}")


if __name__ == '__main__':
    main()
