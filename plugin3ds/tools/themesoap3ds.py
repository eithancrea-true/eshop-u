"""eShop-U's answers to the 3DS system's shop module (NIM) for the Theme Shop: catalogue, tickets and downloads.

  POST /ecs/services/ECommerceSOAP   GetAccountStatus (where everything else is), ticket list, tickets
  POST /cas/services/CatalogingSOAP  ListTitlesEx (packs), ListContentSetsEx (themes), GetContentSizes
  POST /ias/services/...             only SetCountry is acknowledged
  POST /nus/services/NetUpdateSOAP   "is there a system update?": always no (see no_update)
  GET  /ccs/download/<title>/<file>  the packs' files (built from tools/themes/, see themepack3ds.py)
  POST /ninja/ws/<country>/title/<title>/aocs/!purchase_ctr   "buying" (all themes are free)

Requests that would change the account a console has registered (Register, Unregister...) are refused on purpose.
Requests carry console identities: only their action and shop fields are logged, and nothing of them is kept.
Answer formats from shopdeck (Aftendo, GPL-2.0) and BadgeCade's Theme Shop (GPL-2.0-or-later).
"""
import base64
import hashlib
import json
import os
import re
import struct
import threading
import time
import urllib.parse
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

import locale3ds as loc
import themepack3ds as pack3ds
import plays3ds
import plaza3ds
import plazashelf
import themebody3ds
import themes3ds
import wallet3ds

CACHE = os.path.join(themes3ds.FOLDER, '.cache')
PRODUCT = 'CTR-M-EU%d%s'           # a pack's product code
SIZE_MOST = 64 << 20                 # told for a whole pack: nobody downloads all of it
TMDS = 40                           # a pack's last versions: it can change between two questions of a console
PAST = 8                            # and what was in the last ones, for a visit that began before a change
VISIT = 1800
LOCK = threading.Lock()
PINS = {}             # address -> [time, {title id: version}]: the packs as they were when its visit began
CHECKED = {}          # address -> (theme id, time) of the last download code accepted
packs_made = {}
REGION = {}           # address -> the console's region, for the purchases and codes, which do not say it


def theme_files(theme):
    """{'body_LZ.bin': ..., 'bgm.bcstm': ...}: the theme's own files, or made from its two pictures."""
    files = {}
    for name in ('body_LZ.bin', 'bgm.bcstm'):
        path = os.path.join(theme['path'], name)
        if os.path.isfile(path):
            with open(path, 'rb') as f:
                files[name] = f.read()
    if 'body_LZ.bin' not in files:
        body = themebody3ds.body(theme)
        cached = os.path.join(CACHE, hashlib.sha256(body).hexdigest()[:32] + '.lz')
        if not os.path.isfile(cached):                     # packing takes some seconds
            os.makedirs(CACHE, exist_ok=True)
            with open(cached + '.tmp', 'wb') as f:
                f.write(pack3ds.lz11_compress(body))
            os.replace(cached + '.tmp', cached)
        with open(cached, 'rb') as f:
            files['body_LZ.bin'] = f.read()
    return files


def open_plaza(theme):
    """The two pictures of a Theme Plaza theme's page. The first time, the theme goes in its pack too."""
    shown, new = plazashelf.prepare(theme, PRODUCT, print)
    if new:
        with LOCK:
            make_packs()
    return shown


def bring(content, tid, p, log):
    """The bytes of a content that is not here, made from the theme Theme Plaza has now. None if it cannot be."""
    ident = content.theme['plaza']
    try:
        data = pack3ds.ncch(tid, plaza3ds.parts(ident), p['product'])
        if hashlib.sha256(data).digest() == content.sha:
            return data
        log(f'  Theme Plaza {ident}: its author changed it, reading it again')       # the console would refuse it: next time
        plazashelf.prepare(content.theme, PRODUCT, log, again=True)
        with LOCK:
            make_packs()
    except plaza3ds.Off as e:
        log(f'  Theme Plaza {ident}: no ({e.args[0]})')
    return None


def pack_version(tid, contents):
    """A pack's version: one more each time what is in it changes (kept in tools/themes/versions.json, or with the
    consoles' data)."""
    path, known = os.path.join(themes3ds.KEPT, 'theme_versions.json' if themes3ds.KEPT != themes3ds.FOLDER else 'versions.json'), {}
    for place in dict.fromkeys((os.path.join(themes3ds.FOLDER, 'versions.json'), path)):      # it never goes back
        if os.path.isfile(place):
            with open(place, encoding='utf-8') as f:
                for tid_, row in json.load(f).items():
                    if row['version'] >= known.get(tid_, {}).get('version', 0):
                        known[tid_] = row
    key, now = f'{tid:016X}', hashlib.sha256(b''.join(pack3ds.sha(d) for _, d in contents)).hexdigest()
    if known.get(key, {}).get('sum') != now:
        known[key] = {'version': known.get(key, {}).get('version', 0) + 1, 'sum': now}
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(known, f, indent=1)
        os.replace(path + '.tmp', path)
    return known[key]['version']


def packs(region=None):
    """The packs of a region, or of all of them. {title id: {tmd, files {content id: data}, contents {index: (id, size)}, themes {index: theme}, version}}"""
    if packs_made and (LOCK.locked() or time.time() - packs_made['looked'] < 1 and packs_made['at'][1:] == (plazashelf.stamp(), plazashelf.turn())):
        # being made again, or just looked at: the ones there are
        return {t: p for t, p in packs_made['packs'].items() if region in (None, p['region'])}
    with LOCK:
        return make_packs(region)


def renew(work):
    """Changes the themes' folders with work(), and packs them again before anybody sees the change."""
    with LOCK:
        work()
        make_packs()


def make_packs(region=None):
    changed = themes3ds.changed(), plazashelf.stamp(), plazashelf.turn()
    if packs_made.get('at') != changed:
        old, groups, result = packs_made.get('packs', {}), {}, {}
        for theme in themes3ds.shop(retired=True):
            groups.setdefault(theme['id'] // 1000000, {})[theme['id'] % 1000000] = theme
        for number, themes in groups.items():
            if not 0 <= number <= 9 or not all(0 < i < 1024 for i in themes):
                continue
            # Theme Plaza's change with each one that somebody opens, the ones here hardly ever
            sign = (plazashelf.stamp(), plazashelf.turn()) if any(t.get('plaza') for t in themes.values()) else changed[0]
            tids = {shop: f'{base + number:016X}' for shop, (base, _, _) in pack3ds.PACKS.items()}
            if all(t in old and old[t]['sign'] == sign for t in tids.values()):
                result.update({t: old[t] for t in tids.values()})
            else:
                result.update(make_pack(number, themes, sign, old))
        packs_made.update(at=changed, packs=result)
    packs_made['looked'] = time.time()
    return {t: p for t, p in packs_made['packs'].items() if region in (None, p['region'])}


def make_pack(number, themes, sign, old):
    """{title id: pack}: one for each region's HOME menu, which only sees its own."""
    result, icons = {}, {}
    held = {i: theme_files(t) for i, t in themes.items() if not t.get('plaza')}
    listed = hashlib.sha256(repr([(i, t['name'], t.get('description')) for i, t in sorted(themes.items())]).encode()).hexdigest()
    for shop, (base, letter, _) in pack3ds.PACKS.items():
        tid, code = base + number, PRODUCT % (number, letter)
        before = old.get(f'{tid:016X}')
        if before and not held and before['listed'] == listed:         # only which ones are ready has changed
            index = before['index']
        else:
            icons = icons or {t['id']: themes3ds.icon(t) for t in themes.values()}
            index = pack3ds.ncch(tid, pack3ds.index_files(themes, lambda t: icons[t['id']], shop), code)
        contents, filler = [(0, index)], pack3ds.ncch(tid, {'empty': b'eShop-U'}, code)
        for i in range(1, max(themes) + 1):   # no gaps: an unused number, or a theme nobody has opened yet, holds a small filler
            contents.append((i, plazashelf.content(themes[i], tid) or filler if themes.get(i, {}).get('plaza') else
                             pack3ds.ncch(tid, held[i], code) if i in held else filler))
        seed = b'eShop-U pack 2 %d' % number + (b'' if shop == 'USA' else b' ' + shop.encode())
        ids = {i: pack3ds.content_id(i, d) for i, d in contents}
        version = pack_version(tid, contents)
        made = pack3ds.tmd(tid, version, contents)
        now = {i: (ids[i], len(d)) for i, d in contents}
        old_ones = before or {'tmds': {}, 'past': {}, 'indexes': {}}
        indexes = dict([*((k, d) for k, d in old_ones['indexes'].items() if k != f'{ids[0]:08X}'), (f'{ids[0]:08X}', index)][-2:])
        result[f'{tid:016X}'] = {
            'past': dict([*old_ones['past'].items(), (version, now)][-PAST:]), 'indexes': indexes,
            'sign': sign, 'listed': listed, 'index': index,
            'region': shop, 'version': version, 'held': themes, 'themes': {i: t for i, t in themes.items() if not t.get('retired')}, 'code': code.replace('-', ''), 'product': code,
            'ticket': 0x0004 << 48 | int(hashlib.sha256(seed).hexdigest(), 16) % (1 << 47),
            'tmd': made, 'tmds': dict([*old_ones['tmds'].items(), (version, made)][-TMDS:]),
            'files': {**indexes, **{f'{ids[i]:08X}': d for i, d in contents}}, 'contents': now}
    return result


def tag(name, value):
    return f'<{name}>{escape(str(value))}</{name}>'


def envelope(service, action, asked, body='', error=0, message=''):
    first = lambda k: (asked.get(k) or [''])[0]
    return ('<?xml version="1.0" encoding="utf-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" '
            'xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><soapenv:Body>'
            f'<{action}Response xmlns="urn:{service}.wsapi.broadon.com"><Version>2.0</Version>' + tag('DeviceId', first('DeviceId')) +
            tag('MessageId', first('MessageId')) + tag('TimeStamp', int(time.time() * 1000)) + tag('ErrorCode', error) +
            (tag('ErrorMessage', message) if message else '') + body + f'</{action}Response></soapenv:Body></soapenv:Envelope>')


def price(item, currency, limit, amount=0):
    return ('<Prices>' + tag('ItemId', item) + '<Price>' + tag('Amount', amount) + tag('Currency', currency) + '</Price><Limits>' +
            tag('Limits', limit) + '<LimitKind>PR</LimitKind></Limits><LicenseKind>PERMANENT</LicenseKind></Prices>')


def attribute(name, value):
    return '<Attributes>' + tag('Name', name) + tag('Value', value) + '</Attributes>'


def region_of(asked):
    """A shop module's request says its region (Australia's consoles have Europe's HOME menu)."""
    said = (asked.get('Region') or [''])[0]
    return 'EUR' if said == 'AUS' else said if said in pack3ds.PACKS else loc.region()


def account_status(asked, host, amount):
    country, region = (asked.get('Country') or ['US'])[0], (asked.get('Region') or ['USA'])[0]
    url = 'https://' + host
    body = '<ServiceStandbyMode>false</ServiceStandbyMode>' + tag('AccountId', (asked.get('AccountId') or ['0'])[0]) + \
        '<AccountStatus>R</AccountStatus><Balance>' + tag('Amount', amount) + tag('Currency', loc.currency()) + \
        '</Balance><EulaVersion>0</EulaVersion>' + tag('Country', country) + tag('Region', region) + \
        '<AccountAttributes><Name>LOYALTY_LOGIN_NAME</Name><Value></Value></AccountAttributes>'
    body += ''.join(tag('TIV', f"{p['ticket']}.0") for p in packs(region_of(asked)).values())
    for name, uri in (('ContentPrefixURL', '/ccs/download'), ('UncachedContentPrefixURL', '/ccs/download'),
                      ('SystemContentPrefixURL', '/ccs/download'), ('SystemUncachedContentPrefixURL', '/ccs/download'),
                      ('EcsURL', '/ecs/services/ECommerceSOAP'), ('IasURL', '/ias/services/IdentityAuthenticationSOAP'),
                      ('CasURL', '/cas/services/CatalogingSOAP')):
        body += '<ServiceURLs>' + tag('Name', name) + tag('URI', url + uri) + '</ServiceURLs>'
    # the shop asks first whether the system is up to date: see no_update()
    body += '<ServiceURLs>' + tag('Name', 'NusURL') + tag('URI', url + '/nus/services/NetUpdateSOAP') + '</ServiceURLs>'
    return body + '<IVSSyncFlag>false</IVSSyncFlag><CountryAttribits>15</CountryAttribits>'


def version_now(address, tid, p, index=None):
    """The pack's version for this console: the one there was when its visit began, also if the pack changed since. The
    HOME menu keeps the pack's list during the visit and leaves the shop ("could not obtain the data") when a theme says
    another version. A theme that was not ready then (index) needs the new one."""
    pin = PINS.get(address) if address else None
    version = pin[1].get(tid) if pin and time.time() - pin[0] < VISIT else None
    if version not in p['past']:
        return p['version']
    if index is not None and p['past'][version].get(index) != p['contents'][index]:
        del pin[1][tid]
        return p['version']
    pin[0] = time.time()
    return version


def list_titles(asked):
    currency, known, address = loc.currency(), packs(), asked.get('from')
    found = [(t.upper(), known[t.upper()]) for t in asked.get('TitleId', []) if t.upper() in known]
    if address and len(asked.get('TitleId', [])) > 1:         # a visit begins with all of them
        for a in [a for a, v in PINS.items() if time.time() - v[0] > VISIT]:
            del PINS[a]
        PINS[address] = [time.time(), {tid: p['version'] for tid, p in found}]
    body = tag('ListResultTotalSize', len(found))
    for tid, p in found:
        body += '<Titles>' + tag('TitleId', tid) + attribute('MaxUserFileSize', min(sum(s for _, s in p['contents'].values()), SIZE_MOST)) + \
            attribute('Version', version_now(address, tid, p)) + price(int(tid[-2:], 16) + 1, currency, 1) + '</Titles>'
    return body


def list_sets(asked, owned=frozenset(), row='Contents'):
    """The themes. With a download code the console looks for the code's kind (type_code) instead of a theme: it wants
    just that theme, of the type DATA_ITEM and with a price in GUNIT (what a code pays with), or it says 009-1204."""
    currency, filters = loc.currency(), asked.get('filters', [])
    # Theme Collection (get a theme again): only this console's, also the retired ones. With all of them there, it could
    # not download any: they were not in its ticket
    one = any(f.get('FilterType') == '==' and f.get('Name') in ('ITEM_CODE', 'sys.ItemCode') for f in filters)
    mine = not one and any(f.get('Name') == 'PricingSelection' and f.get('Value') == 'RELEASED' for f in filters)
    names = asked.get('Attributes', [])
    rows = []
    texts = {v for k, part in asked.items() if k != 'from' for x in part for v in (x.values() if isinstance(x, dict) else [x])}
    coded = {t['id'] for p in packs().values() for t in p['themes'].values() if type_code(t) in texts}
    last = CHECKED.get(asked.get('from'), (0, 0))
    if not coded and 'sys.ItemType' in names and time.time() - last[1] < 300:      # only the code screen asks for it
        coded = {last[0]}
    known = packs()
    for tid in (packs(region_of(asked)) if coded else asked.get('TitleId', [])):
        p = known.get(tid.upper())
        version = version_now(asked.get('from'), tid.upper(), p) if p else 0
        held = {i: t for i, t in p['held'].items() if t['id'] in owned and not (t.get('plaza') and t.get('retired'))} if p else {}
        for index, theme in sorted(({**p['themes'], **held} if one else held if mine and not coded else p['themes']).items()) if p else []:
            if coded and theme['id'] not in coded:
                continue
            values = {'sys.ItemType': 'DATA_ITEM',
                      'PUBLISHER_NAME': theme['author'], 'ITEM_CODE': f"{theme['id']:08d}", 'TitleVersion': version,
                      'sys.ItemCode': f"{p['code']}{index:08d}", 'sys.AllowContentOverlap': 'N',
                      'NewSince': (theme.get('since') or int(os.path.getmtime(os.path.join(theme['path'], 'theme.json')))) * 1000,
                      'NA_FORMAT_VERSION': 1, 'MaxUserFileSize': p['contents'][index][1]}
            wanted = {'ITEM_CODE': values['ITEM_CODE'], 'sys.ItemCode': values['sys.ItemCode']}
            if any(f.get('FilterType') == '==' and f.get('Name') in wanted and wanted[f['Name']] != f.get('Value')
                   for f in asked.get('filters', [])):
                continue
            if one or coded:              # a code's theme that is newer than the pack on the console: 009-4900 without this
                values['TitleVersion'] = version_now(asked.get('from'), tid.upper(), p, index)
            if one and theme.get('plaza'):        # somebody is getting it: the download comes in some seconds
                plaza3ds.soon(theme['plaza'])
            body = f'<{row}>' + tag('TitleId', tid.upper()) + '<Contents><TitleIncluded>true</TitleIncluded>' + \
                tag('ContentIndex', index) + '</Contents>'
            for name in names:
                lang = name[-2:].lower() if name[-2:].lower() in loc.LANGS else None      # NA_NAME_ES...
                value = loc.t(theme['name'], lang) if name.startswith('NA_NAME_') else index if name.startswith('NA_ICON_INDEX_') else \
                    loc.t(theme.get('description') or theme['name'], lang) if name.startswith('NA_DESCRIPTION_SHORT_') else \
                    (loc.t('Tema gratuito de eShop-U', lang) if not theme.get('from') else theme['from']) if name.startswith('NA_DISCLAIMER_') else values.get(name)
                if value is not None:
                    body += attribute(name, value)
            # no age rating: ESRB and the others never rated these themes, so none is claimed
            rows.append((theme['id'], body + (price(theme['id'], 'GUNIT', 0, 1) if coded else price(theme['id'], currency, 0)) + f'</{row}>'))
    # (the filters say the order: All Themes wants the highest numbers first. Here: ours, the front page's two, and Theme
    # Plaza's as they are in the catalogue, the most downloaded first)
    if any(f.get('Name') == 'ITEM_CODE' and f.get('OrderByType') == 'descending' for f in asked.get('filters', [])):
        first = [t['id'] for t, _ in plazashelf.front()]
        rows.sort(key=lambda r: (0, 0, -r[0]) if r[0] // 1000000 == 9 else (1, first.index(r[0]), 0) if r[0] in first else (2, -(r[0] // 1000000), r[0]))
    rows = [r[1] for r in rows]
    start, many = int((asked.get('ListResultOffset') or ['0'])[0]), int((asked.get('ListResultLimit') or ['200'])[0])
    return tag('ListResultTotalSize', len(rows)) + ''.join(rows[start:start + many])


def card_items(asked, log):
    """What a download code is worth: the console asks with the code's kind (ECardIdentifier, our type_code), and the
    rows are like ListItems' (plays3ds.py). It asks twice for each code: to show the theme, and again, with the pack's
    title id, once the person accepts."""
    body = list_sets(asked, row='Items')
    log(f"  code: kind {asked.get('ECardIdentifierKind')}, {body.count('<TitleIncluded>')} theme(s)")
    return body


def content_sizes(asked):
    p = packs().get((asked.get('TitleId') or [''])[0].upper())
    if not p:
        return ''
    indexes = [int(i) for part in asked.get('ContentIndex', []) for i in part.split(',') if i.strip().isdigit()]
    return ''.join(tag('ContentSize', '%08X,%d,%d' % (p['contents'][i][0], i, p['contents'][i][1])) for i in indexes if i in p['contents']) + \
        tag('TMDSize', len(p['tmd'])) + tag('MaxContentIndex', max(p['contents']))


def theme_code(theme):
    """The theme's download code: always the same, made like the programs'. The website shows it (site_themes.py)."""
    if theme.get('plaza'):
        return plaza3ds.code(theme['plaza'])
    return wallet3ds.auto_code(f"theme {theme['id']:08d}")


def type_code(theme):
    """What the console asks the catalogue for after a code is accepted: it only takes nine characters."""
    return f"{theme['id']:09d}"


def by_code(code, region, address, log):
    """(title id, pack, content index, theme) of a download code, or None. Any theme of Theme Plaza has one: it comes in
    the first time that somebody types it."""
    code = wallet3ds.clean(code)
    ident = plaza3ds.of_code(code)
    if ident:
        try:
            theme = plazashelf.add_by_code(ident, address)
            open_plaza(theme)               # its size is told now
        except plaza3ds.Off as e:
            log(f'  Theme Plaza {ident}: its code cannot be used now ({e.args[0]})')
            return None
    return next(((tid, p, i, t) for tid, p in packs(region).items() for i, t in p['themes'].items() if code and theme_code(t) == code), None)


def on_card(said):
    """The ids of our themes in what a console says it has: "<title id>:<index>-<content id>,..;<title id>:..".
    The content id comes from the file itself, so a theme of another server with the same number does not count."""
    ids, known = set(), packs()
    for tid, rows in re.findall(r'([0-9A-Fa-f]{16}):([0-9A-Fa-f,-]*)', said):
        p = known.get(tid.upper())
        for index, content in re.findall(r'(\d{1,4})-([0-9A-Fa-f]{8})\b', rows) if p else []:
            theme = p['held'].get(int(index))
            if theme and p['contents'][int(index)][0] == int(content, 16):
                ids.add(theme['id'])
    return ids


def for_app(ident, region, device, said, address, shelf, log):
    """(status, bytes): a theme of Theme Plaza for eShop-U Config, which installs it as the HOME menu's Theme Shop would.
    said: what the console has (see on_card). "ESHOPUT1", then the pack's title id (8 bytes), the content index, the
    ticket's and the TMD's sizes, how many contents follow (4 bytes each), index and size of each, and all of them."""
    try:
        theme = plazashelf.add_by_code(ident, address)
        open_plaza(theme)
    except plaza3ds.Off as e:
        log(f'  Theme Plaza {ident}: not for the list of themes now ({e.args[0]})')
        return e.args[0], b''
    index = theme['id'] % 1000000
    with LOCK:
        found = next(((t, p) for t, p in make_packs(region).items() if index in p['held'] and p['held'][index]['id'] == theme['id']), None)
    if not found or not isinstance(found[1]['files'].get(f"{found[1]['contents'][index][0]:08X}"), pack3ds.Later):
        return 503, b''
    tid, p = found
    shelf.have(device, on_card(said) | {theme['id']})
    there = {(int(i), int(c, 16)) for t, rows in re.findall(r'([0-9A-Fa-f]{16}):([0-9A-Fa-f,-]*)', said) if t.upper() == tid
             for i, c in re.findall(r'(\d{1,4})-([0-9A-Fa-f]{8})\b', rows)}
    parts = []
    for i in (0, index):
        if i and (i, p['contents'][i][0]) in there:     # content 0 always goes: the app sees whether it is needed (themeadd.c)
            continue
        data = p['files'][f"{p['contents'][i][0]:08X}"]
        if isinstance(data, pack3ds.Later):
            data = bring(data, int(tid, 16), p, log)
        if not data:
            return 503, b''              # its author has just changed it: the next time is fine
        parts.append((i, data))
    chain, owned = pack3ds.certs(), shelf.owned(device)
    ticket = pack3ds.ticket(int(tid, 16), p['ticket'], [0, *(i for i, t in p['held'].items() if t['id'] in owned)]) + chain['xs'] + chain['ca']
    log(f"  theme {theme['id']} for eShop-U Config: {len(parts)} content(s), {sum(len(d) for _, d in parts)} bytes")
    return 200, b'ESHOPUT1' + struct.pack('<QIIII', int(tid, 16), index, len(ticket), len(p['tmd']), len(parts)) + \
        b''.join(struct.pack('<II', i, len(d)) for i, d in parts) + ticket + p['tmd'] + b''.join(d for _, d in parts)


def tickets(asked, owned, store):
    """The pack's ticket: content 0 (names and icons) and the themes this console got. With a theme already in it the
    shop answers 009-1004 (already acquired) instead of downloading it."""
    body = '<ServiceStandbyMode>false</ServiceStandbyMode>'
    chain = pack3ds.certs()
    for number in asked.get('TicketId', []):
        for tid, p in packs().items():
            if number == str(p['ticket']):
                data = pack3ds.ticket(int(tid, 16), p['ticket'], [0, *(i for i, t in p['held'].items() if t['id'] in owned)])
                body += tag('ETickets', base64.b64encode(data).decode())
        played = plays3ds.bought(store, number)
        body += tag('ETickets', played) if played else ''
    return body + tag('Certs', base64.b64encode(chain['ca']).decode()) + tag('Certs', base64.b64encode(chain['xs']).decode())


def taxes(asked):
    """The buy window's tax line: themes are free and Badge Arcade's plays cost play money, without tax.
    A zero is written "0" (the shop stops on "0.00")."""
    country = (asked.get('Country') or ['US'])[0]
    cost = {i: loc.plain(plays3ds.price(i)) for i in asked.get('Items', [])}
    total = loc.plain(sum(plays3ds.price(i) for i in asked.get('Items', [])))
    items = ''.join('<ItemTaxes>' + tag('ItemId', i) + '<TaxCategory>DD</TaxCategory><TotalTax>0</TotalTax>' +
                    tag('PreTaxAmount', cost[i]) + tag('AfterTaxAmount', cost[i]) +
                    '<Taxes><TaxType>VAT</TaxType><TaxAmount>0</TaxAmount><TaxRate>0.0</TaxRate></Taxes><Discounts>0</Discounts></ItemTaxes>'
                    for i in asked.get('Items', []))
    return '<ServiceStandbyMode>false</ServiceStandbyMode><LocationTaxes><TaxLocationId>71662</TaxLocationId>' + tag('Description', country) + \
        items + '<TaxGrandTotal>0</TaxGrandTotal>' + tag('PreTaxGrandTotal', total) + tag('AfterTaxGrandTotal', total) + \
        '<DiscountsTotal>0</DiscountsTotal>' + tag('Currency', loc.currency()) + '<TaxExcluded>true</TaxExcluded></LocationTaxes>'


def money(asked, amount):
    return '<ServiceStandbyMode>false</ServiceStandbyMode><Balance>' + tag('Amount', amount) + tag('Currency', loc.currency()) + '</Balance>'


SYSTEM_HASH = hashlib.md5(b'eShop-U: no system update').hexdigest().upper()   # any fixed value: only compared with itself


def no_update(asked, host):
    """The Theme Shop stops unless the system update check answers. Ours always says "up to date": it repeats one title
    and version from the console's own list. No system file, ticket or newer version is ever offered."""
    own = next(t for t in asked.get('filters', []) if (t.get('TitleId') or '').isdigit() and (t.get('Version') or '').isdigit())
    url = f'https://{host}/ccs/download'
    return tag('ContentPrefixURL', url) + tag('UncachedContentPrefixURL', url) + '<TitleVersion>' + \
        tag('TitleId', f"{int(own['TitleId']):016X}") + tag('Version', own['Version']) + \
        '<FsSize>0</FsSize><TicketSize>848</TicketSize><TMDSize>0</TMDSize></TitleVersion><UploadAuditData>0</UploadAuditData>' + \
        tag('TitleHash', SYSTEM_HASH)


def soap(service, body, host, log, shelf, address):
    root = ET.fromstring(body)
    call = next(e for e in root if e.tag.endswith('Body'))[0]
    action, asked = call.tag.rsplit('}', 1)[-1], {}
    for e in call:
        name = e.tag.rsplit('}', 1)[-1]
        if len(e):
            asked.setdefault('filters', []).append({c.tag.rsplit('}', 1)[-1]: c.text for c in e})
        else:
            asked.setdefault(name, []).append(e.text or '')
    shown = {'titles': len(asked.get('filters', []))} if service == 'nus' else {k: v for k, v in asked.items() if k in ('TitleId', 'ContentIndex', 'Attributes', 'filters', 'Country', 'Region', 'ApplicationId',
                                                    'ListResultLimit', 'ListResultOffset')}
    log(f'  {service} {action} {json.dumps(shown)} fields {sorted(asked)}')
    loc.visit((asked.get('Country') or [''])[0])
    loc.speak((asked.get('Language') or [''])[0].lower())
    asked['from'] = address
    REGION[address] = region_of(asked)
    device = (asked.get('DeviceId') or [''])[0]
    if service == 'ecs' and device:
        shelf.seen(address, device)
    amount = shelf.balance(device) if device else 0      # play money, whole
    answers = {('cas', 'ListTitlesEx'): list_titles, ('cas', 'ListContentSetsEx'): lambda a: list_sets(a, shelf.owned(device) if device else ()), ('cas', 'GetContentSizes'): content_sizes,
               ('ecs', 'AccountGetETickets'): lambda a: tickets(a, shelf.owned(device), shelf.store), ('ecs', 'GetTaxes'): taxes, ('ecs', 'AccountCheckBalance'): lambda a: money(a, amount),
               ('ecs', 'CurrencyAccountsCheckBalance'): lambda a: money(a, amount),
               ('cas', 'ListECardItems'): lambda a: card_items(a, log),
               ('cas', 'ListItems'): lambda a: plays3ds.list_items(a, tag, attribute),
               ('nus', 'GetSystemTitleHash'): lambda a: tag('TitleHash', SYSTEM_HASH), ('nus', 'GetSystemUpdate'): lambda a: no_update(a, host), ('ecs', 'GetAccountStatus'): lambda a: account_status(a, host, amount),
               ('ecs', 'AccountListETicketIds'): lambda a: '<ServiceStandbyMode>false</ServiceStandbyMode>' +
               ''.join(tag('TIV', f"{p['ticket']}.0") for p in packs(region_of(a)).values())}
    if (service, action) in answers:
        return envelope(service, action, asked, answers[service, action](asked))
    if (service, action) in (('ias', 'SetCountry'), ('ecs', 'GetStandbyMode'), ('ecs', 'DeleteSavedCard')):   # (no card is ever kept here)
        return envelope(service, action, asked, '<ServiceStandbyMode>false</ServiceStandbyMode>')
    log(f'  {service} {action}: not answered on purpose or not known yet')
    return envelope(service, action, asked, error=1, message='eShop-U: not available')


def answer(method, path, body, host, log, shelf, address, session):
    """(status, body, content type) for one of the system's shop addresses, or None if it is not one."""
    m = re.fullmatch(r'/(ecs|cas|ias|nus)/services/\w+', path)
    if m and method == 'POST':
        try:
            return 200, soap(m.group(1), body, host, log, shelf, address), 'text/xml; charset=utf-8'
        except (ET.ParseError, StopIteration, IndexError, ValueError) as e:
            log(f'  {m.group(1)}: bad request ({type(e).__name__})')
            return 400, '', 'text/plain'
    m = re.fullmatch(r'/ccs/download/(\w{16})/(?:(tmd)(?:\.(\d{1,5}))?|(\w{8}))', path)
    if m:
        p = packs().get(m.group(1).upper())
        data = p and (p['tmds'].get(int(m.group(3) or 0), p['tmd']) if m.group(2) else p['files'].get(m.group(4).upper()))
        if isinstance(data, pack3ds.Later):
            data = bring(data, int(m.group(1), 16), p, log)
        return (200, data, 'application/octet-stream') if data else (404, b'', 'text/plain')
    form = urllib.parse.parse_qs(body.decode('latin-1')) if path.startswith('/ninja/') else {}
    region = REGION.get(address) or loc.region()
    coded = by_code((form.get('card_number') or [''])[0], region, address, log) if form else None
    if coded and path == '/ninja/ws/redeemable_card/!check':
        tid, p, index, theme = coded
        size = {'title_id': tid, 'content_size': p['contents'][index][1], 'title_version': p['version']}
        CHECKED[address] = theme['id'], time.time()
        log(f"  code of the theme {theme['id']}")
        if theme.get('plaza'):
            plaza3ds.soon(theme['plaza'])          # it comes while the person confirms
        return 200, json.dumps({'redeemable_card': {
            'number': form['card_number'][0], 'type_code': type_code(theme), 'reference_title_id': tid, 'title_ec_info': size, 'aoc_ec_info': size,
            'contents': {'content': [{'aoc': {
                'id': theme['id'], 'name': loc.t(theme['name']), 'title_id': tid, 'data_title_id': tid, 'item_id': theme['id'],
                'item_code': f"{theme['id']:08d}", 'content_indexes': {'content_index': [index], 'variation': int(tid[-2:], 16)}}}]}}},
            ensure_ascii=False), 'application/json'
    m = re.fullmatch(r'/ninja/ws/(\w\w)/title/(\w{16})/aocs?/!(purchase|redeem)(?:_ctr)?', path)
    if m:
        # the address names the shop itself (0004000000008F00; 9800 in Europe), so the pack is found by the themes asked for
        region = {'8F': 'USA', '98': 'EUR', '82': 'JPN'}.get(m.group(2)[-4:-2].upper(), region)
        asked = {coded[3]['id']} if coded else {
            int(v) for k in ('item_id[]', 'item_id') for x in form.get(k, []) for v in x.split(',') if v.strip().isdigit()}
        tid, p, got = next(((t, p, sorted(have)) for t, p in packs(region).items()
                            if (have := asked & {x['id'] for x in p['themes'].values()})), ('', None, []))
        if not p:
            log('  no such theme here')
            return 404, json.dumps({'error': {'code': '2404', 'message': loc.t('eShop-U: tema no encontrado')}}), 'application/json'
        kept = shelf.add(session, address, got)
        log(f'  themes got: {got}' + ('' if kept else ', but the console is not known: not in its ticket'))
        if not kept:
            return 400, json.dumps({'error': {'code': '3010', 'message': loc.t('eShop-U: vuelve a abrir la Tienda de Temas')}}), 'application/json'
        result = {'transaction_id': 1, 'title_id': tid, 'ticket_id': p['ticket'], 'integrated_account': True, 'post_balance': loc.money(0)}
        return 200, json.dumps({'transaction_result': result} if m.group(3) == 'redeem' else      # with a download code there is only one
                               {'transaction_results': {'transaction_result': [result]}}), 'application/json'
    return None
