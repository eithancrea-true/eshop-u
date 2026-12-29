# eShop-U for Nintendo 3DS

eShop-U reopens the 3DS's **own Nintendo eShop** with homebrew. It is not a separate store app: a Luma3DS plugin points the original eShop to an eShop-U server, and small Luma3DS patches do the same for other parts of the console that lost their servers.

> **Beta.** Tested on one Old Nintendo 3DS from the Americas (system 11.17, Luma3DS 13.5) and in the Azahar emulator. New 3DS and 2DS models, and consoles from Europe and Japan, have not been tried.

| Part | What works |
|---|---|
| **Nintendo eShop** | Homebrew from [Universal-DB](https://db.universal-team.net) and the server's own programs: categories, search, rankings, reviews, wish list, history, videos, download codes. Programs install to the HOME Menu |
| **Updates** | *Settings / Other → Updates* lists the installed programs that have a newer version |
| **Download later** | Downloads with the lid closed, or the next time the eShop opens. [Details](#download-later) |
| **Add funds** | The console's original screen with a simulated balance. **No real money; card numbers are refused and nothing typed is stored** |
| **DS and DSi programs** | A small selection of homebrew, wrapped as HOME Menu programs |
| **Theme Shop** | The HOME Menu's own shop, with free themes made for eShop-U |
| **Nintendo Badge Arcade** | Americas version 1.3.1, with plays bought with the simulated balance |
| **Nintendo Zone** | The original app, with pages from your server (Americas only) |
| **StreetPass Mii Plaza** | Special Miis sent by the server |

No commercial game is sold, downloaded or unlocked.

## Requirements

- A 3DS with [Luma3DS](https://github.com/LumaTeam/Luma3DS).
- [Nimbus](https://github.com/PretendoNetwork/nimbus) (Pretendo Network), selected on the console: its patches let the console accept eShop-U's HTTPS certificate.
- Internet access. No PC and no server of your own are needed: the global server is set by default.

## Install

There is no 3DS release yet, so the app has to be [built](../plugin3ds/README.md#build) for now.

1. Hold SELECT while turning the console on. In Luma's settings, turn on **Enable loading external FIRMs and modules** and **Enable game patching**.
2. Install `eshopu-config.cia` with FBI, or copy `eshopu-config.3dsx` to `sd:/3ds/`.
3. Open **eShop-U Config** and choose **Install everything**.
4. Press L + Down + SELECT to open Rosalina and turn on **Plugin Loader**.
5. Leave the app with START, which restarts the console, and open the Nintendo eShop.

From then on the app and the plugin tell you when they have a new version. See the [app's guide](../plugin3ds/app/README.md) for each option, the files it writes and how to undo a patch.

## Servers

| | Address | For |
|---|---|---|
| **Global** | Set by default | Everybody. If it moves, consoles learn its new address by themselves from a signed file |
| **Your own** | Typed in eShop-U Config → **Server** | Your news, programs, Miis and Zone, on your PC or a small VPS |

A server you choose yourself is never changed. Full guide: [OWN_SERVER_3DS.md](OWN_SERVER_3DS.md).

## Good to know

### Updates

The eShop compares the version number inside each installed program with the server's. Many authors never change that number, even in new releases; those programs cannot show up as updates. The program's page still lets you download it again.

### Download later

On an official console, SpotPass fetched these programs while it slept. That service only accepts files registered and signed by Nintendo, so eShop-U does not use it. The plugin does the work instead:

- **Close the lid with the eShop open:** the screens turn off, the programs download and install, and then the console goes to sleep.
- **Leave the eShop:** what is left downloads the next time it opens.
- Nothing downloads while the console sleeps in the HOME Menu or another program.

A program that fails is tried up to five times. The list is in `sd:/eshopu/later.txt`.

### System updates

While the Theme Shop patch is on, the console always says that there are no system updates. Remove the patch in eShop-U Config to look for them.

### If the console does not start after installing the patches

Nothing is written to the console's NAND memory. Turn it off, put the SD card in a PC and delete the patches listed in the [app's guide](../plugin3ds/app/README.md#patches).

## Privacy

- Reviews, wish list, balance and history are kept on the server you use, tied to your console or its network account.
- `sd:/luma/titles/000400300000CE02/code.ips` and `sd:/eshopu/themes/applet.ips` identify your console to eShop-U. Never share them.
- On an own server, its owner can see what your console asks for. Only use servers of people you trust.

## Credits

- [Luma3DS](https://github.com/LumaTeam/Luma3DS), [devkitPro](https://devkitpro.org), [libctru](https://github.com/devkitPro/libctru) and [CTRPluginFramework](https://gitlab.com/thepixellizeross/ctrpluginframework)
- [Pretendo Network](https://pretendo.network) and Nimbus
- [Universal-DB](https://db.universal-team.net) (Universal-Team), and the author of each program
- [Badge Arcade Reclawed](https://github.com/giunzione/badge-arcade-reclawed) (giunzione, MIT)
- [BadgeCade](https://github.com/Home-Arcade/badgecade-themeshop) (theme pack code, GPL-2.0-or-later) and shopdeck (Aftendo)
- [NetPass](https://gitlab.com/3ds-netpass/netpass-server) (Mii format, GPL-3.0) and [3DS-Theme-Editor](https://github.com/usagirei/3DS-Theme-Editor) (theme layout, MIT)
- [pycgfx](https://github.com/skyfloogle/pycgfx) (banner conversion, MIT)

Nintendo 3DS, Nintendo eShop, Nintendo Zone, StreetPass and Badge Arcade are trademarks of Nintendo. eShop-U is not affiliated with Nintendo. Nintendo's images, themes, badges and program code are not in this repository.
