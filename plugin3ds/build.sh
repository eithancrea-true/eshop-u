#!/bin/bash
# Build the eShop-U 3DS plugin (.3gx) in WSL: needs devkitARM, libctru (3ds-dev), libctrpf and 3gxtool.
export DEVKITPRO=/opt/devkitpro DEVKITARM=/opt/devkitpro/devkitARM
export PATH="$HOME/bin:$DEVKITPRO/tools/bin:$PATH"
cd "$(dirname "$0")" && make "$@"
