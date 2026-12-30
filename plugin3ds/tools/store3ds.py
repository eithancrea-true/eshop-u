"""What the store owner writes in the eShop-U admin panel, for the 3DS eShop: news, the grey bar's text and own apps.

A source is a store folder (shop/ of your own server, or the owner's global/ folder), or the address of a
published store such as http://eshop-u.surge.sh. All of them have the same layout:

    catalog.json   "news" (target 3ds/all), "telop3ds" (one message per line), "items3ds" (own 3DS apps)
    files/, img/   the apps' .cia files and pictures

Several sources are joined in order; changes show the next time the eShop opens.
"""
import io, json, os, re, threading, time, urllib.parse, urllib.request, zlib

import selfapp3ds

UA = {'User-Agent': 'eShop-U 3DS server'}
BASE_ID = 50010000000000          # same content ids as tools/build_catalog.py
B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
SIZES = {'icon': (48, 48), 'banner': (256, 128), 'news': (320, 240)}


class Source:
    def __init__(self, where):
        self.url = where.rstrip('/') if re.match(r'^https?://', where) else ''
        self.dir = '' if self.url else os.path.abspath(where)
        self.data, self.stamp, self.fresh, self.asking = {}, None, None, False

    def read(self, rel):
        """A file of the store, by its /files/... or /img/... path."""
        if self.url:
            with urllib.request.urlopen(urllib.request.Request(self.url + urllib.parse.quote(rel), headers=UA), timeout=20) as r:
                return r.read()
        path = self.path(rel)
        with open(path, 'rb') as f:
            return f.read()

    def path(self, rel):
        path = os.path.abspath(os.path.join(self.dir, *rel.strip('/').split('/')))
        if not path.startswith(self.dir + os.sep):
            raise OSError('outside the store folder')
        return path

    def refresh(self):
        """True when catalog.json changed."""
        if self.url:
            return self.refresh_published()
        try:
            stamp = os.path.getmtime(os.path.join(self.dir, 'catalog.json'))
            if stamp == self.stamp:
                return False
            self.stamp = stamp
            data = json.loads(self.read('/catalog.json').decode('utf-8-sig'))
        except (OSError, ValueError):
            return False            # keep the last good copy
        changed = data != self.data
        self.data = data
        return changed

    def ask(self):
        try:
            self.fresh = json.loads(self.read('/catalog.json').decode('utf-8-sig'))
        except (OSError, ValueError):
            pass                    # keep the last good copy
        finally:
            self.asking = False

    def refresh_published(self):
        """A published store is asked at most once a minute, aside: a console never waits for a slow website (the
        eShop gives up after some seconds: error 007-2001). Only the very first time, when the server starts, waits."""
        stamp = int(time.time() // 60)
        if stamp != self.stamp and not self.asking:
            first, self.stamp, self.asking = self.stamp is None, stamp, True
            if first:
                self.ask()
            else:
                threading.Thread(target=self.ask, daemon=True).start()
        data, self.fresh = self.fresh, None
        if data is None or data == self.data:
            return False
        self.data = data
        return True


def day(text):
    """Panel dates (15/12/2026 or 2026-12-15) as the eShop writes them."""
    m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{4})$', text or '')
    return f'{m.group(3)}-{int(m.group(2)):02}-{int(m.group(1)):02}' if m else (text or '')


class Stores:
    def __init__(self, places):
        self.sources = [Source(p) for p in places]
        self.lock = threading.Lock()
        self.version, self.items, self.pictures, self.cache = 0, [], {}, {}

    def load(self):
        """Reread what changed; returns a number that grows with every change."""
        with self.lock:
            if any([s.refresh() for s in self.sources]):
                self.items, self.pictures, self.cache = [], {}, {}
                for n, s in enumerate(self.sources):
                    for it in s.data.get('items3ds') or []:
                        try:
                            self.items.append(self.item(n, s, it))
                        except (KeyError, ValueError):
                            continue
                self.version += 1
            return self.version

    def picture(self, name, source, rel, kind):
        if not rel:
            return ''
        self.pictures[name] = (source, rel, kind)
        return name

    def item(self, n, s, it):
        tid = int(it['title_id'], 16)
        uid = tid >> 8 & 0xFFFFFF
        slug = f"own{n}-{it['id']}"
        code, u = '', uid
        for _ in range(4):
            code, u = B32[u % 32] + code, u // 32
        rel = '/files/' + it['file']
        shots = []
        for i, sh in enumerate(it.get('screens') or []):
            shots.append({'upper': self.picture(f'{slug}-s{i}u.jpg', s, sh, 'upper'),
                          'lower': self.picture(f'{slug}-s{i}l.jpg', s, sh, 'lower')})
        return {'id': BASE_ID + uid, 'title_id': '%016X' % tid, 'slug': slug, 'own': True, 'name': it['name'],
                'author': it.get('publisher') or 'Homebrew', 'description': it.get('description') or '',
                'categories': [it.get('category') or 'app'], 'version': it.get('version') or '',
                'updated': it.get('updated') or '', 'created': it.get('created') or '', 'stars': 0,
                'title_version': int(it.get('title_version') or 0) if s.url else selfapp3ds.title_version(s.path(rel)),
                'license': it.get('license') or '', 'code': it.get('code') or '', 'source': it.get('url') or '', 'cia_name': it['file'],
                'cia': s.url + urllib.parse.quote(rel) if s.url else s.path(rel), 'size': it.get('size') or 0,
                'product_code': 'CTR-N-' + code, 'shots': shots,
                'icon': self.picture(slug + '-icon.jpg', s, it.get('icon'), 'icon'),
                'banner': self.picture(slug + '-banner.jpg', s, it.get('banner'), 'banner')}

    def jpeg(self, name):
        """A picture of an own app as the eShop shows it (JPEG, console sizes), or None."""
        if name in self.cache:
            return self.cache[name]
        if name not in self.pictures:
            return None
        from PIL import Image
        source, rel, kind = self.pictures[name]
        try:
            im = Image.open(io.BytesIO(source.read(rel))).convert('RGBA')
        except Exception:
            return None
        im = Image.alpha_composite(Image.new('RGBA', im.size, (255, 255, 255, 255)), im).convert('RGB')
        w, h = im.size
        both = w * 6 == h * 5                      # 400x480: top screen above the bottom one
        if kind == 'upper':
            im = (im.crop((0, 0, w, h // 2)) if both else im).resize((400, 240), Image.LANCZOS)
        elif kind == 'lower':
            im = (im.crop((w // 10, h // 2, w - w // 10, h)) if both else im).resize((320, 240), Image.LANCZOS)
        elif im.size != SIZES[kind]:
            im = im.resize(SIZES[kind], Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, 'JPEG', quality=92)
        self.cache[name] = out.getvalue()
        return self.cache[name]

    def news(self, lang):
        """samurai news: the eShop shows a "Notificaciones" button when there are any, with a dot on the new ones."""
        self.load()
        rows, seen = [], set()
        for s in self.sources:
            for n in s.data.get('news') or []:
                if n.get('target') not in ('3ds', 'all') or not n.get('title'):
                    continue
                key = zlib.crc32(f"{n['title']}|{n.get('date')}".encode()) & 0x7FFFFFFF    # stays the same if the text is translated
                if key in seen:
                    continue
                seen.add(key)
                t = (n.get('i18n') or {}).get(lang) or {}
                rows.append({'id': key, 'date': day(n.get('date')), 'headline': t.get('title') or n['title'],
                             'description': t.get('body') or n.get('body') or ''})
        return {'news': {'news_entry': rows[:20], 'length': len(rows[:20])}}

    def moved(self):
        """server3ds.txt of the store folders on this machine: where the global server is now, or nothing."""
        for s in self.sources:
            if not s.url:
                try:
                    return s.read('/server3ds.txt')
                except OSError:
                    pass
        return b''

    def telops(self):
        """samurai telops: a plain list of texts; the eShop joins them in the grey bar of the top screen."""
        self.load()
        rows = [x.strip() for s in self.sources for x in (s.data.get('telop3ds') or '').splitlines() if x.strip()]
        return {'telops': {'telop': rows, 'length': len(rows)}}
