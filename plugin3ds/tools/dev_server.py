"""eShop-U 3DS server: answers the Nintendo eShop of a 3DS that has the eShop-U plugin.

  python tools/dev_server.py                                 emulator tests on this PC (127.0.0.1:8443)
  python tools/dev_server.py --host 192.168.1.20:8443        your own store for real consoles
                             --store ../shop                 (guide: docs/OWN_SERVER_3DS.md)

Needs a certificate (tools/make_cert.sh) and the catalogue (tools/build_catalog.py).
--store takes the news, the grey bar's text and the own apps from an eShop-U admin panel's folder.
Accounts (linking a 3DS, shared wish lists) come from the eShop-U global server; without it (--accounts "")
every console keeps its own lists here. With --verbose (always on for 127.0.0.1) requests are logged in
full, which includes the consoles' tokens.
"""
import argparse, datetime, hmac, io, re, shutil, http.server, json, os, secrets, socket, ssl, sys, threading, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import locale3ds
from catalog3ds import Catalog   # noqa: E402  (tools/catalog/catalog.json, see build_catalog.py)
from store3ds import Stores     # noqa: E402  (news, grey bar and own apps from the admin panel)
from reviews3ds import Reviews   # noqa: E402  (star ratings)
import videos3ds                 # noqa: E402  (archived trailers)
import menus3ds                  # noqa: E402  (search lists, history, reviews, support)
import themes3ds                # noqa: E402  (the HOME menu's Theme Shop)
import themesoap3ds             # noqa: E402  (... and its downloads)
import plays3ds                  # noqa: E402  (Badge Arcade's plays)
import miis3ds
import panelthemes3ds
import plazashelf                # noqa: E402
import plaza3ds                  # noqa: E402  (Theme Plaza, for eShop-U Config)
import notices3ds
import selfapp3ds
import sign3ds
import dsi3ds                    # noqa: E402  (DS programs as .cia)
import wallet3ds                 # noqa: E402  (simulated balance, download codes)
import visits3ds                 # noqa: E402  (which consoles come, for the admin panel)
LOG = os.environ.get('ESHOPU_LOG', os.path.join(HERE, 'requests.log'))   # empty: no log file
SAMURAI_CDN = 'https://samurai-ctr.cdn.nintendo.net'
DATA = os.environ.get('ESHOPU_DATA') or os.path.join(HERE, 'dev_data.json')   # sessions and wish lists of unlinked consoles (local test data, gitignored)


class Store:
    """The eShop's user sessions, for this dev server.

    eShop-U accounts and wish lists live on the eShop-U global server (reviews/worker.js; here a local
    `wrangler dev`), shared with the Wii U store. A 3DS is tied to an account with a one-time code: the
    3DS shows it (L+R+X in the eShop), the user types it in the Wii U store, and the 3DS gets a random
    secret. The plugin hands that secret to the eShop as its token, so the session (!open) knows the
    account. A console that is not linked but has a network account signed in needs no code: the plugin
    sends its principal id (PID), and the account is the one the Wii U store uses with that same PID.
    The PID is only what the console says, not a proof of who is asking (the same as on the Wii U): fit for
    wish lists and play money, not for anything private. Without either, the console's list is kept here.
    """
    def __init__(self, accounts_url):
        self.accounts_url = accounts_url.rstrip('/')
        self.lock, self.changes = threading.Lock(), 0
        self.installed = {}      # console/account -> title ids it said it has (reviews)
        self.d, self.copied = self.load(), 0
        for k in ('sessions', 'wish', 'owned', 'votes', 'wallet', 'themes', 'theme_sessions', 'theme_who', 'cia'):
            self.d.setdefault(k, {})
        for k in ('codes', 'devices', 'names'):   # older dev data
            self.d.pop(k, None)
        self.hide_numbers()

    def hidden(self, device):
        """A console's own number as it is kept: a keyed hash. The number itself is never written."""
        if 'device_key' not in self.d:
            self.d['device_key'] = secrets.token_hex(32)
        return 'dev:' + hmac.new(bytes.fromhex(self.d['device_key']), device.encode(), 'sha256').hexdigest()[:32]

    def hide_numbers(self):
        """Data of older versions had the numbers as they are."""
        raw = re.compile(r'dev:([0-9A-F]{16}-[0-9A-F]{16})')
        new = lambda x: self.hidden(raw.fullmatch(x).group(1)) if isinstance(x, str) and raw.fullmatch(x) else x
        if not raw.search(json.dumps(self.d)):
            return
        for k, rows in list(self.d.items()):
            if isinstance(rows, dict):
                self.d[k] = {new(a): new(b) for a, b in rows.items()}
        self.save()

    def load(self):
        """The saved data, or yesterday's copy if it cannot be read: starting empty takes the consoles' themes away."""
        for path in (DATA, DATA + '.bak'):
            try:
                with open(path, encoding='utf-8') as f:
                    d = json.load(f)
                if isinstance(d, dict):
                    return d
            except (OSError, ValueError):
                pass
            if os.path.exists(path):
                os.replace(path, path + '.broken')
        return {}

    def save(self):
        for path in (DATA, DATA + '.bak') if time.time() - self.copied > 24 * 3600 else (DATA,):
            tmp = path + '.tmp'
            with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as f:   # only this program reads it
                json.dump(self.d, f, indent=1)
            os.replace(tmp, path)
            if path != DATA:
                self.copied = time.time()

    def sent(self, tid):
        """One more download of an own program (only the number is kept)."""
        with self.lock:
            self.d['cia'][tid] = self.d['cia'].get(tid, 0) + 1
            self.save()

    def api(self, what, /, **q):
        """GET the eShop-U accounts server; its JSON answer, or None."""
        if not self.accounts_url:
            return None
        url = f'{self.accounts_url}/{what}?' + urllib.parse.urlencode(q)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'eShop-U'}), timeout=4) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:   # 4xx with a JSON answer ({ok:0, err})
            try:
                return json.loads(e.read())
            except ValueError:
                return None
        except Exception as e:
            log(f'  accounts server {what}: {e}')
            return None

    def open_session(self, who):
        with self.lock:
            sid = secrets.token_hex(16)
            self.d['sessions'][sid] = who
            for old in list(self.d['sessions'])[:-3000]:     # the oldest ones: a session lasts while the eShop is open
                del self.d['sessions'][old]
                self.d['theme_sessions'].pop(old, None)
            self.save()
            return sid

    # who: 's:<secret>' (linked) or 'p:<PID>' (signed in): the list is the account's, on the accounts
    # server; 'c:<random id>' or 'dev:<console>': kept here.
    @staticmethod
    def account(who):
        """How to name this account to the accounts server, or None if it is only known here."""
        return {'s': who[2:]} if who.startswith('s:') else {'pid': who[2:]} if who.startswith('p:') else None

    def token(self, text):
        """The owner named by the plugin's token (found anywhere in text), or None."""
        m = re.search(r'eshopu1:([0-9a-f]{32})', text)
        if m:
            j = self.api('wish', s=m.group(1))
            if j and j.get('ok'):
                return 's:' + m.group(1)
        m = re.search(r'eshopu2:(\d{1,10})(?!\d)', text)
        if m and 0 < int(m.group(1)) < 1 << 32:
            return f'p:{int(m.group(1))}'
        m = re.search(r'eshopu0:([0-9a-f]{32})', text)
        return 'c:' + m.group(1) if m else None

    def adopt(self, old, new):
        """What a console did before its account was known goes to the account, once."""
        with self.lock:
            wish = self.d['wish'].pop(old, [])
            for k in ('owned', 'votes'):
                x = self.d[k].pop(old, None)
                if x and not self.d[k].get(new):
                    self.d[k][new] = x
            if wish and not self.account(new):
                self.d['wish'].setdefault(new, wish)
                wish = []
            self.changes += 1
            self.save()
        for x in wish:
            self.wish_change(new, x['id'], True)

    def wish_ids(self, who):
        acc = self.account(who)
        if acc:
            j = self.api('wish', **acc)
            if j and j.get('ok'):
                return list(zip(j['ids'], j['t']))
        return [(x['id'], x['t']) for x in self.d['wish'].get(who, [])]

    def wish_change(self, who, item, put):
        acc = self.account(who)
        if acc:
            j = self.api('wish_put' if put else 'wish_del', id=item, **acc)
            if j and j.get('ok'):
                return
        with self.lock:
            w = [x for x in self.d['wish'].get(who, []) if x['id'] != item]
            if put:
                w.append({'id': item, 't': int(time.time())})
            self.d['wish'][who] = w
            self.save()


    # Downloads ("purchases", all free) and reviews, per console/account: kept here for now.
    def owned(self, who):
        return self.d['owned'].get(who, [])

    def add_owned(self, who, cid):
        with self.lock:
            own = [x for x in self.d['owned'].get(who, []) if x['id'] != cid]
            own.append({'id': cid, 't': int(time.time())})
            self.d['owned'][who] = own
            self.save()

    def votes(self, who):
        return self.d['votes'].get(who, {})

    def set_vote(self, who, cid, vote):
        with self.lock:
            v = self.d['votes'].setdefault(who, {})
            if vote is None:
                v.pop(str(cid), None)
            else:
                v[str(cid)] = dict(vote, t=int(time.time()))
            self.changes += 1
            self.save()


class Shelf:
    """The HOME Menu themes each console got. Its ticket requests name it by a number (DeviceId), its purchases only by
    the session that number opened. The number is never written: only a keyed hash of it, with a key made here."""
    def __init__(self, store):
        self.store, self.last = store, {}   # last: address -> (console, time), for a session opened before this was kept

    def key(self, device):
        with self.store.lock:
            if 'theme_key' not in self.store.d:
                self.store.d['theme_key'] = secrets.token_hex(32)
                self.store.save()
        return hmac.new(bytes.fromhex(self.store.d['theme_key']), device.encode(), 'sha256').hexdigest()[:24]

    def seen(self, address, device):
        self.last[address] = (self.key(device), time.time())

    def opened(self, session, device, who):
        key = self.key(device)
        with self.store.lock:
            self.store.d['theme_who'][key] = who       # whose balance this console's shop module shows
            self.store.d['theme_sessions'][session] = key
            self.store.save()

    def balance(self, device):
        """Whole units of the country's money (the shop module stops on decimals)."""
        return self.store.wallets.get(self.store.d['theme_who'].get(self.key(device)))['bal'] // 100

    def owned(self, device):
        return set(self.store.d['themes'].get(self.key(device), []))

    def add(self, session, address, ids):
        key, when = self.last.get(address, (None, 0))
        key = self.store.d['theme_sessions'].get(session) or (key if time.time() - when < 600 else None)
        if not key:
            return False
        with self.store.lock:
            self.store.d['themes'][key] = sorted({*self.store.d['themes'].get(key, []), *ids})
            self.store.save()
        return True

    def have(self, device, ids):
        """The themes on the console's SD card, as eShop-U Config says them: one that comes from another server keeps them.
        Returns (how many this server did not know, whether it knew the console)."""
        key = self.key(device)
        with self.store.lock:
            old = set(self.store.d['themes'].get(key, []))
            new = set(ids) - old
            if new:
                self.store.d['themes'][key] = sorted(old | new)
                self.store.save()
            return len(new), bool(old) or key in self.store.d['theme_who']


def item_of(catalog, cid):
    """3DS eShop content id (14 digits) -> eShop-U store item id, shared with the Wii U store ('3ds:<slug>')."""
    catalog.load()
    it = catalog.by_id.get(int(cid))
    return '3ds:' + it['slug'] if it else f'ctr:{cid}'


def title_of(catalog, item):
    catalog.load()
    if item.startswith('3ds:'):
        for it in catalog.items:
            if it['slug'] == item[4:]:
                return it['id']
    return None


def log(line):
    line = re.sub(r'(eshopu[012](?::|%3[Aa]))[0-9a-f]+', r'\1***', line)   # never the consoles' identities
    line = re.sub(r'(?i)([?&](?:code|card|number|pin)[^=&]*=)[^&\s]+', r'\1***', line)     # nor codes typed there
    line = re.sub(r'(?i)([?&](?:device_?id|account_?id)=)[^&\s\']+', r'\1***', line)   # nor the console's numbers
    line = re.sub(r'\b(\d{1,3}\.\d{1,3})\.\d{1,3}\.\d{1,3}\b(?!:\d)', r'\1.x.x', line)   # nor whole addresses
    line = re.sub(r'(?i)([?&](?:s|req|name|pid)=)[^&\s\']+', r'\1***', line)
    stamp = datetime.datetime.now().strftime('%H:%M:%S')
    print(f'[{stamp}] {line}', flush=True)
    if not LOG:
        return
    with open(LOG, 'a', encoding='utf-8') as f:
        f.write(f'[{stamp}] {line}\n')


SIGNED = {'/eshopu/plugin3ds/eshopu.3gx.sig': sign3ds.PLUGIN, '/eshopu/app/eshopu-config.cia.sig': sign3ds.APP,
          '/eshopu/nimbus/nimbus.zip.sig': sign3ds.NIMBUS}
PRIVATE = ('cookie', 'authorization', 'x-nintendo-tin', 'x-eshopu-console')   # never logged: they say which console or account it is


def plugin_version():
    """The version of the last plugin build, from its header: (major << 24) | (minor << 16) | (revision << 8)."""
    try:
        with open(os.path.join(HERE, '..', 'plugin3ds-release.3gx'), 'rb') as f:
            v = int.from_bytes(f.read(12)[8:12], 'little')
    except OSError:
        return ''
    return f'{v >> 24}.{(v >> 16) & 255}.{(v >> 8) & 255}'


def plugin_series():
    """1 since 1.6.0, 0 for the betas before it, up to 1.8.1 (app/source/main.c, versionOf)."""
    try:
        with open(os.path.join(HERE, '..', 'plugin3ds-release.3gx'), 'rb') as f:
            return str(f.read(9)[8])
    except (OSError, IndexError):
        return '0'


def unnamed(agent):
    """The User-Agent without the console's own numbers, for the log."""
    return re.sub(r'/[0-9A-F]{16}-[0-9A-F]{8,}[0-9A-F-]*', '/(console)', agent or '', flags=re.I)

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def send_body(self, code, body, ctype='application/json', headers=()):
        data = body if isinstance(body, bytes) else body.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        for name, value in headers:
            self.send_header(name, value)
        self.send_header('Content-Length', str(len(data)))
        # headers and body together: apart, the console waits for one before it asks for the rest
        self._headers_buffer.append(b'\r\n' + (data if self.command != 'HEAD' else b''))
        self.flush_headers()
        log(f'  -> {code} {self.path.split("?")[0]} {len(data)} bytes' + (f' {data[:300]!r}' if self.server.verbose else ''))
        return True

    def read_body(self, most=4 << 20):
        """The request's body. The console's shop module (NIM) sends it in chunks, without a length."""
        if 'chunked' not in (self.headers.get('Transfer-Encoding') or '').lower():
            size, start = max(0, min(int(self.headers.get('Content-Length') or 0), most)), time.time()
            body = self.rfile.read(size)
            if len(body) < size or time.time() - start > 2:     # the connection is bad, not the store
                log(f'  body: {len(body)} of {size} bytes in {time.time() - start:.1f} s')
            return body
        body = b''
        while True:
            line = self.rfile.readline(1024)
            try:
                size = int(line.split(b';', 1)[0].strip(), 16)
            except ValueError:
                size = -1
            if size < 0 or len(body) + size > most:
                log('  bad chunked body')
                self.close_connection = True
                return b''
            if not size:
                break
            body += self.rfile.read(size)
            self.rfile.readline(1024)
        while self.rfile.readline(1024).strip():   # trailers, up to the empty line
            pass
        return body

    @property
    def site(self):
        """This server under the name that the console asked for (Site): an old address goes on giving the old names."""
        name = (self.headers.get('Host') or '').partition(':')[0].lower()
        return next((s for s in self.server.sites[1:] if s.has(name)), self.server.sites[0])

    def do_GET(self):
        zone = self.server.zone
        if zone and self.command == 'GET' and self.path.startswith(('/zone/', '/ds/service/')):   # Nintendo Zone
            path, _, query = self.path.partition('?')          # the query has data of the console: not logged
            code, kind, body = zone.answer(path, query) or (404, 'text/html', b'')
            if self.site is not self.server.sites[0] and kind.startswith('text/'):
                body = body.replace(zone.base.encode(), f'https://{self.site.host}/zone'.encode())
            log(f'Zone {code} {path[:100]}')
            return self.send_body(code, body, kind)
        log(f'GET {self.headers.get("Host")}{self.path}  UA={unnamed(self.headers.get("User-Agent"))}  Accept={self.headers.get("Accept")}')
        path = self.path.split('?', 1)[0]
        verbose = self.server.verbose
        extra_h = {k: '(hidden)' if k.lower() in PRIVATE else v for k, v in self.headers.items() if k.lower() not in ('host', 'user-agent', 'accept', 'connection', 'content-length')}
        if extra_h and verbose:
            log(f'  headers {extra_h}')
        locale3ds.read(self.path, self.headers.get('User-Agent'))
        base = self.site.base
        q = dict(urllib.parse.parse_qsl(self.path.split('?', 1)[1] if '?' in self.path else ''))
        store = self.server.store
        body = b''
        if self.command == 'POST':
            body = self.read_body()
            if body and (wallet3ds.PRIVATE.search(path) or '!purchase_ctr' in path):   # only the names of the fields, never what was typed
                log(f'  fields {sorted(urllib.parse.parse_qs(body.decode("latin-1"), keep_blank_values=True))}')
            elif body and verbose and '!open' not in path and '/services/' not in path:   # (those carry the console's identity)
                log(f'  body {body[:300]!r}')
        r = themesoap3ds.answer(self.command, path, body, self.site.host, log, self.server.shelf, self.client_address[0], self.session_id())
        if r:
            return self.send_body(*r)
        r = '!purchase' in path and plays3ds.purchase(path, urllib.parse.parse_qs(body.decode('latin-1')), self.who(store), store.wallets, log)
        if r:
            return self.send_body(r[0], json.dumps(r[1], ensure_ascii=False))
        if path == '/ninja/ws/my/balance/current_raw':
            return self.send_body(200, str(store.wallets.balance(self.who(store))['raw_value']), 'text/plain')   # NIM reads a bare number
        if '!cc_' in path or '/credit_card' in path and (body or '!' in path):   # no real cards here
            return self.send_body(403, json.dumps({'error': {'code': '0000', 'message': locale3ds.t('eShop-U: saldo simulado, no se aceptan tarjetas')}}))
        if path.startswith('/ninja/ws/'):
            form = dict(q, **{k: v[0] for k, v in urllib.parse.parse_qs(body.decode('latin-1')).items()})
            self.server.catalog.load()
            r = wallet3ds.applet(path, form, self.who(store), store.wallets, self.server.catalog)
            if r:
                return self.send_body(r[0], json.dumps(r[1], ensure_ascii=False))
            # a program got with its download code is downloaded like the others: all are free
            m = re.fullmatch(r'(/ninja/ws/\w+/title/)(\d{14}|[0-9A-Fa-f]{16})/(?:ticket/)?!redeem(?:_ctr)?', path)
            it = m and (self.server.catalog.by_tid.get(m.group(2).upper()) or self.server.catalog.by_id.get(int(m.group(2), 16 if len(m.group(2)) == 16 else 10)))
            if it:
                path = f"{m.group(1)}{it['id']}/!purchase"
        r = locale3ds.answer(path)
        if r:
            return self.send_body(200, json.dumps(r, ensure_ascii=False))
        if path == '/ninja/ws/my/session/!close':
            return self.send_body(200, '{}')
        if path.startswith('/ninja/ws/my/'):
            r = self.my(path, q, body, store)
            if r:
                return r
        m = re.fullmatch(r'/eshopu/wallet(?:/(add|card))?', path)   # the plugin's "add funds" screen
        if m:
            who = store.token(q.get('u', ''))
            if not who:
                return self.send_body(400, json.dumps({'ok': 0, 'err': 'user'}))
            return self.send_body(200, json.dumps(store.wallets.answer(m.group(1), who, q), separators=(',', ':')))
        if path == '/eshopu/link/check':   # the 3DS plugin: is its secret still linked? -> { ok }
            j = store.api('wish', s=q.get('s', ''))
            if j is None:
                return self.send_body(502, json.dumps({'ok': 0, 'err': 'net'}))
            return self.send_body(200, json.dumps({'ok': 1 if j.get('ok') else 0}, separators=(',', ':')))
        if path in ('/eshopu/plugin3ds/version', '/eshopu/plugin3ds/eshopu.3gx'):   # eShop-U Config: plugin updates
            gx = os.path.join(HERE, '..', 'plugin3ds-release.3gx')   # the last plugin build
            if not os.path.isfile(gx):
                return self.send_body(404, json.dumps({'ok': 0, 'err': 'none'}))
            with open(gx, 'rb') as f:
                data = f.read()
            if path.endswith('.3gx'):
                return self.send_body(200, data, 'application/octet-stream')
            return self.send_body(200, json.dumps({'ok': 1, 'version': plugin_version(), 'series': plugin_series(),
                                                   'size': len(data)}, separators=(',', ':')))
        if path in SIGNED:                   # the owner's signature of each update (tools/sign3ds.py)
            sig = sign3ds.kept(SIGNED[path])
            return self.send_body(200 if sig else 404, sig or json.dumps({'ok': 0, 'err': 'none'}), 'text/plain; charset=utf-8')
        if path == '/eshopu/app/version':    # eShop-U Config: its own updates
            j = selfapp3ds.answer()
            return self.send_body(200 if j['ok'] else 404, json.dumps(j, separators=(',', ':')))
        if path == '/eshopu/app/eshopu-config.cia':
            return self.send_file(selfapp3ds.CIA)
        if path in ('/eshopu/nimbus/version', '/eshopu/nimbus/nimbus.zip'):   # eShop-U Config: Nimbus's patches are missing
            version = sign3ds.number(sign3ds.NIMBUS)
            if not version:
                return self.send_body(404, json.dumps({'ok': 0, 'err': 'none'}))
            return self.send_file(sign3ds.NIMBUS) if path.endswith('.zip') else self.send_body(200, json.dumps({'ok': 1, 'version': version}))
        if path == '/eshopu/themes/have':   # eShop-U Config: the HOME Menu themes on the console's SD card
            device, ids = self.headers.get('X-EshopU-Console') or '', themesoap3ds.on_card(self.headers.get('X-EshopU-Themes') or '')
            if not re.fullmatch(r'[1-9]\d{9,19}', device):
                return self.send_body(400, '{"ok":0}')
            new, known = self.server.shelf.have(device, ids) if ids else (0, False)
            log(f'  themes on the card: {len(ids)}, new here: {new}' + (', known console' if known else ''))
            return self.send_body(200, json.dumps({'ok': 1, 'new': new}))
        if path == '/eshopu/plaza/install':  # eShop-U Config: one of them, for the HOME Menu's own list
            device, ident = self.headers.get('X-EshopU-Console') or '', q.get('id') or ''
            if not re.fullmatch(r'[1-9]\d{9,19}', device) or not re.fullmatch(r'[1-9]\d{0,8}', ident) or q.get('region') not in ('USA', 'EUR', 'JPN'):
                return self.send_body(400, '')
            r = themesoap3ds.for_app(int(ident), q['region'], device, self.headers.get('X-EshopU-Themes') or '', self.client_address[0], self.server.shelf, log)
            return self.send_body(*r, 'application/octet-stream')
        if path.startswith('/eshopu/plaza'):  # eShop-U Config: Theme Plaza's themes
            r = plaza3ds.answer(path, q)
            if r:
                return self.send_body(*r)
        if path == '/eshopu/miis':          # special Miis for StreetPass Mii Plaza
            return self.send_body(200, miis3ds.answer(self.server.stores), 'application/octet-stream')
        if path == '/eshopu/server':        # the global server's new address, signed by its owner (Includes/eshopu_moved.h)
            return self.send_body(200, self.server.stores.moved(), 'text/plain; charset=utf-8')
        if path == '/tagaya/versionlist':     # what "Updates" compares the installed programs with
            return self.send_body(200, self.server.catalog.versions(), 'application/octet-stream')
        if path == '/eshopu/downloads':       # the owner's programs: how many times each was sent (admin panel)
            return self.send_body(200, json.dumps({'downloads': store.d['cia']}))
        if path == '/eshopu/hello':           # the plugin, when the eShop opens: this console's name for the admin panel
            who = store.token(q.get('u', ''))
            if not who:
                return self.send_body(400, json.dumps({'ok': 0, 'err': 'user'}))
            who = self.server.visits.recent(self.client_address[0]) or who      # the session it has just opened
            self.visit('name', who, name=q.get('name', ''), version=q.get('v', ''))
            return self.send_body(200, '{"ok":1}')
        if path == '/eshopu/notices':
            return self.send_body(200, notices3ds.answer(q, self.server.catalog, self.server.stores, plugin_version(), plugin_series()), 'text/plain; charset=utf-8')
        if path == '/eshopu/link/unlink':   # eShop-U Config app: this console unlinks itself -> { ok }
            s = q.get('s', '')
            if not re.fullmatch(r'[0-9a-f]{32}', s):
                return self.send_body(400, json.dumps({'ok': 0, 'err': 's'}))
            j = store.api('link_del', s=s, d=__import__('hashlib').sha256(s.encode()).hexdigest()[:12])
            return self.send_body(200 if j else 502, json.dumps(j or {'ok': 0, 'err': 'net'}, separators=(',', ':')))
        if path in ('/eshopu/link/start', '/eshopu/link/poll'):   # the 3DS plugin (L+R+X), forwarded
            j = store.api('link_' + path.rsplit('/', 1)[1], **({'req': q.get('req', '')} if path.endswith('poll') else {}))
            return self.send_body(200 if j else 502, json.dumps(j or {'ok': 0, 'err': 'net'}, separators=(',', ':')))
        if path.startswith('/p01/'):   # the HOME menu's Theme Shop (SpotPass pages)
            r = themes3ds.answer(path, self.headers.get('User-Agent'), self.client_address[0], q)
            if r:
                self.close_connection = True
                if r[0] == 200:
                    self.visit('themes')
                return self.send_body(*r, headers=[('Connection', 'close')])
        if path.startswith('/m/'):   # an archived trailer
            return self.send_video(os.path.basename(path))
        if re.fullmatch(r'/i/[0-9a-f]{64}\.jpg', path):   # ... and its pictures
            return self.send_video(os.path.basename(path), 'image/jpeg')
        if path.startswith('/i/'):   # pictures: the owner's apps, the catalogue's (tools/catalog/i) or eShop-U's (tools/mock/i)
            own = self.server.stores.jpeg(os.path.basename(path))
            if own:
                return self.send_body(200, own, 'image/jpeg')
            for folder in (os.path.join(HERE, 'catalog', 'i'), os.path.join(HERE, 'mock', 'i')):
                img = os.path.join(folder, os.path.basename(path))
                if os.path.isfile(img):
                    with open(img, 'rb') as f:
                        return self.send_body(200, f.read(), 'image/jpeg')
        if path.startswith('/eshopu/cia/'):   # a title's CIA, downloaded and installed by the plugin
            tid = os.path.basename(path)[:-4] if path.endswith('.cia') else ''
            url = self.server.catalog.cia_url(tid)
            if url and not url.startswith('http'):      # an own app, in the store's files folder
                if self.send_file(url):
                    store.sent(tid.upper())
                return
            code = self.server.catalog.ds_code(tid)
            if url and code:                            # a DS program: wrapped here
                return self.send_ds(url, code)
            if url:
                return self.stream(url)
            cia = os.path.join(HERE, 'mock', 'cia', os.path.basename(path))
            if os.path.isfile(cia):
                with open(cia, 'rb') as f:
                    return self.send_body(200, f.read(), 'application/octet-stream')
        qs = urllib.parse.parse_qs(self.path.split('?', 1)[1] if '?' in self.path else '')
        m = re.match(r'^/samurai/ws/\w+/(news|telops)$', path)      # written in the admin panel
        if m:
            ans = self.server.stores.telops() if m.group(1) == 'telops' else self.server.stores.news((qs.get('lang') or [''])[0])
            return self.send_body(200, json.dumps(ans, ensure_ascii=False))
        ans = self.server.catalog.answer(path, qs, base)
        m = re.match(r'^/ninja/ws/\w+/title/(\d{14})/!purchase$', path)
        if ans is not None and m:   # remember the download for the history menus
            store.add_owned(self.who(store), int(m.group(1)))
            self.visit('download', self.who(store), item_of(self.server.catalog, m.group(1)))
        m = re.match(r'^/samurai/ws/\w+/title/(\d{14})/?$', path)
        if ans is not None and m:
            self.visit('title', item=item_of(self.server.catalog, m.group(1)))
        if ans is not None and path.startswith('/samurai/ws/') and qs.get('freeword'):    # not what was searched
            self.visit('search')
        m = re.match(r'^/ninja/ws/\w+/title/\d{14}/(!purchase|prepurchase_info)$', path)
        if ans is not None and m:   # everything is free: the balance stays as it was
            r = ans['transaction_result' if m.group(1) == '!purchase' else 'prepurchase_info']
            r['post_balance'] = store.wallets.balance(self.who(store))
            if 'current_balance' in r:
                r['current_balance'] = r['post_balance']
        if ans is None:
            ans = menus3ds.answer(path, qs, base, self.server.catalog, store, self.who(store), body)
        if ans is not None:
            return self.send_body(200, json.dumps(ans, ensure_ascii=False))
        if path == '/ninja/ws/service_hosts':   # where the eShop finds each of its servers: all of them are this one
            rows = [{'name': n, 'origin_fqdn': self.site.names[h], 'cdn_fqdn': self.site.names[h]}
                    for n, h in (('EOU', 'eou'), ('CCIF', 'ccif'), ('SAMURAI_CTR', 'samurai'))]
            return self.send_body(200, json.dumps({'services': {'service': rows}}))
        parts = path.strip('/').split('/')          # only plain names: nothing outside tools/mock can be read
        mock = os.path.join(HERE, 'mock', *parts) + '.json' if all(re.fullmatch(r'[\w!~-][\w!~.-]*', p) for p in parts) else ''
        if mock and os.path.isfile(mock):   # tools/mock/<path>.json wins (edit while the server runs)
            # Opening the user session must set the session cookie, or the eShop fails with 007-2001.
            extra = [('Set-Cookie', 'JSESSIONID=eshopu-dev-session; Path=/ninja; Secure')] \
                if path == '/ninja/ws/my/session/!open' else []
            with open(mock, encoding='utf-8') as f:
                return self.send_body(200, f.read().replace('{SAMURAI}', base), headers=extra)
        if path.startswith('/samurai/') and self.server.proxy_samurai:
            try:
                req = urllib.request.Request(SAMURAI_CDN + self.path, headers={'Accept': self.headers.get('Accept') or '*/*'})
                with urllib.request.urlopen(req, timeout=20) as r:
                    return self.send_body(r.status, r.read(), r.headers.get('Content-Type', 'application/json'))
            except urllib.error.HTTPError as e:
                return self.send_body(e.code, e.read(), e.headers.get('Content-Type', 'text/plain'))
        return self.send_body(404, json.dumps({'error': {'code': '0000', 'message': 'eShop-U: not implemented yet'}}))

    do_POST = do_HEAD = do_GET

    def copy(self, f):
        if not self.server.slow:
            return shutil.copyfileobj(f, self.wfile, 64 * 1024)
        for part in iter(lambda: f.read(self.server.slow * 128), b''):   # 8 pieces a second
            self.wfile.write(part)
            time.sleep(0.125)

    def send_file(self, path):
        try:
            f = open(path, 'rb')
        except OSError:
            return self.send_body(404, json.dumps({'error': 'file'}))
        with f:
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Content-Length', str(os.path.getsize(path)))
            self.end_headers()
            self.copy(f)
        log(f'  -> 200 cia {path}')
        return True

    def send_video(self, name, kind='application/octet-stream'):
        """An archived video or picture, with the byte range the eShop asks for. The answer starts at once and
        an extra header now and then keeps the console waiting until the archive sends the first bytes."""
        clip = self.server.catalog.videos.clip(name)
        if not clip or clip.failed:
            return self.send_body(404, b'', kind)
        m = re.fullmatch(r'bytes=(\d+)-(\d*)', self.headers.get('Range') or '')
        if clip.ready(0) and m and int(m.group(1)) >= clip.size:
            return self.send_body(416, b'', kind)
        try:
            self.send_response(206 if m else 200)
            self.send_header('Content-Type', kind)
            self.send_header('Accept-Ranges', 'bytes')
            self.flush_headers()
            for n in range(20):
                if clip.ready(2):
                    break
                self.send_header('X-Wait', str(n))
                self.flush_headers()
            if not clip.data:
                log(f'  -> archive did not send {name[:12]}')
                self.close_connection = True
                return True
            start = int(m.group(1)) if m else 0
            end = min(int(m.group(2)) if m and m.group(2) else clip.size - 1, clip.size - 1)
            if m:
                self.send_header('Content-Range', f'bytes {start}-{end}/{clip.size}')
            self.send_header('Content-Length', str(max(end - start + 1, 0)))
            self.end_headers()
            log(f'  -> {206 if m else 200} archive {name[:12]} {start}-{end}/{clip.size}')
            sent = 0
            if self.command != 'HEAD':
                for part in clip.parts(start, end):
                    self.wfile.write(part)
                    sent += len(part)
                if sent < end - start + 1:
                    self.close_connection = True
        except OSError:      # the console stopped waiting, or the player was closed
            self.close_connection = True
        return True

    def send_ds(self, url, code):
        try:
            data = dsi3ds.download(url, code)
        except (OSError, ValueError) as e:
            log(f'  ds {url}: {e}')
            return self.send_body(502, json.dumps({'error': 'download'}))
        return self.send_body(200, data, 'application/octet-stream')

    def stream(self, url):
        """Pass a CIA from its download site (GitHub releases) to the plugin, as it arrives."""
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'eShop-U'}), timeout=30)
        except Exception as e:
            log(f'  cia {url}: {e}')
            return self.send_body(502, json.dumps({'error': 'download'}))
        with r:
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream')
            size = r.headers.get('Content-Length')
            if size:
                self.send_header('Content-Length', size)
            self.end_headers()
            self.copy(r)
        log(f'  -> 200 cia {url} ({size} bytes)')

    # ---- the eShop's user session and wish list (per eShop-U account) ----
    def console_id(self):
        dev = re.search(r'/([0-9A-F]{16}-[0-9A-F]{16})-', self.headers.get('User-Agent') or '')
        return self.server.store.hidden(dev.group(1)) if dev else 'dev:unknown'

    def visit(self, what, who=None, item='', **more):
        try:
            self.server.visits.seen(self.client_address[0], what, who, item, **more)
        except Exception as e:  # noqa: BLE001 - only statistics: the console gets its answer
            log(f'  visits: {type(e).__name__}')

    def session_id(self):
        m = re.search(r'JSESSIONID=([0-9a-f]{32})', self.headers.get('Cookie') or '')
        return m.group(1) if m else ''

    def who(self, store):
        """This request's wish list owner, from the session cookie (set by !open)."""
        m = re.search(r'JSESSIONID=([0-9a-f]{32})', self.headers.get('Cookie') or '')
        return (store.d['sessions'].get(m.group(1)) if m else None) or self.console_id()

    def my(self, path, q, body, store):
        if path in ('/ninja/ws/my/session/!open', '/ninja/ws/my/session/!open_without_nna'):     # the second one: no network account
            # A linked console sends "eshopu1:<secret>" (the plugin hands it to the eShop as its token).
            blob = ' '.join(f'{k}: {v}' for k, v in self.headers.items()) + ' ' + self.path + ' ' + body.decode('latin-1')
            who = store.token(urllib.parse.unquote(blob))
            if who:
                store.adopt(self.console_id(), who)
                store.adopt(who, who)      # wishes kept here while the accounts server could not be reached
            who = who or self.console_id()
            log(f'  session: { {"s": "linked account", "p": "network account", "c": "console id"}.get(who.split(":")[0], "not linked")}')
            sid = store.open_session(who)
            self.visit('open', who)
            device = urllib.parse.parse_qs(body.decode('latin-1')).get('device_id')
            if device:
                self.server.shelf.opened(sid, device[0], who)
            w = store.wish_ids(who)
            # The console's own language: any other one makes the eShop start again in it.
            lang = re.search(r'(?:^|&)lang=([a-z]{2})\b', body.decode('latin-1'))
            cfg = {'session_config': {
                'country': locale3ds.country(), 'saved_lang': lang.group(1) if lang else locale3ds.lang(),
                'owned_titles_modified': max([x['t'] for x in store.owned(who)] or [0]) * 1000,
                'wishlist_last_modified': max([t for _, t in w] or [0]) * 1000,
                'server_time': int(time.time() * 1000), 'auto_billing_contracted': False,
                'devices': {'device': [{'name': 'CTR', 'initial_device_account_id': '0', 'npns_ready': False}]}}}
            if (self.headers.get('User-Agent') or '').startswith('MINT'):   # the purchase applet, opened from the HOME menu
                now = cfg['session_config']['server_time']
                cfg['session_config'].update({
                    'id': sid, 'pid': 1, 'account_id': 'eShop-U', 'mii': {'name': 'eShop-U', 'icon_url': self.site.base + '/i/cat-app-icon.jpg'},
                    'shop_account_initialized': False, 'device_link_updated': False, 'shared_titles_last_modified': now, 'age': 25,
                    'devices': {'device': [{'name': 'CTR', 'id': 4, 'initial_device_account_id': '0', 'npns_ready': True}]},
                    'parental_controls': {'parental_control': [{'device': 'CTR', 'type': k, 'value': 0}
                                                               for k in ('game_rating_age', 'game_rating_lock', 'shopping')]}})
            return self.send_body(200, json.dumps(cfg), headers=[('Set-Cookie', f'JSESSIONID={sid}; Path=/ninja; Secure')])
        if path == '/ninja/ws/my/balance/current':
            return self.send_body(200, json.dumps({'balance': store.wallets.balance(self.who(store))}))
        if path == '/ninja/ws/my/wishlist':
            items = []
            for item, t in store.wish_ids(self.who(store)):
                cid = title_of(self.server.catalog, item)
                title = (self.server.catalog.title(cid, self.site.base) or {}).get('title') if cid else None
                if title:   # only titles the 3DS eShop has (Wii U-only items stay on the Wii U)
                    items.append({'index': len(items) + 1, 'title': title,
                                  'registered_date': datetime.datetime.fromtimestamp(t).strftime('%Y-%m-%d')})
            return self.send_body(200, json.dumps({'wishlist': {
                'wished_title': items, 'length': len(items), 'offset': 0, 'total': len(items)}}))
        m = re.match(r'^/ninja/ws/my/wishlist/(?:(\d+)/)?!(put|delete|merge)$', path)
        if m:
            who = self.who(store)
            ids = [m.group(1)] if m.group(1) else re.findall(r'\d{14}', urllib.parse.unquote(self.path + ' ' + body.decode('latin-1')))
            for tid in ids:
                store.wish_change(who, item_of(self.server.catalog, tid), m.group(2) != 'delete')
            log(f'  wishlist {m.group(2)} {[item_of(self.server.catalog, t) for t in ids]}')
            return self.send_body(200, '{}')
        return None

    def log_message(self, *a):
        pass


def proxied(sock):
    """Reads the line "PROXY TCP4 <who> <here> <port> <port>" that nginx sends before the connection's own data."""
    line = b''
    while not line.endswith(b'\r\n'):
        c = sock.recv(1)
        if not c or len(line) > 107:
            raise ValueError('no PROXY line')
        line += c
    part = line.decode('latin-1').split()
    if part[:1] != ['PROXY']:
        raise ValueError('no PROXY line')
    return (part[2], int(part[4])) if len(part) == 6 else None


class Server(http.server.ThreadingHTTPServer):
    """Each connection's TLS greeting runs in its own thread, so a slow console does not hold up the others."""
    daemon_threads = True
    tls = None
    zone = None
    behind = False

    def finish_request(self, request, address):
        request.settimeout(30)
        if self.behind:         # nginx says first who is calling (PROXY protocol)
            try:
                address = proxied(request) or address
            except (OSError, ValueError):
                return
        request.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        try:
            request = self.tls.wrap_socket(request, server_side=True)
        except OSError as e:   # ssl.SSLError is one
            log(f'connection from {address[0]}: no TLS ({getattr(e, "reason", None) or type(e).__name__})')
            return
        request.settimeout(120)            # a connection that stops talking does not stay for ever
        try:
            self.RequestHandlerClass(request, address, self)
        finally:
            try:
                request.shutdown(2)
            except OSError:
                pass
            request.close()


class Web(http.server.BaseHTTPRequestHandler):
    """The website's Theme Shop asks here for Theme Plaza's lists (--web), without TLS and through its own relay
    (reviews/worker.js): nothing private goes this way, and nothing else is answered."""
    timeout = 20

    def do_GET(self):
        path, _, query = self.path.partition('?')
        code, body = plaza3ds.web(dict(urllib.parse.parse_qsl(query))) if path == '/eshopu/plaza/web' else (404, '')
        data = body.encode()
        self.send_response(code)
        for name, value in (('Content-Type', 'application/json; charset=utf-8'), ('Access-Control-Allow-Origin', '*'),
                            ('Cache-Control', 'public, max-age=600' if code == 200 else 'no-store'), ('Content-Length', str(len(data)))):
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


def service_name(prefix, host):
    """The name of a service of this server, made like the plugin does (Includes/eshopu_config.h)."""
    name, _, port = host.partition(':')
    port = ':' + port if port else ''
    if not re.fullmatch(r'(\d{1,3}\.){3}\d{1,3}', name):
        return f'{prefix}.{name}{port}'
    long = f'{prefix}.{name}.nip.io{port}'
    room = 26 if prefix == 'ccif' else 29                 # characters the eShop leaves for the name
    return long if len(long) <= room else f'{prefix}-' + ''.join('%02x' % int(x) for x in name.split('.')) + f'.nip.io{port}'


class Site:
    """An address of this server and the names of its services."""
    def __init__(self, host, names=''):
        self.host = host
        self.names = dict(zip(('samurai', 'ccif', 'eou'), names.split(','), strict=True)) if names else \
            {k: service_name(k, host) for k in ('samurai', 'ccif', 'eou')}
        self.base = 'https://' + self.names['samurai']

    def has(self, name):
        return name == self.host.partition(':')[0].lower() or any(name == n.partition(':')[0].lower() for n in self.names.values())


def start_zone(srv, folder, port):
    """Nintendo Zone's pages (nzone/zone3ds.py). Its app only knows port 443: with another one, a second door is opened."""
    try:
        sys.path.insert(1, os.path.join(os.path.dirname(HERE), 'nzone'))
        import zone3ds
    except ImportError as e:
        return log(f'Nintendo Zone: off ({e})')
    host = srv.public_host.partition(':')[0]
    zone = zone3ds.Zone(srv.catalog, srv.stores, host, zone3ds.read_settings(folder), log=log)
    if zone3ds.host_problem(host):
        log(f'Nintendo Zone: {zone3ds.host_problem(host)}')
    if port == 443:
        srv.zone = zone
    else:
        try:
            door = zone3ds.Server(zone, srv.tls, lambda *a: log('Zone ' + ' '.join(map(str, a))))
        except OSError as e:
            return log(f'Nintendo Zone: off, port 443 cannot be used ({type(e).__name__})')
        threading.Thread(target=door.serve_forever, daemon=True).start()
    log(f"Nintendo Zone: {zone.set['name']} on https://{host}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--host', default='', metavar='ADDRESS[:PORT]',
                    help='the address the consoles use (what you type in eShop-U Config); default 127.0.0.1')
    ap.add_argument('--port', type=int, default=0, help="port to listen on (default: the address's, or 8443)")
    ap.add_argument('--cert', default=os.path.join(HERE, 'dev-cert'), help='folder with cert.pem and key.pem')
    ap.add_argument('--verbose', action='store_true', help='log headers and bodies (they include private tokens)')
    ap.add_argument('--slow', type=int, default=0, metavar='KB', help='send programs at this many KB/s (to look at the download screen)')
    ap.add_argument('--names', default='', metavar='SAMURAI,CCIF,EOU', help='the other names of this server, with their port')
    ap.add_argument('--also', action='append', default=[], metavar='ADDRESS',
                    help='an earlier address that still reaches this server: its consoles go on using it (repeatable)')
    ap.add_argument('--global', dest='is_global', action='store_true', help='this is the global server (shown in "About")')
    ap.add_argument('--web', type=int, default=0, metavar='PORT', help="answer the website's Theme Shop on this port, without TLS")
    ap.add_argument('--behind', type=int, default=0, metavar='PORT',
                    help='listen only on this port of this machine: a web front there passes the connections of --port on (PROXY protocol)')
    ap.add_argument('--no-zone', action='store_true', help='without the Nintendo Zone pages')
    ap.add_argument('--proxy-samurai', action='store_true')
    ap.add_argument('--accounts', default='http://127.0.0.1:8799',
                    help='eShop-U accounts server; "" for none')
    ap.add_argument('--store', action='append', metavar='FOLDER_OR_URL',
                    help="the owner's news, grey bar text and 3DS apps (repeatable; default: global/ or shop/)")
    a = ap.parse_args()
    root = os.path.dirname(os.path.dirname(HERE))
    stores = a.store or [next((d for d in (os.path.join(root, 'global'), os.path.join(root, 'shop'))
                               if os.path.isfile(os.path.join(d, 'catalog.json'))), os.path.join(root, 'shop'))]
    port = a.port or int((a.host.split(':') + ['8443'])[1])
    host = a.host or f'127.0.0.1:{port}'
    local = host.startswith('127.')
    inner = local or a.behind
    srv = Server(('127.0.0.1' if inner else '0.0.0.0', a.behind or port), Handler)
    srv.behind = bool(a.behind)
    srv.public_host = host
    locale3ds.SERVER.update(kind='Global' if a.is_global else 'Propio', host=host)
    srv.sites = [Site(host, a.names)] + [Site(h) for h in a.also]
    srv.proxy_samurai = a.proxy_samurai
    srv.verbose, srv.slow = a.verbose or local, a.slow
    srv.store = Store(a.accounts)
    srv.shelf = Shelf(srv.store)
    srv.store.wallets = wallet3ds.Wallets(srv.store)
    srv.visits = visits3ds.Visits(srv.store, lambda: locale3ds.country() if locale3ds.known() else '', a.is_global and bool(a.accounts), log)     # only the global server tells the global panel
    srv.stores = Stores(stores)
    srv.catalog = Catalog(srv.stores)
    srv.catalog.reviews = Reviews(srv.store)
    srv.catalog.load()        # the published store is read before the first console comes
    try:
        panelthemes3ds.sync(srv.stores, log)
    except Exception as e:  # noqa: BLE001 - the server starts with the themes it has
        log(f'  themes of the panel: {type(e).__name__}')
    panelthemes3ds.watch(srv.stores, log)
    plazashelf.watch(themesoap3ds.open_plaza, log)
    if a.web:
        door = http.server.ThreadingHTTPServer(('127.0.0.1' if inner else '0.0.0.0', a.web), Web)
        threading.Thread(target=door.serve_forever, daemon=True).start()
    themesoap3ds.packs()      # packing the themes takes seconds: the eShop's first request gave up (error 007-2001)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1   # the 3DS speaks old TLS
    ctx.set_ciphers('ALL:@SECLEVEL=0')
    ctx.load_cert_chain(os.path.join(a.cert, 'cert.pem'), os.path.join(a.cert, 'key.pem'))
    srv.tls = ctx
    also = ''.join('  also ' + s.host for s in srv.sites[1:])
    log(f'eShop-U 3DS server: https://{host}  catalogue {srv.sites[0].base}{also}  store {", ".join(stores)}')
    if not a.no_zone:
        start_zone(srv, next((s for s in stores if '://' not in s), ''), port)
    srv.serve_forever()


if __name__ == '__main__':
    sys.exit(main())
