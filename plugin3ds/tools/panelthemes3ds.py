"""The themes the store owner uploads in the admin panel ("themes3ds" of the store's catalog.json, server/theme3ds.py):
brought to a folder of this server, so the Theme Shop treats them like the ones in tools/themes/.

They are kept (themes3ds.PANEL): if a store does not answer when the server starts, its themes are still here.
"""
import io
import json
import os
import re
import shutil
import threading
import time
import zipfile

import themes3ds
import themesoap3ds

FILES = {'body_LZ.bin': 4 << 20, 'bgm.bcstm': 3371008}
NAME = 'panel-%d'


def wanted(stores):
    """{number: (its store, its row)}, and whether every store has answered."""
    rows, all_known = {}, True
    ours = {t['id'] for t in themes3ds.themes(every=True) if os.path.basename(t['path']) != NAME % t['id']}
    for s in stores.sources:
        all_known &= bool(s.data)
        for t in s.data.get('themes3ds') or []:
            number = t.get('id')
            if isinstance(number, int) and 9000000 < number < 9001024 and number not in ours and number not in rows and t.get('permission'):
                if not t.get('off') or t.get('was'):
                    rows[number] = s, t
    return rows, all_known


def info(row):
    text = lambda k, n: str(row.get(k) or '')[:n]
    out = {'id': row['id'], 'name': text('name', 40), 'author': text('author', 30), 'description': text('description', 120),
           'music': 'Sí' if row.get('music') else '', 'permission': 'panel', 'source': text('source', 240),
           'files': [str(row.get(k)) for k in ('file', 'top', 'bottom', 'icon')]}
    return dict(out, retired=True) if row.get('off') else out


def bring(source, row, folder):
    """The theme's folder, made aside. OSError or ValueError when something is missing or is not what it should be."""
    from PIL import Image
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    if not re.fullmatch(r'theme-[0-9a-f]{12}\.zip', str(row.get('file'))):
        raise ValueError('not a theme file')
    with zipfile.ZipFile(io.BytesIO(source.read('/files/' + row['file']))) as z:
        for name, most in FILES.items():
            if name in z.namelist():
                if z.getinfo(name).file_size > most:
                    raise ValueError(name + ' is too large')
                with open(os.path.join(folder, name), 'wb') as f:
                    f.write(z.read(name))
    if not os.path.isfile(os.path.join(folder, 'body_LZ.bin')):
        raise ValueError('without body_LZ.bin')
    for key, size in (('top', (400, 240)), ('bottom', (320, 240)), ('icon', (48, 48))):
        if not re.fullmatch(r'/img/theme-[0-9a-f]{12}/\w+\.png', str(row.get(key))):
            raise ValueError('without pictures')
        with Image.open(io.BytesIO(source.read(row[key]))) as im:
            if im.size != size:
                raise ValueError('a picture has another size')
            im.convert('RGB').save(os.path.join(folder, key + '.png'))
    themes3ds.write_info(folder, info(row))


def sync(stores, log=print):
    """Makes this server's copy equal to the panels'. True when something changed; None if something has to be tried again."""
    rows, all_known = wanted(stores)
    os.makedirs(themes3ds.PANEL, exist_ok=True)
    here, ready, again = {}, {}, not all_known
    for name in os.listdir(themes3ds.PANEL):
        if re.fullmatch(r'panel-\d+', name):
            try:
                with open(os.path.join(themes3ds.PANEL, name, 'theme.json'), encoding='utf-8') as f:
                    here[int(name[6:])] = json.load(f)
            except (OSError, ValueError):
                here[int(name[6:])] = {}
    for number, (source, row) in rows.items():
        if here.get(number) != info(row):
            folder = os.path.join(themes3ds.PANEL, (NAME % number) + '.new')
            try:
                bring(source, row, folder)
                ready[number] = folder
            except (OSError, ValueError, KeyError, zipfile.BadZipFile, SyntaxError) as e:
                shutil.rmtree(folder, ignore_errors=True)
                again = True
                log(f'  theme {number} of the panel: {type(e).__name__}, it will be tried again')
    gone = [n for n in here if n not in rows] if all_known else []
    if ready or gone:
        def swap():
            for number in [*ready, *gone]:
                shutil.rmtree(os.path.join(themes3ds.PANEL, NAME % number), ignore_errors=True)
            for number, folder in ready.items():
                os.replace(folder, os.path.join(themes3ds.PANEL, NAME % number))
            with open(themes3ds.PANEL_STAMP, 'w', encoding='utf-8') as f:
                f.write(str(int(time.time())))
        themesoap3ds.renew(swap)
        log(f'  themes of the panel: {len(ready)} new or changed, {len(gone)} removed')
    return None if again else bool(ready or gone)


def watch(stores, log=print, every=20):
    """Packing takes seconds: it is done aside, not when a console asks."""
    def loop():
        seen = None
        while True:
            time.sleep(every)
            try:
                version = stores.load()
                if version != seen and sync(stores, log) is not None:
                    seen = version
            except Exception as e:  # noqa: BLE001 - the server goes on with the themes it has
                log(f'  themes of the panel: {type(e).__name__}')
    threading.Thread(target=loop, daemon=True).start()
