"""Trailers of the closed Nintendo 3DS eShop (tools/catalog/videos.json, see import_videos.py).

Nothing of Nintendo's is stored or published here: pictures and videos are fetched from the Wayback Machine
when a console asks for them, like the Wii U store does with its own trailers.
"""
import http.client, json, os, re, threading, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
LIST = os.path.join(HERE, 'catalog', 'videos.json')
WEB = 'https://web.archive.org/web/2022id_/'
HOSTS = {'jpg': 'https://kanzashi-ctr.cdn.nintendo.net/i/', 'moflex': 'https://kanzashi-movie-ctr.cdn.nintendo.net/m/'}
MEMORY = 200 * 1024 * 1024      # last videos and pictures seen, kept while the server runs (never on disk)
REST = 60       # seconds without asking after the archive refused us (it blocks for longer whoever insists)
SLOTS = threading.BoundedSemaphore(3)      # requests waiting for the archive at the same time
resting = 0.0
NAME = re.compile(r'^[0-9a-f]{64}\.(jpg|moflex)$')


def fetch(name, byte_range=None, tries=3, timeout=40):
    """An archived file (open response), or None. The archive often answers 5xx for a moment: try again."""
    global resting
    m = NAME.match(name)
    if not m or time.time() < resting:
        return None
    h = {'User-Agent': 'eShop-U archived video player', 'Accept-Encoding': 'identity'}
    if byte_range:
        h['Range'] = byte_range
    for n in range(tries):
        try:
            with SLOTS:
                r = urllib.request.urlopen(urllib.request.Request(WEB + HOSTS[m.group(1)] + name, headers=h), timeout=timeout)
            if 'text/html' not in (r.headers.get('Content-Type') or ''):
                return r
            r.close()
        except urllib.error.HTTPError as e:
            if e.code in (404, 416):
                return None
            if e.code == 429:
                resting = time.time() + REST
                return None
        except OSError as e:
            if isinstance(getattr(e, 'reason', e), ConnectionError):   # refused: we asked too much
                resting = time.time() + REST
                return None
        time.sleep(1 + n)
    return None


class Clip:
    """One file coming from the archive into memory. The archive needs 8-13 seconds before the first byte and
    a console gives up sooner (5 s the emulator, 10 s a 3DS), so whoever sends it can start before it arrives."""
    def __init__(self, name):
        self.name, self.data, self.size, self.at = name, bytearray(), None, time.time()
        self.done = self.failed = False
        self.news = threading.Condition()
        threading.Thread(target=self._load, daemon=True).start()

    def _load(self):
        r = fetch(self.name)
        try:
            if r:
                with r:
                    size = int(r.headers.get('Content-Length') or 0)
                    with self.news:
                        self.size = size or None
                    while True:
                        part = r.read(64 * 1024)
                        if not part:
                            break
                        with self.news:
                            self.data += part
                            self.news.notify_all()
        except (OSError, http.client.HTTPException):
            pass
        with self.news:
            self.failed = not self.data or (self.size or 0) > len(self.data)
            self.size = self.size or len(self.data)
            self.done, self.at = True, time.time()
            self.news.notify_all()

    def wait(self, ready, seconds):
        with self.news:
            return self.news.wait_for(lambda: self.done or ready(), seconds)

    def ready(self, seconds):
        """Wait for the size to be known and the first bytes to be here."""
        return self.wait(lambda: self.size and self.data, seconds)

    def parts(self, start, end):
        """The bytes start..end (included), as they arrive."""
        while start <= end:
            if not self.wait(lambda: len(self.data) > start, 60) or len(self.data) <= start:
                return
            with self.news:
                part = bytes(self.data[start:min(end + 1, start + 64 * 1024)])
            start += len(part)
            yield part


class Videos:
    def __init__(self):
        self.mtime, self.items, self.by_id, self.names = 0, [], {}, set()
        self.lock, self.clips = threading.Lock(), {}

    def load(self):
        try:
            m = os.path.getmtime(LIST)
        except OSError:
            return self
        if m != self.mtime:
            with open(LIST, encoding='utf-8') as f:
                self.items = [v for v in json.load(f)['videos'] if v.get('kept', True)]   # kept: import_videos.py --check
            self.by_id = {v['id']: v for v in self.items}
            self.names = {x for v in self.items for x in [v['banner'], v['thumb']] + [f['file'] for f in v['files']] if x}
            self.mtime = m
        return self

    def clip(self, name):
        """A listed video or picture, being downloaded or already in memory; None when it is not listed."""
        if name not in self.load().names:
            return None
        with self.lock:
            c = self.clips.pop(name, None)
            if not c or (c.failed and time.time() - c.at > 10):
                c = Clip(name)
            self.clips[name] = c      # last used at the end
            total = sum(len(x.data) for x in self.clips.values())
            for old in [n for n, x in self.clips.items() if x.done and x is not c]:
                if total <= MEMORY:
                    break
                total -= len(self.clips.pop(old).data)
        return c

    def movie(self, v, base):
        """One video as the original samurai answers had it."""
        out = {'id': v['id'], 'new': False, 'name': v['name'],
               'files': {'file': [dict({'format': 'moflex', 'movie_url': f"{base}/m/{f['file']}", 'width': f['w'], 'height': f['h'],
                                        'dimension': f['dim'], 'play_time_sec': f['sec']},
                                       **({'quality': f['quality']} if f['quality'] else {})) for f in v['files']]}}
        thumb, banner = v['thumb'] or v['banner'], v['banner'] or v['thumb']
        out['thumbnail_url'] = f'{base}/i/{thumb}' if thumb else f'{base}/i/no_icon.jpg'
        out['banner_url'] = f'{base}/i/{banner}' if banner else f'{base}/i/no_banner.jpg'
        return out

    def search(self, words):
        words = words.lower().split()
        return [v for v in self.load().items if all(w in (v['name'] + ' ' + v['title']).lower() for w in words)]
