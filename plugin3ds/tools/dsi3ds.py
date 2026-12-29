"""DS and DSi homebrew as programs of the 3DS HOME Menu: wraps a .nds/.dsi in a .cia, on this server.

A 3DS installs DSi programs (title ids 00048004 xxxxxxxx, the last half is the 4 letter code) in its internal memory.
The program itself is not changed. A .nds made for both consoles only needs the header a .dsi has: its own code, the
"DSi only" mark, title id and checksums (what ndstool writes when the author builds the .dsi). The certificates, ticket
and title information are the ones homebrew .cia files have, unsigned: they need custom firmware (Luma3DS).
"""
import hashlib, os, struct, threading, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
HIGH = 0x00048004                       # DSiWare on a 3DS
BASE = os.path.join(HERE, '..', 'app', 'cia', 'base.bin')


def pad(data):
    return data + b'\0' * (-len(data) % 64)


def crc16(data):
    crc = 0xFFFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = crc >> 1 ^ (0xA001 if crc & 1 else 0)
    return crc


def title_id(code):
    return HIGH << 32 | struct.unpack('>I', code.encode('ascii'))[0]


def dsiware(rom, code, name=None):
    """The program with a DSiWare header. ValueError when it was not made for the DSi too."""
    if len(rom) < 0x4000 or rom[0x12] not in (2, 3):
        raise ValueError('it has no DSi part')
    if len(code) != 4 or not (code.isascii() and code.isalnum() and code.isupper()):
        raise ValueError('the code is 4 capital letters or digits')
    if crc16(rom[:0x15E]) != struct.unpack_from('<H', rom, 0x15E)[0]:
        raise ValueError('damaged header')
    if rom[0x12] == 3 and rom[0x0C:0x10] == code.encode('ascii'):
        return bytes(rom)                                   # the author's own .dsi: as it is
    rom = bytearray(rom)
    if name:
        rom[0:12] = name.encode('ascii')[:12].ljust(12, b'\0')
    rom[0x0C:0x10] = code.encode('ascii')
    rom[0x10:0x13] = b'00\x03'                            # maker, and "DSi only"
    struct.pack_into('<II', rom, 0x230, title_id(code) & 0xFFFFFFFF, 0x00030004)
    struct.pack_into('<H', rom, 0x15E, crc16(rom[:0x15E]))
    rom[0xFEC:0x1000] = hashlib.sha1(rom[:0xE00]).digest()
    return bytes(rom)


def certificates():
    """The console's public certificate chain, as in every .cia (kept in the config app's base.bin)."""
    with open(BASE, 'rb') as f:
        data = f.read()
    first = struct.unpack_from('<I', data)[0]
    size = struct.unpack_from('<I', data, 4 + first)[0]
    return data[8 + first:8 + first + size]


def signed(issuer, body):
    """Signature type (RSA-2048, SHA-256), an empty signature, and who would have signed it."""
    return bytes.fromhex('00010004') + bytes(0xFF) + b'\1' + bytes(0x3C) + issuer.encode().ljust(64, b'\0') + body


def cia_size(size):
    """How long the .cia of a program of that size is."""
    return 0x3900 + -(-size // 64) * 64


def cia(rom, version=0):
    """The .cia of a DSiWare program."""
    code = rom[0x0C:0x10].decode('ascii')
    tid = struct.pack('>Q', title_id(code))
    public, private = struct.unpack_from('<II', rom, 0x238)
    ticket = bytearray(0x350 - 0x180)                      # after the issuer
    ticket[0x3C] = 1                                       # format version
    ticket[0x50:0x58] = hashlib.sha256(tid).digest()[:8]   # ticket number: the same one every time
    ticket[0x5C:0x64] = tid
    ticket[0x66:0x68] = struct.pack('>H', version)
    for at, value in ((0x125, 1), (0x127, 0x14), (0x12B, 0xAC), (0x12F, 0x14), (0x131, 1), (0x133, 0x14), (0x13B, 0x28), (0x13F, 1),
                      (0x143, 0x84), (0x147, 0x84), (0x149, 3), (0x150, 1)):      # which contents it opens
        ticket[at] = value
    chunk = struct.pack('>IHHQ', 0, 0, 0, len(rom)) + hashlib.sha256(rom).digest()
    info = struct.pack('>HH', 0, 1) + hashlib.sha256(chunk).digest() + bytes(0x24 * 63)
    tmd = bytearray(0xC4 - 0x40)
    tmd[0] = 1                                             # version
    tmd[0x0C:0x14] = tid
    tmd[0x14:0x18] = struct.pack('>I', 0x40)
    tmd[0x1A:0x22] = struct.pack('<II', public, private)
    tmd[0x5C:0x62] = struct.pack('>HHH', version, 1, 0)
    tmd[0x64:0x84] = hashlib.sha256(info).digest()
    certs = certificates()
    ticket = signed('Root-CA00000003-XS0000000c', bytes(ticket))
    tmd = signed('Root-CA00000003-CP0000000b', bytes(tmd)) + info + chunk
    head = struct.pack('<IHHIIIIQ', 0x2020, 0, 0, len(certs), len(ticket), len(tmd), 0, len(rom)) + b'\x80' + bytes(0x1FFF)
    return b''.join(map(pad, (head, certs, ticket, tmd, rom)))


LIMIT = 32 << 20                        # the largest program taken: the console's memory for these is small
_done, _lock = {}, threading.Lock()     # address -> its .cia (they are small, and few)


def download(url, code):
    """The .cia of the program at that address, read from its author's site the first time."""
    with _lock:
        if (url, code) not in _done:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'eShop-U'}), timeout=30) as r:
                rom = r.read(LIMIT + 1)
                size = r.headers.get('Content-Length')
            if len(rom) > LIMIT or size and int(size) != len(rom):
                raise ValueError('wrong size')
            _done[url, code] = cia(dsiware(rom, code))
        return _done[url, code]
