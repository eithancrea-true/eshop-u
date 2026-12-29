"""eShop answers for the menus outside the catalogue: search lists, history, reviews, support.

Shapes follow the other eShop answers (a plural root holding a list under the singular name).
They are refined with the plugin's key log (ESHOPU_KEYLOG build, sdmc:/eshopu_keys.txt), which
lists every field the eShop looks up and the ones it misses.
"""
import datetime
import os
import re
import urllib.parse

from locale3ds import money, t as tr


def page(root, item, rows, q):
    off, lim = int(q.get('offset') or 0), int(q.get('limit') or 20)
    part = rows[off:off + lim]
    return {root: {item: part, 'length': len(part), 'offset': off, 'total': len(rows)}}


def search_lists(what, catalog):
    """genres / publishers / searchcategory: the lists of the search and "Filtrar por..." screens."""
    cats = [{'id': c['id'], 'name': tr(c['name'])} for c in catalog.categories]
    if what == 'genres':
        return {'genres': {'genre': cats, 'length': len(cats)}}
    if what == 'publishers':
        names = sorted({it['author'] for it in catalog.items}, key=str.lower)
        rows = [{'id': i + 1, 'name': n} for i, n in enumerate(names)]
        return {'publishers': {'publisher': rows, 'length': len(rows)}}
    # searchcategory: groups of categories (format read from the eShop's parser)
    # "Plataforma": one group per console with its kinds of software; each choice carries the query
    # parameters the eShop adds to samurai titles (genres already list our categories)
    rows = [{'id': 1, 'name': 'Homebrew', 'params': {'param': [{'key': 'search_category', 'value': 'homebrew'}]}}]
    group = {'id': 1, 'name': 'Nintendo 3DS', 'search_category': rows}
    return {'search_categories': {'search_category_group': [group], 'length': 1}}


def search_titles(qs, q, base, catalog, videos=False):
    """samurai titles?title[]=&freeword=&genre[]=&publisher[]=&search_category[]=&sort=&offset=&limit=.

    contents?... (the search box) is the same with the videos of that name after the programs."""
    def ids(*names):
        out = set()
        for n in names:
            for v in qs.get(n, []) + qs.get(n + '[]', []):
                out |= {int(x) for x in re.split(r'[,\s]+', v) if x.isdigit()}
        return out
    items = catalog.items
    only = ids('title')
    if only:                                     # "Updates" asks for these and closes with an error if it gets any other
        items = [it for it in items if it['id'] in only]
    for name in ('genre', 'search_category'):   # Género and Plataforma: both are our categories, each must match
        cats = ids(name)
        if cats:
            keys = {c['key'] for c in catalog.categories if c['id'] in cats}
            items = [it for it in items if keys & set(it['categories'])]
    pubs = ids('publisher')
    if pubs:
        names = sorted({it['author'] for it in catalog.items}, key=str.lower)
        want = {names[i - 1] for i in pubs if 0 < i <= len(names)}
        items = [it for it in items if it['author'] in want]
    words = (q.get('freeword') or q.get('keyword') or q.get('pattern') or q.get('q') or '').lower().split()
    if words:
        items = [it for it in items
                 if all(w in (it['name'] + ' ' + it['author'] + ' ' + (it['description'] or '')).lower() for w in words)]
    # "+0" / "-14": days from today (the menu's recent releases)
    for name, keep in (('release_date_after', lambda d, day: d >= day), ('release_date_before', lambda d, day: d <= day)):
        m = re.fullmatch(r'\s*([+-]?\d{1,4})\s*', q.get(name) or '')
        if m:
            limit = (datetime.date.today() + datetime.timedelta(days=int(m.group(1)))).isoformat()
            items = [it for it in items if keep(it['updated'] or it['created'] or '', limit)]
    items = catalog.sorted(items, q.get('sort'))
    off, lim = int(q.get('offset') or 0), int(q.get('limit') or max(25, len(only)))
    found = [('title', it) for it in items]
    if videos and words:
        found += [('movie', v) for v in catalog.videos.search(' '.join(words))]
    rows = [{'index': off + j + 1, kind: catalog.videos.movie(x, base) if kind == 'movie' else catalog.summary(x, base)}
            for j, (kind, x) in enumerate(found[off:off + lim])]
    return {'contents': {'content': rows, 'length': len(rows), 'offset': off, 'total': len(found)}}


def day(t):
    return datetime.datetime.fromtimestamp(t).strftime('%Y-%m-%d')


def answer(path, qs, base, catalog, store, who, body=b''):
    q = {k: v[0] for k, v in qs.items()}
    catalog.load()
    m = re.match(r'^/samurai/ws/\w+/(genres|publishers|searchcategory)$', path)
    if m:
        return search_lists(m.group(1), catalog)
    if re.match(r'^/samurai/ws/\w+/titles$', path):   # search results ("Buscar" / "Buscar con filtro")
        return search_titles(qs, q, base, catalog)
    if re.match(r'^/samurai/ws/\w+/contents$', path):   # the search box of the main screen
        return search_titles(qs, q, base, catalog, videos=True)
    if re.match(r'^/ninja/ws/\w+/movie/\d+/!play$', path):   # a video starts: nothing to count
        return {}
    if re.match(r'^/samurai/ws/\w+/publishers/contacts$', path):
        # "Atención al consumidor": the eShop reads contacts.primary_contact as plain text
        return {'contacts': {'primary_contact': 'eShop-U\nhttps://github.com/eithancrea-true/eshop-u'}}
    owned = [x for x in reversed(store.owned(who)) if x['id'] in catalog.by_id]   # newest first
    if path == '/ninja/ws/my/transactions':   # "Movimientos de la cuenta": every download, all free
        wallet = store.wallets.get(who)
        funds, cur = wallet['hist'], wallet['cur']
        def balance(t):   # ... after what happened at that time
            return money(next((h['bal'] for h in reversed(funds) if h['t'] <= t), 0), cur)
        rows = [(x['t'], {'type': tr('Descarga'), 'description': catalog.by_id[x['id']]['name'], 'transaction_amount': money(0, cur),
                          'title': catalog.summary(catalog.by_id[x['id']], base), 'receipt': True}) for x in owned]
        rows += [(h['t'], {'type': tr('Descarga' if h['how'].startswith('plays') else 'Fondos'), 'transaction_amount': money(abs(h['amt']), cur), 'balance': money(h['bal'], cur), 'receipt': False,
                           'description': tr('Jugadas de Badge Arcade') + ': ' + h['how'][5:] if h['how'].startswith('plays') else
                           tr('Tarjeta prepago (simulada)' if h['how'] == 'prepaid' else 'Fondos (simulados)')}) for h in reversed(funds)]
        rows.sort(key=lambda r: -r[0])
        rows = [dict({'balance': balance(t)}, **r, index=i + 1, id=t, date=day(t), traceable=False) for i, (t, r) in enumerate(rows)]
        return page('transactions', 'transaction', rows, q)
    m = re.match(r'^/ninja/ws/my/transaction/(\d+)/receipt$', path)
    if m:   # "Ver factura" after a download / in the history
        x = next((x for x in owned if abs(x['t'] - int(m.group(1))) <= 5), None)
        if x:
            it = catalog.by_id[x['id']]
            # format read from the eShop's parser: receipt.header + statement[] of {header, content} rows
            rows = [(tr('Programa'), it['name']), (tr('Autor'), it['author']), (tr('Fecha'), day(x['t'])),
                    (tr('Tipo'), tr('Descarga gratuita')), (tr('Precio'), tr('Gratis')), (tr('Número de movimiento'), str(m.group(1))),
                    (tr('Tienda'), tr('eShop-U (homebrew de Universal-DB)'))]
            r = {'transaction_id': int(m.group(1)), 'header': tr('Comprobante de descarga'),
                 'statement': [{'header': h, 'content': c} for h, c in rows]}
            return {'receipt': r}
    if path == '/ninja/ws/my/shared_title_ids':   # at startup, once anything was downloaded
        # format read from the eShop's parser: owned_titles.total + owned_title[] of {id, title_id}
        rows = [{'id': x['id'], 'title_id': catalog.by_id[x['id']]['title_id']} for x in owned]
        return {'owned_titles': {'owned_title': rows, 'length': len(rows), 'offset': 0, 'total': len(rows)}}
    if path == '/ninja/ws/my/shared_titles':   # "Programas descargados": the full title of each download
        rows = [catalog.title(x['id'], base)['title'] for x in owned]
        r = page('owned_titles', 'owned_title', rows, q)
        r['shared_titles'] = r['owned_titles']
        return r
    if path == '/ninja/ws/my/votable_titles/!put':
        # "Analizar títulos" first tells which programs the console has (the plugin counts every installed one,
        # the original only those played for an hour), then asks which of them can be reviewed
        f = urllib.parse.parse_qs(body.decode('latin-1'))
        store.installed[who] = {x.upper() for v in f.values() for t in v for x in re.findall(r'[0-9A-Fa-f]{16}', t)}
        return {}
    if path == '/ninja/ws/my/votable_titles':
        have = store.installed.get(who, set()) | {catalog.by_id[x['id']]['title_id'] for x in owned}   # it only tells the others
        items = sorted((it for it in catalog.items if it['title_id'] in have), key=lambda it: it['name'].lower())
        off, lim = int(q.get('offset') or 0), int(q.get('limit') or 100)
        rows = [{'index': off + i + 1, 'title': catalog.summary(it, base)} for i, it in enumerate(items[off:off + lim])]
        return {'contents': {'content': rows, 'length': len(rows), 'offset': off, 'total': len(items)}}
    if path == '/ninja/ws/my/votes':   # "Mis análisis": the reviews sent from this console/account
        rows = []
        for cid, v in sorted(store.votes(who).items(), key=lambda kv: -kv[1]['t']):
            if int(cid) in catalog.by_id:
                f = v.get('fields') or {}      # the eShop wants real JSON types here and all five answers
                rows.append({'index': len(rows) + 1, 'title': catalog.summary(catalog.by_id[int(cid)], base),
                             'q1': f.get('gender') == 'F', 'q2': int(f.get('age') or 0),
                             'q3': int(f.get('q3') or v['stars']), 'q4': f.get('q4') == 'true', 'q5': f.get('q5') == 'true'})
        return page('votes', 'vote', rows, q)
    m = re.match(r'^/ninja/ws/my/votes/!(put|delete)$', path)
    if m:   # a review sent (or withdrawn)
        # body, read from the eShop's code: id, age and gender (M/F) of who liked it most, q3 = stars 1-5,
        # q4 and q5 = the two yes/no questions. Age and gender stay here, only for "Mis análisis" of that same
        # console: they are never published nor sent to the accounts server.
        f = {k: v[0] for k, v in urllib.parse.parse_qs(body.decode('latin-1')).items()}
        cid = next((int(x) for x in f.values() if re.fullmatch(r'\d{14}', x)), None)
        it = catalog.by_id.get(cid)
        if not it:
            return {}
        linked = who.startswith('s:')
        if m.group(1) == 'delete':
            store.set_vote(who, cid, None)
            if linked:
                store.api('review_del', id='3ds:' + it['slug'], s=who[2:])
        elif re.fullmatch('[1-5]', f.get('q3') or ''):
            vote = {'stars': int(f['q3'])}
            if f.get('q4'):
                vote['who'] = 'gamers' if f['q4'] == 'true' else 'everyone'
            if f.get('q5'):
                vote['style'] = 'intense' if f['q5'] == 'true' else 'casual'
            store.set_vote(who, cid, dict(vote, fields={k: f[k] for k in ('gender', 'age', 'q3', 'q4', 'q5') if re.fullmatch(r'[MF]|\d{1,3}|true|false', f.get(k) or '')}))
            if linked:   # the account's review, shared with the Wii U store
                store.api('review', id='3ds:' + it['slug'], s=who[2:], **vote)
        if linked and catalog.reviews:
            catalog.reviews.forget(it)
        return {}
    return None
