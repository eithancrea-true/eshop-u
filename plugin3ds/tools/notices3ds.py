"""Notifications for the consoles' HOME menu list, one per line: "id|title|text" (see Includes/eshopu_notices.h).

A console shows each id once, up to three each time it asks: the plugin when the eShop opens or finishes a download,
and the eShop-U Config app when it starts. Nothing about the console is kept here.
"""
import datetime
import re

import themes3ds
from locale3ds import lang, t

RECENT = 14        # days: older news and programs are not worth a notification


def recent(day):
    try:
        return 0 <= (datetime.date.today() - datetime.date.fromisoformat((day or '')[:10])).days <= RECENT
    except ValueError:
        return False


def number(version):
    m = re.fullmatch(r'(\d+)\.(\d+)\.(\d+)', version or '')
    return tuple(map(int, m.groups())) if m else (0, 0, 0)


def line(key, title, text):
    flat = lambda s: re.sub(r'[|\s]+', ' ', s or '').strip()
    return f'{key}|{flat(title)[:31]}|{flat(text)[:380]}\n'


def answer(q, catalog, stores, plugin, series='0'):
    """q: the query; plugin, series: the version the server has."""
    done = catalog.title_name(q.get('done', ''))
    if q.get('done'):
        # the same program again another day is another notification
        key = f"d{q['done'][-10:].lower()}-{datetime.datetime.now():%y%m%d%H%M}"
        return line(key, t('Descarga completada'), t('{} ya está en el menú HOME.').format(done)) if done else ''
    if q.get('miis', '').isdigit():        # the plugin has just left this many in the Plaza
        return line(f'm{datetime.datetime.now():%y%m%d%H%M}', t('Plaza Mii de StreetPass'), t('Te espera un Mii especial. ¡Ve a conocerlo!') if q['miis'] == '1'
                    else t('Te esperan {} Miis especiales. ¡Ve a conocerlos!').format(q['miis'][:2]))
    rows = []
    if q.get('plugin') and (q.get('series', '0'), number(q['plugin'])) < (series, number(plugin)):
        rows.append(line('v' + plugin, t('Actualización de eShop-U'), t('Ya está la versión {}. Ábrela desde eShop-U Config.').format(plugin)))
    for n in stores.news(lang())['news']['news_entry'][:2]:
        if recent(n['date']):
            rows.append(line(f"n{n['id']}", n['headline'], n['description']))
    themes = themes3ds.themes()
    if themes:
        names = [t(x['name']) for x in themes[:3]]
        rows.append(line(f"t{themes[0]['id']}", t('Temas nuevos'), t('En la Tienda de Temas: {} y más.').format(', '.join(names))))
    for it in [x for x in catalog.in_category('new') if recent(x.get('created')) and not x.get('self')][:2]:
        rows.append(line('p' + it['title_id'][-10:].lower(), t('Nuevo en la eShop'), t('{}: gratis en la eShop de eShop-U.').format(it['name'])))
    return ''.join(rows)
