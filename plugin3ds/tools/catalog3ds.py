"""The eShop's catalogue answers (samurai) and shop answers (ninja), from tools/catalog/catalog.json.

Built by tools/build_catalog.py from Universal-DB. Everything is free: prices say "Gratis" and the
purchase is a free transaction; the plugin then downloads the title's CIA from this server
(/eshopu/cia/<title id>.cia) and installs it.
"""
import datetime, json, os, re, struct, time

import selfapp3ds
from locale3ds import currency, lang, money, t
from videos3ds import Videos

HERE = os.path.dirname(os.path.abspath(__file__))
CATALOG = os.path.join(HERE, 'catalog', 'catalog.json')
NO_STARS = {'score': 0, 'votes': 0, 'star1': 0, 'star2': 0, 'star3': 0, 'star4': 0, 'star5': 0}
PLATFORM = {'id': 18, 'name': 'Nintendo 3DS'}


NEW_DAYS = 7                      # the "Nuevo" ribbon: programs added to the catalogue in the last week
VIDEOS = ('videos', 90, 'Vídeos', 'Tráilers de la antigua Nintendo eShop, conservados por la Wayback Machine.')
# "Clasificaciones": id, kind, name. The names are the original shop's, the order comes from Catalog.ranked().
RANKINGS = [(6, 'title', 'Últimos lanzamientos'), (7, 'title', 'Más descargados'), (8, 'title', 'Mejor puntuados'),
            (9, 'title', 'Más populares'), (10, 'movie', 'Vídeos')]


def is_new(it):
    try:
        age = datetime.date.today() - datetime.date.fromisoformat((it['created'] or '')[:10])
    except ValueError:
        return False
    return age.days <= NEW_DAYS


def free():
    return {'id': 1, 'amount': t('Gratis'), 'currency': currency(), 'raw_value': '0'}


class Catalog:
    def __init__(self, stores=None):
        self.mtime, self.stores, self.own = 0, stores, 0      # stores: the owner's apps and news (store3ds.py)
        self.items, self.by_id, self.by_tid, self.categories, self.publishers = [], {}, {}, [], {}
        self.videos, self.reviews = Videos(), None         # reviews: set by the server (reviews3ds.py)

    def load(self):
        """(Re)read catalog.json when it changes. False when there is none (the mocks answer)."""
        own = (self.stores.load() if self.stores else 0, selfapp3ds.stamp())
        try:
            m = os.path.getmtime(CATALOG)
        except OSError:
            return False
        if (m, own) != (self.mtime, self.own):
            with open(CATALOG, encoding='utf-8') as f:
                d = json.load(f)
            mine = {}
            for it in self.stores.items if self.stores else []:
                mine.setdefault(it['title_id'], it)
            app = selfapp3ds.item()
            if app:
                mine[app['title_id']] = app
            self.items = list(mine.values()) + [it for it in d['items'] if it['title_id'] not in mine]
            self.by_id = {it['id']: it for it in self.items}
            self.by_tid = {it['title_id']: it for it in self.items}
            # one id per author: the eShop remembers a publisher's name by its id
            self.publishers = {n: i + 1 for i, n in enumerate(sorted({it['author'] for it in self.items}, key=str.lower))}
            used = {k for it in self.items for k in it['categories']}
            self.categories = [c for c in d['categories'] if c['key'] in used]
            self.mtime, self.own = m, own
        return True

    # ---- samurai (catalogue) ----
    def img(self, base, name, fallback):
        return f'{base}/i/{name}' if name else f'{base}/i/{fallback}'

    def summary(self, it, base):
        return {
            'id': it['id'], 'product_code': it['product_code'], 'name': it['name'],
            'icon_url': self.img(base, it.get('icon'), 'no_icon.jpg'),
            'banner_url': self.img(base, it.get('banner'), 'no_banner.jpg'),
            'release_date_on_eshop': it['updated'] or it['created'] or '2026-01-01',
            'publisher': {'id': self.publishers.get(it['author'], 1), 'name': it['author']}, 'platform': PLATFORM,
            'retail_sales': False, 'eshop_sales': True, 'new': is_new(it), 'demo_available': False,
            'aoc_available': False, 'in_app_purchase': False,
            'star_rating_info': self.reviews.stars(it) if self.reviews else NO_STARS,
        }

    def in_category(self, key):
        if key in ('all', 'homebrew'):
            return self.items
        if key == 'new':
            return sorted(self.items, key=lambda it: it['updated'], reverse=True)
        return [it for it in self.items if key in it['categories']]

    def sorted(self, items, how):
        """The eShop's "Ordenar por" (sort=new|popular|score|...): newest update, or GitHub stars as popularity."""
        if how == 'new':
            return sorted(items, key=lambda it: it['updated'] or '', reverse=True)
        if how == 'score' and self.reviews:
            return sorted(items, key=lambda it: (self.reviews.average(it), it['stars'] or 0), reverse=True)
        if how in ('popular', 'score'):
            return sorted(items, key=lambda it: it['stars'] or 0, reverse=True)
        if how in ('name', 'title', 'alphabetical'):
            return sorted(items, key=lambda it: it['name'].lower())
        return items

    def directory_head(self, key, did, name, desc, base):
        own = f'cat-{key}-banner-{lang()}.jpg'       # the banner has the name in it
        own = own if os.path.isfile(os.path.join(HERE, 'catalog', 'i', own)) else f'cat-{key}-banner.jpg'
        return {'name': t(name), 'id': did, 'icon_url': f'{base}/i/cat-{key}-icon.jpg', 'icon_width': 102, 'icon_height': 76,
                'banner_url': f'{base}/i/{own}', 'description': t(desc), 'type': 'search',
                'standard': True, 'new': key != 'videos' and any(is_new(it) for it in self.in_category(key)),
                'component': 'movie' if key == 'videos' else 'title', 'alias': key}

    def all_directories(self):
        out = [('new', 1, 'Novedades', 'Los homebrew actualizados más recientemente.')]
        out += [(c['key'], c['id'], c['name'], c['description']) for c in self.categories]
        return out + ([VIDEOS] if self.videos.load().items else [])

    def directories(self, base):
        dirs = []
        if selfapp3ds.TITLE in self.by_tid:
            dirs.append(dict(self.app_directory(base), index=1))
        for i, (key, did, name, desc) in enumerate(self.all_directories(), len(dirs)):
            d = self.directory_head(key, did, name, desc, base)
            d['index'] = i + 1
            # No 'contents' here: then the eShop asks directory/<id> for the whole category. With a partial
            # list (total larger than what is listed) it fails with 007-0301 when the category is opened.
            dirs.append(d)
        return {'directories': {'directory': dirs, 'length': len(dirs), 'catalog_id': 1}}

    def page(self, rows, kind, q, base):
        """A piece of a list of programs ('title') or videos ('movie')."""
        off, lim = int(q.get('offset') or 0), int(q.get('limit') or 25)
        part = rows[off:off + lim]
        show = self.videos.movie if kind == 'movie' else self.summary
        return {'content': [{'index': off + j + 1, kind: show(x, base)} for j, x in enumerate(part)],
                'length': len(part), 'offset': off, 'total': len(rows)}

    def ranked(self, rid):
        """A ranking's rows, best first."""
        if rid == 10:
            return self.videos.load().items
        if rid == 6:
            return sorted(self.items, key=lambda it: it['created'] or '', reverse=True)
        if rid == 7:
            n = self.reviews.downloads() if self.reviews else {}
            return sorted(self.items, key=lambda it: (n.get(it['id'], 0), it['stars'] or 0), reverse=True)
        if rid == 8:
            return [it for it in self.sorted(self.items, 'score') if not self.reviews or self.reviews.average(it)]
        return self.sorted(self.items, 'popular')

    def rankings(self):
        filters = {'filter': [{'id': c['id'], 'name': t(c['name'])} for c in self.categories]}
        rows = [dict({'id': i, 'type': kind, 'name': t(name)}, **({'filters': filters} if kind == 'title' else {}))
                for i, kind, name in RANKINGS if kind == 'title' or self.videos.load().items]
        return {'rankings': {'ranking': rows, 'length': len(rows)}}

    def ranking(self, rid, qs, q, base):
        row = next((r for r in RANKINGS if r[0] == rid), None)
        if not row:
            return None
        rows = self.ranked(rid)
        only = {int(x) for k in ('filter', 'filter[]', 'filter_id', 'filters', 'filters[]') for v in qs.get(k, []) for x in re.findall(r'\d+', v)}
        if only and row[1] == 'title':
            keys = {c['key'] for c in self.categories if c['id'] in only}
            rows = [it for it in rows if keys & set(it['categories'])]
        return {'ranking': {'id': rid, 'type': row[1], 'name': t(row[2]), 'contents': self.page(rows[:100], row[1], q, base)}}

    def app_directory(self, base):
        """eShop-U Config on the front page: the shop's "single" kind, one program instead of a category."""
        it = self.by_tid[selfapp3ds.TITLE]
        return {'name': it['name'], 'id': selfapp3ds.DIRECTORY, 'icon_url': f'{base}/i/eshopu-config-tile.jpg', 'icon_width': 102,
                'icon_height': 76, 'banner_url': f'{base}/i/eshopu-config-front.jpg', 'description': t(it['description']),
                'type': 'single', 'standard': True, 'new': is_new(it), 'component': 'title', 'alias': 'config',
                'contents': self.page([it], 'title', {}, base)}

    def title_name(self, tid):
        self.load()
        return self.by_tid[tid.upper()]['name'] if tid.upper() in self.by_tid else ''

    def directory(self, ref, q, base):
        if ref in (str(selfapp3ds.DIRECTORY), '~config') and selfapp3ds.TITLE in self.by_tid:
            return {'directory': self.app_directory(base)}
        for key, did, name, desc in self.all_directories():
            if ref in (str(did), '~' + key):
                d = self.directory_head(key, did, name, desc, base)
                if key == 'videos':
                    d['contents'] = self.page(self.videos.items, 'movie', q, base)
                else:
                    d['contents'] = self.page(self.sorted(self.in_category(key), q.get('sort')), 'title', q, base)
                return {'directory': d}
        return None

    def title(self, cid, base):
        it = self.by_id.get(cid)
        if not it:
            return None
        out = self.summary(it, base)
        cats = [t(c['name']) for c in self.categories if c['key'] in it['categories']]
        desc = t(it['description']) or it['name']
        extra = []
        if 'ds' in it['categories']:
            extra.append(t('Programa de DS/DSi: se instala en la memoria de la consola, no en la tarjeta SD.'))
        if it['version']:
            extra.append(t('Versión: ') + it['version'])
        if it['license']:
            extra.append(t('Licencia: ') + it['license'])
        if it['source']:
            extra.append(t('Código fuente: ') + it['source'])
        if extra:
            desc += '\n\n' + '\n'.join(extra)
        out.update({
            'formal_name': it['name'], 'description': desc, 'genre': ', '.join(cats) or 'Homebrew',
            'display_genre': ', '.join(cats) or 'Homebrew', 'release_date_on_retail': '',
            'number_of_players': '1', 'data_size': it['size'], 'disclaimer': '',
            'screenshots': {'screenshot': [self.shot(sh, base) for sh in it.get('shots') or []]},
            'thumbnails': {'thumbnail': [{'type': 'small', 'url': out['icon_url']}]},   # the icon on the title page
            'title_id': it['title_id'], 'title_version': 0,
            'copyright': {'text': '© ' + it['author'] + ('' if it.get('own') or it.get('self') else t(' · catálogo de Universal-DB'))}, 'downloadable': True,
            **(self.reviews.preference(it) if self.reviews else {}),
            # No rating_info: the eShop only accepts rating boards it knows (ESRB, PEGI...), an own one makes it
            # crash, and homebrew has no real rating. Its place (right of the icon) stays empty.
        })
        return {'title': out}

    def shot(self, sh, base):
        urls = [{'type': 'upper', 'value': f"{base}/i/{sh['upper']}"}]
        if sh.get('lower'):
            urls.append({'type': 'lower', 'value': f"{base}/i/{sh['lower']}"})
        return {'image_url': urls, 'thumbnail_url': urls}

    # ---- ninja (shop) ----
    def ec_info(self, it):
        # the console refuses (007-2991) a download that is not newer than what it has; programs without a number: always
        return {'title_id': it['title_id'], 'content_size': it['size'] or 1, 'title_version': it.get('title_version') or 0xFFFF,
                'disable_download': False}

    def online_prices(self, ids):
        return {'online_prices': {'online_price': [
            {'title_id': cid, 'eshop_sales_status': 'onsale', 'price': {'regular_price': free()}}
            for cid in ids if cid in self.by_id]}}

    def prepurchase(self, it):
        zero = money(0)
        return {'prepurchase_info': {'current_balance': zero, 'post_balance': zero, 'tax_excluded': False,
                'purchasing_content': [{'title_ec_info': self.ec_info(it), 'pre_order': False,
                                        'payment_amount': {'price': {'regular_price': free()}, 'total_amount': zero, 'tax_amount': zero}}]}}

    def purchase(self, it):
        n = int(time.time())
        return {'transaction_result': {'transaction_id': n, 'ticket_id': n, 'integrated_account': False,
                'post_balance': money(0), 'title_ec_info': self.ec_info(it)}}

    def answer(self, path, qs, base):
        """JSON for a catalogue/shop request (qs: query, each name -> list of values), or None."""
        if not self.load():
            return None
        q = {k: v[0] for k, v in qs.items()}
        m = re.match(r'^/samurai/ws/\w+/(directories|directory/([^/]+)|title/(\d{14}))$', path)
        if m:
            if m.group(1) == 'directories':
                return self.directories(base)
            if m.group(2):
                return self.directory(m.group(2), q, base)
            return self.title(int(m.group(3)), base)
        if re.match(r'^/samurai/ws/\w+/rankings$', path):
            return self.rankings()
        m = re.match(r'^/samurai/ws/\w+/ranking/(\d+)$', path)
        if m:
            return self.ranking(int(m.group(1)), qs, q, base)
        if re.match(r'^/samurai/ws/\w+/movies$', path):
            return {'contents': self.page(self.videos.search(q.get('freeword') or ''), 'movie', q, base)}
        m = re.match(r'^/samurai/ws/\w+/movie/(\d{14})$', path)
        if m and int(m.group(1)) in self.videos.load().by_id:
            v = self.videos.by_id[int(m.group(1))]
            self.videos.clip(v['files'][0]['file'])   # it is about to be played: start fetching it
            return {'movie': self.videos.movie(v, base)}
        if re.match(r'^/ninja/ws/\w+/titles/online_prices$', path):
            return self.online_prices([int(x) for v in qs.get('title[]', []) for x in v.split(',') if x.strip().isdigit()])
        if path == '/ninja/ws/titles/id_pair':       # "Updates": the page of each program with a newer version
            tids = [x.upper() for x in q.get('title_id[]', '').split(',')]
            return {'title_id_pairs': {'title_id_pair': [
                {'title_id': x, 'ns_uid': self.by_tid[x]['id'], 'type': 'TITLE'} for x in tids if x in self.by_tid]}}
        if re.match(r'^/ninja/ws/\w+/title/public_status$', path):   # asked after scanning a program's QR code, or when another program opens its page (by title id)
            cid = int(q['ns_uid']) if q.get('ns_uid', '').isdigit() else self.by_tid.get(q.get('title_id', '').upper(), {}).get('id', 0)
            return {'title_public_status': {
                'ns_uid': cid, 'title_id': self.by_id[cid]['title_id'] if cid in self.by_id else '0' * 16,
                'public_status': 'PUBLIC' if cid in self.by_id else 'NONPUBLIC'}}
        m = re.match(r'^/ninja/ws/\w+/title/(\d{14})/(ec_info|prepurchase_info|!purchase)$', path)
        if m and int(m.group(1)) in self.by_id:
            it = self.by_id[int(m.group(1))]
            return {'ec_info': lambda: {'title_ec_info': self.ec_info(it)},
                    'prepurchase_info': lambda: self.prepurchase(it),
                    '!purchase': lambda: self.purchase(it)}[m.group(2)]()
        return None

    def versions(self):
        """The version list ("Updates"): 16 bytes of header, then title id and version of each program that has one."""
        self.load()
        rows = [struct.pack('<QII', t, v, 0) for t, v in sorted((int(it['title_id'], 16), it.get('title_version') or 0) for it in self.items) if v]
        return b'\x01' + bytes(15) + b''.join(rows)

    def ds_code(self, tid):
        """The code of a DS program this server wraps in a .cia itself (dsi3ds.py), or ''."""
        self.load()
        return (self.by_tid.get(tid.upper()) or {}).get('ds_code') or ''

    def cia_url(self, tid):
        self.load()
        it = self.by_tid.get(tid.upper())
        return it['cia'] if it else None
