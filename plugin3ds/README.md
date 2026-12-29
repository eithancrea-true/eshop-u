# eShop-U for Nintendo 3DS: source code

What it does and how to install it: [docs/3DS.md](../docs/3DS.md). Running a server: [docs/OWN_SERVER_3DS.md](../docs/OWN_SERVER_3DS.md).

| Folder | Contents |
|---|---|
| `Sources/`, `Includes/` | The plugin (`.3gx`) that Luma3DS loads into the eShop |
| `app/` | [eShop-U Config](app/README.md): installs the plugin and patches, and chooses the server |
| `badge/` | Badge Arcade's patch: Reclawed plus eShop-U's changes |
| `nzone/` | Nintendo Zone: its pages, its patch and the search for other Zones |
| `themes/` | eShop-U Temas, a test program that makes `spotpass.bin` for the Theme Shop |
| `tools/` | The 3DS server (`dev_server.py`) and the tools that prepare its catalogue and pictures |
| `deploy/` | Package and installer for a server on the internet |

## How it fits together

```
Nintendo eShop + plugin ──┐
eShop-U Config ───────────┤   HTTPS    ┌─ tools/dev_server.py ─ tools/catalog/ (Universal-DB)
HOME Menu: Theme Shop ────┼──────────► │        │
Badge Arcade (purchases) ─┤            │        ├─ --store: admin panel (news, programs, Miis)
Nintendo Zone ────────────┘            │        └─ --accounts: accounts server (optional)
```

The server answers the same addresses that Nintendo's did (`samurai` for the catalogue, `ninja` for the shop, `ccif`, and the Theme Shop's), plus a few of its own:

| Address | Answer |
|---|---|
| `/eshopu/cia/<title id>.cia` | A program. Those in the catalogue come from their official download |
| `/tagaya/versionlist` | The version of each program, for **Updates**: 16 bytes of header and then title ID (u64), version (u32) and zero (u32), sorted by title ID |
| `/eshopu/downloads` | How many times each of the owner's programs was downloaded, for the admin panel |
| `/eshopu/notices` | Notifications for the HOME Menu, one per line: `id\|title\|text` |
| `/eshopu/miis` | Special Miis |
| `/eshopu/server` | The global server's new address, if it moved: signed text ([format](Includes/eshopu_moved.h)) |
| `/eshopu/plugin3ds/version`, `/eshopu/app/version` | Versions of the plugin and the app, next to their files |
| `/zone/…` | Nintendo Zone's pages |

The plugin installs programs with the system's own `am` service. No key of the console is read, sent or saved.

## Build

On Linux or WSL, with [devkitPro](https://devkitpro.org/wiki/Getting_Started):

- `devkitARM`, `libctru`, `citro2d` and the 3DS tools: `pacman -S 3ds-dev`
- `libctrpf` in `/opt/devkitpro/libctrpf`, and `3gxtool` in `~/bin` or devkitPro's `tools/bin`
- Python 3.11 or newer

```
plugin3ds/app/build.sh
```

It builds the plugin (`plugin3ds-release.3gx`), Badge Arcade's patch and the app (`eshopu-config.cia` and `eshopu-config.3dsx`). `plugin3ds/build.sh` builds only the plugin.

The global server's address is built into both. To use yours as the default:

```
DEFINES='-DESHOPU_NINJA_HOST=\"store.example.com\" -DESHOPU_SAMURAI_URL=\"https://samurai.store.example.com\" -DESHOPU_CCIF_URL=\"https://ccif.store.example.com\"' plugin3ds/app/build.sh
```

All of eShop-U shares one version number. For a new release, change it in `PLUGIN_VERSION` in `Sources/main.cpp`, `plugin3ds.plgInfo` and `APP_VERSION` in `app/Makefile` (and `ESHOPU_VERSION` in `src/config.h` for the Wii U). **Also add one to `APP_BUILD`** in `app/Makefile`: it is the `.cia`'s own number, and consoles refuse a lower or equal one.

The betas before 1.6.0 had higher numbers, so the plugin's header marks its series: 0 for them, 1 since 1.6.0. Any version of series 1 is newer than those of series 0.

Attach `eshopu-config.cia`, `eshopu-config.3dsx` and `eshopu.3gx` to every GitHub release, with those same names: the QR code in the guide always opens the latest one. The server's zip is made with `python scripts/package_server_3ds.py`.

Released Luma3DS versions only load the `3GX$0002` format, and recent versions of `3gxtool` write `0003`. The Makefile changes the header.

## Test in Azahar

```
plugin3ds/tools/make_cert.sh
python plugin3ds/tools/build_catalog.py
python plugin3ds/tools/dev_server.py --accounts ""
```

Without `--host`, the server listens on `127.0.0.1:8443` and writes every request to its log, **including the consoles' tokens**: do not share it. Build with `DEFINES='-DESHOPU_NINJA_HOST=\"127.0.0.1:8443\"'` or write the address in `sdmc:/3ds/eshopu/config.ini`. The emulator needs a system set up from your own console.

Azahar does not check certificates, has no lid and has no HOME Menu patches. Try those on a real console.

## Never publish

`tools/*-cert/key.pem`, `tools/dev_data.json` (accounts' lists and balance), `tools/requests.log` and `tools/themes/spotpass.bin`. They are in `.gitignore`.
