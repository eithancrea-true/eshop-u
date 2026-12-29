"""The page Nintendo Zone shows without a connection (USA app), for sdmc:/luma/titles/0004001000021B00/romfs.
  python nzone/make_offline.py ADDRESS     the same address as in code.ips: its button tries the online pages again
Also makes app/art/zone-offline.jpg, the same picture for eShop-U Config, which writes these files by itself."""
import os, shutil, sys

import zone3ds as z
from PIL import ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'romfs')
BOX = (10, 146, 310, 200)

host = sys.argv[1]
if z.host_problem(host):
    sys.exit(z.host_problem(host))
zone = z.Zone(None, None, host, peers=False)
im = zone.paper('No connection', 'Could not connect to the Zone. Check that this console is connected to the internet and that '
                'the Zone\'s server is on, and try again.', 5)
z.button(im, BOX, 'Try again', z.ORANGE, 18)
picture = z.jpeg(im)
shutil.rmtree(OUT, ignore_errors=True)
for lang in ('en', 'es', 'fr', 'pt'):              # the folders the app looks in, for the console's language
    folder = os.path.join(OUT, 'www', 'included_html', 'offline_mode', 'OFFLINE_US', lang)
    os.makedirs(folder)
    with open(os.path.join(folder, 'offline_mode.jpg'), 'wb') as f:
        f.write(picture)
    with open(os.path.join(folder, 'offline_mode.html'), 'wb') as f:
        f.write(zone.html('offline_mode.jpg', [(BOX, 'home')], 'No connection'))
with open(os.path.join(HERE, '..', 'app', 'art', 'zone-offline.jpg'), 'wb') as f:
    f.write(picture)
print(len(picture), 'bytes')
