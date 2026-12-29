"""Write the website's copy of the Theme Shop's catalogue: shop/themes/themes.json and the pictures in shop/themes/i/.

    python site_themes.py        (after adding or removing themes)
"""
import hashlib
import json
import os

from PIL import Image

import locale3ds
import themes3ds
import themesoap3ds

OUT = os.path.join(themes3ds.HERE, '..', '..', 'shop', 'themes')


def main():
    pictures, rows, kept = os.path.join(OUT, 'i'), [], set()
    os.makedirs(pictures, exist_ok=True)
    for theme in themes3ds.themes():
        shots, digest = {}, hashlib.sha256()
        for name in ('top', 'bottom', 'icon'):
            shots[name] = themes3ds.picture(theme, name + '.png').convert('RGB')
            digest.update(shots[name].tobytes())
        mark = digest.hexdigest()[:6]          # a changed picture gets a new name: browsers keep the old ones
        for name, size in (('top', (400, 240)), ('bottom', (320, 240)), ('icon', (48, 48))):
            file = f"{theme['id']}-{name}-{mark}.png"
            shots[name].resize(size, Image.LANCZOS).save(os.path.join(pictures, file), optimize=True)
            kept.add(file)
        code = themesoap3ds.theme_code(theme)
        rows.append({'id': theme['id'], 'name': theme['name'], 'author': theme['author'], 'description': theme.get('description', ''),
                     'name_en': locale3ds.t(theme['name'], 'en'), 'description_en': locale3ds.t(theme.get('description', ''), 'en'),
                     'music': bool(theme.get('music')), 'source': theme.get('source', ''), 'pic': f"{theme['id']}-%s-{mark}.png",
                     'code': '-'.join(code[i:i + 4] for i in range(0, 16, 4))})
    for file in set(os.listdir(pictures)) - kept:
        if file.endswith('.png'):
            os.remove(os.path.join(pictures, file))
    with open(os.path.join(OUT, 'themes.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'themes': rows}, f, ensure_ascii=False, indent=1)
    print(len(rows), 'themes')


if __name__ == '__main__':
    main()
