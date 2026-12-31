"""The owner's signature of the 3DS updates: eShop-U Config installs nothing that does not have it.

  python plugin3ds/tools/sign3ds.py                         signs the last builds (the end of app/build.sh does it)
  python plugin3ds/tools/sign3ds.py nimbus <zip> <version>  Nimbus's own .zip, for consoles without its patches

A server only hands out these files. The key, keys/server-move.pem, is never on a server: whoever breaks into one still
cannot send a program to the consoles. The signed line has the kind of file, its version and its SHA-256
(Includes/eshopu_moved.h checks it):

  eshopu-file <plugin|app|nimbus> <version|build> <sha256>\\n<signature: 512 hex digits>\\n
"""
import hashlib
import os
import shutil
import subprocess
import sys

import selfapp3ds

HERE = os.path.dirname(os.path.abspath(__file__))
KEY = os.path.join(HERE, '..', '..', 'keys', 'server-move.pem')
PLUGIN, APP = os.path.join(HERE, '..', 'plugin3ds-release.3gx'), selfapp3ds.CIA
NIMBUS = os.path.join(HERE, '..', 'nimbus', 'nimbus.zip')     # not in the repository: Nimbus's release, as it is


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


def number(path):
    """The version in a file's signature, or '' without the file."""
    words = kept(path).split()
    return words[2] if len(words) > 3 and os.path.isfile(path) else ''


def nimbus(zip_path, version):
    os.makedirs(os.path.dirname(NIMBUS), exist_ok=True)
    if os.path.abspath(zip_path) != os.path.abspath(NIMBUS):
        shutil.copyfile(zip_path, NIMBUS)
    with open(NIMBUS, 'rb') as f:
        write(NIMBUS, f'eshopu-file nimbus {version} {hashlib.sha256(f.read()).hexdigest()}')


def write(path, text):
    done = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', KEY], input=text.encode(), capture_output=True, check=True).stdout
    with open(path + '.sig', 'w', encoding='ascii', newline='') as f:
        f.write(f'{text}\n{done.hex()}\n')
    print('signed:', ' '.join(text.split()[1:3]))


def main():
    if len(sys.argv) == 4 and sys.argv[1] == 'nimbus':
        return nimbus(*sys.argv[2:])
    for path in (PLUGIN, APP):
        if os.path.isfile(path + '.sig'):
            os.remove(path + '.sig')
        if not os.path.isfile(KEY):
            print(f'{os.path.basename(path)}: not signed (no keys/server-move.pem). eShop-U Config will not install it from a server.')
            continue
        write(path, line(path))


if __name__ == '__main__':
    sys.exit(main())
