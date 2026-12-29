"""Draw eShop-U's own category pictures (icon 102x76, banner 400x240) into tools/catalog/i/.

    python tools/make_category_art.py [category...]

Shapes and text drawn here, large and then scaled down so the edges are smooth. The banners also show
the icons of each category's best known programs (Universal-DB pictures, from tools/build_catalog.py).
"""
import json, math, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

from texts3ds import LANGS, TEXTS

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'catalog', 'i')
K = 4                                # drawn 4 times larger
# key, name, light and dark colour, symbol
CATS = [
    ('new', 'Novedades', (255, 178, 40), (240, 92, 0), 'star'),
    ('game', 'Juegos', (255, 106, 110), (200, 24, 52), 'pad'),
    ('app', 'Aplicaciones', (88, 186, 255), (18, 96, 206), 'grid'),
    ('utility', 'Utilidades', (140, 160, 186), (58, 74, 100), 'gear'),
    ('emulator', 'Emuladores', (186, 130, 255), (92, 40, 176), 'chip'),
    ('media', 'Multimedia', (70, 220, 184), (0, 128, 112), 'note'),
    ('save-tool', 'Gestión de datos', (255, 206, 80), (214, 128, 0), 'disk'),
    ('plugin', 'Plugins', (132, 214, 96), (34, 134, 48), 'plug'),
    ('ds', 'DS y DSi', (120, 222, 236), (0, 112, 158), 'fold'),
    ('videos', 'Vídeos', (255, 130, 190), (190, 28, 112), 'play'),
]


def font(size, bold=True, lang='es'):
    for f in ('YuGothB.ttc', 'meiryob.ttc', 'NotoSansCJK-Bold.ttc') if lang == 'ja' else (('segoeuib.ttf', 'arialbd.ttf', 'DejaVuSans-Bold.ttf') if bold else ('seguisb.ttf', 'arial.ttf', 'DejaVuSans.ttf')):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def gradient(w, h, top, bottom):
    """Diagonal blend from the top left corner."""
    a = Image.linear_gradient('L').resize((w, h))
    b = Image.linear_gradient('L').rotate(90).resize((w, h))
    return Image.composite(Image.new('RGB', (w, h), bottom), Image.new('RGB', (w, h), top), ImageChops.add(a, b, scale=2))


def symbol(kind, size):
    """A symbol as a mask (white = drawn), size x size."""
    m = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(m)
    r, c = size * 0.46, size / 2

    def box(x0, y0, x1, y1, rad=0.0, fill=255):
        d.rounded_rectangle((c + x0 * r, c + y0 * r, c + x1 * r, c + y1 * r), radius=rad * r, fill=fill)

    def disc(x, y, q, fill=255):
        d.ellipse((c + (x - q) * r, c + (y - q) * r, c + (x + q) * r, c + (y + q) * r), fill=fill)

    def poly(pts, fill=255, soft=0.0):
        p = [(c + x * r, c + y * r) for x, y in pts]
        d.polygon(p, fill=fill)
        if soft:                                    # round the corners
            w = int(soft * r * 2)
            d.line(p + p[:2], fill=fill, width=w, joint='curve')
            for x, y in p:
                d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=fill)

    if kind == 'star':
        poly([((0.86 if i % 2 == 0 else 0.42) * math.sin(i * math.pi / 5),
               0.05 - (0.86 if i % 2 == 0 else 0.42) * math.cos(i * math.pi / 5)) for i in range(10)], soft=0.07)
    elif kind == 'pad':
        box(-0.98, -0.52, 0.98, 0.5, 0.5)
        disc(-0.66, 0.3, 0.33)
        disc(0.66, 0.3, 0.33)
        box(-0.72, -0.13, -0.2, 0.05, 0.05, 0)
        box(-0.55, -0.3, -0.37, 0.22, 0.05, 0)
        for x, y in ((0.46, -0.24), (0.46, 0.16), (0.26, -0.04), (0.66, -0.04)):
            disc(x, y, 0.1, 0)
    elif kind == 'grid':
        for x, y in ((-0.86, -0.86), (0.08, -0.86), (-0.86, 0.08), (0.08, 0.08)):
            box(x, y, x + 0.78, y + 0.78, 0.2)
    elif kind == 'gear':
        for i in range(8):
            a = i * math.pi / 4
            t, n = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
            poly([(t[0] * q + n[0] * w, t[1] * q + n[1] * w) for q, w in ((0.6, -0.24), (0.97, -0.16), (0.97, 0.16), (0.6, 0.24))])
        disc(0, 0, 0.74)
        disc(0, 0, 0.32, 0)
    elif kind == 'chip':
        for i in range(4):
            o = -0.45 + i * 0.3
            box(o - 0.06, -0.98, o + 0.06, 0.98, 0.06)
            box(-0.98, o - 0.06, 0.98, o + 0.06, 0.06)
        box(-0.76, -0.76, 0.76, 0.76, 0.16)
        box(-0.42, -0.42, 0.42, 0.42, 0.08, 0)
        poly([(-0.16, -0.24), (0.26, 0), (-0.16, 0.24)])
    elif kind == 'note':
        disc(-0.5, 0.6, 0.3)
        disc(0.52, 0.42, 0.3)
        poly([(-0.36, -0.62), (0.82, -0.86), (0.82, -0.46), (-0.36, -0.22)])
        box(-0.36, -0.6, -0.2, 0.62)
        box(0.66, -0.8, 0.82, 0.44)
    elif kind == 'disk':
        box(-0.86, -0.86, 0.86, 0.86, 0.16)
        poly([(0.52, -0.9), (0.92, -0.9), (0.92, -0.5)], 0)
        box(-0.5, -0.86, 0.36, -0.28, 0.04, 0)
        box(0.06, -0.76, 0.24, -0.38, 0.03)
        box(-0.58, 0.06, 0.58, 0.86, 0.05, 0)
        box(-0.42, 0.24, 0.42, 0.34, 0.05)
        box(-0.42, 0.5, 0.42, 0.6, 0.05)
    elif kind == 'plug':
        box(-0.72, -0.5, 0.52, 0.74, 0.12)          # a puzzle piece
        disc(-0.1, -0.62, 0.27)
        disc(0.66, 0.12, 0.27)
        disc(-0.1, 0.62, 0.24, 0)
        disc(-0.62, 0.12, 0.24, 0)
    elif kind == 'fold':                            # an open console with two screens
        box(-0.8, -0.96, 0.8, -0.06, 0.14)
        box(-0.8, 0.06, 0.8, 0.96, 0.14)
        box(-0.5, -0.12, 0.5, 0.12)
        box(-0.46, -0.78, 0.46, -0.24, 0.04, 0)
        box(-0.4, 0.26, 0.4, 0.78, 0.04, 0)
        box(-0.68, 0.45, -0.48, 0.53, 0, 0)
        box(-0.62, 0.39, -0.54, 0.59, 0, 0)
        disc(0.6, 0.49, 0.08, 0)
    elif kind == 'play':
        box(-0.95, -0.7, 0.95, 0.7, 0.24)
        poly([(-0.24, -0.34), (0.38, 0), (-0.24, 0.34)], 0, 0.05)
    return m


def stamp(im, mask, xy, colour, shadow=0.0):
    """Paint a mask in a colour, over its soft shadow."""
    if shadow:
        s = Image.new('L', im.size, 0)
        s.paste(mask, (xy[0], xy[1] + int(shadow)))
        s = s.filter(ImageFilter.GaussianBlur(shadow)).point(lambda v: v * 0.38)
        im.paste((0, 0, 0), (0, 0), s)
    im.paste(colour, xy, mask)


def rounded(w, h, r):
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=r, fill=255)
    return m


def rings(im, x, y, step, n, alpha):
    """Faint circles behind the symbol."""
    for i in range(n, 0, -1):
        m = Image.new('L', im.size, 0)
        ImageDraw.Draw(m).ellipse((x - i * step, y - i * step, x + i * step, y + i * step), fill=alpha)
        im.paste((255, 255, 255), (0, 0), m)


def programs(key):
    """Icons of the category's best known programs."""
    try:
        with open(os.path.join(HERE, 'catalog', 'catalog.json'), encoding='utf-8') as f:
            items = json.load(f)['items']
    except (OSError, ValueError):
        return []
    if key == 'new':
        items = sorted(items, key=lambda it: it['updated'], reverse=True)
    else:
        items = [it for it in items if key in it['categories']]
    out = []
    for it in items:
        try:
            out.append(Image.open(os.path.join(OUT, it['icon'])).convert('RGB'))
        except (OSError, KeyError):
            continue
        if len(out) == 6:
            break
    return out


def draw(key, name, light, dark, kind):
    draw_icon(key, light, dark, kind)
    for lang in LANGS:
        draw_banner(key, TEXTS[name][LANGS.index(lang) - 1] if lang != 'es' else name, light, dark, kind, lang)


def draw_icon(key, light, dark, kind):
    # icon: a glossy tile with the symbol in white
    w, h = 102 * K, 76 * K
    ic = gradient(w, h, light, dark)
    rings(ic, w // 2, h // 2, 17 * K, 3, 20)
    gloss = Image.new('L', (w, h), 0)
    ImageDraw.Draw(gloss).ellipse((-w * 0.25, -h * 0.9, w * 1.25, h * 0.42), fill=38)
    ic.paste((255, 255, 255), (0, 0), gloss)
    s = 54 * K
    stamp(ic, symbol(kind, s), ((w - s) // 2, (h - s) // 2), (255, 255, 255), 2 * K)
    ic.resize((102, 76), Image.LANCZOS).save(os.path.join(OUT, f'cat-{key}-icon.jpg'), 'JPEG', quality=94, subsampling=0)


def draw_banner(key, name, light, dark, kind, lang):
    # symbol and name, and the programs' icons under them. The eShop shows this 400x240 picture
    # squashed into 400x166, so it is drawn at that shape and stretched at the end.
    w, h = 400 * K, 166 * K
    bn = gradient(w, h, light, dark)
    pics = programs(key)
    mid = (50 if pics else 83) * K                  # the middle of the symbol and the name
    s, gap, size = 58 * K, 14 * K, 40
    while font(size * K, lang=lang).getlength(name) > 372 * K - s - gap:
        size -= 1
    f = font(size * K, lang=lang)
    x = int(w - s - gap - f.getlength(name)) // 2
    stamp(bn, symbol(kind, s), (x, mid - s // 2), (255, 255, 255), K)
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).text((x + s + gap, mid), name, fill=255, font=f, anchor='lm')
    stamp(bn, m, (0, 0), (255, 255, 255), K)
    side, step = 48 * K, 60 * K
    x = (w - len(pics) * step + step - side) // 2
    for p in pics:
        bn.paste(p.resize((side, side), Image.LANCZOS), (x, 98 * K), rounded(side, side, 9 * K))
        x += step
    bn.resize((400, 240), Image.LANCZOS).save(os.path.join(OUT, f'cat-{key}-banner' + ('' if lang == 'es' else '-' + lang) + '.jpg'), 'JPEG', quality=94, subsampling=0)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for c in CATS:
        if not sys.argv[1:] or c[0] in sys.argv[1:]:
            draw(*c)
    print('category pictures in', OUT)
