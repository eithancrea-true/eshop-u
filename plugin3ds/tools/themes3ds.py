"""eShop-U's side of the 3DS HOME menu's Theme Shop: its SpotPass pages.

The HOME menu asks for them in this order (addresses in its memory; plugin3ds/themes/ points them here):
  /p01/nsa/<app>/thmtop/<country>/<language>/top       front page: banner and the featured list's number
  /p01/nsa/<app>/thmlist/<country>/<language>/<number> the featured list: names, authors, icons
  /p01/filelist/<app>/thmdtls?...                      which themes have details
  /p01/nsa/<app>/thmdtls/<country>/<language>/<id>     one theme: description and pictures of both screens

Themes are in tools/themes/<folder>/: theme.json {id, name, author, description, music}, top.png (400x240),
bottom.png (320x240) and icon.png (48x48), and body_LZ.bin / bgm.bcstm if it has its own (add_theme.py brings them
from a .zip). Only our own themes, or ones whose author allows it: theme.json then says so ("permission").

SpotPass files are encrypted. No key is needed here: tools/themes/spotpass.bin comes from the owner's own console
(eShop-U Temas, button A), whose system encrypted a run of zeros with one fixed IV; XOR with it packs a file.
The signatures stay empty (Luma3DS does not check them).

File layouts from BadgeCade's Theme Shop tools (GPL-2.0-or-later, github.com/Home-Arcade/badgecade-themeshop) and
the file list from Pretendo's BOSS server.
"""
import hashlib
import io
import json
import os
import re
import struct

import locale3ds as loc
import texts3ds

HERE = os.path.dirname(os.path.abspath(__file__))
FOLDER = os.path.join(HERE, 'themes')
STREAM = os.path.join(FOLDER, 'spotpass.bin')
PROGRAMS = {'USA': 0x000400100002CD00, 'EUR': 0x000400100002CE00, 'JPN': 0x000400100002CC00}
TITLE = 'eShop-U: Tienda de Temas'
TOP, LIST, DETAILS = 0x10001, 0x10002, 0x10004        # kinds of page
TOP_DATA, LIST_NAME, LIST_DATA = 2000000000, 5179, 5190   # the numbers the consoles know
LIST_MOST = 40           # themes in one list (spotpass.bin packs files of up to 256 KB); more themes, more lists
PACKED = 662             # bytes pack() adds to a page
made = {}                # pages already drawn, until a theme changes


def utf16(text, size):
    data = text.encode('utf-16-le')[:size - 2]
    return data.ljust(size, b'\0')


def pad(data):
    return data.ljust((len(data) + 15) & ~15, b'\0')


def wrap(text, width):
    """Lines broken at whole words (the shop cuts long ones anywhere)."""
    import textwrap
    return '\n'.join('\n'.join(textwrap.wrap(line, width)) for line in text.split('\n'))


def jpeg(image, size):
    from PIL import Image
    out = io.BytesIO()
    image.convert('RGB').resize(size, Image.LANCZOS).save(out, 'JPEG', quality=90, subsampling=0)
    return out.getvalue()


def rgb565_tiled(image):
    """A 48x48 icon as the 3DS stores it: 8x8 tiles, Morton order."""
    px = image.convert('RGB').resize((48, 48)).load()
    out = bytearray()
    for ty in range(0, 48, 8):
        for tx in range(0, 48, 8):
            for i in range(64):
                x = (i & 1) | (i >> 1 & 2) | (i >> 2 & 4)
                y = (i >> 1 & 1) | (i >> 2 & 2) | (i >> 3 & 4)
                r, g, b = px[tx + x, ty + y]
                out += struct.pack('<H', (r >> 3) << 11 | (g >> 2) << 5 | b >> 3)
    return bytes(out)


def themes(every=False, retired=False):
    """The themes offered, newest first. every: also those without their author's permission; retired: also those with
    "retired" in their theme.json, which nobody new can get but stay in the pack for the consoles that have them."""
    found = []
    for name in sorted(os.listdir(FOLDER)) if os.path.isdir(FOLDER) else []:
        path = os.path.join(FOLDER, name)
        try:
            with open(os.path.join(path, 'theme.json'), encoding='utf-8') as f:
                found.append(dict(json.load(f), path=path))
        except (OSError, ValueError):
            continue
    return sorted((t for t in found if (every or t['author'] == 'eShop-U' or t.get('permission')) and
                   (every or retired or not t.get('retired'))), key=lambda t: -int(t['id']))


def write_info(folder, info):
    with open(os.path.join(folder, 'theme.json'), 'w', encoding='utf-8') as f:
        json.dump(info, f, ensure_ascii=False, indent=1)


def lists():
    """[(list's name, its data number, its themes)]"""
    items = themes()
    return [(LIST_NAME + n, LIST_DATA + n, items[at:at + LIST_MOST]) for n, at in enumerate(range(0, len(items), LIST_MOST))]


def picture(theme, name):
    from PIL import Image
    return Image.open(os.path.join(theme['path'], name))


def banner(items, size):
    """Our own drawing for the front page: the themes' screens on eShop-U's orange."""
    from PIL import Image, ImageDraw
    w, h = 816, 352
    image = Image.new('RGB', (w, h), '#f58220')
    draw = ImageDraw.Draw(image)
    draw.ellipse((-160, 150, 976, 700), fill='#ffa04d')
    for n, theme in enumerate(items[:2]):
        shot = picture(theme, 'top.png').convert('RGB').resize((340, 204), Image.LANCZOS)
        x, y = 54 + n * 368, 74
        draw.rounded_rectangle((x - 8, y - 8, x + 348, y + 212), 14, fill='white')
        image.paste(shot, (x, y))
    return jpeg(image, size)


def top_page():
    items = themes()
    first, button = pad(banner(items, (408, 176))), banner(items, (64, 48))
    big = banner(items, (408, 176))
    rows = lists()[:15]
    head = bytearray(len(pad(bytes(0xE8 + 16 * len(rows)))))
    head[0:4] = bytes([1, len(rows), 1, 0])
    struct.pack_into('<I', head, 8, 1)
    struct.pack_into('<II', head, 0x10, len(big), len(head))
    head[0x28:0xE8] = utf16(loc.t(TITLE), 0xC0)
    for n, (name, number, _) in enumerate(rows):
        struct.pack_into('<IIII', head, 0xE8 + 16 * n, name, number, len(button), len(head) + len(first))
    return pad(bytes(head) + first + button)


def list_page(items):
    record = 0x1368
    big = banner(items, (408, 176))
    head = bytearray(0x18 + len(items) * record)
    head[0], head[1] = 1, len(items)
    start = len(pad(bytes(head)))
    struct.pack_into('<II', head, 0x10, len(big), start)
    for n, theme in enumerate(items):
        at = 0x18 + n * record
        struct.pack_into('<III', head, at, theme['id'], theme['id'], theme['id'] % 1000000)
        head[at + 0x28:at + 0xE8] = utf16(wrap(loc.t(theme['name']), 24), 0xC0)
        head[at + 0xE8:at + 0x128] = utf16(theme['author'], 0x40)
        head[at + 0x168:at + record] = rgb565_tiled(picture(theme, 'icon.png'))
    return pad(pad(bytes(head)) + big)


def details_page(theme):
    top, bottom = jpeg(picture(theme, 'top.png'), (240, 144)), jpeg(picture(theme, 'bottom.png'), (192, 144))
    head = bytearray(0xA30)
    head[0:4] = bytes([1, 1, 1, 1])
    head[0x10:0x110] = utf16(wrap(loc.t(theme.get('description', '')), 28), 0x100)
    head[0x110:0x190] = utf16(theme['author'], 0x80)
    head[0x910:0xA10] = utf16(theme.get('music') or '-', 0x100)
    struct.pack_into('<IIII', head, 0xA14, len(top), 0xA30, len(bottom), 0xA30 + len(pad(top)))
    return pad(bytes(head) + pad(top) + bottom)


def crypt(data, stream):
    if len(data) > len(stream):
        raise ValueError('page too large for spotpass.bin')
    return (int.from_bytes(data, 'big') ^ int.from_bytes(stream[:len(data)], 'big')).to_bytes(len(data), 'big')


def pack(content, kind, data_id, version, region='USA'):
    """A SpotPass ("boss") file with one page."""
    with open(STREAM, 'rb') as f:
        iv, stream = f.read(12), f.read()
    info = struct.pack('>Q4sIIII', PROGRAMS[region], bytes(4), kind, len(content), data_id, version)
    body = b'\x80' + bytes(15) + struct.pack('>H', 1)
    body += hashlib.sha256(body + bytes(2)).digest() + bytes(0x100)
    body += info + hashlib.sha256(info + bytes(2) + content).digest() + bytes(0x100) + content
    head = b'boss' + struct.pack('>IIQ', 0x10001, 0x28 + len(body), version) + bytes.fromhex('0001000000020002') + iv
    return head + crypt(body, stream)


def region(path, agent):
    """The console's region: a page for another one is not opened ("could not obtain the data"). The HOME menu's name
    ends in it (11.17.0-50E); else the country in the address."""
    named = re.search(r'/\d+\.\d+\.\d+-\d+([UEJ])/', agent or '')
    place = re.search(r'/thm\w+/([A-Z]{2})/', path)
    return {'U': 'USA', 'E': 'EUR', 'J': 'JPN'}[named.group(1)] if named else loc.region(place and place.group(1))


def page(kind, name, shop='USA'):
    """A page of the shop, packed, or None. Drawn once for each version of the themes."""
    at = changed()
    if made.get('at') != at:
        made.clear()
        made['at'] = at
    key = shop, loc.lang(), kind, name
    if key not in made:
        theme = next((t for t in themes() if kind == 'thmdtls' and name.isdigit() and t['id'] == int(name)), None)
        row = next((r for r in lists() if kind == 'thmlist' and name == str(r[0])), None)
        if kind == 'thmtop' and name == 'top':
            made[key] = pack(top_page(), TOP, TOP_DATA, at, shop)
        elif row:
            made[key] = pack(list_page(row[2]), LIST, row[1], at, shop)
        elif theme:
            made[key] = pack(details_page(theme), DETAILS, theme['id'], at, shop)
        else:
            return None
    return made[key]


def changed():
    """When the themes last changed: the pages' version (a console keeps its copy while it stays the same)."""
    times = [os.path.getmtime(__file__), os.path.getmtime(texts3ds.__file__)]
    for theme in themes(retired=True):
        times += [os.path.getmtime(os.path.join(theme['path'], n)) for n in os.listdir(theme['path'])]
    return int(max(times))


def answer(path, agent=None):
    """(status, body, content type) for one of the shop's addresses, or None if it is not one."""
    m = re.fullmatch(r'/p01/filelist/[\w]+/(\w+)', path)
    if m:
        rows = [[f"{t['id']:08d}", '', f"{t['id']:08d}", f"{t['id']:08d}", '1', len(page('thmdtls', f"{t['id']:08d}")) - PACKED, changed()]
                for t in themes()] if m.group(1) == 'thmdtls' else []
        body = ''.join('\t'.join(map(str, r)) + '\r\n' for r in rows) or '\r\n'
        body = f'{54 + len(body):>10}\r\n' + body
        return 200, (hashlib.sha1(body.encode()).hexdigest() + '\r\n' + body).encode(), 'text/plain'
    m = re.fullmatch(r'/p01/nsa/[\w]+/(thm\w+)/(?:\w+/){0,2}(\w+)', path)
    if not m:
        return None
    kind, name = m.groups()
    spoken = re.search(r'/thm\w+/\w+/([a-z]{2})/', path)
    loc.speak(spoken and spoken.group(1))
    if not os.path.isfile(STREAM) or not themes():
        return 404, b'', 'text/plain'
    data = page(kind, name, region(path, agent))
    if not data:
        return 404, b'', 'text/plain'
    return 200, data, 'application/octet-stream'
