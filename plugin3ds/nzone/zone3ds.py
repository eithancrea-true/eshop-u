"""eShop-U Zone: the pages of the Nintendo Zone app, made from the same catalogue, themes and news as the 3DS eShop.

  python nzone/zone3ds.py --host ADDRESS --cert CERT_FOLDER [--store STORE_FOLDER]     only the Zone, https on port 443
  (tools/dev_server.py answers the Zone too)

The look follows the North American pages of 2011: "WELCOME TO" over the wordmark and a world of squares on the top
screen; two banners with a caption, three buttons with a grey icon and "About" on the bottom one. All of it is drawn
here: nothing of Nintendo's is copied.

The owner's own Zone: zone.json in the store folder, all of it optional:
  {"name": "My Zone", "welcome": "WELCOME TO", "color": "#00a8c6", "announce": true,
   "zones": [{"name": "A friend's Zone", "host": "zone.example.com"}]}

The app's browser (NintendoZoneViewer) is an old one, so what was learned on a real 3DS matters:
  - only https:// addresses, and only port 443: anything else ends in error 013-8404 with nothing sent
  - a link names two pages, "top screen,bottom screen"; one class for each element, never two
  - <title> of the top page is written in the status bar; <eshop_jump titleid="..."> opens a program in the eShop
Text is drawn into each page's picture: the same look everywhere, whatever the program's name has.
The app asks for /ds/service/index.cgi?page=tb_index (bottom) and tb_index_up (top); the rest of that address carries
data of the console: only page= is read, and nothing of it is logged.
"""
import argparse, datetime, functools, hashlib, html, http.server, io, json, math, os, re, ssl, sys, threading, time, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(os.path.dirname(HERE), 'tools')
sys.path[:0] = [TOOLS, HERE]
from PIL import Image, ImageDraw, ImageFilter, ImageFont     # noqa: E402
import locale3ds, themes3ds, zonepeers                       # noqa: E402

TOP, BOTTOM = (400, 220), (320, 212)
INK, SOFT, FAINT = '#565c61', '#8b9297', '#c9ced2'
BLUE, ORANGE, CYAN, GREEN = '#4f86c6', '#f29a2e', '#25b1cf', '#4fae4a'
ROWS = 4                 # rows in one page of a list
MOST = 40                # rows in "What's New"
NETPASS = 'gitlab.com/3ds-netpass/netpass'      # StreetPass over the internet, by its authors; found by its source
GROUPS = [('Games', 'game', BLUE, ('game',)), ('Applications', 'app', ORANGE, ('app', 'media')),
          ('Emulators', 'emulator', CYAN, ('emulator',)), ('Utilities', 'utility', GREEN, ('utility', 'save-tool', 'plugin'))]
# The pick of the week is the front page's picture: no brands of others there
BRANDS = re.compile(r'pok[eé]?mon|mario|zelda|kirby|sonic|metroid|animal crossing|smash|nintendo|disney|minecraft|undertale|tetris|doom|diablo|portal|lego|crash|conker', re.I)


@functools.lru_cache(None)
def light(size):
    for f in ('segoeuil.ttf', 'segoeui.ttf', 'Ubuntu-L.ttf', 'DejaVuSans-ExtraLight.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


@functools.lru_cache(None)
def font(size, bold=True):
    for f in ('segoeuib.ttf', 'arialbd.ttf', 'DejaVuSans-Bold.ttf') if bold else ('segoeui.ttf', 'arial.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def cut(text, f, width):
    """One line, with "..." when it is too long."""
    text = re.sub(r'\s+', ' ', text or '').strip()
    if f.getlength(text) <= width:
        return text
    while text and f.getlength(text + '…') > width:
        text = text[:-1]
    return text.rstrip() + '…'


def wrap(text, f, width, lines):
    """At most `lines` lines, broken at words; the last one ends in "..." when there is more."""
    out = []
    for part in (text or '').split('\n'):
        words, row = part.split(), ''
        while words:
            more = (row + ' ' + words[0]).strip()
            if f.getlength(more) <= width or not row:
                row = more
                words.pop(0)
            else:
                out.append(row)
                row = ''
        out.append(row)
    while out and not out[-1]:
        out.pop()
    if len(out) > lines:
        out = out[:lines - 1] + [cut(' '.join(out[lines - 1:]), f, width)]
    return [cut(r, f, width) for r in out]


def paste(im, picture, box, radius=6):
    """A picture that fills the box, with round corners; a logo (another shape) is shown whole, on white."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    screen = 1.6 < picture.width / picture.height < 1.7          # a console's screen: always fills
    if not screen and not 0.85 < picture.width * h / (picture.height * w) < 1.12:
        k = min(w / picture.width, h / picture.height)
        p = picture.convert('RGB').resize((max(1, round(picture.width * k)), max(1, round(picture.height * k))), Image.LANCZOS)
        picture = Image.new('RGB', (w, h), 'white')
        picture.paste(p, ((w - p.width) // 2, (h - p.height) // 2))
    k = max(w / picture.width, h / picture.height)
    p = picture.convert('RGB').resize((max(w, round(picture.width * k)), max(h, round(picture.height * k))), Image.LANCZOS)
    x, y = (p.width - w) // 2, (p.height - h) // 2
    mask = Image.new('L', (w * 3, h * 3), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w * 3 - 1, h * 3 - 1), radius * 3, fill=255)
    im.paste(p.crop((x, y, x + w, y + h)), (x0, y0), mask.resize((w, h), Image.LANCZOS))


def grid(size):
    """The bottom screen's paper: white, with squares that can hardly be seen."""
    im = Image.new('RGB', size, '#fbfcfc')
    d = ImageDraw.Draw(im)
    for x in range(0, size[0], 8):
        d.line((x, 0, x, size[1]), fill='#f3f6f7')
    for y in range(0, size[1], 8):
        d.line((0, y, size[0], y), fill='#f3f6f7')
    return im


def tile(im, box, line='#e2e6e8', radius=5):
    """A white card with a soft shadow."""
    x0, y0, x1, y1 = box
    shade = Image.new('L', im.size, 0)
    ImageDraw.Draw(shade).rounded_rectangle((x0, y0 + 2, x1, y1 + 2), radius, fill=80)
    im.paste(Image.new('RGB', im.size, '#9aa5ab'), (0, 0), shade.filter(ImageFilter.GaussianBlur(2.2)))
    ImageDraw.Draw(im).rounded_rectangle(box, radius, fill='#fefefe', outline=line)


def waves(d, x, y, s, color, w):
    """A dot with waves at both sides."""
    d.ellipse((x - s * .16, y - s * .16, x + s * .16, y + s * .16), fill=color)
    for r in (.42, .72):
        for a in (-42, 138):
            d.arc((x - s * r, y - s * r, x + s * r, y + s * r), a, a + 84, fill=color, width=w)


def shade(color, k):
    """The colour, darker (k < 1) or closer to white (k > 1)."""
    c = [int(color[i:i + 2], 16) for i in (1, 3, 5)]
    return tuple(int(v * k) if k <= 1 else int(255 - (255 - v) * (2 - k)) for v in c)


@functools.lru_cache(4)
def world(color):
    """The background of the first page: a world of squares with a small white town on it."""
    k = 3
    w, h = TOP[0] * k, TOP[1] * k
    im = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(im)
    for y in range(h):
        v = int(255 - 26 * y / h)
        d.line((0, y, w, y), fill=(v, v, min(255, v + 3)))
    cx, cy, r = w / 2, h * 2.95, h * 2.17                 # a big ball, of which only the top is seen
    town = Image.new('RGB', im.size, 'white')
    mask = Image.new('L', im.size, 0)
    m = ImageDraw.Draw(mask)
    x, n = -20, 0
    while x < w:
        bw, bh = 30 + n * 37 % 40, 24 + n * 53 % 62
        y = cy - math.sqrt(max(0, r * r - (x + bw / 2 - cx) ** 2))
        if n % 4 == 3:
            m.ellipse((x, y - 44, x + 34, y + 4), fill=190)
        else:
            m.rectangle((x, y - bh, x + bw, y + 12), fill=215)
            for wy in range(int(y - bh + 9), int(y - 8), 15):
                for wx in range(int(x + 7), int(x + bw - 8), 13):
                    m.rectangle((wx, wy, wx + 6, wy + 7), fill=120)
        x, n = x + bw + 14 + n * 29 % 34, n + 1
    glow = mask.filter(ImageFilter.GaussianBlur(5))
    im.paste(Image.new('RGB', im.size, '#cfe6ec'), (0, 0), glow)
    im.paste(town, (0, 0), mask)
    ball = Image.new('L', im.size, 0)
    ImageDraw.Draw(ball).ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
    skin = Image.new('RGB', im.size)
    s = ImageDraw.Draw(skin)
    for y in range(h):
        s.line((0, y, w, y), fill=shade(color, 1.35 - .35 * max(0, y / h - .75) * 4))
    line = shade(color, 1.75)
    for i in range(1, 9):
        rr = r - (i * i * 2.6 + i * 12)
        s.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=line, width=4)
    for a in range(-60, 61, 3):
        t = math.radians(a)
        s.line((cx + math.sin(t) * r * .5, cy - math.cos(t) * r * .5, cx + math.sin(t * 1.02) * r, cy - math.cos(t * 1.02) * r), fill=line, width=4)
    im.paste(skin, (0, 0), ball)
    return im.resize(TOP, Image.LANCZOS)


def wordmark(im, name, y, color, welcome='', most=300):
    """The zone's name in thin letters, waves over its start and its reflection fading below."""
    k = 3
    size = 48
    while size > 16 and light(size).getlength(name) > most:
        size -= 1
    f = light(size * k)
    w = int(f.getlength(name))
    a = Image.new('RGBA', (w + 40 * k, 2 * size * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(a)
    d.text((20 * k, size * k), name, font=f, fill='#6a7076', anchor='ls', stroke_width=1, stroke_fill='#6a7076')
    lw, lh = a.width // k, a.height // k
    small = a.resize((lw, lh), Image.LANCZOS)
    x = (im.width - lw) // 2
    im.paste(small, (x, y - size), small)
    mirror = small.crop((0, 0, lw, size)).transpose(Image.FLIP_TOP_BOTTOM)
    fade = Image.new('L', mirror.size, 0)
    fd = ImageDraw.Draw(fade)
    for i in range(size):
        fd.line((0, i, lw, i), fill=max(0, int(70 - i * 5)))
    alpha = Image.composite(mirror.getchannel('A'), Image.new('L', mirror.size, 0), fade)
    im.paste(Image.new('RGB', mirror.size, '#8d959b'), (x, y + 3), alpha)
    b = Image.new('RGBA', (32 * k, 32 * k), (0, 0, 0, 0))
    waves(ImageDraw.Draw(b), 16 * k, 16 * k, 14 * k, color, 2 * k)
    b = b.resize((32, 32), Image.LANCZOS)
    im.paste(b, (x + 20 + int(light(size).getlength(name[:1]) / 2) - 16, y - int(size * .82) - 18), b)
    if welcome:
        ImageDraw.Draw(im).text((im.width / 2, y - size - 6), welcome, font=font(15), fill='#8f979d', anchor='ms')


def bar(im, title, right=''):
    """The strip with the page's name."""
    d = ImageDraw.Draw(im)
    w = im.width
    for y in range(23):
        v = int(250 - y * .9)
        d.line((0, y, w, y), fill=(v, v, v + 3))
    d.line((0, 23, w, 23), fill='#c5cbce')
    room = w - 20 - (font(11).getlength(right) + 10 if right else 0)
    d.text((10, 11), cut(title, font(13), room), font=font(13), fill=INK, anchor='lm')
    if right:
        d.text((w - 10, 11), right, font=font(11), fill=SOFT, anchor='rm')


def icon(im, kind, cx, cy, s, color='#8b9297'):
    """Our own small drawings for the buttons, drawn large and reduced."""
    k = 4
    a = Image.new('RGBA', (s * k, s * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(a)
    u = s * k / 24
    p = lambda *v: tuple(n * u for n in v)
    if kind == 'new':
        d.polygon([(12 * u + (11 if i % 2 == 0 else 4.8) * u * math.sin(i * math.pi / 5),
                    12.5 * u - (11 if i % 2 == 0 else 4.8) * u * math.cos(i * math.pi / 5)) for i in range(10)], fill=color)
    elif kind == 'explore':                       # a console, open
        d.rounded_rectangle(p(3, 2, 21, 11.5), 2 * u, fill=color)
        d.rectangle(p(7, 4, 17, 9.5), fill='#fefefe')
        d.rounded_rectangle(p(3, 12.5, 21, 22), 2 * u, fill=color)
        d.rectangle(p(8, 14.5, 16, 20), fill='#fefefe')
        d.ellipse(p(4.5, 15.5, 6.8, 17.8), fill='#fefefe')
        d.ellipse(p(17.3, 15.5, 19.6, 17.8), fill='#fefefe')
    elif kind == 'pass':                          # two people and a wave
        for x in (7, 17):
            d.ellipse(p(x - 3, 7, x + 3, 13), fill=color)
            d.pieslice(p(x - 5, 14, x + 5, 30), 180, 360, fill=color)
        d.arc(p(6, 1, 18, 13), 225, 315, fill=color, width=int(1.8 * u))
    elif kind == 'about':
        d.ellipse(p(2, 2, 22, 22), outline=color, width=int(2 * u))
        d.ellipse(p(10.6, 6, 13.4, 8.8), fill=color)
        d.rectangle(p(10.8, 10.4, 13.2, 17.6), fill=color)
    elif kind == 'zone':
        waves(d, 12 * u, 9 * u, 14 * u, color, int(2 * u))
        d.rectangle(p(11, 9, 13, 23), fill=color)
    elif kind == 'note':
        d.rounded_rectangle(p(1, 3, 23, 17), 3 * u, fill=color)
        d.polygon(p(6, 16, 13, 16, 6, 23), fill=color)
        for y in (7, 11):
            d.rectangle(p(5, y, 19, y + 1.6), fill='#fefefe')
    elif kind in ('left', 'right'):
        t = p(6, 12, 16, 3, 16, 21) if kind == 'left' else p(18, 12, 8, 3, 8, 21)
        d.polygon(t, fill=color)
    a = a.resize((s, s), Image.LANCZOS)
    im.paste(a, (int(cx - s / 2), int(cy - s / 2)), a)


def gloss(size, color):
    """A coloured button: lighter on top, with a bright edge."""
    w, h = size
    im = Image.new('RGB', size)
    d = ImageDraw.Draw(im)
    for y in range(h):
        d.line((0, y, w, y), fill=shade(color, 1.42 - .5 * y / h if y < h * .5 else 1 - .22 * (y / h - .5)))
    d.rectangle((0, 0, w - 1, h - 1), outline=shade(color, .62))
    d.rectangle((1, 1, w - 2, h - 2), outline=shade(color, 1.6))
    return im


def button(im, box, text, color, size=17):
    im.paste(gloss((box[2] - box[0], box[3] - box[1]), color), box[:2])
    ImageDraw.Draw(im).text(((box[0] + box[2]) / 2, (box[1] + box[3]) / 2 - 1), text, font=font(size), fill='white', anchor='mm',
                            stroke_width=1, stroke_fill=shade(color, .62))


def jpeg(im):
    out = io.BytesIO()
    im.convert('RGB').save(out, 'JPEG', quality=91, subsampling=0)
    return out.getvalue()


def read_settings(folder):
    """The owner's zone.json, only what is known and well written."""
    try:
        with open(os.path.join(folder, 'zone.json'), encoding='utf-8-sig') as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {}
    d = d if isinstance(d, dict) else {}
    color = d.get('color')
    zones = d.get('zones')
    return {'name': zonepeers.clean(d.get('name')) or 'eShop-U Zone', 'welcome': zonepeers.clean(d.get('welcome', 'WELCOME TO')),
            'color': color if isinstance(color, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', color) else '#00a8c6',
            'announce': d.get('announce', True) is not False, 'zones': zones if isinstance(zones, list) else []}


class Zone:
    def __init__(self, catalog, stores, host, settings=None, peers=True, log=print):
        self.catalog, self.stores, self.host, self.base = catalog, stores, host, f'https://{host}/zone'
        self.set = settings or read_settings('')
        self.lock, self.made, self.stamp = threading.RLock(), {}, None
        self.peers = zonepeers.Peers(host, self.set['name'], self.set['zones'], self.set['announce'] and peers, log) if peers else None

    # ---- what there is ----
    def new(self):
        items = [it for it in self.catalog.items if not it.get('self')]
        return sorted(items, key=lambda it: (it['updated'] or it['created'] or ''), reverse=True)

    def group(self, key):
        keys = next(g[3] for g in GROUPS if g[1] == key)
        return sorted((it for it in self.catalog.items if set(keys) & set(it['categories'])), key=lambda it: it['name'].lower())

    def netpass(self):
        return next((it for it in self.catalog.items if NETPASS in (it.get('source') or '')), None)

    def zones(self):
        return self.peers.zones() if self.peers else []

    def lively(self, it):
        """Whether its screen is worth the front page (not a black one with some text)."""
        p = self.art(it)
        if not p:
            return False
        px = list(p.resize((40, 24)).convert('HSV').getdata())
        return sum(c[2] > 90 and c[1] > 50 for c in px) > len(px) * 0.35

    def pick(self):
        """Another program each week, with a nice picture."""
        good = sorted((it for it in self.catalog.items if it.get('shots') and not it.get('self') and 'ds' not in it['categories']
                       and not BRANDS.search(it['name'] + ' ' + (it['description'] or ''))), key=lambda it: it['id'])
        year, week, _ = datetime.date.today().isocalendar()
        week = int(hashlib.sha256(f'{year}-{week}'.encode()).hexdigest(), 16)
        for n in range(len(good)):
            if self.lively(good[(week + n) % len(good)]):
                return good[(week + n) % len(good)]
        return (self.new() or [None])[0]

    def news(self):
        return self.stores.news('en')['news']['news_entry'] if self.stores else []

    def picture(self, name):
        """A picture of the catalogue or of the owner's programs, or None."""
        if not name:
            return None
        own = self.stores.jpeg(name) if self.stores else None
        try:
            return Image.open(io.BytesIO(own) if own else os.path.join(TOOLS, 'catalog', 'i', os.path.basename(name))).convert('RGB')
        except OSError:
            return None

    def art(self, it):
        """The best picture of a program: a screen, or its banner if it is not a stretched icon."""
        for sh in it.get('shots') or []:
            p = self.picture(sh.get('upper'))
            if p:
                return p
        p = self.picture(it.get('banner'))
        return p if p and p.width >= 200 else None

    def put_icon(self, im, it, x, y, s):
        p = self.picture(it.get('icon'))
        if p:
            paste(im, p, (x, y, x + s, y + s), 4)
        else:
            im.paste(gloss((s, s), self.set['color']), (x, y))
            ImageDraw.Draw(im).text((x + s / 2, y + s / 2), (it['name'] or '?')[0].upper(), font=font(s // 2), fill='white', anchor='mm')

    # ---- pages: each gives (title, top picture, bottom picture, links); a link is (box, page), (box, None, title id)
    #      or (box, None, None, another zone's address) ----
    def home(self, _):
        color, links = self.set['color'], []
        up = world(color).copy()
        wordmark(up, self.set['name'].lower(), 104, color, self.set['welcome'])
        low = grid(BOTTOM)
        d = ImageDraw.Draw(low)
        it, themes = self.pick(), themes3ds.themes()
        banners = [(it and self.art(it), it and it['name'], 'EXPLORE NOW!', it and f"app-{it['id']}"),
                   (themes and themes3ds.picture(themes[0], 'top.png'), 'HOME Menu Themes', 'SEE THEM ALL!', 'themes-1')]
        for n, (art, name, caption, page) in enumerate(b for b in banners if b[3]):
            x = 14 + n * 150
            box = (x, 10, x + 142, 88)
            tile(low, box)
            if art:
                paste(low, art, (x + 5, 15, x + 138, 70), 3)
            else:
                low.paste(gloss((133, 55), color), (x + 5, 15))
            band = low.crop((x + 5, 52, x + 138, 70))
            low.paste(Image.blend(band, Image.new('RGB', band.size, '#1d2226'), .62), (x + 5, 52))
            d.text((x + 71, 61), cut(name, font(12), 126), font=font(12), fill='white', anchor='mm')
            d.text((x + 71, 79), caption, font=font(9), fill=SOFT, anchor='mm')
            links.append((box, page))
        for n, (kind, a, b, page) in enumerate((('new', "What's", 'New', 'new-1'), ('explore', 'Explore', 'Programs', 'explore'), ('pass', 'StreetPass', 'Online', 'pass'))):
            x = 14 + n * 100
            box = (x, 98, x + 92, 172)
            tile(low, box)
            icon(low, kind, x + 46, 117, 26)
            d.text((x + 46, 141), a, font=font(13, False), fill=SOFT, anchor='mm')
            d.text((x + 46, 157), b, font=font(13, False), fill=SOFT, anchor='mm')
            links.append((box, page))
        near = sum(z['up'] for z in self.zones())
        icon(low, 'zone', 24, 193, 16, color if near else SOFT)
        d.text((36, 192), f'Other Zones: {near} found' if near else 'Other Zones', font=font(11, False), fill=INK if near else SOFT, anchor='lm')
        icon(low, 'about', 262, 193, 13)
        d.text((272, 192), 'About', font=font(11, False), fill=SOFT, anchor='lm')
        return self.set['name'], up, low, links + [((14, 180, 170, 206), 'zones-1'), ((248, 180, 306, 206), 'about')]

    def listing(self, title, key, n, rows):
        """rows: (draws the row's picture at x, y and says how wide it is; name; small text; link's end)"""
        pages = max(1, -(-len(rows) // ROWS))
        n = min(max(n, 1), pages)
        low = grid(BOTTOM)
        bar(low, title, f'{n} / {pages}' if pages > 1 else '')
        d, links = ImageDraw.Draw(low), []
        for i, (draw, name, small, to) in enumerate(rows[(n - 1) * ROWS:n * ROWS]):
            box = (8, 29 + i * 38, 312, 62 + i * 38)
            tile(low, box, radius=4)
            x = 20 + draw(low, 13, box[1] + 3, 28)
            d.text((x, box[1] + 9), cut(name, font(13), 290 - x), font=font(13), fill=INK if to else FAINT, anchor='lm')
            d.text((x, box[1] + 24), cut(small, font(10, False), 290 - x), font=font(10, False), fill=SOFT if to else FAINT, anchor='lm')
            if to:
                icon(low, 'right', 302, box[1] + 17, 9, self.set['color'])
                links.append((box, *to))
        for on, x, label, side, to in ((n > 1, 8, 'Previous', 'left', n - 1), (n < pages, 216, 'Next', 'right', n + 1)):
            if on:
                box = (x, 184, x + 96, 207)
                tile(low, box, radius=4)
                icon(low, side, x + 12 if side == 'left' else x + 84, 196, 10, self.set['color'])
                d.text((x + 48, 195), label, font=font(12, False), fill=INK, anchor='mm')
                links.append((box, f'{key}-{to}'))
        return low, links, n

    def row(self, it, small=None):
        def draw(im, x, y, s):
            self.put_icon(im, it, x, y, s)
            return s
        return draw, it['name'], small or f"by {it['author']}", (f"app-{it['id']}",)

    def mosaic(self, title, pictures):
        """The top screen of a section: a wall of pictures with black lines, the first one the largest."""
        up = Image.new('RGB', TOP, '#15181a')
        boxes = {0: [], 1: [(0, 0, 400, 220)], 2: [(0, 0, 199, 220), (201, 0, 400, 220)],
                 3: [(0, 0, 265, 220), (268, 0, 400, 109), (268, 112, 400, 220)],
                 4: [(0, 0, 265, 220), (268, 0, 400, 71), (268, 74, 400, 145), (268, 148, 400, 220)]}
        shown = pictures[:4]
        for p, box in zip(shown, boxes[len(shown)]):
            paste(up, p, box, 1)
        if not shown:
            up = world(self.set['color']).copy()
        self.strip(up, title)
        return up

    def strip(self, up, title, small=''):
        """A dark band at the foot of the top screen, with the name."""
        h = 44 if small else 34
        band = up.crop((0, 220 - h, 400, 220))
        up.paste(Image.blend(band, Image.new('RGB', band.size, '#101315'), .8), (0, 220 - h))
        d = ImageDraw.Draw(up)
        d.line((0, 220 - h, 400, 220 - h), fill=self.set['color'], width=2)
        d.text((12, 220 - h + (15 if small else 17)), cut(title, font(17), 376), font=font(17), fill='white', anchor='lm')
        if small:
            d.text((12, 220 - 12), cut(small, font(11, False), 376), font=font(11, False), fill='#cfd6da', anchor='lm')

    def arts(self, items, most=4):
        out = []
        for it in items:
            p = self.art(it)
            if p:
                out.append(p)
            if len(out) == most:
                break
        return out

    def new_page(self, n):
        def note(im, x, y, s):
            icon(im, 'note', x + s / 2, y + s / 2, 22, self.set['color'])
            return s
        rows = [(note, x['headline'], x['date'], (f"note-{x['id']}",)) for x in self.news()[:4]]
        rows += [self.row(it, f"{it['updated'] or it['created']}  ·  {it['author']}") for it in self.new()[:MOST - len(rows)]]
        low, links, n = self.listing("What's New", 'new', n, rows)
        return "What's New", self.mosaic("What's New", self.arts(self.new()[(n - 1) * ROWS:][:16])), low, links

    def explore(self, _):
        low, links = Image.new('RGB', BOTTOM, '#dfe5e8'), []
        d, arts = ImageDraw.Draw(low), []
        for n, (name, key, color, _) in enumerate(GROUPS):
            items = self.group(key)
            x, y = 10 + n % 2 * 152, 10 + n // 2 * 98
            box = (x, y, x + 148, y + 94)
            low.paste(gloss((148, 94), color), (x, y))
            d.text((x + 74, y + 40), name, font=font(19), fill='white', anchor='mm', stroke_width=2, stroke_fill=shade(color, .55))
            d.text((x + 74, y + 66), f'{len(items)} programs', font=font(11, False), fill='white', anchor='mm')
            if items:
                links.append((box, f'{key}-1'))
            arts += self.arts(sorted((it for it in items if not BRANDS.search(it['name'] + ' ' + (it['description'] or ''))), key=lambda it: -(it['stars'] or 0)), 1)
        return 'Explore Programs', self.mosaic('Explore Programs', arts), low, links

    def group_page(self, key, n):
        name, items = next(g[0] for g in GROUPS if g[1] == key), self.group(key)
        low, links, n = self.listing(name, key, n, [self.row(it) for it in items])
        return name, self.mosaic(name, self.arts(items[(n - 1) * ROWS:][:16])), low, links

    def app_page(self, it):
        art = self.art(it)
        if art:
            up = Image.new('RGB', TOP, 'white')
            paste(up, art, (0, 0, *TOP), 0)
        else:
            up = world(self.set['color']).copy()
            self.put_icon(up, it, 168, 58, 64)
        small = '  ·  '.join(s for s in (f"by {it['author']}", f"Version {it['version'].lstrip('vV')}" if it['version'] else '', it['updated']) if s)
        self.strip(up, it['name'], small)
        low = grid(BOTTOM)
        d = ImageDraw.Draw(low)
        d.rectangle((0, 0, 320, 134), fill='#2b3135')
        d.line((0, 135, 320, 135), fill=self.set['color'], width=2)
        self.put_icon(low, it, 12, 10, 32)
        d.text((54, 17), cut(it['name'], font(14), 254), font=font(14), fill='white', anchor='lm')
        size = f"  ·  {it['size'] / 1048576:.1f} MB" if it['size'] else ''
        d.text((54, 35), 'Free' + size, font=font(11, False), fill='#b9c2c7', anchor='lm')
        for i, row in enumerate(wrap(re.sub(r'\n\s*\n', '\n', locale3ds.t(it['description'], 'en') or it['name']), font(12, False), 296, 5)):
            d.text((12, 58 + i * 16), row, font=font(12, False), fill='#eef2f4', anchor='lm')
        button(low, (10, 146, 310, 200), 'Open in Nintendo eShop', ORANGE, 18)
        return it['name'], up, low, [((10, 146, 310, 200), None, it['title_id'])]

    def themes_page(self, n):
        rows, items = [], themes3ds.themes()
        for th in items:
            def draw(im, x, y, s, th=th):
                paste(im, themes3ds.picture(th, 'top.png'), (x, y, x + 47, y + s), 2)
                return 47
            rows.append((draw, locale3ds.t(th['name'], 'en'), f"by {th['author']}", (f"theme-{th['id']}",)))
        low, links, n = self.listing('HOME Menu Themes', 'themes', n, rows)
        return 'HOME Menu Themes', self.mosaic('HOME Menu Themes', [themes3ds.picture(th, 'top.png') for th in items[(n - 1) * ROWS:n * ROWS]]), low, links

    def theme_page(self, th):
        name = locale3ds.t(th['name'], 'en')
        up, low = Image.new('RGB', TOP), Image.new('RGB', BOTTOM)
        paste(up, themes3ds.picture(th, 'top.png'), (0, 0, *TOP), 0)
        paste(low, themes3ds.picture(th, 'bottom.png'), (0, 0, *BOTTOM), 0)
        self.strip(up, name, f"HOME Menu theme by {th['author']}")
        tile(low, (10, 158, 310, 202))
        for i, row in enumerate(("Get it in the Theme Shop:", 'HOME Menu settings, Change Theme')):
            ImageDraw.Draw(low).text((160, 172 + i * 17), row, font=font(12, i == 0), fill=INK, anchor='mm')
        return name, up, low, []

    def note_page(self, x):
        up = world(self.set['color']).copy()
        d = ImageDraw.Draw(up)
        rows = wrap(x['headline'], font(20), 360, 3)
        for i, row in enumerate(rows):
            d.text((200, 88 - (len(rows) - 1) * 13 + i * 26), row, font=font(20), fill=INK, anchor='mm')
        d.text((200, 40), x['date'], font=font(12, False), fill=SOFT, anchor='mm')
        return 'News', up, self.paper(x['headline'], x['description'], 9), []

    def paper(self, title, text, lines, start=36):
        low = grid(BOTTOM)
        bar(low, title)
        tile(low, (8, 30, 312, 30 + 14 + lines * 18))
        for i, row in enumerate(wrap(text, font(13, False), 284, lines)):
            ImageDraw.Draw(low).text((18, start + 9 + i * 18), row, font=font(13, False), fill=INK, anchor='lm')
        return low

    def pass_page(self, _):
        it = self.netpass()
        up = world(self.set['color']).copy()
        icon(up, 'pass', 200, 72, 70, self.set['color'])
        ImageDraw.Draw(up).text((200, 132), 'StreetPass, over the internet', font=font(20), fill=INK, anchor='mm')
        low = self.paper('StreetPass Online', 'Nintendo Zones passed StreetPass data from one visitor to the next. NetPass, a free program by its '
                         'community, does it again: once it is set up, this console trades StreetPass by itself over Wi-Fi.', 5)
        links = []
        if it:
            button(low, (10, 146, 310, 200), 'Get NetPass in the eShop', GREEN, 17)
            links.append(((10, 146, 310, 200), None, it['title_id']))
        return 'StreetPass Online', up, low, links

    def about(self, _):
        up = world(self.set['color']).copy()
        wordmark(up, self.set['name'].lower(), 104, self.set['color'])
        ImageDraw.Draw(up).text((200, 140), self.host, font=font(13, False), fill=SOFT, anchor='mm')
        low = self.paper('About', f"{len(self.catalog.items)} free homebrew programs and {len(themes3ds.themes())} themes, always up to date with the eShop-U shop.\n\n"
                         'eShop-U is a fan project. It is not affiliated with Nintendo, and has no Nintendo content.', 8)
        return 'About', up, low, []

    def zones_page(self, n, kind='zones', title='Other Zones'):
        def bars(up):
            def draw(im, x, y, s):
                d = ImageDraw.Draw(im)
                for i in range(4):
                    h = 6 + i * 5
                    d.rectangle((x + 3 + i * 6, y + s - 3 - h, x + 7 + i * 6, y + s - 3), fill=self.set['color'] if up else FAINT)
                return s
            return draw
        zones = self.zones()
        rows = [(bars(True), self.set['name'], f'{self.host}  ·  You are here', ('home',))]
        rows += [(bars(z['up']), z['name'], z['host'] + ('  ·  On your network' if z['near'] else '') + ('' if z['up'] else '  ·  Not answering'),
                  (None, None, z['host']) if z['up'] else None) for z in zones]
        low, links, n = self.listing(title, kind, n, rows)
        if kind == 'select' and len(rows) <= ROWS:      # the app keeps its search on the top screen until its arrow is pressed
            ImageDraw.Draw(low).text((160, 196), 'Press the arrow to leave the search.', font=font(11, False), fill=SOFT, anchor='mm')
        up = world(self.set['color']).copy()
        icon(up, 'zone', 200, 78, 76, self.set['color'])
        found = sum(z['up'] for z in zones)
        ImageDraw.Draw(up).text((200, 138), f"{found} other Zone{'' if found == 1 else 's'} found" if found else 'No other Zones found yet', font=font(19), fill=INK, anchor='mm')
        return title, up, low, links

    def make(self, key):
        kind, _, ref = key.partition('-')
        ref = int(ref or 1)
        if kind == 'app':
            it = self.catalog.by_id.get(ref)
            return it and self.app_page(it)
        if kind == 'theme':
            th = next((x for x in themes3ds.themes() if int(x['id']) == ref), None)
            return th and self.theme_page(th)
        if kind == 'note':
            x = next((x for x in self.news() if int(x['id']) == ref), None)
            return x and self.note_page(x)
        if kind in [g[1] for g in GROUPS]:
            return self.group_page(kind, ref)
        return {'home': self.home, 'new': self.new_page, 'explore': self.explore, 'themes': self.themes_page, 'zones': self.zones_page,
                'select': lambda n: self.zones_page(n, 'select', 'Choose a Zone'),
                'pass': self.pass_page, 'about': self.about}[kind](ref)

    def page(self, key):
        """{'top.jpg', 'bottom.jpg', 'top.html', 'index.html'}, or None. Kept until something changes."""
        with self.lock:
            self.catalog.load()
            zones = tuple((z['host'], z['name'], z['up'], z['near']) for z in self.zones())
            stamp = (self.catalog.mtime, self.catalog.own, tuple(x['id'] for x in themes3ds.themes()), datetime.date.today(), zones)
            if stamp != self.stamp or len(self.made) > 400:
                self.stamp, self.made = stamp, {}
            if key not in self.made:
                got = self.make(key)
                if not got:
                    return None
                title, up, low, links = got
                url = f'{self.base}/{key}/'
                self.made[key] = {'top.jpg': jpeg(up), 'bottom.jpg': jpeg(low), 'top.html': self.html(url + 'top.jpg', [], title),
                                  'index.html': self.html(url + 'bottom.jpg', links, title)}
            return self.made[key]

    def html(self, picture, links, title=''):
        css, body = '', ''
        for i, (box, page, *more) in enumerate(links):
            css += (f'.k{i} {{\ndisplay: block;\nposition: absolute;\nleft: {box[0]}px;\ntop: {box[1]}px;\n'
                    f'width: {box[2] - box[0]}px;\nheight: {box[3] - box[1]}px;\n}}\n')
            if more and more[0]:
                body += f'<eshop_jump class="k{i}" titleid="{html.escape(more[0])}"></eshop_jump>\n'
            else:
                to = f'https://{more[1]}/zone/home/' if more else f'{self.base}/{page}/'
                body += f'<a class="k{i}" href="{to}top.html,{to}index.html"></a>\n'
        return (f'<html>\n<head>\n<meta name="platform" content="mars"><meta name="save" content="saveable=no">\n'
                f'<title>{html.escape(title)}</title>\n<style type="text/css">\n'
                f'body {{\nbackground-image: url({picture});\nbackground-repeat: no-repeat;\nmargin: 0px;\n}}\n{css}</style>\n</head>\n'
                f'<body>\n{body}</body>\n</html>\n').encode('ascii', 'xmlcharrefreplace')

    KEYS = re.compile('/zone/(home|explore|pass|about|(?:new|themes|zones|select|' + '|'.join(g[1] for g in GROUPS) + r')-\d{1,3}|(?:app|theme|note)-\d{1,16})/'
                      r'(top\.html|index\.html|top\.jpg|bottom\.jpg)')

    def answer(self, path, query=''):
        """(status, type, body) of an address of the Zone, or None when it is not one."""
        if path == '/zone/info.json':
            return 200, 'application/json', json.dumps({'zone': 1, 'name': self.set['name']}).encode()
        if path.startswith('/ds/service/'):
            # zone_select.cgi: the list the app's "Search for Nintendo Zone" shows, on the bottom screen only
            key = 'select-1' if path.endswith('/zone_select.cgi') else 'home'
            page, name = self.page(key), 'top.html' if urllib.parse.parse_qs(query).get('page', [''])[0].endswith('_up') else 'index.html'
        else:
            m = self.KEYS.fullmatch(path)
            if not m:
                return (404, 'text/html', b'') if path.startswith('/zone/') else None
            page, name = self.page(m[1]), m[2]
        if not page:
            return 404, 'text/html', b''
        return 200, 'image/jpeg' if name.endswith('.jpg') else 'text/html', page[name]


def say(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path, _, query = self.path.partition('?')
        code, kind, body = self.server.zone.answer(path, query) or (404, 'text/html', b'')
        self.server.log(code, path[:100].encode('ascii', 'replace').decode(), len(body))      # never the query: it has data of the console
        self.send_response(code)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):          # the app's search may send the access points it saw: read and dropped
        try:
            size = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            size = -1
        if not 0 <= size <= 65536:
            return self.send_error(413)
        self.rfile.read(size)
        self.do_GET()

    def log_message(self, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    """https on port 443, the only one the app knows. Raises OSError when it is taken."""
    daemon_threads = True
    allow_reuse_address = os.name != 'nt'          # on Windows that would share the port with another program

    def __init__(self, zone, tls, log=say):
        self.zone, self.tls, self.log = zone, tls, log
        super().__init__((zone.host if re.fullmatch(r'[\d.]+', zone.host) else '', 443), Handler)

    def finish_request(self, request, address):
        request.settimeout(20)
        super().finish_request(self.tls.wrap_socket(request, server_side=True), address)

    def handle_error(self, request, address):
        self.log('connection failed:', type(sys.exc_info()[1]).__name__)


def host_problem(host):
    if not zonepeers.good_host(host):
        return 'the address has to be a name or an IP, without https:// or a port'
    if len(host) > zonepeers.HOST_MOST:
        return f'Nintendo Zone only has room for {zonepeers.HOST_MOST} characters: other zones can link to this one, but no console can have it as its own'
    return ''


def main():
    from catalog3ds import Catalog
    from store3ds import Stores
    ap = argparse.ArgumentParser(description='eShop-U Zone, alone (dev_server.py also has it)')
    ap.add_argument('--host', required=True, help='the address the consoles use: a name or an IP, without a port')
    ap.add_argument('--cert', default=os.path.join(TOOLS, 'dev-cert'), help='folder with cert.pem and key.pem')
    ap.add_argument('--store', help='store folder: news, own programs and zone.json (default: global/ or shop/)')
    a = ap.parse_args()
    if not zonepeers.good_host(a.host):
        ap.error(host_problem(a.host))
    if host_problem(a.host):
        say('note:', host_problem(a.host))
    root = os.path.dirname(os.path.dirname(HERE))
    store = a.store or next(p for p in (os.path.join(root, 'global'), os.path.join(root, 'shop')) if os.path.isfile(os.path.join(p, 'catalog.json')))
    stores = Stores([store])
    zone = Zone(Catalog(stores), stores, a.host, read_settings(store), log=say)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.minimum_version = ssl.TLSVersion.TLSv1      # the 3DS speaks old TLS
    tls.set_ciphers('ALL:@SECLEVEL=0')
    tls.load_cert_chain(os.path.join(a.cert, 'cert.pem'), os.path.join(a.cert, 'key.pem'))
    server = Server(zone, tls)
    say(f"{zone.set['name']} ready: https://{a.host}")
    server.serve_forever()


if __name__ == '__main__':
    main()
