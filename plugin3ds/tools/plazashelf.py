"""Theme Plaza's catalogue in the HOME menu's own Theme Shop.

  python plazashelf.py <data folder> [how many]     adds the most downloaded themes until there are that many (1000)
  python plazashelf.py <data folder> ready          reads the ones nobody has opened yet, so that no visit has to wait for it
                                                    and the packs do not change while people are in the shop (server stopped)

The shop knows ten packs (numbers 0 to 9) of 1023 themes; 9 is eShop-U's, so 9207 of Theme Plaza's fit, the most downloaded
first. A theme keeps its number for good: the consoles that have it know it by that number, also if it leaves Theme Plaza.
Kept in <data folder>/plaza: names and icons for the lists (catalog.json, icons.bin), and, once somebody opens a theme's
page, its two small pictures and what the pack has to say about its files (live.json). The themes themselves are not kept:
each one comes from Theme Plaza when a console downloads it (themesoap3ds.bring).
Others get a number when they are needed: the newest two, each day, for the front page (news), and any other theme when
somebody types its download code (add).
"""
import io
import json
import os
import re
import sys
import threading
import time
import zipfile

import plaza3ds
import themepack3ds as pack3ds

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(1, os.path.join(HERE, '..', '..', 'server'))
PACKS, IN_PACK, ICON = (8, 7, 6, 5, 4, 3, 2, 1, 0), 1023, 48 * 48 * 2
BODY_FILE_MAX = 0x150000        # packed, as the HOME menu keeps the theme in use
FIRST = 1798502400               # when the first ones came: 2026-12-29
FRONT, NEW_EVERY = 2, 86400      # newest themes on the front page, and how often they change
CODES_AN_HOUR, CODES_EACH = 60, 10      # themes that codes may add in an hour: all together, and one address
PAGE_MOST = 0xB500              # bytes of a page's two pictures: every page then has the same size, told before it is made
DATA = os.environ.get('ESHOPU_DATA')
FOLDER = os.path.join(os.path.dirname(os.path.abspath(DATA)), 'plaza') if DATA else ''

_lock, _busy, _adding, _codes = threading.Lock(), {}, threading.RLock(), []
_state = {'stamp': None, 'themes': [], 'live': {}, 'turn': 0, 'front': []}


def number(place):
    """The number here of the theme in that place of the catalogue (from 0)."""
    return PACKS[place // IN_PACK] * 1000000 + place % IN_PACK + 1


def place(ident):
    return PACKS.index(ident // 1000000) * IN_PACK + ident % 1000000 - 1


def read(name, other):
    try:
        with open(os.path.join(FOLDER, name), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return other


def write(name, data):
    path = os.path.join(FOLDER, name)
    with open(path + '.tmp', 'wb') as f:
        f.write(data if isinstance(data, bytes) else json.dumps(data, ensure_ascii=False).encode())
    os.replace(path + '.tmp', path)


def load():
    """The catalogue, read again when its file changes."""
    path = os.path.join(FOLDER, 'catalog.json')
    stamp = os.stat(path).st_mtime_ns if FOLDER and os.path.isfile(path) else 0
    with _lock:
        if _state['stamp'] != stamp:
            live = read('live.json', {}) if stamp else {}
            _state.update(stamp=stamp, live=live, turn=_state['turn'] + 1, themes=[{
                'id': number(n), 'name': t['name'], 'author': t['author'], 'music': t['music'], 'permission': 'Theme Plaza', 'plaza': t['id'],
                'description': t['about'] + '\nthemeplaza.art/item/%d' % t['id'], 'from': 'Theme Plaza', 'since': t.get('since') or FIRST, **({'new': True} if t.get('since') else {}),
                **({'retired': True} if live.get(str(number(n))) == 'gone' else {})}
                for n, t in enumerate(read('catalog.json', []) if stamp else [])])
        return _state


def themes():
    return load()['themes']


def stamp():
    return load()['stamp']


def turn():
    """Changes when a pack has to be made again."""
    return load()['turn']


def icon(theme):
    """As the 3DS stores it (themes3ds.rgb565_tiled)."""
    with open(os.path.join(FOLDER, 'icons.bin'), 'rb') as f:
        f.seek(place(theme['id']) * ICON)
        return f.read(ICON).ljust(ICON, b'\0')


def content(theme, tid):
    """What a pack says about the theme's content, or None while nobody has opened its page."""
    facts = load()['live'].get(str(theme['id']))
    return pack3ds.Later(theme, facts[f'{tid:016X}']) if isinstance(facts, dict) else None


def screens(z, read_):
    """The two screens as Theme Plaza shows them; else, from the picture with both."""
    from PIL import Image
    names, out = {n.rsplit('/', 1)[-1].lower(): n for n in z.namelist()}, {}
    for name, there, size in (('top.png', 'pt_top.png', (400, 240)), ('bottom.png', 'pt_bottom.png', (320, 240))):
        if there not in names or z.getinfo(names[there]).file_size > 4 << 20:
            return {k: v for k, v in read_['pictures'].items() if k != 'icon.png'}
        with Image.open(io.BytesIO(z.read(names[there]))) as im:
            if im.size != size:
                return {k: v for k, v in read_['pictures'].items() if k != 'icon.png'}
            f = io.BytesIO()
            im.convert('RGB').save(f, 'PNG')
            out[name] = f.getvalue()
    return out


def small(pictures):
    """(top, bottom) as the shop's page wants them, never more than PAGE_MOST together."""
    from PIL import Image
    for quality in range(90, 0, -10):
        out = []
        for name, size in (('top.png', (240, 144)), ('bottom.png', (192, 144))):
            f = io.BytesIO()
            Image.open(io.BytesIO(pictures[name])).convert('RGB').resize(size, Image.LANCZOS).save(f, 'JPEG', quality=quality, subsampling=0)
            out.append(f.getvalue())
        if sum(map(len, out)) + 16 <= PAGE_MOST:
            return out
    raise ValueError('its pictures are too large')


def facts(theme, parts, product):
    """{pack's title id: {id, sha, size}} of the theme's content in each region's pack."""
    out, group, index = {}, theme['id'] // 1000000, theme['id'] % 1000000
    for base, letter, _ in pack3ds.PACKS.values():
        made = pack3ds.ncch(base + group, parts, product % (group, letter))
        out[f'{base + group:016X}'] = {'id': f'{pack3ds.content_id(index, made):08X}', 'sha': pack3ds.sha(made).hex(), 'size': len(made)}
    return out


def pictures(theme):
    try:
        with open(os.path.join(FOLDER, 'pages', str(theme['id'])), 'rb') as f:
            data = f.read()
        size = int.from_bytes(data[:4], 'little')
        return data[4:4 + size], data[4 + size:]
    except OSError:
        return None


def prepare(theme, product, log=print, again=False):
    """Reads a theme at Theme Plaza the first time somebody opens its page: its two pictures, and True if the pack changed.
    plaza3ds.Off when it is not there, or is not a theme the HOME menu can open."""
    import theme3ds
    key = str(theme['id'])
    with _lock:
        busy = _busy.setdefault(key, threading.Lock())
    with busy:
        known = load()['live'].get(key)
        shown = pictures(theme)
        if known == 'gone':
            raise plaza3ds.Off(404)
        if known and shown and not again:
            return shown, False
        try:
            data = plaza3ds.whole(theme['plaza'])
            seen = theme3ds.read(io.BytesIO(data))
            parts = plaza3ds.split(data)
            if len(parts['body_LZ.bin']) > BODY_FILE_MAX:
                raise ValueError('it is too large')
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                shown = small(screens(z, seen))
            now = facts(theme, parts, product)
        except (ValueError, KeyError, OSError, zipfile.BadZipFile) as e:
            log(f"  Theme Plaza {theme['plaza']}: not a theme for the HOME menu ({e})")
            now = 'gone'
        except plaza3ds.Off as e:
            if e.args[0] != 404:
                raise
            now = 'gone'                         # taken down, or not for everyone
        with _lock:
            live = dict(_state['live'])
            if now != 'gone' or not isinstance(known, dict):      # one that consoles already have stays in the pack
                live[key] = now
            os.makedirs(os.path.join(FOLDER, 'pages'), exist_ok=True)
            write('live.json', live)
            _state.update(live=live, turn=_state['turn'] + 1)
            if now == 'gone':
                theme['retired'] = True
        if now == 'gone':
            raise plaza3ds.Off(404)
        write(os.path.join('pages', key), len(shown[0]).to_bytes(4, 'little') + shown[0] + shown[1])
        plaza3ds.keep(theme['plaza'], parts)       # the download comes next
        log(f"  Theme Plaza {theme['plaza']}: ready as {key}")
        return shown, True


def as_row(item):
    has = item.get('metadata') if isinstance(item.get('metadata'), dict) else {}
    return {'id': item['id'], 'name': plaza3ds.line(item.get('title'), 40) or 'Theme %d' % item['id'],
            'author': plaza3ds.line(item.get('author'), 30), 'about': plaza3ds.line(item.get('description'), 70),
            'music': plaza3ds.line(has.get('bgm_info'), 60)}


def drawn(ident):
    """Its icon as the 3DS stores it, or None."""
    import themes3ds
    from PIL import Image
    try:
        return themes3ds.rgb565_tiled(Image.open(io.BytesIO(plaza3ds.preview(ident, 'icon'))))
    except (plaza3ds.Off, OSError):
        return None


def append(rows, new, icons):
    path = os.path.join(FOLDER, 'icons.bin')
    with open(path, 'r+b' if os.path.isfile(path) else 'w+b') as f:
        f.seek(len(rows) * ICON)
        f.write(b''.join(icons))
    write('catalog.json', rows + new)


def add(ident, new=True):
    """The theme with that number at Theme Plaza as one of this shop's: with a number of its own from now on.
    new: one of Theme Plaza's newest, for New Themes (not one that somebody asked for with its code)."""
    with _adding:
        known = next((t for t in themes() if t['plaza'] == ident), None)
        if known:
            return known
        rows = read('catalog.json', [])
        if not FOLDER or not rows or len(rows) >= len(PACKS) * IN_PACK:
            raise plaza3ds.Off(503)
        row, image = as_row(plaza3ds.one(ident)), drawn(ident)
        if not image:
            raise plaza3ds.Off(404)
        append(rows, [dict(row, since=int(time.time())) if new else row], [image])
        return next(t for t in themes() if t['plaza'] == ident)


def add_by_code(ident, address):
    """The same for a download code. Numbers are few: nobody can use them all up."""
    now = time.time()
    with _adding:
        _codes[:] = [c for c in _codes if now - c[0] < 3600]
        if not any(t['plaza'] == ident for t in themes()):
            if len(_codes) >= CODES_AN_HOUR or sum(a == address for _, a in _codes) >= CODES_EACH:
                raise plaza3ds.Off(503)
            _codes.append((now, address))
        return add(ident, new=False)


def front():
    """[(theme, its top screen's file)]: the newest ones, for the front page."""
    known = {t['id']: t for t in themes() if not t.get('retired')}
    found = [(known[n], os.path.join(FOLDER, 'front', '%d.png' % n)) for n in _state['front'] or read('front.json', {}).get('ids', []) if n in known]
    return [f for f in found if os.path.isfile(f[1])]


def news(open_, log=print):
    """Brings the newest themes for the front page, once a day. open_(theme) reads one, as when somebody opens its page."""
    from PIL import Image
    if not themes() or not plaza3ds.key() or time.time() - read('front.json', {}).get('at', 0) < NEW_EVERY:
        return
    ids = []
    for item in plaza3ds.search({'sort': 'newest'}).get('items') or []:
        if len(ids) == FRONT:
            break
        try:
            if not plaza3ds.fine(item):
                continue
            image = Image.open(io.BytesIO(plaza3ds.preview(item['id'], 'top'))).convert('RGB')
            plaza3ds.split(plaza3ds.whole(item['id']))         # one that cannot be used takes no number
            theme = add(item['id'])
            open_(theme)
            os.makedirs(os.path.join(FOLDER, 'front'), exist_ok=True)
            image.resize((400, 240)).save(os.path.join(FOLDER, 'front', '%d.png' % theme['id']))
            ids.append(theme['id'])
        except (plaza3ds.Off, OSError, ValueError) as e:
            log(f"  Theme Plaza {item.get('id')}: not for the front page ({type(e).__name__})")
    if ids:
        write('front.json', {'at': int(time.time()), 'ids': ids})
        _state['front'] = ids
        for name in os.listdir(os.path.join(FOLDER, 'front')):
            if name.endswith('.png') and name not in ['%d.png' % n for n in ids]:
                os.remove(os.path.join(FOLDER, 'front', name))
        log(f'  Theme Plaza: on the front page {ids}')


def watch(open_, log):
    def run():
        while True:
            try:
                news(open_, log)
            except Exception as e:  # noqa: BLE001 - the front page keeps the ones it has
                log(f'  Theme Plaza, newest themes: {type(e).__name__}')
            time.sleep(1800)
    if FOLDER:
        threading.Thread(target=run, daemon=True).start()


def build(most):
    """Adds the most downloaded ones, after the ones already there."""
    from concurrent.futures import ThreadPoolExecutor
    os.makedirs(FOLDER, exist_ok=True)
    rows = read('catalog.json', [])
    have = {t['id'] for t in rows}
    found, page, pages = [], 0, 1
    while len(rows) + len(found) < most and page < pages:
        page += 1
        d = plaza3ds.ask('/items?category=themes&sort=most-downloaded&q=-tag:nsfw&page=%d' % page)
        pages = d['pages']
        for item in d['items']:
            if plaza3ds.fine(item) and item['id'] not in have and len(rows) + len(found) < most:
                have.add(item['id'])
                found.append(as_row(item))
        time.sleep(0.2)
    with ThreadPoolExecutor(4) as pool:
        icons = list(pool.map(lambda t: drawn(t['id']), found))
    good = [(t, i) for t, i in zip(found, icons) if i]
    append(rows, [t for t, _ in good], [i for _, i in good])
    print(f'{len(rows) + len(good)} themes ({len(good)} new, {len(found) - len(good)} without an icon) from {page} of {pages} pages')


def ready():
    """Reads every theme that is not ready: three at a time, and nothing of it is kept but what the pack says and the
    two small pictures."""
    from concurrent.futures import ThreadPoolExecutor
    import themesoap3ds
    left = [t for t in themes() if str(t['id']) not in _state['live']]
    count, bad, start = [0], [], time.time()

    def one(theme):
        for again in range(3):
            try:
                prepare(theme, themesoap3ds.PRODUCT, lambda *a: None)
                break
            except plaza3ds.Off as e:
                if e.args[0] == 404:
                    bad.append(theme['plaza'])
                    break
                time.sleep(20 * (again + 1))          # Theme Plaza is busy
        count[0] += 1
        if count[0] % 50 == 0:
            print(f'{count[0]} of {len(left)}, {time.time() - start:.0f} s', flush=True)
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(one, left))
    missing = sum(str(t['id']) not in _state['live'] for t in themes())
    print(f'{len(left)} read, {len(bad)} cannot be used {bad}, {missing} still missing')


if __name__ == '__main__':
    if sys.argv[2:] == ['ready'] and os.path.isfile(os.path.join(sys.argv[1], 'plaza', 'catalog.json')):
        FOLDER = os.path.join(os.path.abspath(sys.argv[1]), 'plaza')
        sys.modules['plazashelf'] = sys.modules['__main__']
        sys.exit(ready())
    if len(sys.argv) not in (2, 3) or not os.path.isdir(sys.argv[1]) or not re.fullmatch(r'\d+', (sys.argv + ['1000'])[2]):
        sys.exit(__doc__)
    FOLDER = os.path.join(os.path.abspath(sys.argv[1]), 'plaza')
    build(min(int((sys.argv + ['1000'])[2]), len(PACKS) * IN_PACK))
