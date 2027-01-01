"""Build the eShop-U catalogue for the genuine Nintendo 3DS eShop from Universal-DB.

Universal-DB (https://db.universal-team.net) is the 3DS homebrew catalogue that Universal-Updater, the
eShop-U 3DS store page and the Wii U store's 3DS section already use. Only titles with a .cia download
are listed for now: the eShop installs them to the HOME Menu (the plugin downloads the CIA and installs
it with AM, like FBI). Each title keeps its own title ID (from its CIA's unique ID). Of the DS and DSi programs only
the ones chosen in DS are listed.

    python tools/build_catalog.py [--out tools/catalog] [--no-images] [--ds | --versions | --shots]
        --ds: only read the DS ones again; --versions: only what each CIA says of itself (title id and version);
        --shots: only the screenshots that are missing: the ones chosen in SHOTS and our own captures (tools/captures)

Writes OUT/catalog.json and OUT/i/<slug>-icon.jpg / -banner.jpg (the eShop shows JPEG pictures).
Needs Pillow for the pictures.
"""
import argparse, glob, io, json, os, re, shutil, struct, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

import dsi3ds

DB = 'https://db.universal-team.net/data/full.json'
UA = {'User-Agent': 'eShop-U catalogue builder'}
SKIP = {'firm', 'exploit'}
# Universal-DB category -> eShop-U directory (id, Spanish name; the eShop asks in the console's language)
CATEGORIES = [
    ('game', 2, 'Juegos', 'Juegos homebrew para Nintendo 3DS.'),
    ('app', 3, 'Aplicaciones', 'Aplicaciones para tu Nintendo 3DS.'),
    ('utility', 4, 'Utilidades', 'Herramientas y utilidades.'),
    ('emulator', 5, 'Emuladores', 'Emuladores de otras consolas.'),
    ('media', 6, 'Multimedia', 'Música, video y fotos.'),
    ('save-tool', 7, 'Gestión de datos', 'Copias de seguridad y gestión de datos guardados.'),
    ('plugin', 8, 'Plugins', 'Plugins y complementos.'),
    ('ds', 9, 'DS y DSi', 'Homebrew de Nintendo DS y DSi. Se instala en la memoria de la consola.'),
]
# DS and DSi programs: Universal-DB slug -> file and its 4 letter code; this server wraps them in a .cia (dsi3ds.py).
# They need a DSi part, a free licence, no pictures of commercial games, and to work without files next to them (NitroFS is not found in a program started from the HOME Menu). Codes that start
# with 9 are ours: no Nintendo program has them.
DS = {
    'wordle-ds': ('WordleDS.dsi', 'KWRA'),
    'parkinrampage': ('ParkingRampage.nds', '9PRA'),
    'pistol-pong-ds': ('Pistol-Pong-DS.nds', '9PPA'),
    'tic-tac-ds': ('tic-tac-ds.nds', '9TTA'),
    'dsi-camera': ('dsi-camera.nds', '9CMA'),
    'ds-micpassthrough': ('ds-micpassthrough.nds', '9MPA'),
}
# 3DS programs that are not listed, and why. Look at every new one before publishing: main() names them.
OUT = {
    'themezer-3ds': 'its authors have not agreed',
    'themora-3ds_theme_downloader': "it takes Themezer's themes",
    'balatro3ds': 'art and sound of a commercial game inside',
    'papas-pizzeria': 'a commercial game',
    'sonic-adventure-3ds': 'made from the code of a commercial game',
    'th06-3ds': 'th06-3ds-native is the same game',
    'sonic-mania': 'waits for the owner',
    'ukrayinizator-3ds2ds': "changes the console's system programs",
    '3ds-ua-hub': 'changes commercial games',
    'friend-auto-add-tool': "shares the console's friend code with strangers",
    'hackertyper3ds': 'has the title id of Castlevania II (Virtual Console)',
    'booru3ds': 'pictures from boards that nobody reviews',
    'flow3ds': 'waits for the owner',
    '3ds-ai-agent-tool': 'asks for keys of paid services, waits for the owner',
}
# Listed programs whose title id is also a game's: the console keeps only one of the two.
SAME_ID = {
    'snake2ds': 'Mighty Switch Force! (Japan)',
    'fastplaycoin': 'a Japanese game',
    '3ds-sorting': 'another game',
    'aurorachat-3ds': 'Kutar Magic Ball',
}
# Their pictures are not their own (a Nintendo look, a photo of a product, a commercial game): ours instead.
CAPTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'captures')
NO_PICTURES = {'tomodachi-life-save-editor', 'cyberplayer3ds', 'postal-1-3ds'}
# Screenshots of the programs that have none in Universal-DB: their authors' own, from each program's page. Looked at one
# by one: no art of commercial games, no record covers, nobody's data. Two addresses: the top screen and the bottom one.
SHOTS = {
    'pksm': [
        'https://i.imgur.com/2G7zbBH.png',
        'https://i.imgur.com/NaWoUIa.png',
        'https://i.imgur.com/0g7O9y7.png',
    ],
    '3dsdl': [
        'https://raw.githubusercontent.com/ankushKun/3dsDL/HEAD/docs/images/home.png',
        'https://raw.githubusercontent.com/ankushKun/3dsDL/HEAD/docs/images/downloading.png',
        'https://raw.githubusercontent.com/ankushKun/3dsDL/HEAD/docs/images/files.png',
        'https://raw.githubusercontent.com/ankushKun/3dsDL/HEAD/docs/images/titles.png',
    ],
    'fourthtube': [
        'https://raw.githubusercontent.com/windows-server-2003/ThirdTube/main/images/0.jpg',
    ],
    'cloudpoint': [
        'https://raw.githubusercontent.com/dwalker109/cloudpoint/HEAD/.github/cp_titles.png',
        'https://raw.githubusercontent.com/dwalker109/cloudpoint/HEAD/.github/cp_sync_ready.png',
        'https://raw.githubusercontent.com/dwalker109/cloudpoint/HEAD/.github/cp_sync_conflict.png',
    ],
    'battery_mark_for_3ds': [
        'https://user-images.githubusercontent.com/45873899/157168078-01f94697-6226-42f3-974f-bff92cd78b45.png',
    ],
    'inpost3ds': [
        'https://github.com/user-attachments/assets/1631fafe-878a-47a7-923b-4b32244c92ec',
    ],
    'craftus-reloaded': [
        'https://raw.githubusercontent.com/wiki/RSDuck/craftus_reloaded/screenshots/17t.png https://raw.githubusercontent.com/wiki/RSDuck/craftus_reloaded/screenshots/17b.png',
        'https://raw.githubusercontent.com/wiki/RSDuck/craftus_reloaded/screenshots/15t.png',
        'https://raw.githubusercontent.com/wiki/RSDuck/craftus_reloaded/screenshots/16t.png',
    ],
    'breadbox': [
        'https://raw.githubusercontent.com/BreadChaser/BreadBox/HEAD/docs/screenshots/customize.png',
    ],
    'line-for-3ds': [
        'https://raw.githubusercontent.com/Core-2-Extreme/Line_for_3DS/v2.0.0.1/screenshots/menu.png',
    ],
    '3dscookieclicker': [
        'https://raw.githubusercontent.com/Creckeryop/3dsCookieClicker/HEAD/record.gif',
    ],
    'maps-for-nintendo-3ds': [
        'https://raw.githubusercontent.com/Oldhimaster1/3ds-Google-Maps/HEAD/docs/media/rc3/globe.png',
        'https://raw.githubusercontent.com/Oldhimaster1/3ds-Google-Maps/HEAD/docs/media/rc3/terrain-live.png',
        'https://raw.githubusercontent.com/Oldhimaster1/3ds-Google-Maps/HEAD/docs/media/rc3/map-close.png',
    ],
    'canary3ds': [
        'https://raw.githubusercontent.com/narayanx/Canary3DS/HEAD/meta/filebrowser_screenshot_v1.0.0.png',
    ],
    'atticpad': [
        'https://raw.githubusercontent.com/atticpad/atticpad/HEAD/docs/img/3ds-session.png',
    ],
    'cybercamera': [
        'https://github.com/user-attachments/assets/88e4a578-9bc8-4be8-a942-6a28ea298241',
    ],
    '3ds_codedit': [
        'https://github.com/user-attachments/assets/bba5e02c-708a-48a5-81ce-03b3e19300d6',
        'https://github.com/user-attachments/assets/4b65aa40-94bf-48b8-986c-b2fe8d6f2f98',
    ],
    'dualplex': [
        'https://raw.githubusercontent.com/thoughts3rased/DualPlex/HEAD/screenshots/visualizer-top.png https://raw.githubusercontent.com/thoughts3rased/DualPlex/HEAD/screenshots/now-playing-controls-bottom.png',
    ],
    'pictorelay': [
        'https://raw.githubusercontent.com/ShinMikite/PictoRelay-3DS/HEAD/screenshots/chat.png',
        'https://raw.githubusercontent.com/ShinMikite/PictoRelay-3DS/HEAD/screenshots/draw.png',
    ],
    'block-blast-3ds': [
        'https://raw.githubusercontent.com/TheFilipcom4607/BlockBlast-3DS/HEAD/screenshots/title_top.png',
        'https://raw.githubusercontent.com/TheFilipcom4607/BlockBlast-3DS/HEAD/screenshots/over_top.png',
    ],
    'daemoon': [
        'https://raw.githubusercontent.com/mirusu400/DaeMoon/HEAD/docs/screenshots/3ds-settings.png',
    ],
    '3ds-random-game-launcher': [
        'https://raw.githubusercontent.com/selloa/3DS-Random-Game-Launcher/HEAD/meta/screenshot.png',
    ],
    'mars': [
        'https://raw.githubusercontent.com/BotRandomness/Mars3DS/HEAD/git-res/menu.gif',
        'https://raw.githubusercontent.com/BotRandomness/Mars3DS/HEAD/git-res/game.gif',
        'https://raw.githubusercontent.com/BotRandomness/Mars3DS/HEAD/git-res/gameplay.gif',
    ],
    'lynx3ds': [
        'https://github.com/user-attachments/assets/4cf7097d-d768-4379-9afd-becfc9d313b7',
        'https://github.com/user-attachments/assets/e406595b-9cc1-4951-bbb0-44e512894e58',
    ],
    '3dbbs': [
        'https://raw.githubusercontent.com/hmderdoc/3dBBS/HEAD/assets/screenshots/01-infocenter.gif',
        'https://raw.githubusercontent.com/hmderdoc/3dBBS/HEAD/assets/screenshots/03-grid-floor.gif',
        'https://raw.githubusercontent.com/hmderdoc/3dBBS/HEAD/assets/screenshots/04-avatars-chat.gif',
    ],
    'vibe-machine': [
        'https://raw.githubusercontent.com/noble1911/vibe-machine/HEAD/docs/images/sound.png',
        'https://raw.githubusercontent.com/noble1911/vibe-machine/HEAD/docs/images/synth-draw.png',
        'https://raw.githubusercontent.com/noble1911/vibe-machine/HEAD/docs/images/mix.png',
    ],
    '3ds-fbge-installer': [
        'https://raw.githubusercontent.com/AtexBg/fbge-installer/HEAD/pictures/mainMenu.bmp',
    ],
    'bred-editor': [
        'https://raw.githubusercontent.com/AtexBg/bred-editor/HEAD/pictures/mainmenu.png',
        'https://raw.githubusercontent.com/AtexBg/bred-editor/HEAD/pictures/pokestats.bmp',
    ],
    'aahead-unofficial-telegram': [
        'https://raw.githubusercontent.com/Memetrix/telegram-3ds/HEAD/docs/images/conversation.png',
        'https://raw.githubusercontent.com/Memetrix/telegram-3ds/HEAD/docs/images/light.png',
        'https://raw.githubusercontent.com/Memetrix/telegram-3ds/HEAD/docs/images/emoji.png',
        'https://raw.githubusercontent.com/Memetrix/telegram-3ds/HEAD/docs/images/dialogs.png',
    ],
    'blockamok-remix': [
        'https://raw.githubusercontent.com/Mode8fx/blockamok/HEAD/screenshot-widescreen.png',
    ],
    'dssh': [
        'https://raw.githubusercontent.com/Fishason/DSSH/HEAD/docs/media/poster.jpg',
    ],
    'hermes-3ds': [
        'https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/01-chat.png#80,252,800,480 https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/01-chat.png#160,804,640,480',
        'https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/02-voice.png#80,252,800,480 https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/02-voice.png#160,804,640,480',
        'https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/03-camera.png#80,252,800,480 https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/03-camera.png#160,804,640,480',
        'https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/06-control.png#80,252,800,480 https://raw.githubusercontent.com/rndaom/Hermes3DS/HEAD/docs/media/screens/06-control.png#160,804,640,480',
    ],
    'mail3ds': [
        'https://raw.githubusercontent.com/BladeWheat/Mail3DS/HEAD/screenshots/01-accounts.png#118,64,534,320 https://raw.githubusercontent.com/BladeWheat/Mail3DS/HEAD/screenshots/01-accounts.png#172,474,427,320',
    ],
    'mivf-player': [
        'https://raw.githubusercontent.com/Oldhimaster1/MIVF/HEAD/docs/images/azahar/azahar_library_top.png https://raw.githubusercontent.com/Oldhimaster1/MIVF/HEAD/docs/images/azahar/azahar_library_bot.png',
    ],
    'noteroom': [
        'https://raw.githubusercontent.com/SprtnDio/NoteRoom/HEAD/images/NoteRoom_05.04.26_04.23.24.693.png',
        'https://raw.githubusercontent.com/SprtnDio/NoteRoom/HEAD/images/NoteRoom_05.04.26_04.21.54.546.png',
    ],
    'resharp3ds': [
        'https://github.com/user-attachments/assets/b2cb4130-4031-4ebe-82b8-81a6ff7dcc66#922,82,740,444 https://github.com/user-attachments/assets/b2cb4130-4031-4ebe-82b8-81a6ff7dcc66#996,526,592,444',
    ],
    'roku-remote-3ds': [
        'https://raw.githubusercontent.com/nohsaidnottoplay-blip/Roku-Remote-3DS/HEAD/Screen-preview.png#10,30,400,240 https://raw.githubusercontent.com/nohsaidnottoplay-blip/Roku-Remote-3DS/HEAD/Screen-preview.png#50,290,320,240',
        'https://raw.githubusercontent.com/nohsaidnottoplay-blip/Roku-Remote-3DS/HEAD/Screen-preview.png#430,30,400,240 https://raw.githubusercontent.com/nohsaidnottoplay-blip/Roku-Remote-3DS/HEAD/Screen-preview.png#470,290,320,240',
    ],
    'topos_3ds-video-player': [
        'https://raw.githubusercontent.com/mockmodular/topos_3ds-video-player/HEAD/screenshots/multiple_audio_tracks.png',
        'https://raw.githubusercontent.com/mockmodular/topos_3ds-video-player/HEAD/screenshots/night_mode.png',
    ],
    'trekt_3d': [
        'https://raw.githubusercontent.com/Manurocker95/TRekt_3D/HEAD/Screenshots/TitleScreen.png',
        'https://raw.githubusercontent.com/Manurocker95/TRekt_3D/HEAD/Screenshots/Game.png',
    ],
}
# Ours, for those without a description in Universal-DB.
TEXT = {
    'ioquake3ds': 'OpenArena, a free first person shooter, on ioquake3 for the 3DS. It needs the data files of OpenArena on the SD card: see the page of the project.',
    'tomodachi-life-save-editor': 'Edits the saved game of your own copy of Tomodachi Life, from a cartridge or from the SD card. It makes a backup before the first change.',
}
BASE_ID = 50010000000000          # eShop content ids (14 digits): BASE_ID + the CIA's unique id
DS_BASE_ID = 50020000000000       # the same for DS programs, with their code as a number
B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'


def fetch(url, timeout=60):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def plain(text, limit):
    """Universal-DB descriptions are Markdown; the eShop shows plain text."""
    t = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', text or '')
    t = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', t)
    t = re.sub(r'<[^>]+>', '', t)
    t = re.sub(r'[#*_`>]+', '', t)
    t = re.sub(r'\n{3,}', '\n\n', t).strip()
    return t[:limit].rstrip() + ('…' if len(t) > limit else '')


def product_code(uid):
    s = ''
    for _ in range(4):
        s, uid = B32[uid % 32] + s, uid // 32
    return 'CTR-N-' + s


def common(x, name, f):
    return {
        'slug': x['slug'],
        'name': (x.get('title') or x['slug'])[:60],
        'author': (x.get('author') or 'Homebrew')[:40],
        'description': (f"Note: it has the same title ID as {SAME_ID[x['slug']]}. Do not install it if you have that game.\n\n"
                        if x['slug'] in SAME_ID else '') +
                       (plain(x.get('long_description') or x.get('description'), 1500)
                        or plain(x.get('description'), 1500) or TEXT.get(x['slug'], '')),
        'categories': [c for c in x.get('categories') or [] if c in {k for k, *_ in CATEGORIES}],
        'version': x.get('version') or '',
        'updated': (x.get('updated') or x.get('created') or '')[:10],
        'created': (x.get('created') or '')[:10],
        'stars': x.get('stars') or 0,
        'license': x.get('license_name') or '',
        'source': x.get('source') or '',
        'cia': f['url'], 'cia_name': name, 'size': f.get('size') or 0,
        'icon_src': '' if x['slug'] in NO_PICTURES else x.get('icon') or '',
        'banner_src': '' if x['slug'] in NO_PICTURES else x.get('image') or '',
        'shot_src': [s['url'] for s in x.get('screenshots') or []
                     if isinstance(s, dict) and str(s.get('url', '')).startswith('https://')][:4] or SHOTS.get(x['slug'], []),
    }


def build_ds(raw):
    items = []
    for x in raw:
        name, code = DS.get(x.get('slug')) or ('', '')
        f = (x.get('downloads') or {}).get(name)
        if not name:
            continue
        if not isinstance(f, dict) or not str(f.get('url', '')).startswith('https://'):
            print(f"  {x['slug']}: no {name} any more", file=sys.stderr)
            continue
        it = common(x, name, f)
        it.update({'id': DS_BASE_ID + (dsi3ds.title_id(code) & 0xFFFFFFFF), 'title_id': '%016X' % dsi3ds.title_id(code),
                   'product_code': 'TWL-N-' + code, 'categories': ['ds'] + it['categories'],
                   'ds_code': code, 'size': dsi3ds.cia_size(it['size'])})
        items.append(it)
    return items


def build(raw):
    items, seen, unknown = [], set(), []
    for x in raw:
        if '3ds' not in [str(s).lower() for s in x.get('systems') or []]:
            continue
        if SKIP & set(x.get('categories') or []) or not x.get('slug') or x['slug'] in OUT:
            continue
        cias = [(n, f) for n, f in (x.get('downloads') or {}).items()
                if n.lower().endswith('.cia') and isinstance(f, dict) and str(f.get('url', '')).startswith('https://')]
        uids = [u for u in x.get('unique_ids') or [] if isinstance(u, int) and 0 < u < 0x100000]
        if not cias:
            continue
        if not uids or uids[0] in seen:
            unknown.append((x, *cias[0]))
            continue
        uid = uids[0]
        seen.add(uid)
        name, f = cias[0]
        items.append({
            'id': BASE_ID + uid,
            'title_id': '%016X' % (0x0004000000000000 | (uid << 8)),
            'product_code': product_code(uid), **common(x, name, f),
        })
    # Universal-DB does not know the id of these, or gives one that is taken: the CIA says it. Not the ones that are not
    # 3DS programs (they go to the console's memory), nor two with the same id.
    for x, name, f in unknown:
        try:
            tid = cia_title(f['url'])[0]
        except Exception as e:  # noqa: BLE001 - one program less
            print(f"  {x['slug']}: {e}", file=sys.stderr)
            continue
        uid = tid >> 8 & 0xFFFFFF
        if tid >> 32 != 0x00040000 or uid in seen:
            print(f"  {x['slug']}: left out, title id {tid:016X}")
            continue
        seen.add(uid)
        items.append({'id': BASE_ID + uid, 'title_id': f'{tid:016X}', 'product_code': product_code(uid), **common(x, name, f)})
    items.sort(key=lambda it: -it['stars'])
    return items


def cia_title(url):
    """(title id, title version) of a CIA, reading only the start of the file."""
    def part(at, n):
        head = dict(UA, Range=f'bytes={at}-{at + n - 1}')
        with urllib.request.urlopen(urllib.request.Request(url, headers=head), timeout=25) as r:
            if at and r.status != 206:
                raise OSError('the server sends no parts')
            return r.read(n)
    pad = lambda n: (n + 63) & ~63
    certs, ticket = struct.unpack_from('<II', part(0, 32), 8)
    tmd = part(pad(0x2020) + pad(certs) + pad(ticket), 0x300)
    body = 4 + {0x10003: 0x23C, 0x10004: 0x13C, 0x10005: 0x7C}[struct.unpack_from('>I', tmd)[0]]
    return struct.unpack_from('>Q', tmd, body + 0x4C)[0], struct.unpack_from('>H', tmd, body + 0x9C)[0]


def versions(items):
    """title_version, for the eShop's "Updates". And the CIA's own title id where Universal-DB's list has another one:
    the eShop looks for the program by it once installed."""
    def one(it):
        try:
            return cia_title(it['cia'])
        except Exception as e:  # noqa: BLE001 - one file less with a version
            print(f"  {it['slug']}: {e}", file=sys.stderr)
    todo = [it for it in items if 'ds' not in it['categories']]
    with ThreadPoolExecutor(12) as pool:
        got = list(pool.map(one, todo))
    ids, tids = {it['id'] for it in items}, {it['title_id'] for it in items}
    for it, r in zip(todo, got):
        if not r:
            continue
        it['title_version'] = r[1]
        tid, cid = '%016X' % r[0], BASE_ID + (r[0] >> 8 & 0xFFFFFF)
        if tid == it['title_id'] or r[0] >> 32 != 0x00040000 or tid in tids or (cid != it['id'] and cid in ids):
            continue
        print(f"  {it['slug']}: {it['title_id']} -> {tid}")
        ids.add(cid)
        tids.add(tid)
        it.update({'id': cid, 'title_id': tid, 'product_code': product_code(r[0] >> 8 & 0xFFFFFF)})


def picture(src, out, size, mode):
    """Download a picture and save it as JPEG. mode 'icon': square, 'banner': fit inside size. If its site does not answer,
    the one from the last time stays."""
    last = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'catalog', 'i', os.path.basename(out))
    from PIL import Image
    try:
        im = Image.open(io.BytesIO(fetch(src, 30)))
        im.seek(0)
        frames = getattr(im, 'n_frames', 1)
        if frames > 1 and im.convert('RGB').getcolors(4):     # it starts empty: the frame with the most in it
            def colours(k):
                im.seek(k)
                return len(im.convert('RGB').getcolors(1 << 24))
            im.seek(max(range(min(frames, 60)), key=colours))
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        im = Image.alpha_composite(bg, im).convert('RGB')
        if mode == 'icon':
            # 48x48 like a 3DS icon: the download screen draws other sizes garbled
            im = im.resize(size, Image.NEAREST if im.width == 48 else Image.LANCZOS)
        else:
            im.thumbnail(size, Image.LANCZOS)
        im.save(out, 'JPEG', quality=88)
        return True
    except Exception as e:
        print(f'  picture {src}: {e}', file=sys.stderr)
        if not os.path.exists(last):
            return False
        if not os.path.exists(out):
            shutil.copyfile(last, out)
        return True


def captures(slug):
    """Our own captures of the program running (tools/captures/<slug>-<n>.png), for the ones with no picture anywhere."""
    return sorted(glob.glob(os.path.join(CAPTURES, glob.escape(slug) + '-[0-9].png')))


def screenshot(src, out_upper, out_lower):
    """A 3DS screenshot (top screen above the bottom one, or the top one alone) -> 400x240 / 320x240 JPEGs."""
    from PIL import Image
    try:
        if os.path.exists(src):                       # one of our captures: the exact pixels of both screens
            im = Image.open(src).convert('RGB')
            im.crop((0, 0, 400, 240)).save(out_upper, 'JPEG', quality=88)
            if im.height > 240:
                im.crop((40, 240, 360, 480)).save(out_lower, 'JPEG', quality=88)
            return im.height > 240

        def load(s):                                  # "address#x,y,width,height" takes only that part of the picture
            url, _, part = s.partition('#')
            im = Image.open(io.BytesIO(fetch(url, 30)))
            im.seek(getattr(im, 'n_frames', 1) // 2)
            if part:
                x, y, w, h = map(int, part.split(','))
                im = im.convert('RGB').crop((x, y, x + w, y + h))
            return im
        im, *below = [load(s) for s in src.split()]
        im = im.convert('RGB')
        w, h = im.size
        lower = below[0].convert('RGB') if below else None
        if (w, h) == (432, 528):                      # both, with a frame of 16 around each
            upper, lower = im.crop((16, 16, 416, 256)), im.crop((56, 272, 376, 512))
        elif (w, h) in ((400, 496), (800, 976)):     # both, with 16 between them
            upper, lower = im.crop((0, 0, w, w * 3 // 5)), im.crop((w // 10, h - w * 3 // 5, w - w // 10, h))
        elif w * 2 == h or abs(w / h - 5 / 6) < .01:  # both screens, top above bottom
            upper = im.crop((0, 0, w, h // 2))
            lower = im.crop((w // 10, h // 2, w - w // 10, h))
        elif w * 3 == h * 2:                          # a DS's two screens, 4:3 each
            upper = Image.new('RGB', (400, 240))
            upper.paste(im.crop((0, 0, w, h // 2)).resize((320, 240), Image.LANCZOS), (40, 0))
            lower = im.crop((0, h // 2, w, h))
        elif abs(w / h - 5 / 3) > .2:                 # another shape (a console held upright): as it is, on black
            im.thumbnail((400, 240), Image.LANCZOS)
            upper = Image.new('RGB', (400, 240))
            upper.paste(im, ((400 - im.width) // 2, (240 - im.height) // 2))
        else:
            upper = im
        upper = upper.resize((400, 240), Image.LANCZOS)
        upper.save(out_upper, 'JPEG', quality=88)
        if lower is not None:
            lower.resize((320, 240), Image.LANCZOS).save(out_lower, 'JPEG', quality=88)
        return lower is not None
    except Exception as e:
        print(f'  screenshot {src}: {e}', file=sys.stderr)
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'catalog'))
    ap.add_argument('--no-images', action='store_true')
    ap.add_argument('--ds', action='store_true', help='keep the 3DS programs as they are')
    ap.add_argument('--shots', action='store_true', help='only the screenshots that are missing')
    ap.add_argument('--versions', action='store_true', help='only read the CIAs again')
    a = ap.parse_args()
    if a.versions:
        path = os.path.join(a.out, 'catalog.json')
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        versions(d['items'])
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        return
    os.makedirs(os.path.join(a.out, 'i'), exist_ok=True)

    def shots(it):
        it['shots'] = []
        for n, src in enumerate(it['shot_src'] or captures(it['slug'])):
            up, lo = f"{it['slug']}-s{n}u.jpg", f"{it['slug']}-s{n}l.jpg"
            r = screenshot(src, os.path.join(a.out, 'i', up), os.path.join(a.out, 'i', lo))
            if r is not None:
                it['shots'].append({'upper': up, 'lower': lo if r else ''})
    if a.shots:
        path = os.path.join(a.out, 'catalog.json')
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        todo = [it for it in d['items'] if not it.get('shots') and (it['slug'] in SHOTS or captures(it['slug']))]
        for it in todo:
            it['shot_src'] = SHOTS.get(it['slug'], [])
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(shots, todo))
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        print('with screenshots now:', ', '.join(it['slug'] for it in todo if it['shots']) or 'none')
        return
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'catalog', 'catalog.json')
    before = set()
    if os.path.exists(here):
        with open(here, encoding='utf-8') as f:
            before = {it['slug'] for it in json.load(f)['items']}
    print('Universal-DB…')
    raw, kept = json.loads(fetch(DB)), []
    items = build_ds(raw)
    print(f'{len(items)} DS titles')
    if a.ds:
        with open(os.path.join(a.out, 'catalog.json'), encoding='utf-8') as f:
            kept = [it for it in json.load(f)['items'] if 'ds' not in it['categories']]
    else:
        items += build(raw)
        print(f'{len(items)} titles in all')
    if not a.no_images:
        def pics(it):
            ok_i = it['icon_src'] and picture(it['icon_src'], os.path.join(a.out, 'i', it['slug'] + '-icon.jpg'), (48, 48), 'icon')
            ok_b = it['banner_src'] and picture(it['banner_src'], os.path.join(a.out, 'i', it['slug'] + '-banner.jpg'), (400, 240), 'banner')
            it['icon'] = it['slug'] + '-icon.jpg' if ok_i else ''
            it['banner'] = it['slug'] + '-banner.jpg' if ok_b else ''
            shots(it)
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(pics, items))
    if not a.ds:
        versions(items)
    items = sorted(kept + items, key=lambda it: -it['stars'])
    cats = [{'key': k, 'id': i, 'name': n, 'description': d, 'count': sum(k in it['categories'] for it in items)}
            for k, i, n, d in CATEGORIES]
    with open(os.path.join(a.out, 'catalog.json'), 'w', encoding='utf-8') as f:
        json.dump({'v': 1, 'at': int(time.time()), 'source': 'Universal-DB (db.universal-team.net)',
                   'categories': cats, 'items': items}, f, ensure_ascii=False, indent=1)
    now = {it['slug'] for it in items}
    print('new, look at them:', ', '.join(sorted(now - before)) or 'none')
    print('gone:', ', '.join(sorted(before - now)) or 'none')
    print('done:', os.path.join(a.out, 'catalog.json'))


if __name__ == '__main__':
    sys.exit(main())
