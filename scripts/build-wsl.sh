#!/bin/bash
# Build the eShop-U plugin with the devkitPro toolchain installed in WSL.
# Usage (from PowerShell):  wsl -d Ubuntu -- bash /mnt/e/Documentos/eshop-u/scripts/build-wsl.sh
# Add "publish" to also sign the build and copy it to the static store's updater
# (shop/__eshopu__/plugin-update): only when releasing, so test builds leave tracked files alone.
set -e
source /etc/profile.d/devkitpro.sh
cd "$(dirname "$0")/.."
make clean >/dev/null
make
if [ "$1" = "publish" ]; then python3 scripts/update_plugin_update_static.py; fi
ls -l eshop-u.wps
