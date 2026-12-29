#!/bin/bash
# Build eShop-U Config in WSL: needs devkitARM + libctru + citro2d (3ds-dev). Builds the plugin first
# (the app carries it), then eshopu-config.3dsx and eshopu-config.cia (mkcia.py, no makerom needed).
# The global server baked in must match the plugin's: pass the same DEFINES to both builds, e.g.
#   DEFINES='-DESHOPU_NINJA_HOST=\"eshop.example.com\"' ./build.sh
set -e
export DEVKITPRO=/opt/devkitpro DEVKITARM=/opt/devkitpro/devkitARM
export PATH="$HOME/bin:$DEVKITPRO/tools/bin:$DEVKITARM/bin:$PATH"
cd "$(dirname "$0")"
if [ "$1" = clean ]; then make clean; exit 0; fi
(cd .. && make DEFINES="$DEFINES" plugin3ds-release.3gx)
make DEFINES="$DEFINES" "$@"
# The HOME menu banner is kept made (cia/banner.bnr); bannertool only makes it again after a change in art/:
#   bannertool makebanner -ci art/banner.cgfx -a art/banner.wav -o cia/banner.bnr
python3 mkcia.py
python3 -B ../tools/sign3ds.py       # the owner's signature: without it the app does not take them from a server
ls -la eshopu-config.cia
ls -la eshopu-config.3dsx
