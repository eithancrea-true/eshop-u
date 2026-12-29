"""The owner's signature of the 3DS updates: eShop-U Config installs nothing that does not have it.

  python plugin3ds/tools/sign3ds.py      signs the last builds (the end of app/build.sh does it)

A server only hands out these files. The key, keys/server-move.pem, is never on a server: whoever breaks into one still
cannot send a program to the consoles. The signed line has the kind of file, its version and its SHA-256
(Includes/eshopu_moved.h checks it):

  eshopu-file <plugin|app> <version|build> <sha256>\\n<signature: 512 hex digits>\\n
"""
import hashlib
import os
import subprocess
import sys

import selfapp3ds

HERE = os.path.dirname(os.path.abspath(__file__))
KEY = os.path.join(HERE, '..', '..', 'keys', 'server-move.pem')
PLUGIN, APP = os.path.join(HERE, '..', 'plugin3ds-release.3gx'), selfapp3ds.CIA


def line(path):
    with open(path, 'rb') as f:
        data = f.read()
    if path == PLUGIN:
        v = int.from_bytes(data[8:12], 'little')
        kind, number = 'plugin', f'{v >> 24}.{(v >> 16) & 255}.{(v >> 8) & 255}'
    else:
        kind, number = 'app', selfapp3ds.title_version(path)
    return f'eshopu-file {kind} {number} {hashlib.sha256(data).hexdigest()}'


def kept(path):
    try:
        with open(path + '.sig', encoding='ascii') as f:
            return f.read()
    except (OSError, UnicodeDecodeError):
        return ''


def main():
    for path in (PLUGIN, APP):
        if os.path.isfile(path + '.sig'):
            os.remove(path + '.sig')
        if not os.path.isfile(KEY):
            print(f'{os.path.basename(path)}: not signed (no keys/server-move.pem). eShop-U Config will not install it from a server.')
            continue
        text = line(path)
        done = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', KEY], input=text.encode(), capture_output=True, check=True).stdout
        with open(path + '.sig', 'w', encoding='ascii', newline='') as f:
            f.write(f'{text}\n{done.hex()}\n')
        print('signed:', ' '.join(text.split()[1:3]))


if __name__ == '__main__':
    sys.exit(main())
