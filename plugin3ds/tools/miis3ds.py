"""/eshopu/miis: the special Miis of this server's stores (admin panel, "3DS Miis") for StreetPass Mii Plaza.

"ESMI", how many (u32) and mii3ds.ENTRY bytes for each one. The plugin asks when the eShop opens and has the console
encrypt them and leave them in the Plaza's StreetPass mailbox (app/source/miis.c). Nothing about the console gets here.
"""
import os
import struct
import sys

sys.path.append(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'server'))
import mii3ds  # noqa: E402

MOST = 16          # as app/source/miis.h


def answer(stores):
    stores.load()
    # the global store's own folder has eShop-U's until its panel saves others, as the panel shows
    lists = [s.data.get('miis3ds', mii3ds.OURS if os.path.basename(s.dir) == 'global' else []) for s in stores.sources]
    good = []
    for it in [it for rows in lists for it in [x for x in rows if not x.get('off')][:mii3ds.MOST]]:
        try:
            e = mii3ds.entry(it)
        except (KeyError, ValueError, TypeError, AttributeError) as err:
            print('miis3ds:', err, file=sys.stderr)
            continue
        if e not in good:
            good.append(e)
    good = good[:MOST]
    return b'ESMI' + struct.pack('<I', len(good)) + b''.join(good)
