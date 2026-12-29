"""The consoles that use this server, for the owner's admin panel (and, on the global server, for the global panel).

Of each console: a keyed hash as its number, the name its owner gave it, its country, the plugin's version and when it
came. Never its address, serial numbers or account number. A console not seen for a year is forgotten.
"""
import hashlib
import hmac
import queue
import re
import secrets
import threading
import time

YEAR = 365 * 86400
PAUSE = 600            # a new visit after ten minutes without requests
MOST = 20000


def clean(text, most=20):
    """A name as one line of plain text."""
    return re.sub(r'\s+', ' ', ''.join(c for c in text or '' if c.isprintable())).strip()[:most]


class Visits:
    def __init__(self, store, country, report=False, log=print):
        self.store, self.country, self.log = store, country, log
        self.at, self.sent = {}, {}      # address -> (who, time); what was told lately. In memory only
        self.todo = queue.Queue(500) if report else None
        with store.lock:
            store.d.setdefault('consoles', {})
        if report:
            threading.Thread(target=self.reporter, daemon=True).start()

    def key(self, who):
        with self.store.lock:
            if 'visit_key' not in self.store.d:
                self.store.d['visit_key'] = secrets.token_hex(32)
                self.store.save()
        return hmac.new(bytes.fromhex(self.store.d['visit_key']), who.encode(), hashlib.sha256).hexdigest()[:24]

    def recent(self, address):
        known = self.at.get(address)
        return known[0] if known and time.time() - known[1] < PAUSE else None

    def whose(self, address, who=None):
        """The console behind a request. Most requests do not say it: then, the last one known at that address."""
        now = time.time()
        if who and not who.endswith('unknown'):
            if len(self.at) > MOST:
                self.at = {a: x for a, x in self.at.items() if now - x[1] < 6 * 3600}
            self.at[address] = (who, now)
            return who
        known = self.at.get(address)
        return known[0] if known and now - known[1] < 6 * 3600 else 'at:' + address

    def seen(self, address, what, who=None, item='', name='', version=''):
        """what: open, title, download, search, themes, or name (it only says how the console is called)."""
        who = self.whose(address, who)
        key, now, country = self.key(who), int(time.time()), self.country()
        name, version = clean(name), version if re.fullmatch(r'\d{1,3}\.\d{1,3}\.\d{1,3}', version or '') else ''
        with self.store.lock:
            rows = self.store.d['consoles']
            c = rows.setdefault(key, {'first': now, 'last': 0, 'visits': 0})
            dirty = now - c['last'] > 60
            if now - c['last'] > PAUSE:
                c['visits'] += 1
            c['last'] = now
            for k, v in (('name', name), ('country', country), ('version', version)):
                if v and c.get(k) != v:
                    c[k], dirty = v, True
            if dirty:                          # not a write to disk for each page
                if len(rows) > MOST or any(now - x['last'] > YEAR for x in rows.values()):
                    newest = sorted(rows.items(), key=lambda x: -x[1]['last'])[:MOST]
                    self.store.d['consoles'] = {k: x for k, x in newest if now - x['last'] <= YEAR}
                self.store.save()
            name, country = c.get('name', ''), c.get('country', '')
        if self.todo is None:
            return
        same = (key, what, item)
        if now - self.sent.get(same, 0) < 60:
            return
        if len(self.sent) > MOST:
            self.sent.clear()
        self.sent[same] = now
        try:
            self.todo.put_nowait(dict({'id': key, 'what': what, 'src': 'app', 'item': item, 'name': name, 'cc': country}, **(self.store.account(who) or {})))
        except queue.Full:
            pass

    def reporter(self):
        """The global panel's numbers. In its own thread: a slow answer never holds up a console."""
        while True:
            q = self.todo.get()
            try:
                self.store.api('visit', **{k: v for k, v in q.items() if v})
            except Exception as e:  # noqa: BLE001 - only statistics
                self.log(f'  visits: {type(e).__name__}')
