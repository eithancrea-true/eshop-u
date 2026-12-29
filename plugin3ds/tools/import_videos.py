"""List the trailers of the closed Nintendo 3DS eShop that the Wayback Machine kept.

Only metadata is saved (tools/catalog/videos.json): names, lengths and the addresses of the pictures and
videos. The server plays each one from the Wayback Machine, like the Wii U store does with its own.

    python tools/import_videos.py [--country US] [--out tools/catalog/videos.json]

Slow on purpose (two requests at a time) and resumable: run it again to continue.
"""
import argparse, json, os, re, sys, threading, time, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
CDX = 'https://web.archive.org/cdx/search/cdx?'
SHOP = 'samurai.ctr.shop.nintendo.net/samurai/ws'
HASH = re.compile(r'/([im])/([0-9a-f]{64}\.(?:jpg|moflex))$')


def get(url, tries=4):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'eShop-U video list'}), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return b''
            time.sleep(20 * (n + 1))
        except OSError:
            time.sleep(10 * (n + 1))
    return None


def name_of(url):
    m = HASH.search(url or '')
    return m.group(2) if m else ''


def parse(xml):
    """The videos of an answer: a list of movies, or a program's page (which has its trailers)."""
    out = []
    for parent in ET.fromstring(xml).iter():
        for m in parent.findall('movie'):
            files = []
            for f in m.findall('files/file'):
                h = name_of(f.findtext('movie_url'))
                if h.endswith('.moflex'):
                    files.append({'file': h, 'quality': f.get('quality') or '', 'w': int(f.findtext('width') or 0),
                                  'h': int(f.findtext('height') or 0), 'dim': f.findtext('dimension') or '2d',
                                  'sec': int(f.findtext('play_time_sec') or 0)})
            if not files:
                continue
            t = parent if parent.tag == 'title' else m.find('title')
            if parent.tag == 'movies':
                t = ET.fromstring(xml).find('title')
            out.append({'id': int(m.get('id')), 'name': (m.findtext('name') or '').strip(), 'files': files,
                        'banner': name_of(m.findtext('banner_url')), 'thumb': name_of(m.findtext('thumbnail_url')),
                        'title': (t.findtext('name') or '').strip() if t is not None else ''})
    return out


def check(out):
    """Many listed videos were never archived: ask for the first byte of each and mark the ones that are there
    ("kept"). Slowly, one at a time: the archive blocks whoever hurries. Run it again to go on."""
    import videos3ds
    with open(out, encoding='utf-8') as f:
        d = json.load(f)
    todo = [v for v in d['videos'] if 'kept' not in v]
    refused = 0
    for n, v in enumerate(todo, 1):
        req = urllib.request.Request(videos3ds.WEB + videos3ds.HOSTS['moflex'] + v['files'][0]['file'],
                                     headers={'User-Agent': 'eShop-U archived video player', 'Range': 'bytes=0-15'})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                head = r.read(16)
            v['kept'], refused = not head.lstrip().startswith(b'<'), 0
        except urllib.error.HTTPError as e:
            if e.code == 404:
                v['kept'], refused = False, 0
        except OSError:
            refused += 1
            if refused == 4:
                print('The Wayback Machine did not answer; run it again later.')
                break
            time.sleep(20)
        print(n, len(todo), v.get('kept'), v['name'].replace('\n', ' ')[:60], flush=True)
        with open(out + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, indent=0)
        os.replace(out + '.tmp', out)
        time.sleep(1)
    print('kept:', sum(v.get('kept') is True for v in d['videos']), 'of', len(d['videos']))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--country', default='US')
    ap.add_argument('--out', default=os.path.join(HERE, 'catalog', 'videos.json'))
    ap.add_argument('--check', action='store_true', help='find out which listed videos the archive really has')
    a = ap.parse_args()
    if a.check:
        return check(a.out)
    try:
        with open(a.out, encoding='utf-8') as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {'source': 'Wayback Machine, captures of the Nintendo 3DS eShop', 'seen': [], 'videos': []}
    rows, seen, have = {}, set(d['seen']), {v['id'] for v in d['videos']}
    # shop_id=1 is the 3DS shop; without it the same addresses answer with the Wii U's videos (MP4)
    for what in ('movies', 'title/5001'):
        raw = get(CDX + urllib.parse.urlencode([('url', f'{SHOP}/{a.country}/{what}'), ('matchType', 'prefix'),
                  ('collapse', 'urlkey'), ('fl', 'original,timestamp'), ('filter', 'statuscode:200'),
                  ('filter', 'original:.*shop_id=1(&.*)?$')]))
        for line in (raw or b'').decode('utf-8', 'replace').splitlines():
            m = re.match(r'https?://\S+?/samurai/ws/(\S+) (\d{14})$', line)
            if m and not re.search(r'/(aocs|demos?)', m.group(1)):
                rows.setdefault(re.sub(r'[?].*', '', m.group(1)).rstrip('/'), (line.split(' ')[0], m.group(2)))
    if not rows:
        sys.exit('The Wayback Machine did not answer; try again later.')
    lock = threading.Lock()

    def save():
        d['seen'] = sorted(seen)
        d['videos'].sort(key=lambda v: -v['id'])
        with open(a.out + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, indent=0)
        os.replace(a.out + '.tmp', a.out)

    todo = [k for k in rows if k not in seen]
    print(len(rows), 'pages archived,', len(todo), 'to read', flush=True)

    def read(key):
        url, stamp = rows[key]
        xml = get(f'https://web.archive.org/web/{stamp}id_/{url}')
        time.sleep(0.5)
        if xml is None:
            return
        try:
            found = parse(xml) if xml else []
        except ET.ParseError:
            return
        with lock:
            seen.add(key)
            for v in found:
                if v['id'] not in have:
                    have.add(v['id'])
                    d['videos'].append(v)
            if len(seen) % 10 == 0 or len(found) > 5:
                save()
                print(len(seen), len(d['videos']), flush=True)

    with ThreadPoolExecutor(2) as pool:
        list(pool.map(read, todo))
    save()
    print('done:', len(d['videos']), 'videos in', a.out)


if __name__ == '__main__':
    main()
