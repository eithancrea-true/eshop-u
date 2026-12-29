"""Keeps the DuckDNS names on the TCP proxy's address (it may change). Rarely, so a free service can still sleep."""
import os, socket, sys, time, urllib.parse, urllib.request

names = ','.join(n[:-len('.duckdns.org')] for n in sys.argv[1:] if n.endswith('.duckdns.org'))
target, last = os.environ.get('RAILWAY_TCP_PROXY_DOMAIN', ''), None
while names and target:
    try:
        ip = socket.gethostbyname(target)
        if ip != last:
            q = urllib.parse.urlencode({'domains': names, 'token': os.environ['DUCKDNS_TOKEN'], 'ip': ip})
            with urllib.request.urlopen('https://www.duckdns.org/update?' + q, timeout=20) as r:
                ok = r.read(2) == b'OK'
            print('duckdns:', names, '->', ip, 'ok' if ok else 'REFUSED (token or names)', flush=True)
            last = ip if ok else None
    except Exception as e:      # never the address asked: it has the token
        print('duckdns:', type(e).__name__, flush=True)
    time.sleep(6 * 3600 if last else 300)
