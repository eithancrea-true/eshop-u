"""Nintendo Badge Arcade (USA) buys its plays through the system's shop module, like the themes, and pays them here
with the simulated balance (wallet3ds.py): play money, never real.

The game asks for the bundles of its "service" title and gets a ticket for each purchase, which it uses up once.
Formats and item codes from BadgeCade's shopdeck changes (GPL-2.0-or-later).
"""
import base64
import json
import re
import secrets
import struct
import time

import locale3ds as loc
import themepack3ds as pack3ds

TITLE = '0004000D00153500'
GAME = '0004000000153500'                              # the payment applet buys in the game's name
# item id -> (item code, how many times 5 plays): Nintendo's four bundles; prices by currency in locale3ds.py
BUNDLES = {15350000 + n: (f'CTRVJWVE{n:08d}', n) for n in (1, 2, 3, 4)}
KEEP = 24 * 3600                                     # a ticket can be asked for again (lost connection) for a day


def list_items(asked, tag, attribute):
    if TITLE not in [t.upper() for t in asked.get('TitleId', [])]:
        return tag('ListResultTotalSize', 0)
    code = next((f.get('Value') for f in asked.get('filters', []) if f.get('Name') == 'sys.ItemCode'), None)
    rows = [(i, b) for i, b in BUNDLES.items() if code in (None, b[0])]
    body = tag('ListResultTotalSize', len(rows))
    for item, (name, _) in rows:
        body += '<Items>' + tag('TitleId', TITLE) + '<Contents><TitleIncluded>true</TitleIncluded></Contents>' + \
            attribute('TitleVersion', 0) + attribute('InitialPurchaseOnly', 'false') + attribute('sys.ItemCode', name) + \
            '<Prices>' + tag('ItemId', item) + '<Price>' + tag('Amount', loc.plain(price(str(item)))) + tag('Currency', loc.currency()) + '</Price>' \
            '<Limits><Limits>1</Limits><LimitKind>CR</LimitKind></Limits><LicenseKind>SERVICE</LicenseKind></Prices></Items>'
    return body


def price(item):
    """An item's price in cents of the country's currency; themes and unknown items cost nothing."""
    return BUNDLES[int(item)][1] * loc.CURRENCIES[loc.currency()][3] if item.isdigit() and int(item) in BUNDLES else 0


def ticket(ticket_id):
    """A licence ticket for one purchase, without console or account id."""
    out = bytearray(pack3ds.ticket(int(TITLE, 16), ticket_id, []))[:0x2A4]
    out[0x1E7] = 3
    out[0x1F0] = 5                                   # licence type: service
    struct.pack_into('>I', out, 0x1EC, 0xFFFFFFFF)
    rights = struct.pack('>HHIIHHIIIIIHH', 1, 0x14, 0x40, 0x14, 1, 0x14, 0, 0x28, 1, 0x18, 0x18, 6, 0)
    return bytes(out) + rights + struct.pack('>IIIIII', 4, 0, 0, 0, 1, 0)


def purchase(path, form, who, wallets, log):
    """POST /ninja/ws/<country>/title/<game>/tickets/!purchase_ctr with service_title_id -> (status, answer), or None."""
    m = re.fullmatch(r'/ninja/ws/\w\w/title/(\w+)/tickets/!purchase(?:_ctr)?', path)
    if not m:
        return None
    named = [v.upper().removeprefix('0X').zfill(16) for v in [m.group(1), *form.get('service_title_id', [])]]
    known = {t: name for name in (TITLE, GAME) for t in (name, str(int(name, 16)).zfill(16))}
    if any(t not in known for t in named) or TITLE not in [known[t] for t in named]:
        log(f'  plays: not ours {named}')
        return None
    items = [int(v) for k in ('item_id[]', 'item_id') for x in form.get(k, []) for v in x.split(',') if v.strip().isdigit()]
    if len(items) != 1 or items[0] not in BUNDLES:
        log('  plays: no such bundle')
        return 404, {'error': {'code': '2404', 'message': loc.t('eShop-U: jugadas no encontradas')}}
    plays, cents = 5 * BUNDLES[items[0]][1], price(str(items[0]))
    number = 0x0004 << 48 | secrets.randbits(47)
    if not wallets.pay(who, cents, f'plays{plays}', number):
        log(f'  plays: {plays}, not enough balance')
        return 400, {'error': {'code': '8167', 'message': loc.t('No tienes saldo suficiente.\nAgrega fondos en la eShop\n(es saldo simulado).')}}
    log(f'  plays: {plays} bought')
    return 200, {'transaction_results': {'transaction_result': [{
        'transaction_id': int(time.time()), 'title_id': TITLE, 'ticket_id': number, 'integrated_account': True,
        'post_balance': wallets.balance(who)}]}}


def bought(store, number):
    """The ticket of a purchase made in the last day, or None. Asked again it is the same one: it counts once."""
    when = store.d['plays'].get(str(number))
    return base64.b64encode(ticket(int(number))).decode() if when and time.time() - when < KEEP else None
