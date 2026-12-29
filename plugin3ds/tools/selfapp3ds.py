"""eShop-U Config in its own store: the .cia built in plugin3ds/app (mkcia.py), alone on the front page, and its pictures.

  python selfapp3ds.py    draws the pictures again (tools/mock/i/eshopu-config-*.jpg)
"""
import datetime
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', 'app')
CIA = os.path.join(APP, 'eshopu-config.cia')
TITLE = '000400000E5B0C00'
DIRECTORY = 80        # its place on the front page (no category uses this number)


def title_version(path=CIA):
    """The version number a .cia carries, or 0."""
    try:
        with open(path, 'rb') as f:
            head = f.read(0x20)
            size, _, _, certs, ticket = struct.unpack_from('<IHHII', head)
            up = lambda n: (n + 63) & ~63
            f.seek(up(up(up(size) + certs) + ticket) + 0x1DC)
            return int.from_bytes(f.read(2), 'big')
    except (OSError, struct.error):
        return 0


def old_version():
    """The .cia's version number as x.y.z: what the app compared before 1.6.0 (up to 1.10.1)."""
    v = title_version()
    return f'{v >> 10}.{v >> 4 & 63}.{v & 15}' if v else ''


def version():
    """The app's version as x.y.z, or '' when there is none."""
    try:
        with open(os.path.join(APP, 'eshopu-config.version')) as f:
            return f.read().strip()
    except OSError:
        return old_version()


def answer():
    """/eshopu/app/version. "version" is for the apps before 1.6.0; the others show "name" and compare "build"."""
    return {'ok': 1, 'version': old_version(), 'name': version(), 'build': str(title_version())} if stamp() else {'ok': 0, 'err': 'none'}


def stamp():
    try:
        return os.path.getmtime(CIA)
    except OSError:
        return 0


def item():
    """Its record for the catalogue, or None without a .cia."""
    if not stamp():
        return None
    day = datetime.date.fromtimestamp(stamp()).isoformat()
    return {'id': 50010000000000 + 0xE5B0C, 'title_id': TITLE, 'slug': 'eshopu-config', 'name': 'eShop-U Config', 'author': 'eShop-U',
            'description': 'La app de eShop-U para tu 3DS: instala y actualiza el plugin de la eShop, la Tienda de Temas, Badge Arcade y '
                           'las notificaciones, y elige el servidor. Se actualiza sola.',
            'categories': [], 'version': version(), 'title_version': title_version(), 'updated': day, 'created': day, 'stars': 0, 'license': 'GPL-3.0', 'code': '',
            'source': 'https://github.com/eithancrea-true/eshop-u', 'cia': CIA, 'cia_name': 'eshopu-config.cia',
            'size': os.path.getsize(CIA), 'product_code': 'CTR-N-EHBC', 'icon': 'eshopu-config-icon.jpg', 'banner': 'eshopu-config-banner.jpg',
            'shots': [], 'self': True}


def draw():
    from PIL import Image, ImageOps
    art = lambda name: Image.open(os.path.join(APP, 'art', name)).convert('RGBA')
    back, front = art('banner_back.png'), art('banner_front.png')
    front = front.crop(front.getbbox())
    icon = Image.open(os.path.join(APP, 'icon.png')).convert('RGB')
    save = lambda im, name: im.convert('RGB').save(os.path.join(HERE, 'mock', 'i', name), quality=94, subsampling=0)
    save(icon.resize((48, 48), Image.LANCZOS), 'eshopu-config-icon.jpg')
    for (w, h), name in (((102, 76), 'tile'), ((400, 240), 'front'), ((256, 128), 'banner')):
        im = ImageOps.fit(back, (w * 3, h * 3), Image.LANCZOS)
        logo = ImageOps.contain(front, (round(w * 2.5), round(h * 2)), Image.LANCZOS)
        im.alpha_composite(logo, ((im.width - logo.width) // 2, (im.height - logo.height) // 2))
        save(im.resize((w, h), Image.LANCZOS), f'eshopu-config-{name}.jpg')


if __name__ == '__main__':
    draw()
