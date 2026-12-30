"""Country, currency and language of the request being answered.

The console says all of them: its addresses carry the country (/ninja/ws/MX/...), its programs' names both
("CTR-USA-es_MX"; New models start with others, such as "RED" and "JAN"), and the shop module's requests have a
Country field. Each request runs in its own thread.

All money is play money, so the rates are fixed and round. They only turn a balance into another currency when an
account is used from another country. Amounts are kept in hundredths, also for currencies without cents.
"""
import re
import threading

from texts3ds import ABOUT_ES, AGREEMENT_ES, LANGS, TEXTS

# currency: (what one US dollar is worth, before the amount, has cents, price of 5 Badge Arcade plays in hundredths)
# MXN and USD plays cost what the game shows there; the others are the dollar's price, rounded.
CURRENCIES = {
    'USD': (1, '$', True, 100), 'MXN': (20, 'MX$', True, 1199), 'CAD': (1.4, 'CA$', True, 139), 'BRL': (5.5, 'R$', True, 549),
    'EUR': (0.9, '€', True, 99), 'GBP': (0.8, '£', True, 79), 'CHF': (0.9, 'CHF ', True, 100), 'AUD': (1.5, 'A$', True, 150),
    'NZD': (1.7, 'NZ$', True, 170), 'RUB': (80, 'RUB ', True, 7900), 'PLN': (3.8, 'PLN ', True, 399), 'CZK': (22, 'CZK ', True, 2200),
    'SEK': (10, 'SEK ', True, 1000), 'NOK': (10, 'NOK ', True, 1000), 'DKK': (6.8, 'DKK ', True, 700), 'ZAR': (18, 'R', True, 1799),
    'JPY': (150, '¥', False, 15000), 'KRW': (1400, '₩', False, 140000), 'TWD': (32, 'NT$', False, 3200), 'HKD': (7.8, 'HK$', True, 780),
}
BASE = 'MXN'                 # wallets saved before there were more currencies
MOST = 9999999               # 99,999.99 of any currency; without cents, 9,999,999

NAMES = {'MX': 'Mexico', 'US': 'United States', 'CA': 'Canada', 'BR': 'Brazil', 'GB': 'United Kingdom', 'ES': 'Spain', 'FR': 'France',
         'DE': 'Germany', 'IT': 'Italy', 'PT': 'Portugal', 'NL': 'Netherlands', 'JP': 'Japan', 'AR': 'Argentina', 'CL': 'Chile',
         'CO': 'Colombia', 'PE': 'Peru'}
OWN = {'MX': 'MXN', 'CA': 'CAD', 'BR': 'BRL', 'GB': 'GBP', 'CH': 'CHF', 'AU': 'AUD', 'NZ': 'NZD', 'RU': 'RUB', 'PL': 'PLN', 'CZ': 'CZK',
       'SE': 'SEK', 'NO': 'NOK', 'DK': 'DKK', 'ZA': 'ZAR', 'JP': 'JPY', 'KR': 'KRW', 'TW': 'TWD', 'HK': 'HKD'}
EURO = set('AT BE BG CY DE EE ES FI FR GR HR HU IE IT LT LU LV MT NL PT RO SI SK'.split())
EUROPE = EURO | set('GB CH AU NZ RU PL CZ SE NO DK ZA'.split())
FIRST = {'US': 'en', 'CA': 'en', 'BR': 'pt', 'GB': 'en', 'FR': 'fr', 'DE': 'de', 'AT': 'de', 'CH': 'de', 'IT': 'it', 'NL': 'nl',
         'PT': 'pt', 'JP': 'ja'}
SHOWN = {'es': 'Español', 'en': 'English', 'fr': 'Français', 'de': 'Deutsch', 'it': 'Italiano', 'pt': 'Português', 'nl': 'Nederlands',
         'ja': '日本語'}
REGIONS = {'USA': ('en', 'es', 'fr', 'pt'), 'EUR': ('en', 'es', 'fr', 'de', 'it', 'pt', 'nl'), 'JPN': ('ja',)}
now = threading.local()


def read(path, agent):
    """Called when each request starts."""
    query = re.search(r'[?&]lang=([a-z]{2})\b', path)
    named = re.search(r'\b[A-Z]{3}-\w{3}-([a-z]{2})_([A-Z]{2})\b', agent or '')
    place = re.search(r'/ws/(?:country/)?([A-Z]{2})\b', path) or re.search(r'[?&]country=([A-Z]{2})\b', path)
    now.country = named.group(2) if named else place.group(1) if place else None
    now.lang = None
    speak(query.group(1) if query else named.group(1) if named else None)


def speak(lang):
    if lang in LANGS:
        now.lang = lang


def visit(country):
    """The country a shop module's request names."""
    if re.fullmatch(r'[A-Z]{2}', country or ''):
        now.country = country


def country():
    return getattr(now, 'country', None) or 'MX'


def known():
    """Whether this request says where it comes from."""
    return bool(getattr(now, 'country', None))


def lang():
    return getattr(now, 'lang', None) or 'en'


def region(c=None):
    c = c or country()
    return 'EUR' if c in EUROPE else 'JPN' if c == 'JP' else 'USA'


def currency(c=None):
    c = c or country()
    return OWN.get(c) or ('EUR' if c in EURO else 'USD')


def t(text, to=None):
    """An eShop-U text (written in Spanish) in the console's language; other texts stay as they are."""
    to = to or lang()
    row = TEXTS.get(text)
    return row[LANGS.index(to) - 1] if row and to != LANGS[0] else text


def most(code):
    return MOST if CURRENCIES[code][2] else MOST * 100


def convert(cents, was, to):
    if was == to:
        return cents
    cents = cents * CURRENCIES[to][0] / CURRENCIES[was][0]
    cents = round(cents) if CURRENCIES[to][2] else round(cents / 100) * 100
    return min(cents, most(to))


def plain(cents):
    """As the shop module reads it: cents only when there are some (it stops on "0.00")."""
    return f'{cents // 100}.{cents % 100:02d}' if cents % 100 else str(cents // 100)


def money(cents, code=None):
    code = code or currency()
    tail = f'.{cents % 100:02d}' if CURRENCIES[code][2] else ''
    return {'amount': f'{CURRENCIES[code][1]}{cents // 100:,}{tail}', 'currency': code, 'raw_value': plain(cents)}


def languages():
    """English, the country's own language and the console's. Never more than 3: the eShop's language screen has three
    buttons, and it crashes with a fourth language."""
    first = FIRST.get(country(), 'es' if region() == 'USA' else 'en')
    codes = ['ja'] if region() == 'JPN' else list(dict.fromkeys(['en', first, lang(), *REGIONS[region()]]))
    return [{'iso_code': c, 'name': SHOWN[c]} for c in codes[:3]]


def country_detail():
    c, code = country(), currency()
    before, cents = CURRENCIES[code][1:3]
    return {'country_detail': {
        'region_code': region(), 'max_cash': money(most(code), code), 'loyalty_system_available': False,
        'legal_payment_message_required': False, 'legal_business_message_required': False, 'tax_excluded_country': False,
        'tax_free_country': False, 'prepaid_card_available': True,
        # real cards stay off everywhere: see wallet3ds.py
        'credit_card_available': False, 'credit_card_store_available': False, 'jcb_security_code_available': False,
        'nfc_available': False, 'coupon_available': False, 'my_coupon_available': False,
        'price_format': {'positive_prefix': before, 'positive_suffix': '', 'negative_prefix': '- ' + before, 'negative_suffix': '',
                         'formats': {'format': [{'value': '#,###,###,###.##' if cents else '#,###,###,###', 'digit': '#'}], 'pattern_id': '2'}},
        'default_timezone': {'USA': '-08:00', 'EUR': '+01:00', 'JPN': '+09:00'}[region()], 'eshop_available': True,
        'name': NAMES.get(c, c), 'iso_code': c, 'default_language_code': languages()[0]['iso_code'], 'language_selectable': True}}


def tax_location():
    return {'id': 71662, 'postal_code': '00000', 'city': 'eShop-U', 'county': 'eShop-U', 'state': country(), 'state_code': country()}


SERVER = {'kind': 'Propio', 'host': ''}      # shown in "About"; set when the server starts


def answer(path):
    """The answers that only depend on the country and the language, or None."""
    if re.fullmatch(r'/ninja/ws/country/[A-Z]{2}', path):
        return country_detail()
    if re.fullmatch(r'/samurai/ws/[A-Z]{2}/languages', path):
        return {'languages': {'language': languages()}}
    m = re.fullmatch(r'/samurai/ws/[A-Z]{2}/(?:eshop_message/about|eshop_about/(\d+\.\d+\.\d+))', path)
    if m:   # the plugin asks with its version
        body = (t('ABOUT') if lang() != 'es' else ABOUT_ES) + '\n'
        if m.group(1):
            body += '\nPlugin: v' + m.group(1)
        return {'text': {'body': body + '\n' + t('Servidor') + ': ' + t(SERVER['kind']) + '\n' + SERVER['host']}}
    if re.fullmatch(r'/samurai/ws/[A-Z]{2}/eshop_message/agreement_[a-z_]{1,40}', path):
        # Some consoles are asked to agree before the shop opens (Japan, Australia, and others whose region was changed).
        return {'text': {'body': t('AGREEMENT') if lang() != 'es' else AGREEMENT_ES}}
    if path == '/ninja/ws/my/language':
        return {'language': {'iso_code': lang(), 'name': SHOWN[lang()]}}
    if path == '/ninja/ws/my/account/ctr/!migrate_without_nna':
        return {'account': {'country': country()}}
    if path == '/ninja/ws/my/tax_location':
        # The eShop asks for it before each download when its country is the United States or Canada, and stops with
        # 007-2001 if a field is missing. Only shown: nothing is paid (same number as GetTaxes'; no address is asked).
        return {'tax_location': tax_location()}
    if re.fullmatch(r'/ninja/ws/[A-Z]{2}/tax_locations', path):          # the purchase applet: the places of a postal code
        return {'tax_locations': {'tax_location': [tax_location()], 'length': 1, 'offset': 0, 'total': 1}}
    return None
