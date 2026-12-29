#!/bin/bash
# where.sh <addr>: which function in the plugin is at that address (for plugin error codes).
B=/opt/devkitpro/devkitARM/bin
cd "$(dirname "$0")"
$B/arm-none-eabi-addr2line -f -C -e plugin3ds-release.elf "$1"
