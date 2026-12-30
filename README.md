<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/eshop-u-logo-light.svg">
    <img src="assets/logo/eshop-u-logo.svg" alt="eShop-U" width="480">
  </picture>
</p>

<p align="center">
  <a href="https://eshop-u.surge.sh">Website</a> ·
  <a href="https://eshop-u.surge.sh/store/">Store</a> ·
  <a href="https://discord.gg/D8XMxQVWC">Discord</a> ·
  <a href="https://buymeacoffee.com/eithancrea">Buy Me a Coffee</a>
</p>

# eShop-U

A project to revive the original Wii U Nintendo eShop experience with homebrew content — reopening
the console's own eShop applet with homebrew apps and plugins, your installed games, news and
reviews, with the look and feel of the original store.

> Unofficial project, not affiliated with Nintendo. It does not sell or download commercial games;
> purchases use a simulated balance.

> **eShop-U is also for Nintendo 3DS, in beta.** Start with the [3DS guide](docs/3DS.md).

| Nintendo 3DS | |
|---|---|
| [Download](https://github.com/eithancrea-true/eshop-u/releases/latest) | eShop-U Config (`.cia`, `.3dsx`) and the plugin (`.3gx`) |
| [Guide](docs/3DS.md) | What works, requirements, installation and known limits |
| [Uninstall](docs/3DS.md#uninstall) | Remove everything, or [go back to Nintendo's eShop](docs/3DS.md#switch-to-nintendos-eshop) without removing it |
| [Your own server](docs/OWN_SERVER_3DS.md) | A store on your PC or on the internet: news, programs, themes, Nintendo Zone and special Miis |
| [Source code](plugin3ds/README.md) | How it is organized, how to build it and how to test it |

## Screenshots

### Wii U

<p align="center">
  <img src="docs/screenshots/gamepad.jpg" alt="eShop-U on the Wii U GamePad" width="640">
</p>

| | |
|:---:|:---:|
| <img src="docs/screenshots/home.jpg" alt="Home" width="400"> | <img src="docs/screenshots/categories.jpg" alt="Categories" width="400"> |
| **Home:** "Welcome to eShop-U", with featured Aroma plugins and homebrew apps. | **Categories:** Most downloaded, New Releases, For Aroma, Games and more. |
| <img src="docs/screenshots/charts.jpg" alt="Most downloaded" width="400"> | <img src="docs/screenshots/my-menu.jpg" alt="My Menu" width="400"> |
| **Search and charts:** Homebrew App Store apps with ratings, downloads and author. | **My Menu:** your Mii and account, simulated balance, wish list, ratings and history. |
| <img src="docs/screenshots/add-funds.jpg" alt="Add Funds" width="400"> | |
| **Add Funds:** a simulation only. No real money is charged, and real card numbers are refused. | |

### Nintendo 3DS

| | |
|:---:|:---:|
| <img src="docs/screenshots/3ds/categories.jpg" alt="Categories in the 3DS eShop" width="400"> | <img src="docs/screenshots/3ds/program.jpg" alt="A program in the 3DS eShop" width="400"> |
| **Nintendo eShop:** the console's own shop, with homebrew sorted by category. | **Programs:** browse and sort each category. They install to the HOME Menu. |
| <img src="docs/screenshots/3ds/theme-shop.jpg" alt="Theme Shop" width="400"> | <img src="docs/screenshots/3ds/theme-plaza.jpg" alt="Theme Plaza in eShop-U Config" width="400"> |
| **Theme Shop:** the HOME Menu's own shop, with free themes. | **Theme Plaza:** search its themes in eShop-U Config. |
| <img src="docs/screenshots/3ds/zone.jpg" alt="eShop-U Zone in the Nintendo Zone app" width="400"> | <img src="docs/screenshots/3ds/config.jpg" alt="eShop-U Config" width="400"> |
| **Nintendo Zone:** the original app, with eShop-U's pages (Americas only). | **eShop-U Config:** installs the plugin and the patches. |

More pictures in the [3DS guide](docs/3DS.md#good-to-know).

## What it does

- Opens the native eShop applet (through Pretendo) and shows the eShop-U store instead of the error.
- **Homebrew:** your store's apps (`.wuhb`, `.rpx`) and Aroma plugins (`.wps`), plus the Homebrew App Store list. They install straight to the SD card.
- **Homebrew channels (WUP):** installed to the console memory or a USB drive. Commercial title IDs are refused.
- **Your installed games:** versions, updates, DLC and size.
- **Archived Videos:** a searchable shelf of classic eShop trailers with categories and selectable stream quality. See the [archived video guide](docs/ARCHIVED_VIDEOS.md) for playback and error 11-2052 troubleshooting.
- Wara Wara Plaza's "Nintendo eShop" button opens the program's page.
- Reviews, wish list, activity, a simulated balance, background music, and 8 languages.
- **Global reviews:** stars and comments on Homebrew App Store apps and the default store's apps are shared by every console, signed with your account and Mii.
- Dark mode and orange, blue, green, Pretendo purple, and Protarium red accent themes.
- A built-in updater can download the latest stable plugin release and stage it for a safe restart.
- **Default store** at `http://eshop-u.surge.sh`, ready with no setup, plus global apps and news for every user.
- **Your own server** with an **admin portal**: users, blocks, apps, news, reviews, and a store notice.

Current plugin release: **1.6.9**. See [the release notes](CHANGELOG.md) for changes in this version.

## Requirements

- A Wii U with **Aroma**, **Mocha**, and **Inkay** (Pretendo Network).

That's all: no PC, no Python and no server of your own. The plugin already comes with a default store.

For a ready-to-run PC server, download `eshop-u-server-v1.6.9.zip` from [Releases](https://github.com/eithancrea-true/eshop-u/releases), extract it, and run `python server/shop_server.py` from the extracted folder.

## Install

1. Download `eshop-u.wps` from [Releases](https://github.com/eithancrea-true/eshop-u/releases) (or build it, see below).
2. Copy it to `sd:/wiiu/environments/aroma/plugins/` and restart the console.
3. Open the eShop. It opens the default store, `eshop-u.surge.sh`, with no setup.

The first time the console is online, the plugin gets the original eShop look by itself: it downloads
the store's images (personal use, from a public archive of the original eShop) and reads the background
from the eShop applet already on your console. They are saved to `sd:/wiiu/eshop-u/img/`. To turn this
off, set `assets=0` in `sd:/wiiu/eshop-u.ini`.

## Uninstall

1. Turn the console off, put the SD card in a PC and delete `sd:/wiiu/environments/aroma/plugins/eshop-u.wps`.
2. To also remove its settings, images and logs, delete `sd:/wiiu/eshop-u.ini`, the folder `sd:/wiiu/eshop-u/` and the files `sd:/wiiu/eshop-u*.log` and `sd:/wiiu/eshop-u*.txt`, if they are there.

The programs you installed stay. For the Nintendo 3DS, see [its guide](docs/3DS.md#uninstall).

## Your own store (optional)

Only if you want a store of your own, with your own apps, users and reviews. This part does need a PC
with **Python 3** running the server:

```
python server/shop_server.py      # the store, on port 80
```

Then point the console at it in the store, under **Settings → Store server** (or `server=<PC IP>` in
`sd:/wiiu/eshop-u.ini`, or the plugin menu: L + Down + SELECT). Guide: [docs/OWN_SERVER.md](docs/OWN_SERVER.md).
For a Nintendo 3DS store, see [docs/OWN_SERVER_3DS.md](docs/OWN_SERVER_3DS.md).

## Admin portal

For your own store: open `http://localhost/admin` on the server PC. The first time, create the password; this only works from that PC. After that you can sign in from any device on the network.

## Build

You need devkitPro with wut, WUPS, libmocha and libnotifications. Then run `make`.

On Windows with WSL:

```
wsl -d Ubuntu -- bash scripts/build-wsl.sh
```

## Credits

- [Pretendo Network](https://pretendo.network) and Inkay
- [Aroma](https://github.com/wiiu-env), the Wii U Plugin System, libmocha and NotificationModule (Maschell)
- [wut](https://github.com/devkitPro/wut) (devkitPro)
- [Homebrew App Store](https://hb-app.store) (fortheusers.org)
- Card logos: Wikimedia Commons. They are trademarks of their owners.
- Wii U and Nintendo eShop are trademarks of Nintendo. See the notice below about the eShop artwork and the archived videos.

## Preservation and ownership notice

eShop-U exists to preserve the experience of the Wii U Nintendo eShop, which closed in March 2023,
and to keep it usable for homebrew. It is a non-commercial fan project.

- **We claim no ownership** of Nintendo's material or any third party's. Nintendo, Wii U, Nintendo eShop
  and the related names, logos, interface artwork and sounds belong to Nintendo. Game names, trailers,
  icons and thumbnails in the archived-video section belong to their publishers.
- **What is in this repository:** recoloured and dark-theme versions of a few eShop interface sprite sheets
  (side menu, top bar, page arrows) and cover thumbnails for the archived-video catalog. They are here only
  so the store looks and works like the original, for preservation.
- **What is not:** the original eShop sounds and most interface images are not included. Each console gets
  them from its own eShop applet, or `tools/get_assets.py` downloads them for a PC server. Archived trailers
  are streamed from the Internet Archive's Wayback Machine, not stored here.
- No game is sold, downloaded or unlocked. Commercial title IDs are refused.

If you own any of this material and want it removed, open an issue and it will be taken down.

## Support

eShop-U is free and made in spare time. If you'd like to help it keep growing, you can
[buy me a coffee](https://buymeacoffee.com/eithancrea). More about the project at
[eshop-u.surge.sh](https://eshop-u.surge.sh).

## License

The source code is [GPL-3.0](LICENSE). The license covers the code only, not the third-party material
described above.

