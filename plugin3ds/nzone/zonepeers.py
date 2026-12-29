"""Finds other Nintendo Zone servers: those in the owner's zone.json, and those that answer on the same network.

Nintendo's app found zones by their Wi-Fi points, from a list Nintendo kept; it cannot look for servers itself. So the
servers look for each other, and eShop-U Config looks for them from the console, with the same question:
  UDP port 24430:  "ESHOPU-ZONE?"  ->  "ESHOPU-ZONE!\n<address>\n<name>"
It is only answered to private addresses: over the internet, zones are added by hand in zone.json.
A zone is any server that has these on port 443:  /zone/info.json {"zone": 1, "name": ...}, /zone/home/top.html and
/zone/home/index.html (its first page, for each screen).
"""
import http.client, ipaddress, json, re, socket, ssl, threading, time

PORT = 24430
ASK, HERE = b'ESHOPU-ZONE?', b'ESHOPU-ZONE!'
HOST_MOST = 18           # characters the app leaves for the address, after https://
MOST = 24                # zones kept
EVERY = 30               # seconds between looks


def good_host(text):
    return isinstance(text, str) and bool(re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9.-]{0,60}[A-Za-z0-9])?', text))


def clean(text):
    """A name written by somebody else: one short line of printable characters."""
    return ' '.join(''.join(c if c.isprintable() else ' ' for c in str(text or '')).split())[:32]


def private(address):
    try:
        return ipaddress.ip_address(address).is_private
    except ValueError:
        return False


class Peers:
    """zones(): [{'host', 'name', 'near', 'up'}], without this server."""
    def __init__(self, host, name, listed=(), announce=True, log=print):
        self.host, self.name, self.log = host, clean(name), log
        self.lock = threading.Lock()
        self.listed = [{'host': z['host'], 'name': clean(z.get('name') or z['host'])} for z in listed
                       if isinstance(z, dict) and good_host(z.get('host')) and z['host'] != host][:MOST]
        self.found, self.up = {}, {}               # host -> (name, when), host -> (answers, name)
        if announce:
            threading.Thread(target=self.listen, daemon=True).start()
        if announce or self.listed:
            threading.Thread(target=self.look, args=(announce,), daemon=True).start()

    def zones(self):
        with self.lock:
            now, rows = time.time(), {}
            for host, (name, when) in self.found.items():
                if now - when < EVERY * 4:
                    rows[host] = {'host': host, 'name': name, 'near': True}
            for z in self.listed:
                rows[z['host']] = {'near': z['host'] in rows, **z}
            for host, z in rows.items():
                z['up'], name = self.up.get(host, (False, ''))
                z['name'] = z['name'] or name or host
            return sorted(rows.values(), key=lambda z: (not z['up'], not z['near'], z['name'].lower()))[:MOST]

    def heard(self, data, address):
        """An answer. An address in numbers has to be the one it came from."""
        parts = data[:200].decode('utf-8', 'replace').split('\n')
        if len(parts) < 3 or parts[0].encode() != HERE or not good_host(parts[1]) or parts[1] == self.host:
            return
        if re.fullmatch(r'[\d.]+', parts[1]) and parts[1] != address:
            return
        with self.lock:
            if parts[1] in self.found or len(self.found) < MOST:
                self.found[parts[1]] = (clean(parts[2]), time.time())

    def listen(self):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.bind((self.host if re.fullmatch(r'127\.[\d.]+', self.host) else '', PORT))
        except OSError as e:
            return self.log(f'other zones cannot find this one: port {PORT} is busy ({type(e).__name__})')
        while True:
            try:
                data, address = s.recvfrom(256)
                if data.startswith(ASK) and private(address[0]):
                    s.sendto(HERE + f'\n{self.host}\n{self.name}'.encode(), address)
            except OSError:
                time.sleep(0.2)                    # Windows says so when somebody else's port was closed

    def ask(self):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            if private(self.host):
                s.bind((self.host, 0))             # the network the consoles use, when there are several
            s.sendto(ASK, ('255.255.255.255', PORT))
            end = time.time() + 2
            while time.time() < end:
                s.settimeout(max(0.05, end - time.time()))
                data, address = s.recvfrom(256)
                self.heard(data, address[0])
        except OSError:
            pass
        finally:
            s.close()

    def answers(self, host):
        """Whether it is a zone now, and its name. The 3DS's servers have certificates of their own: not checked."""
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        context.check_hostname, context.verify_mode = False, ssl.CERT_NONE
        context.minimum_version = ssl.TLSVersion.TLSv1
        context.set_ciphers('ALL:@SECLEVEL=0')
        c = http.client.HTTPSConnection(host, 443, timeout=5, context=context)
        try:
            c.request('GET', '/zone/info.json')
            r = c.getresponse()
            info = json.loads(r.read(2048)) if r.status == 200 else {}
            return (True, clean(info.get('name'))) if isinstance(info, dict) and info.get('zone') else (False, '')
        except (OSError, ValueError, http.client.HTTPException):
            return False, ''
        finally:
            c.close()

    def look(self, announce):
        while True:
            if announce:
                self.ask()
            hosts = [z['host'] for z in self.zones()]
            threads = [threading.Thread(target=lambda h=h: self.up.__setitem__(h, self.answers(h)), daemon=True) for h in hosts]
            for t in threads:
                t.start()
            for t in threads:
                t.join(8)
            time.sleep(EVERY)
