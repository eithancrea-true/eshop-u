"""Theme Plaza (https://themeplaza.art) inside eShop-U Config: its lists, asked for through its API with this server's own key.

The key stays here: consoles never see it. Without a key all of this is off. It is looked for in ESHOPU_PLAZA_KEY (a file),
then themeplaza.txt next to the server's data, then keys/themeplaza.txt. Lists are kept for ten minutes, to ask little.
The console cannot open Theme Plaza's site by itself (it does not say which site it wants, and Theme Plaza needs that): its pictures
and files go through here. Pictures stay in memory for a while, files do not, and nothing is written to disk.
"""
import concurrent.futures
import hashlib
import io
import json
import os
import re
import struct
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import zlib

try:
    from PIL import Image
except ImportError:
    Image = None                            # pictures go as they are, larger

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = 'https://themeplaza.art'
AGENT = 'eShop-U-3DS-server/1'
SORTS = ('newest', 'most-downloaded', 'most-liked', 'oldest')
WEB_PER_MINUTE = 120                        # the website's questions, so that the consoles always have room
KEEP, MOST, PER_MINUTE = 600, 300, 300       # seconds an answer is kept, answers kept, questions to Theme Plaza
FILE_MAX = 12 << 20
FILES_AT_ONCE, FILES_PER_MINUTE = 4, 60      # the ones that go through this server
HIDDEN = {'nsfw'}

PICS = {'icon': (3000, 3600), 'top': (150, 1200), 'bottom': (60, 600)}      # how many stay in memory, and for how many seconds
PICS_PER_MINUTE, PICS_AT_ONCE = 1200, 12     # asked to Theme Plaza

_lock, _kept, _asked, _web = threading.Lock(), {}, [], []
_files, _sent = threading.BoundedSemaphore(FILES_AT_ONCE), []
SHOP_AT_ONCE, SHOP_KEEP, SHOP_MOST = 3, 300, 8    # the Theme Shop's downloads: the last few themes stay in memory for a moment
PARTS = {'body_lz.bin': ('body_LZ.bin', 4 << 20), 'bgm.bcstm': ('bgm.bcstm', 3371008)}
_shop, _parts = threading.BoundedSemaphore(SHOP_AT_ONCE), {}
_coming = set()
_pics, _pics_asked, _listed = {}, [], {}     # pictures, when they were asked for, themes that a list has shown
_pool = concurrent.futures.ThreadPoolExecutor(PICS_AT_ONCE)
_wait = [0.0]                               # Theme Plaza asked for a pause: until then


class Off(Exception):
    """.args: the status for the console."""


class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None


_open = urllib.request.build_opener(_Stay).open


def key():
    data = os.environ.get('ESHOPU_DATA')
    for path in (os.environ.get('ESHOPU_PLAZA_KEY'), data and os.path.join(os.path.dirname(os.path.abspath(data)), 'themeplaza.txt'),
                 os.path.join(HERE, '..', '..', 'keys', 'themeplaza.txt')):
        try:
            with open(path or '', encoding='utf-8-sig') as f:
                found = f.read().strip()
            if re.fullmatch(r'[\x21-\x7e]{16,200}', found):
                return found
        except (OSError, UnicodeDecodeError):
            pass
    return ''


def ask(path):
    """An answer of the API as an object, from memory if it is recent. Off(status) when there is none."""
    now = time.time()
    with _lock:
        if path in _kept and now - _kept[path][0] < KEEP:
            return _kept[path][1]
        _asked[:] = [t for t in _asked if now - t < 60]
        if now < _wait[0] or len(_asked) >= PER_MINUTE:
            raise Off(503)
        _asked.append(now)
    secret = key()
    if not secret:
        raise Off(404)
    try:
        with _open(urllib.request.Request(SITE + '/api/v1' + path, headers={
                'Authorization': 'Bearer ' + secret, 'Accept': 'application/json', 'User-Agent': AGENT}), timeout=8) as r:
            data = json.loads(r.read(2 << 20))
    except urllib.error.HTTPError as e:
        if e.code == 429:
            pause = e.headers.get('Retry-After') or ''
            _wait[0] = now + min(int(pause) if pause.isdigit() else 60, 3600)
        raise Off(404 if e.code == 404 else 502) from None
    except (OSError, ValueError):
        raise Off(502) from None
    if not isinstance(data, dict):
        raise Off(502)
    with _lock:
        if len(_kept) >= MOST:
            _kept.pop(min(_kept, key=lambda k: _kept[k][0]))
        _kept[path] = now, data
    return data


def line(text, most):
    return ' '.join(re.sub(r'[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e]', ' ', str(text or '')).split())[:most]


def number(value):
    return value if isinstance(value, int) and 0 <= value < 1 << 31 else 0


def fine(item):
    return isinstance(item, dict) and number(item.get('id')) > 0 and item.get('status') == 1 and item.get('category') == 'themes' \
        and not HIDDEN & {str(t).lower() for t in item.get('tags') or []}


def row(item):
    has = item.get('metadata') if isinstance(item.get('metadata'), dict) else {}
    return '\t'.join((str(item['id']), str(number(item.get('downloads'))), str(number(item.get('likes'))),
                      '1' if has.get('enable_bgm') else '0', line(item.get('author'), 32), line(item.get('title'), 60)))


def code(ident):
    """The Theme Shop's download code of any theme of Theme Plaza: its number and four letters to notice a mistake.
    (The shop takes 16 characters, and no I, O or Z.)"""
    n, letters = int.from_bytes(hashlib.sha256(b'eshop-u plaza %d' % ident).digest(), 'big'), 'ABCDEFGHJKLMNPQRSTUVWXY'
    return 'TPEM%08d' % ident + ''.join(letters[n // 23 ** i % 23] for i in range(4))


def of_code(text):
    """The theme's number at Theme Plaza, or 0."""
    ident = int(text[4:12]) if re.fullmatch(r'TPEM[0-9]{8}[A-Z]{4}', text) else 0
    return ident if ident and code(ident) == text else 0


def search(q):
    sort = q.get('sort') if q.get('sort') in SORTS else SORTS[1]
    page = min(max(int(q['page']) if re.fullmatch(r'\d{1,5}', q.get('page') or '') else 1, 1), 99999)
    words = (line(q.get('q'), 60) + ' ' + ' '.join('-tag:' + t for t in sorted(HIDDEN))).strip()
    return ask('/items?' + urllib.parse.urlencode({'category': 'themes', 'sort': sort, 'page': page, 'q': words}))


def web_row(item):
    has = item.get('metadata') if isinstance(item.get('metadata'), dict) else {}
    return {'id': item['id'], 'name': line(item.get('title'), 80), 'author': line(item.get('author'), 40), 'downloads': number(item.get('downloads')),
            'likes': number(item.get('likes')), 'music': bool(has.get('enable_bgm')), 'description': line(item.get('description'), 300),
            'code': '-'.join(re.findall('....', code(item['id'])))}


def web(q):
    """(status, JSON) for the website's Theme Shop: a page of the list, or one theme (?id=)."""
    now = time.time()
    with _lock:
        _web[:] = [t for t in _web if now - t < 60]
        busy = len(_web) >= WEB_PER_MINUTE
        if not busy:
            _web.append(now)
    try:
        if busy:
            raise Off(503)
        if 'id' in q:
            if not re.fullmatch(r'[1-9]\d{0,7}', q['id']):
                raise Off(400)
            d = {'themes': [web_row(one(int(q['id'])))]}
        else:
            d = search(q)
            d = {'page': number(d.get('page')), 'pages': number(d.get('pages')), 'total': number(d.get('total')),
                 'themes': [web_row(i) for i in d.get('items') or [] if fine(i)]}
        return 200, json.dumps(d, ensure_ascii=False)
    except Off as e:
        return e.args[0], '{"themes":[]}'


def themes(q):
    """'PLAZA <page> <pages> <total>', then a line per theme: number, downloads, likes, music, author, title."""
    d = search(q)
    items = [i for i in d.get('items') or [] if fine(i)]
    rows = [row(i) for i in items]
    with _lock:
        for i in items:
            _listed.pop(i['id'], None)
            _listed[i['id']] = True
        while len(_listed) > 5000:
            del _listed[next(iter(_listed))]
    soon_icons([i['id'] for i in items])             # the console asks for them next
    return '\n'.join(['PLAZA %d %d %d' % (number(d.get('page')), number(d.get('pages')), number(d.get('total')))] + rows) + '\n'


def one(ident):
    item = ask('/items/%d' % ident).get('item')       # (the lists come without tags: they are looked at here)
    if not fine(item):
        raise Off(404)
    return item


def file(ident):
    """A theme's .zip, straight from Theme Plaza. The key is only sent to the API."""
    one(ident)
    now = time.time()
    with _lock:
        _sent[:] = [t for t in _sent if now - t < 60]
        if len(_sent) >= FILES_PER_MINUTE or not _files.acquire(blocking=False):
            raise Off(503)
        _sent.append(now)
    try:
        return fetch(ident)
    finally:
        _files.release()


def fetch(ident):
    try:
        with _open(urllib.request.Request('%s/download/%d' % (SITE, ident), headers={'User-Agent': AGENT}), timeout=20) as r:
            data = r.read(FILE_MAX + 1)
    except OSError:
        raise Off(502) from None
    if len(data) > FILE_MAX or data[:4] != b'PK\3\4':
        raise Off(502)
    return data


def split(data):
    """{'body_LZ.bin': ..., 'bgm.bcstm': ...} of a theme's .zip: what the HOME menu takes from it."""
    out = {}
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for info in z.infolist():
                name, most = PARTS.get(info.filename.replace('\\', '/').rsplit('/', 1)[-1].lower(), (None, 0))
                if name and name not in out:
                    if info.file_size > most:
                        raise Off(502)
                    out[name] = z.read(info)
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, zlib.error, EOFError):
        raise Off(502) from None
    if out.get('body_LZ.bin', b'')[:1] != b'\x11':
        raise Off(502)
    return out


def whole(ident):
    """A theme's .zip for the Theme Shop, if it is still there and for everyone. Nothing is written to disk."""
    if not _shop.acquire(timeout=20):
        raise Off(503)
    try:
        one(ident)
        return fetch(ident)
    finally:
        _shop.release()


def keep(ident, got):
    with _lock:
        while len(_parts) >= SHOP_MOST:
            del _parts[min(_parts, key=lambda k: _parts[k][0])]
        _parts[ident] = time.time(), got
    return got


def parts(ident):
    """A theme's own files, for a console that downloads it."""
    end = time.time() + 25
    while ident in _coming and time.time() < end:         # soon() is bringing them
        time.sleep(0.05)
    with _lock:
        for k in [k for k, v in _parts.items() if time.time() - v[0] > SHOP_KEEP]:
            del _parts[k]
        if ident in _parts:
            return _parts[ident][1]
    return keep(ident, split(whole(ident)))


def soon(ident):
    """Brings a theme's files to memory while the console still talks about it."""
    with _lock:
        if ident in _parts or ident in _coming:
            return
        _coming.add(ident)

    def run():
        try:
            keep(ident, split(whole(ident)))
        except Off:
            pass                          # the download itself says it
        finally:
            _coming.discard(ident)
    threading.Thread(target=run, daemon=True).start()


def preview(ident, which):
    """One of Theme Plaza's own pictures of a theme (PNG): icon, top, bottom..."""
    try:
        with _open(urllib.request.Request('%s/download/%d/preview/%s' % (SITE, ident, which), headers={'User-Agent': AGENT}), timeout=20) as r:
            return r.read(2 << 20)
    except OSError:
        raise Off(502) from None


def small(data):
    """The same picture with 256 colours: a third of the size, and the console's screen hardly shows it."""
    if not Image:
        return data
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.format != 'PNG' or im.width > 1024 or im.height > 1024:
                return b''
            out = io.BytesIO()
            rgb = im.convert('RGB')
            rgb.info.pop('transparency', None)        # some pictures say which colour is see-through: it cannot be saved with 256 colours
            rgb.quantize(256, dither=Image.Dither.FLOYDSTEINBERG).save(out, 'PNG')
            if out.getvalue()[24] != 8:              # so few colours that it packs them: the console reads 8-bit ones only
                out = io.BytesIO()
                rgb.save(out, 'PNG')
                return out.getvalue()
    except (OSError, ValueError, TypeError, SyntaxError, Image.DecompressionBombError):
        return b''
    return out.getvalue() if out.tell() < len(data) else data


def coming(ident, which):
    """A theme's picture, from memory or on its way: a future with the PNG, b'' when there is none."""
    now, name = time.time(), (which, ident)
    most, keep_for = PICS[which]

    def bring():
        try:
            return small(preview(ident, which))
        except Off:
            with _lock:
                _pics.pop(name, None)                # the next one tries again
            return b''
    with _lock:
        if name in _pics and now - _pics[name][0] < keep_for:
            return _pics[name][1]
        _pics_asked[:] = [t for t in _pics_asked if now - t < 60]
        if len(_pics_asked) >= PICS_PER_MINUTE:
            raise Off(503)
        _pics_asked.append(now)
        same = [k for k in _pics if k[0] == which]   # oldest first
        for k in same[:len(same) - most + 1] if len(same) >= most else ():
            del _pics[k]
        _pics.pop(name, None)
        _pics[name] = now, _pool.submit(bring)
        return _pics[name][1]


def picture(ident, which):
    if ident not in _listed:
        one(ident)                                   # is it for everyone?
    try:
        return coming(ident, which).result(15)
    except concurrent.futures.TimeoutError:
        return b''


def soon_icons(idents):
    """All of them set off together."""
    try:
        for ident in idents:
            coming(ident, 'icon')
    except Off:
        pass


def icons(idents):
    """Several at once: for each one its size (4 bytes) and its PNG. Size 0: it has none now."""
    out = []
    soon_icons([i for i in idents if i in _listed])
    for ident in idents:
        try:
            got = picture(ident, 'icon')
        except Off:
            got = b''
        out.append(struct.pack('<I', len(got)) + got)
    return b''.join(out)


def answer(path, q):
    """(status, body, type) of /eshopu/plaza..., or None."""
    if path not in ('/eshopu/plaza', '/eshopu/plaza/theme', '/eshopu/plaza/file', '/eshopu/plaza/icons', '/eshopu/plaza/pic'):
        return None
    ident = int(q['id']) if re.fullmatch(r'[1-9]\d{0,8}', q.get('id') or '') else 0
    try:
        if not key():
            raise Off(404)
        if path == '/eshopu/plaza':
            return 200, themes(q), 'text/plain; charset=utf-8'
        if path == '/eshopu/plaza/icons':
            if not re.fullmatch(r'[1-9]\d{0,8}(,[1-9]\d{0,8}){0,11}', q.get('ids') or ''):
                raise Off(400)
            return 200, icons([int(i) for i in q['ids'].split(',')]), 'application/octet-stream'
        if not ident:
            raise Off(400)
        if path == '/eshopu/plaza/pic':
            got = picture(ident, q['which']) if q.get('which') in ('top', 'bottom') else b''
            if not got:
                raise Off(404)
            return 200, got, 'image/png'
        if path.endswith('/file'):
            return 200, file(ident), 'application/zip'
        item = one(ident)
        return 200, 'PLAZA 1 1 1\n%s\n%s\n' % (row(item), line(item.get('description'), 160)), 'text/plain; charset=utf-8'
    except Off as e:
        return e.args[0], '', 'text/plain; charset=utf-8'
