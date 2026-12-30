"""Add a HOME menu theme to eShop-U's Theme Shop.

    python add_theme.py theme.zip --permission "who allowed it, when and where" [--source URL]
                        [--name N] [--author A] [--description D] [--music M]

The .zip is the usual one of 3DS theme managers: body_LZ.bin, info.smdh, preview.png and, if it has music, bgm.bcstm.
Only for your own themes or ones whose author said yes: the answer is written down in theme.json ("permission") and a
theme by somebody else without it is not offered. Never Nintendo's paid themes.
"""
import argparse
import io
import json
import os
import re
import struct
import sys
import zipfile

import themepack3ds as pack3ds
import themes3ds

BODY_MAX, MUSIC_MAX = 0x2B0000, 3371008     # what the HOME menu has room for (unpacked body, music)


def smdh(data):
    """(name, description, author, icon) of an info.smdh."""
    from PIL import Image
    if data[:4] != b'SMDH' or len(data) < 0x36C0:
        raise ValueError('info.smdh is not valid')
    text = lambda at, size: data[at:at + size].decode('utf-16-le', 'ignore').split('\0')[0].strip()
    at = next((8 + n * 0x200 for n in (1, 5, 0, *range(16)) if text(8 + n * 0x200, 0x80)), 8 + 0x200)
    icon, px, n = Image.new('RGB', (48, 48)), struct.unpack_from('<2304H', data, 0x24C0), 0
    for ty in range(0, 48, 8):
        for tx in range(0, 48, 8):
            for i in range(64):
                x, y = (i & 1) | (i >> 1 & 2) | (i >> 2 & 4), (i >> 1 & 1) | (i >> 2 & 2) | (i >> 3 & 4)
                c, n = px[n], n + 1
                icon.putpixel((tx + x, ty + y), ((c >> 11) * 255 // 31, (c >> 5 & 63) * 255 // 63, (c & 31) * 255 // 31))
    return text(at, 0x80), text(at + 0x80, 0x100), text(at + 0x180, 0x80), icon


def read_zip(path):
    """{file name: bytes}, only the known files, wherever they are in the .zip."""
    limits = {'body_lz.bin': 4 << 20, 'bgm.bcstm': MUSIC_MAX, 'info.smdh': 0x8000, 'preview.png': 8 << 20}
    found = {}
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            name = info.filename.replace('\\', '/').rsplit('/', 1)[-1].lower()
            if name in limits and name not in found:
                if info.file_size > limits[name]:
                    raise ValueError(f'{name} is too large')
                found[name] = z.read(info)
    return found


def add(path, permission, source='', name='', author='', description='', music=''):
    """Checks the .zip and adds it. Returns the new theme's folder."""
    from PIL import Image
    files = read_zip(path)
    missing = [n for n in ('body_lz.bin', 'info.smdh', 'preview.png') if n not in files]
    if missing:
        raise ValueError('missing in the .zip: ' + ', '.join(missing))
    body = files['body_lz.bin']
    if body[:1] != b'\x11' or int.from_bytes(body[1:4], 'little') > BODY_MAX:
        raise ValueError('body_LZ.bin is not valid or too large')
    try:
        plain = pack3ds.lz11_decompress(body)
    except IndexError:
        raise ValueError('body_LZ.bin is cut short') from None
    if len(plain) < 0xD0 or plain[:4] != b'\1\0\0\0':
        raise ValueError('body_LZ.bin is not a theme')
    if 'bgm.bcstm' in files and files['bgm.bcstm'][:4] != b'CSTM':
        raise ValueError('bgm.bcstm is not valid')
    title, about, by, icon = smdh(files['info.smdh'])
    name, author, description = name or title, author or by, description or about
    if not name or not author:
        raise ValueError('the theme has no name or author: use --name and --author')
    if not permission.strip():
        raise ValueError("the author's permission is needed")
    shot = Image.open(io.BytesIO(files['preview.png'])).convert('RGB')
    if shot.width < 400 or shot.height < 480:
        raise ValueError('preview.png must have both screens (400x480 or 412x480)')
    known = [t for t in themes3ds.themes(every=True) if not os.path.basename(t['path']).startswith('panel-')]
    if any(t['name'] == name and t['author'] == author for t in known):
        raise ValueError('this theme is already here')
    number = max([t['id'] for t in known], default=9000000) + 1
    if number % 1000000 > 1023:
        raise ValueError('the pack is full (1023 themes)')
    slug = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')[:40] or 'theme'
    folder = os.path.join(themes3ds.FOLDER, f'{number}-{slug}')
    os.makedirs(folder)
    middle = shot.width // 2
    shot.crop((middle - 200, 0, middle + 200, 240)).save(os.path.join(folder, 'top.png'))
    shot.crop((middle - 160, 240, middle + 160, 480)).save(os.path.join(folder, 'bottom.png'))
    icon.save(os.path.join(folder, 'icon.png'))
    for key, target in (('body_lz.bin', 'body_LZ.bin'), ('bgm.bcstm', 'bgm.bcstm')):
        if key in files:
            with open(os.path.join(folder, target), 'wb') as f:
                f.write(files[key])
    themes3ds.write_info(folder, {'id': number, 'name': name, 'author': author, 'description': description,
                                  'music': music or ('Sí' if 'bgm.bcstm' in files else ''),
                                  'permission': permission.strip(), 'source': source})
    return folder


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('zip')
    p.add_argument('--permission', required=True)
    for word in ('source', 'name', 'author', 'description', 'music'):
        p.add_argument('--' + word, default='')
    a = p.parse_args()
    try:
        print('added:', add(a.zip, a.permission, a.source, a.name, a.author, a.description, a.music))
    except (ValueError, OSError, zipfile.BadZipFile) as e:
        sys.exit(f'not added: {e}')
