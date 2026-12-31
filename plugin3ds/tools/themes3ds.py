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
import threading
import time

import locale3ds as loc
import plazashelf
import texts3ds

HERE = os.path.dirname(os.path.abspath(__file__))
FOLDER = os.path.join(HERE, 'themes')
STREAM = os.path.join(FOLDER, 'spotpass.bin')
# the ones uploaded in the admin panel (panelthemes3ds.py): with the consoles' data, so an update of the server keeps them
KEPT = os.path.dirname(os.path.abspath(os.environ['ESHOPU_DATA'])) if os.environ.get('ESHOPU_DATA') else FOLDER
PANEL = os.path.join(KEPT, 'themes') if KEPT != FOLDER else FOLDER
PANEL_STAMP = os.path.join(PANEL, 'panel.stamp')
PROGRAMS = {'USA': 0x000400100002CD00, 'EUR': 0x000400100002CE00, 'JPN': 0x000400100002CC00}
TITLE = 'eShop-U: Tienda de Temas'
TOP, LIST, DETAILS = 0x10001, 0x10002, 0x10004        # kinds of page
TOP_DATA, LIST_NAME, LIST_DATA = 2000000000, 5179, 5190   # the numbers the consoles know
LIST_LAST = 491          # the highest number (after its pack's) seen to work in the list: with 730 to 803 every HOME menu stopped
LIST_MOST, LIST_OURS = 40, 10      # themes in the list (spotpass.bin packs files of up to 256 KB), and how many are ours at most
PACKED = 662             # bytes pack() adds to a page
PLAZA_PAGE = 0xA30 + plazashelf.PAGE_MOST      # every page of a Theme Plaza theme
made = {}                # pages already drawn, until a theme changes
VISITS, VISIT_LAST = {}, 1800                  # address -> (its pages' version, when it last asked)
_visits = threading.Lock()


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
    for path in [os.path.join(folder, name) for folder in dict.fromkeys((FOLDER, PANEL)) if os.path.isdir(folder)
                 for name in sorted(os.listdir(folder)) if not name.endswith('.new')]:
        try:
            with open(os.path.join(path, 'theme.json'), encoding='utf-8') as f:
                found.append(dict(json.load(f), path=path))
        except (OSError, ValueError):
            continue
    return sorted((t for t in found if (every or t['author'] == 'eShop-U' or t.get('permission')) and
                   (every or retired or not t.get('retired'))), key=lambda t: (not t.get('front'), -int(t['id'])))


def shop(retired=False):
    """Every theme of the Theme Shop: the ones here and Theme Plaza's (plazashelf.py)."""
    return themes(retired=retired) + [t for t in plazashelf.themes() if retired or not t.get('retired')]


def icon(theme):
    return plazashelf.icon(theme) if theme.get('plaza') else rgb565_tiled(picture(theme, 'icon.png'))


def write_info(folder, info):
    with open(os.path.join(folder, 'theme.json'), 'w', encoding='utf-8') as f:
        json.dump(info, f, ensure_ascii=False, indent=1)


def lists():
    """[(list's name, its data number, its themes)]. The consoles only show one: the two of the front page, others of
    Theme Plaza's newest and of its catalogue each day, and ours at the end."""
    ours, plaza = themes(), [t for t in plazashelf.themes() if not t.get('retired')]
    if plaza:
        ours, many = ours[:LIST_OURS], LIST_MOST - min(len(ours), LIST_OURS)
        fresh = sorted((t for t in plaza if t.get('new') and t['id'] % 1000000 <= LIST_LAST), key=lambda t: (front(t), -t['plaza']))[:many // 2]
        rest = [t for t in plaza if t not in fresh and t['id'] % 1000000 <= LIST_LAST]
        many -= len(fresh)
        at = today() * many % max(len(rest), 1)
        ours = fresh + (rest[at:] + rest[:at])[:many] + ours
    return [(LIST_NAME, LIST_DATA, ours[:LIST_MOST])]


def front(theme):
    """Its place on the front page (0, 1), or 9 when it is not there: those go first in the lists too."""
    ids = [t['id'] for t, _ in plazashelf.front()]
    return ids.index(theme['id']) if theme['id'] in ids else 9


def today():
    return int(time.time()) // 86400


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
        shot = (Image.open(theme['shot']) if theme.get('shot') else picture(theme, 'top.png')).convert('RGB').resize((340, 204), Image.LANCZOS)
        x, y = 54 + n * 368, 74
        draw.rounded_rectangle((x - 8, y - 8, x + 348, y + 212), 14, fill='white')
        image.paste(shot, (x, y))
    return jpeg(image, size)


def top_page():
    # two of Theme Plaza's newest; without them, ours
    items = ([dict(t, shot=shot) for t, shot in plazashelf.front()] + themes())[:2]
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
    big = banner([t for t in items if not t.get('plaza')], (408, 176))
    head = bytearray(0x18 + len(items) * record)
    head[0], head[1] = 1, len(items)
    start = len(pad(bytes(head)))
    struct.pack_into('<II', head, 0x10, len(big), start)
    for n, theme in enumerate(items):
        at = 0x18 + n * record
        struct.pack_into('<III', head, at, theme['id'], theme['id'], theme['id'] % 1000000)
        head[at + 0x28:at + 0xE8] = utf16(wrap(loc.t(theme['name']), 24), 0xC0)
        head[at + 0xE8:at + 0x128] = utf16(theme['author'], 0x40)
        head[at + 0x168:at + record] = icon(theme)
    return pad(pad(bytes(head)) + big)


def own_pictures(theme):
    return jpeg(picture(theme, 'top.png'), (240, 144)), jpeg(picture(theme, 'bottom.png'), (192, 144))


def details_page(theme):
    if theme.get('plaza'):
        import themesoap3ds
        top, bottom = themesoap3ds.open_plaza(theme)
    else:
        top, bottom = own_pictures(theme)
    head = bytearray(0xA30)
    head[0:4] = bytes([1, 1, 1, 1])
    head[0x10:0x110] = utf16(wrap(loc.t(theme.get('description', '')), 28), 0x100)
    head[0x110:0x190] = utf16(theme['author'], 0x80)
    head[0x910:0xA10] = utf16(theme.get('music') or '-', 0x100)
    struct.pack_into('<IIII', head, 0xA14, len(top), 0xA30, len(bottom), 0xA30 + len(pad(top)))
    page = pad(bytes(head) + pad(top) + bottom)
    return page.ljust(PLAZA_PAGE, b'\0') if theme.get('plaza') else page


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


def page(kind, name):
    """(kind, data number, content) of a page of the shop, or None. Drawn once for each version of the themes."""
    at = changed(), plazashelf.stamp(), today(), tuple(t['id'] for t, _ in plazashelf.front())
    if made.get('at') != at:
        made.clear()
        made['at'] = at
    key = loc.lang(), kind, name
    if key in made:
        return made[key]
    if kind == 'thmdtls':
        theme = next((t for t in shop(retired=True) if name.isdigit() and t['id'] == int(name)), None)
        found = theme and (DETAILS, theme['id'], details_page(theme))
        if theme and theme.get('plaza'):       # (its pictures are kept already, and there can be thousands)
            return found
    elif kind == 'thmlist':
        found = next(((LIST, data, list_page(items)) for number, data, items in lists() if name == str(number)), None)
    else:
        found = (TOP, TOP_DATA, top_page()) if (kind, name) == ('thmtop', 'top') else None
    if found:
        made[key] = found
    return found


def visit(address, first=False):
    """The version of the pages for this visit: the time it began. A console refuses a page older than the one it has, and
    then says it could not obtain the data: also when the one it has is from another server with the same shop."""
    now = int(time.time())
    with _visits:
        for a in [a for a, v in VISITS.items() if now - v[1] > VISIT_LAST]:
            del VISITS[a]
        VISITS[address] = (now if first or address not in VISITS else VISITS[address][0]), now
        return VISITS[address][0]


def changed():
    """When the themes here last changed."""
    times = [os.path.getmtime(__file__), os.path.getmtime(texts3ds.__file__)]
    for theme in themes(retired=True):
        times += [os.path.getmtime(os.path.join(theme['path'], n)) for n in os.listdir(theme['path'])]
    if os.path.isfile(PANEL_STAMP):
        times.append(os.path.getmtime(PANEL_STAMP))      # also when one is removed
    return int(max(times))


def answer(path, agent=None, address=None, asked=None):
    """(status, body, content type) for one of the shop's addresses, or None if it is not one."""
    m = re.fullmatch(r'/p01/filelist/[\w]+/(\w+)', path)
    if m:
        at = visit(address)
        new = [t['id'] for t in lists()[0][2]]       # a3 = 1: New Themes. The HOME menu stopped with a thousand of them
        rows = [[f"{t['id']:08d}", '', f"{t['id']:08d}", f"{t['id']:08d}", '1' if t['id'] in new else '0',
                 PLAZA_PAGE if t.get('plaza') else len(page('thmdtls', f"{t['id']:08d}")[2]), at]
                # (a console that has one of the retired ones can look at it in its Theme Collection)
                for t in shop(retired=bool((asked or {}).get('a1'))) if not (t.get('plaza') and t.get('retired'))] if m.group(1) == 'thmdtls' else []
        # a1, a2, a3: only the files with that value. All Themes asks for one theme like this and opens the first row
        for n, column in (('a1', 2), ('a2', 3), ('a3', 4)):
            if (asked or {}).get(n):
                rows = [r for r in rows if r[column] == asked[n]]
        if (asked or {}).get('a3') == '1':
            rows.sort(key=lambda r: new.index(int(r[0])))
        body = ''.join('\t'.join(map(str, r)) + '\r\n' for r in rows) or '\r\n'
        body = f'{54 + len(body):>10}\r\n' + body
        return 200, (hashlib.sha1(body.encode()).hexdigest() + '\r\n' + body).encode(), 'text/plain'
    m = re.fullmatch(r'/p01/nsa/[\w]+/(thm\w+)/(?:\w+/){0,2}(\w+)', path)
    if not m:
        return None
    kind, name = m.groups()
    spoken = re.search(r'/thm\w+/\w+/([a-z]{2})/', path)
    loc.speak(spoken and spoken.group(1))
    if not os.path.isfile(STREAM) or not shop():
        return 404, b'', 'text/plain'
    try:
        found = page(kind, name)
    except plazashelf.plaza3ds.Off as e:
        return e.args[0], b'', 'text/plain'
    if not found:
        return 404, b'', 'text/plain'
    return 200, pack(found[2], *found[:2], visit(address, kind == 'thmtop'), region(path, agent)), 'application/octet-stream'
