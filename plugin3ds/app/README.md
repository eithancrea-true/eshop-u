# eShop-U Config

Homebrew app that gets a 3DS ready for **eShop-U** from one place. Requirements and first steps: [docs/3DS.md](../../docs/3DS.md).

| Option | What it does |
|---|---|
| **Check the setup** | Looks at what eShop-U needs (Luma3DS and its settings, Plugin Loader, plugin, store, Nimbus, server) and fixes what it can |
| **Install everything** | The plugin and every patch the console can use |
| **Store** | Which store the eShop opens: eShop-U or Nintendo's. With Nintendo's the plugin changes nothing, and Theme Shop, Add funds and Badge Arcade's purchases are paused until you go back. If you use Nimbus, choose Nintendo in it to use your account |
| **eShop plugin** | Installs the newest version: the one in the app or the server's |
| **Theme Shop** | Sends the HOME Menu's shop, and the purchases of other programs, to the chosen server. While it is on, the console always says there are no system updates |
| **Add funds** | The purchase applet. The plugin prepares this patch the first time that screen opens in the eShop. It is private to each console: do not share it |
| **Badge Arcade** | Nintendo Badge Arcade (Americas, v1.3.1) with the simulated balance. Based on [Reclawed](../badge/reclawed) (MIT) |
| **Nintendo Zone** and **Zone server** | Opens the original app (Americas) with your server's pages |
| **Server** | The global one or your own (`host[:port]`). The patches are made again when it changes |
| **Special Miis** | On by default. The server's Miis arrive in StreetPass Mii Plaza when the eShop opens, or at once with **Get them now** |
| **Theme Plaza** | Search themeplaza.art's themes, install them in the HOME Menu's own list (no restart) or save the `.zip` to `sd:/Themes`. Only with a server that has it |
| **Notifications** | On by default. News, new programs and themes, a new plugin and finished downloads, in the HOME Menu's list |
| **Debug** | Off by default. Shows the plugin's texts over the eShop and writes its logs to the SD card |

Installed on the HOME Menu (`.cia`), the app offers its own new versions when it opens. It is in English, Spanish, French and Portuguese.

## Patches

They are files that Luma3DS applies at start-up; the NAND is never written. The app looks for Nintendo's addresses in the system's memory (read only) and saves only the changed addresses. If it does not find exactly the ones it knows, it writes nothing. It never changes another program's patch; in Badge Arcade it asks first and keeps the old one as `code.ips.bak`. Code: [`source/patches.c`](source/patches.c).

**If the console does not start after installing them**, turn it off, put the SD card in a PC and delete these files:

- `luma/sysmodules/0004013000002C02.ips`
- `luma/titles/0004003000008F02/code.ips` (HOME Menu of the Americas; `0004003000009802` for Europe and `0004003000008202` for Japan)

## Files on the SD card

| File | Written by | Read by |
|---|---|---|
| `3ds/eshopu/config.ini` | The app: server and options | The plugin, when the eShop starts |
| `3ds/eshopu/server.txt` | The plugin and the app: the global server's new address, if it moved | Both |
| `eshopu/later.txt` | The plugin: programs left for later | The plugin |
| `eshopu/notices.txt` | The plugin and the app: notifications already shown | Both |
| `luma/plugins/<title>/eshopu.3gx` | The app | Luma3DS |
| `luma/titles/<HOME Menu>/code.ips`, `luma/sysmodules/0004013000002C02.ips` | The app (Theme Shop, Nintendo Zone) | Luma3DS |
| `luma/titles/000400300000CE02/code.ips` | The app, from `eshopu/themes/applet.ips` (Add funds) | Luma3DS |
| `luma/titles/0004000000153500/code.ips` | The app (Badge Arcade) | Luma3DS |
| `luma/titles/0004001000021B00/` | The app (Nintendo Zone) | Luma3DS |

`config.ini` (all the rules are in [`eshopu_config.h`](../Includes/eshopu_config.h)):

```ini
[server]
mode=custom              ; or global (also when the file is missing or not valid)
host=192.168.1.20:8443   ; own server: host[:port], up to 27 characters
samurai=                 ; optional. Empty: https://samurai.<host>
ccif=                    ; optional. Empty: https://ccif.<host>
[options]
debug=0
notices=1
miis=1
nintendo=0               ; 1: the eShop opens Nintendo's store
aside=0                  ; the app's: the patches it took off for that
zone=                    ; optional: Nintendo Zone's server, without port
```

The plugin writes the addresses over Nintendo's inside the eShop, so their length is limited: host 27 characters, samurai 37 and ccif 34. With an IP address, the names come from nip.io.

## Build

```
plugin3ds/app/build.sh
```

It makes `eshopu-config.3dsx` and `eshopu-config.cia`. Requirements and options: [plugin3ds/README.md](../README.md#build).

- `mkcia.py` makes the `.cia` with Python only. Its fixed parts are in `cia/base.bin`. After a change in `eshopu-config.rsf`, make a `.cia` with makerom and pass it to `mkcia.py --base`.
- The icon, the logo and the flat banner come from `python art/render.py` (needs Edge or Chrome), and the sound from `python art/jingle.py`.
- The HOME Menu banner is a 3D animation. `blender -b --factory-startup -P art/blender_banner.py` builds it, `python art/make_cgfx.py <pycgfx folder>` converts it (512 KB at most), and bannertool packs it: the command is in `build.sh`.
