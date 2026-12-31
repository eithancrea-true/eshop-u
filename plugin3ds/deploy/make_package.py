#!/usr/bin/env python3
"""The 3DS server (eShop, Theme Shop, Badge Arcade) in one file for a machine on the internet:

  python plugin3ds/deploy/make_package.py [store folder] [--without=<program id>]     -> plugin3ds/deploy/eshop-u-3ds-server.tar.gz

On the machine (Ubuntu 24.04 or newer, as root):  tar xzf eshop-u-3ds-server.tar.gz && eshop-u-3ds/install.sh <name>
Only the files listed here go in: no keys, no consoles' data, no logs. From the store folder (default: global/, or shop/):
its 3DS programs, news, scrolling text and special Miis (from global/ only the programs: install.sh takes the rest from STORE).
"""
import io, json, os, re, sys, tarfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
P3 = os.path.dirname(HERE)
ROOT = os.path.dirname(P3)
OUT = os.path.join(HERE, 'eshop-u-3ds-server.tar.gz')


def modules(start='dev_server'):
    """The server's own modules in tools/: dev_server.py and everything it imports, also inside functions."""
    todo, seen = [start], []
    while todo:
        name = todo.pop()
        if name in seen:
            continue
        seen.append(name)
        with open(os.path.join(P3, 'tools', name + '.py'), encoding='utf-8') as f:
            found = re.findall(r'^\s*(?:from\s+(\w+)\s+import|import\s+([\w, ]+))', f.read(), re.M)
        for one, many in found:
            todo += [m for m in re.findall(r'\w+', one or many) if os.path.isfile(os.path.join(P3, 'tools', m + '.py'))]
    return sorted(seen)


SKIP = re.compile(r'(^|/)(__pycache__|\.cache|[^/]*\.(pem|key|log|tmp|pyc|bak)|dev_data[^/]*|panel-\d+(\.new)?|panel\.stamp|\.git[^/]*)(/|$)')


def files(folder, to):
    for base, dirs, names in os.walk(folder):
        for n in names:
            path = os.path.join(base, n)
            rel = to + '/' + os.path.relpath(path, folder).replace(os.sep, '/')
            if not SKIP.search(rel):
                yield path, rel


def main():
    without = [a[10:] for a in sys.argv[1:] if a.startswith('--without=')]
    folders = [a for a in sys.argv[1:] if not a.startswith('--')]
    store = folders[0] if folders else next(p for p in (os.path.join(ROOT, 'global'), os.path.join(ROOT, 'shop'))
                                                  if os.path.isfile(os.path.join(p, 'catalog.json')))
    rows = [(os.path.join(P3, 'tools', n + '.py'), f'plugin3ds/tools/{n}.py') for n in modules()]
    rows += [(os.path.join(ROOT, 'server', n + '.py'), f'server/{n}.py') for n in ('mii3ds', 'theme3ds', 'cia3ds')]     # (theme3ds: Theme Plaza's)
    rows += [(os.path.join(P3, 'tools', 'make_cert.sh'), 'plugin3ds/tools/make_cert.sh'),
             (os.path.join(P3, 'plugin3ds-release.3gx'), 'plugin3ds/plugin3ds-release.3gx'),
             (os.path.join(P3, 'app', 'eshopu-config.cia'), 'plugin3ds/app/eshopu-config.cia'),
             (os.path.join(P3, 'plugin3ds-release.3gx.sig'), 'plugin3ds/plugin3ds-release.3gx.sig'),
             (os.path.join(P3, 'app', 'eshopu-config.cia.sig'), 'plugin3ds/app/eshopu-config.cia.sig'),
             (os.path.join(P3, 'app', 'eshopu-config.version'), 'plugin3ds/app/eshopu-config.version'),
             (os.path.join(P3, 'app', 'cia', 'base.bin'), 'plugin3ds/app/cia/base.bin'),
             *((os.path.join(HERE, n), n) for n in ('install.sh', 'Dockerfile', 'start.sh', 'duckdns.py'))]
    rows += [(os.path.join(P3, 'nimbus', n), 'plugin3ds/nimbus/' + n) for n in ('nimbus.zip', 'nimbus.zip.sig') if os.path.isfile(os.path.join(P3, 'nimbus', n))]
    rows += [(os.path.join(P3, 'nzone', n), 'plugin3ds/nzone/' + n) for n in ('zone3ds.py', 'zonepeers.py')]
    if os.path.isfile(os.path.join(store, 'zone.json')):
        rows.append((os.path.join(store, 'zone.json'), 'store/zone.json'))
    for d in ('catalog', 'mock', 'themes'):
        rows += files(os.path.join(P3, 'tools', d), 'plugin3ds/tools/' + d)
    with open(os.path.join(store, 'catalog.json'), encoding='utf-8-sig') as f:
        data = json.load(f)
    items = [it for it in data.get('items3ds') or [] if it['id'] not in without]
    catalog = {'title': 'eShop-U', 'items3ds': items}
    if os.path.basename(os.path.normpath(store)) != 'global':     # the global store's news come from where it is published
        catalog.update({k: data[k] for k in ('news', 'telop3ds', 'miis3ds', 'themes3ds') if data.get(k)})
        for pic in sorted(set(re.findall(r'"(/img/[^"?]+)', json.dumps(catalog.get('news') or [])))):
            if os.path.isfile(os.path.join(store, *pic.strip('/').split('/'))):
                rows.append((os.path.join(store, *pic.strip('/').split('/')), 'store' + pic))
    for it in items:
        rows.append((os.path.join(store, 'files', os.path.basename(it['file'])), 'store/files/' + os.path.basename(it['file'])))
        for pic in [it.get('icon'), it.get('banner'), *(it.get('screens') or [])]:
            if pic and pic.startswith('/img/'):
                rows.append((os.path.join(store, *pic.strip('/').split('/')), 'store' + pic))
    for t in catalog.get('themes3ds') or []:
        t['permission'] = 'yes' if t.get('permission') else ''        # the owner's notes stay on this PC
        if t['permission'] and (not t.get('off') or t.get('was')):
            rows.append((os.path.join(store, 'files', os.path.basename(t['file'])), 'store/files/' + os.path.basename(t['file'])))
            rows += [(os.path.join(store, *t[k].strip('/').split('/')), 'store' + t[k]) for k in ('top', 'bottom', 'icon')]
    total = 0
    with tarfile.open(OUT, 'w:gz', compresslevel=6) as tar:
        def add(rel, data, mode, when):
            info = tarfile.TarInfo('eshop-u-3ds/' + rel)
            info.size, info.mode, info.mtime = len(data), mode, int(when)
            tar.addfile(info, io.BytesIO(data))
        for path, rel in rows:
            with open(path, 'rb') as f:
                data = f.read()
            if rel.endswith('.sh'):
                data = data.replace(b'\r\n', b'\n')
            add(rel, data, 0o755 if rel.endswith('.sh') else 0o644, os.path.getmtime(path))
            total += len(data)
        add('store/catalog.json', json.dumps(catalog, ensure_ascii=False).encode(), 0o644, time.time())
    print(f'{OUT}: {len(rows) + 1} files, {total >> 20} MB ({os.path.getsize(OUT) >> 20} MB packed)')


if __name__ == '__main__':
    main()
