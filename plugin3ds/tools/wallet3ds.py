"""The 3DS eShop's simulated balance and the download codes.

Nothing is ever charged: like in the Wii U store, the balance is play money. It is kept per eShop-U
account (or per console, without one) in dev_data.json. Funds are added in the console's own applet,
which the plugin points to this server, or in the plugin's screen on an emulator.

Real payment data must never end up here: credit cards are off (country data, and card requests are
refused), prepaid numbers that could be a bank card's do not count, and what was typed is neither kept nor logged.
"""
import hashlib
import re
import time

import locale3ds as loc
from locale3ds import money, t

AMOUNTS = (10000, 20000, 30000, 50000, 100000)   # MX$ cents, what the plugin's screen offers
CARDS = (20000, 40000, 70000, 100000)            # the site's $10, $20, $35 and $50 cards, at MX$20 a dollar
CENTS = re.compile(r'\d{1,8}')
PRIVATE = re.compile(r'/(balance|credit_card|redeemable_card|tax_location|loyalty_account)\b|!redeem|!cc_|/eshopu/wallet')   # requests that are not logged


def clean(code):
    return re.sub(r'[\s-]', '', code or '').upper()


def luhn(code):
    """The check every real bank card number passes."""
    d = [int(c) for c in reversed(code)]
    return sum(d[0::2] + [x * 2 - 9 * (x > 4) for x in d[1::2]]) % 10 == 0


def card_value(code, cur):
    """Cents (in a currency) of a prepaid number, or 0. Any made-up 16 digits do, like in the Wii U store, and the website's card
    codes are worth here the same card as there; but a number that could be a real bank card is refused."""
    if not re.fullmatch(r'\d{16}', code) or luhn(code) and not code.startswith('0000'):
        return 0
    if code[0] == '0':
        return loc.convert(500, 'USD', cur)     # the site's $5 card
    h = 5381                            # same hash as shop/ninja/js/eshop.js (prepaidCode) and shop/site/codes.js
    for c in code:
        h = (h * 33 ^ ord(c)) & 0xFFFFFFFF
    return loc.convert(CARDS[h % 4], 'MXN', cur)


class Wallets:
    def __init__(self, store):
        self.store = store
        self.checked = {}       # who -> cents of the card just checked in the console's applet (never its number)
        store.d.setdefault('wallet', {})
        store.d.setdefault('plays', {})

    def get(self, who):
        """Who's wallet in the currency of the country asking. One from another country is converted, and
        saved like that with its next change."""
        w = self.store.d['wallet'].get(who) or {'bal': 0, 'hist': [], 'cur': loc.currency()}
        was = w.get('cur', loc.BASE)
        cur = loc.currency() if loc.known() else was
        return {'bal': loc.convert(w['bal'], was, cur), 'cur': cur,
                'hist': [dict(h, amt=loc.convert(h['amt'], was, cur), bal=loc.convert(h['bal'], was, cur)) for h in w['hist']]}

    def balance(self, who):
        w = self.get(who)
        return money(w['bal'], w['cur'])

    def add(self, who, cents, how):
        """Add funds. Returns an error word, or ''."""
        with self.store.lock:
            w = self.get(who)
            if w['bal'] + cents > loc.most(w['cur']):
                return 'max'
            w['bal'] += cents
            w['hist'] = (w['hist'] + [{'t': int(time.time()), 'amt': cents, 'how': how, 'bal': w['bal']}])[-50:]
            self.store.d['wallet'][who] = w
            self.store.save()
        return ''

    def pay(self, who, cents, how, number):
        """Takes play money and notes the purchase's ticket number, together. False if there is not enough."""
        with self.store.lock:
            w, now = self.get(who), int(time.time())
            if w['bal'] < cents:
                return False
            w['bal'] -= cents
            w['hist'] = (w['hist'] + [{'t': now, 'amt': -cents, 'how': how, 'bal': w['bal']}])[-50:]
            self.store.d['wallet'][who] = w
            self.store.d['plays'] = {k: t for k, t in self.store.d['plays'].items() if now - t < 24 * 3600}
            self.store.d['plays'][str(number)] = now
            self.store.save()
        return True

    def answer(self, what, who, q):
        """The plugin's screen: /eshopu/wallet, /eshopu/wallet/add?amt=<cents>, /eshopu/wallet/card?code=<16 digits>."""
        err, cents, cur = '', 0, self.get(who)['cur']
        if what == 'add':
            cents = int(q['amt']) if CENTS.fullmatch(q.get('amt') or '') else 0
            known, cents = cents in AMOUNTS, loc.convert(cents, 'MXN', cur)
            err = self.add(who, cents, 'card') if known else 'amt'
        elif what == 'card':
            cents = card_value(clean(q.get('code')), cur)
            err = self.add(who, cents, 'prepaid') if cents else 'code'
        out = {'ok': 0 if err else 1, 'balance': self.balance(who)['amount']}
        if err:
            out['err'] = err
        elif cents:
            out['added'] = money(cents, cur)['amount']
        return out


def title_by_code(catalog, code):
    """The program with this download code, or None: the one its owner typed in the panel (items3ds: "code"),
    or the one every program has (auto_code)."""
    code = clean(code)
    return next((it for it in catalog.items if code and clean(it.get('code')) == code), None) \
        or next((it for it in catalog.items if code and auto_code(it['title_id']) == code), None)


def auto_code(title_id):
    """The code a program has without anybody typing one: always the same. The eShop refuses codes with I, O or Z
    by itself, and the first letter keeps it apart from the prepaid cards, which are all digits."""
    n = int.from_bytes(hashlib.sha256(b'eshop-u code ' + title_id.upper().encode()).digest(), 'big')
    letters = 'ABCDEFGHJKLMNPQRSTUVWXY'
    code, n = letters[n % 23], n // 23
    for _ in range(15):
        code, n = code + (letters + '0123456789')[n % 33], n // 33
    return code


def refuse(message):
    return 400, {'error': {'code': '0000', 'message': t(message)}}      # the applet shows the message


def applet(path, form, who, wallets, catalog):
    """The console's own "add funds" / "download code" applet (Mint): (HTTP status, answer), or None.

    redeemable_card/!check tells what a number is worth (format read from the eShop's parser, 0x30E208);
    balance/current/!add_prepaid then adds a prepaid card.
    """
    code, cur = clean(form.get('card_number')), wallets.get(who)['cur']
    if path == '/ninja/ws/redeemable_card/!check':
        it = title_by_code(catalog, code)
        if it:
            return 200, {'redeemable_card': {'type_code': 'title', 'pre_order': False,
                         'contents': {'content': [{'title': {'id': it['id'], 'name': it['name']}}]},
                         'title_ec_info': catalog.ec_info(it)}}
        cents = card_value(code, cur)
        wallets.checked[who] = cents
        if not cents:
            return refuse('Este código no sirve en eShop-U. Usa uno de la web de eShop-U, o uno inventado '
                          'de 16 números que empiece por 0000.')
        return 200, {'redeemable_card': {'type_code': 'cash', 'cash': money(cents, cur)}}
    if path == '/ninja/ws/my/balance/prereplenish_info':       # the summary before adding it
        cents = form.get('replenish_amount') or ''
        cents = round(float(cents) * 100) if re.fullmatch(r'\d{1,6}(\.\d{1,2})?', cents) else 0
        now = wallets.get(who)['bal']
        if not cents or now + cents > loc.most(cur):
            return refuse('No cabe más saldo.' if cents else 'Cantidad no válida.')
        return 200, {'prereplenish_info': {'current_balance': money(now, cur), 'replenish_amount': money(cents, cur),
                                           'post_balance': money(now + cents, cur)}}
    if path == '/ninja/ws/my/balance/current/!add_prepaid':
        cents = wallets.checked.pop(who, 0)
        cents = card_value(code, cur) if code else cents
        if not cents:
            return refuse('Este código no sirve en eShop-U.')
        if wallets.add(who, cents, 'prepaid'):
            return refuse('No cabe más saldo.')
        n, total = int(time.time()), wallets.balance(who)
        return 200, {'transaction_result': {'transaction_id': n, 'integrated_account': False, 'post_balance': total,
                                            'balance': total, 'replenish_amount': money(cents, cur)},
                     'balance': total}
    return None


if __name__ == '__main__':      # python wallet3ds.py [part of a name]: the programs' download codes
    import json
    import os
    import sys
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'catalog', 'catalog.json'), encoding='utf-8') as f:
        for x in json.load(f)['items']:
            if ' '.join(sys.argv[1:]).lower() in x['name'].lower():
                c = auto_code(x['title_id'])
                print('-'.join(c[i:i + 4] for i in range(0, 16, 4)), f"{x.get('size', 0) // 1024:>7} KB ", x['name'])
