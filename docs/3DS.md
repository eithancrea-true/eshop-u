# eShop-U for Nintendo 3DS

eShop-U reopens the 3DS's **own Nintendo eShop** with homebrew. It is not a separate store app: a Luma3DS plugin points the original eShop to an eShop-U server, and small Luma3DS patches do the same for other parts of the console that lost their servers.

> **Beta.** Developed on an Old Nintendo 3DS from the Americas (system 11.17, Luma3DS 13.5) and in the Azahar emulator. Users have confirmed that the eShop opens on a New 3DS XL from the Americas, a New 3DS XL from Europe and a New 2DS XL. Consoles from Japan have not been confirmed yet.

| Part | What works |
|---|---|
| **Nintendo eShop** | Homebrew from [Universal-DB](https://db.universal-team.net) and the server's own programs: categories, search, rankings, reviews, wish list, history, videos, download codes. Programs install to the HOME Menu |
| **Updates** | *Settings / Other → Updates* lists the installed programs that have a newer version |
| **Download later** | Downloads with the lid closed, or the next time the eShop opens. [Details](#download-later) |
| **Add funds** | The console's original screen with a simulated balance. **No real money; card numbers are refused and nothing typed is stored** |
| **DS and DSi programs** | A small selection of homebrew, wrapped as HOME Menu programs |
| **Theme Shop** | The HOME Menu's own shop, with free themes from [Theme Plaza](https://themeplaza.art) and others that their authors sent |
| **Nintendo Badge Arcade** | Americas version 1.3.1, with plays bought with the simulated balance |
| **Nintendo Zone** | The original app, with pages from your server (Americas only) |
| **StreetPass Mii Plaza** | Special Miis sent by the server |

No commercial game is sold, downloaded or unlocked.

## Requirements

- A 3DS with [Luma3DS](https://github.com/LumaTeam/Luma3DS).
- [Nimbus](https://github.com/PretendoNetwork/nimbus) (Pretendo Network), selected on the console: its patches let the console accept eShop-U's HTTPS certificate.
- Internet access. No PC and no server of your own are needed: the global server is set by default.

## Install

Download from the [latest release](https://github.com/eithancrea-true/eshop-u/releases/latest):

| File | For |
|---|---|
| `eshopu-config.cia` | **Recommended.** The app for the HOME Menu. It already has the plugin and the patches |
| `eshopu-config.3dsx` | The same app, for the Homebrew Launcher |
| `eshopu.3gx` | Only the eShop plugin, to install it by hand |

### Install the app with a QR code

In FBI, open **Remote Install → Scan QR Code** and point the camera at this code:

<img src="screenshots/qr-eshopu-config.png" alt="QR code to install eShop-U Config with FBI" width="225">

It installs the latest `eshopu-config.cia` from GitHub. The app then offers its own new versions.

If you had an earlier beta (up to 1.8.1 or 1.10.1), this version is newer: the numbers were changed to match the Wii U's. The app may announce it as 1.10.4.

### With the app

1. Hold SELECT while turning the console on. In Luma's settings, turn on **Enable loading external FIRMs and modules** and **Enable game patching**.
2. Install `eshopu-config.cia` with FBI (by QR code or from the SD card), or copy `eshopu-config.3dsx` to `sd:/3ds/`.
3. Open **eShop-U Config** and choose **Install everything**.
4. If something is left, the app shows it: choose **Fix it** to turn on the **Plugin Loader**, or follow what it says. You can look again with **Check the setup**.
5. Leave the app with START, which restarts the console, and open the Nintendo eShop.

### Only the plugin

1. Do step 1 above. Then press L + Down + SELECT to open Rosalina and turn on **Plugin Loader**.
2. Copy `eshopu.3gx` to the folder of your console's region, making it if needed:
   - Americas: `sd:/luma/plugins/0004001000021900/`
   - Europe: `sd:/luma/plugins/0004001000022900/`
   - Japan: `sd:/luma/plugins/0004001000020900/`
3. Restart the console and open the Nintendo eShop.

The plugin alone opens the store on the global server and installs programs. **Add funds**, Theme Shop, Badge Arcade, Nintendo Zone and choosing a server need the app.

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

<img src="screenshots/3ds/home.jpg" alt="Settings / Other in the 3DS eShop" width="400">

### Download later

On an official console, SpotPass fetched these programs while it slept. That service only accepts files registered and signed by Nintendo, so eShop-U does not use it. The plugin does the work instead:

- **Close the lid with the eShop open:** the screens turn off, the programs download and install, and then the console goes to sleep.
- **Leave the eShop:** what is left downloads the next time it opens.
- Nothing downloads while the console sleeps in the HOME Menu or another program.

A program that fails is tried up to five times. The list is in `sd:/eshopu/later.txt`.

### Switch to Nintendo's eShop

You can go back to Nintendo's own store without uninstalling anything. It no longer sells programs, but it still downloads your purchases again and has their updates.

1. In **eShop-U Config** (1.6.8 or newer), choose **Store** and accept. Theme Shop, Add funds and Badge Arcade's purchases are paused.
2. Leave the app with START and restart the console if it asks.
3. If you use Nimbus, open it and choose **Nintendo**. Then open the eShop.

To return, choose **Pretendo** in Nimbus, choose **Store** again in eShop-U Config and restart. The paused patches are put back.

### Menu and Add funds

**Menu**, at the top of the eShop, has the wish list, your ratings, **Add Funds** and **Settings / Other**. The balance is simulated: it never costs real money.

<img src="screenshots/3ds/menu.jpg" alt="The menu of the 3DS eShop" width="400">

### Videos

The **Videos** category has trailers and Nintendo Direct presentations of the original eShop. They play from the Internet Archive's Wayback Machine.

<img src="screenshots/3ds/videos.jpg" alt="Videos in the 3DS eShop" width="400">

### Theme Shop

It opens from the HOME Menu's settings, in **Change Theme**. **All Themes** has the whole list, with each theme's author; the ones you already have say **Already Owned**.

**Theme Plaza**, in eShop-U Config, installs themes in the same place: they appear in **Change Theme** without restarting.

<img src="screenshots/3ds/all-themes.jpg" alt="All Themes in the Theme Shop" width="400">

### System updates

While Theme Shop or Badge Arcade is on, the console always says that there are no system updates. Turn both off in eShop-U Config to look for them.

## If something fails

First, open **eShop-U Config** and install its newest version if it offers one. Then choose **Check the setup**: it says what is missing and fixes what it can. If all is in order, choose **Install everything**, wait until it ends and restart the console. That solves most of these problems.

| What you see | What to do |
|---|---|
| **Error 007-2670** when the eShop opens, or the normal eShop opens | The plugin is not running: [see the steps](#error-007-2670-or-the-normal-eshop-opens) |
| **Error 007-2720** when the eShop opens, but eShop-U's notifications arrive | Update the plugin to 1.6.7 or newer: [see the steps](#error-007-2720) |
| **Error 007-2001** when the eShop opens | The server took too long to answer or sent something wrong. Wait a minute and open the eShop again |
| **Error 007-2404** when the eShop opens or after its terms | The server did not have the text of that notice. The global server has it since 2026-12-30: open the eShop again. If you use your own server, download its package again |
| **Error 005-4069** when the eShop opens | Versions before 1.6.3 failed on consoles whose country is not Mexico. Update the plugin |
| **Error 005-4305** when the eShop opens | It seems to come from Nintendo's server, so the plugin may not be running: [see the steps](#error-007-2670-or-the-normal-eshop-opens). Seen on consoles with a changed region |
| **Error 005-4270** when buying plays in Badge Arcade | Its purchases are not set up. Update eShop-U Config to 1.6.4 or newer, choose **Update** next to **Badge Arcade** and restart |
| The console stops with an error when **Add funds** opens, or freezes when you press HOME in the eShop | Version 1.6.0 did this. Update the plugin |
| An **ErrDisp** error screen with process `hid` and code `0xd8601837` when **Add funds** or another system screen opens | A [known conflict](https://github.com/hax0kartik/wumiibo/issues/67) between **wumiibo** (the amiibo emulator) and 3GX plugins. If you use wumiibo, turn the console off, move `luma/sysmodules/0004013000004002.cxi` out of that folder and try again. Keep the file: putting it back turns wumiibo on again |
| The eShop asks for a **Nintendo Network ID** when installing | Update the plugin to 1.6.7 or newer: no account is needed. If it shows a notice about linking the ID to the eShop, read it to the end and accept it; it appears once |
| **Error 010-0000**, "not implemented yet" | The server did not know that request. Update the plugin and try again; if you use your own server, download its package again |
| **Add funds** says that a code does not work | Use one from the eShop-U website, or any 16 digits that start with `0000`. The balance is simulated: never type a real card |
| **Juxt** (Miiverse) does not open: **error 015-5016** or 003-4199 | Versions before 1.6.9 did this. Update the plugin and eShop-U Config, open the eShop, enter **Add funds** once, close the eShop and restart. If you cannot update, turn **Add funds** off in eShop-U Config and restart |
| **Error 009-2720** in **Add funds** | Update the plugin to 1.6.9 or newer, open the eShop and enter **Add funds** again |
| **Add funds** says "Open it in the eShop" in eShop-U Config | Its patch is being renewed: open the eShop, enter **Add funds** once and close the eShop |
| **Add funds** cannot be installed in eShop-U Config | Open the eShop, enter **Add funds** once, and go back to eShop-U Config |
| The Theme Shop "could not obtain the data" | Consoles from Europe, Australia and Japan need 1.6.2 or newer: update, choose **Install everything** and restart |
| The console always says there are no system updates | It is normal while Theme Shop or Badge Arcade is on: [System updates](#system-updates) |
| Nintendo Zone or Badge Arcade cannot be installed | They only work on consoles from the Americas. Badge Arcade also needs the game with its 1.3.1 update |
| The console does not start after installing the patches | [Remove the patches](#the-console-does-not-start-after-installing-the-patches) |

With your own server, see also [its list of problems](OWN_SERVER_3DS.md#if-something-fails).

### Error 007-2670, or the normal eShop opens

The console is still trying the old eShop, usually because the plugin is not installed or not turned on. Pretendo and Nimbus alone do not open the eShop.

In eShop-U Config 1.7.0 or newer, **Check the setup** looks at all of this for you. By hand:

1. In **eShop-U Config**, choose **Install everything** and wait until it ends. **eShop plugin** must show a version number.
2. Press L + Down + SELECT and check that **Plugin Loader** is on. It can turn itself off if the battery runs out.
3. Hold SELECT while turning the console on, and check that **Enable loading external FIRMs and modules** and **Enable game patching** are on.
4. In Nimbus, choose Pretendo. Then restart the console and open the eShop again.

If it still fails, turn on **Debug** in eShop-U Config and open the eShop. If a small text with the plugin's version appears, the plugin is running and the problem is likely the connection: try another network. If it does not appear, the plugin is not loading: update Luma3DS and repeat the steps.

### Error 007-2720

The console reaches eShop-U and refuses its certificate. Update the plugin to 1.6.7 or newer: the eShop then accepts it by itself.

With an older plugin, or if the Theme Shop or **Add funds** still fail, Nimbus's patches are not working. Installing Nimbus's `.cia` is not enough: it copies its patches when you open it, and only if the `3ds/nimbus/update` folder of its `.zip` is on the SD card. Without them the console can be on Pretendo and still fail, for example after changing the SD card.

In eShop-U Config 1.7.2 or newer, **Check the setup** does it for you: choose **Fix it** on Nimbus, and when Nimbus says that it has been updated, press START to restart. By hand:

1. Download the `.zip` of [Nimbus](https://github.com/PretendoNetwork/nimbus/releases), copy everything in it to the SD card, open Nimbus once, let the console restart and choose Pretendo.
2. Hold SELECT while turning the console on, check that **Enable loading external FIRMs and modules** and **Enable game patching** are on, and press START to save.
3. When the console has started, open the eShop again.

### Mods that clash with eShop-U

From 1.7.3, **Check the setup** also shows these two mods when they are on the SD card, and **Fix it** turns them off by adding `.off` to their name. To use them again, take the `.off` away.

- **wumiibo** (`/luma/sysmodules/0004013000004002.cxi`): the console can crash when you open Add Funds. Restart after turning it off.
- **BadgeCade** (`/luma/titles/0004000000153500/romfs`): its files take the place of eShop-U's Badge Arcade.

### The console does not start after installing the patches

Nothing is written to the console's NAND memory. Turn it off, put the SD card in a PC and delete the patches listed in the [app's guide](../plugin3ds/app/README.md#patches).

### Ask for help

[Open an issue](https://github.com/eithancrea-true/eshop-u/issues) with the error code, your console's model and region, the Luma3DS version and a photo of eShop-U Config's main screen. Do not send the patch files of your SD card: [some identify your console](#privacy).

## Uninstall

If you only want Nintendo's store back, [switch to it](#switch-to-nintendos-eshop) instead: nothing has to be removed.

eShop-U never writes to the system in the NAND memory. It is made of files on the SD card and one app, so removing them leaves the console as it was. The programs and themes you installed stay.

### From the console

1. Open **eShop-U Config**. If **Store** says Nintendo, change it to eShop-U first, so that every patch can be seen.
2. Choose **Theme Shop**, **Add funds**, **Badge Arcade** and **Nintendo Zone**, one by one, and accept removing each patch that is on.
3. Leave with START and restart the console.
4. With a file manager such as FBI's **SD** section, delete:
   - `luma/plugins/0004001000021900/eshopu.3gx` (`0004001000022900` in Europe, `0004001000020900` in Japan)
   - the folder `3ds/eshopu`
   - the folder `eshopu`
   - `3ds/eshopu-config.3dsx`, if you copied it
5. Delete the app in **System Settings > Data Management > Nintendo 3DS > Software**, or in FBI's **Titles**. It is called eShop-U Config.

### With a PC

Turn the console off, put its SD card in the PC and delete the files and folders of step 4, and these if they are there:

| File or folder | Part |
|---|---|
| `luma/sysmodules/0004013000002C02.ips` | Theme Shop and Badge Arcade |
| `luma/titles/0004003000008F02/code.ips` (`0004003000009802` in Europe, `0004003000008202` in Japan) | Theme Shop and Nintendo Zone |
| `luma/titles/000400300000CE02/code.ips` (`000400300000D602` in Europe, `000400300000C602` in Japan) | Add funds |
| `luma/titles/0004000000153500/code.ips` | Badge Arcade. If there is a `code.ips.bak`, it is the patch you had before: rename it to `code.ips` to use it again |
| `luma/titles/0004001000021B00/` | Nintendo Zone |

Another program can use the same names for its own patches. If you installed other Luma3DS patches for those parts, remove eShop-U's from the console instead: the app never touches the others.

Then turn the console on and do step 5.

### What stays

- **Programs** you installed: delete them in **System Settings > Data Management > Nintendo 3DS > Software**.
- **Themes**: choose another theme first. The installed ones are in **Data Management > Nintendo 3DS > Add-On Content**, where one entry can have several themes.
- **Nimbus** is not part of eShop-U. Keep it if you use Pretendo, or choose **Nintendo** in it to use Nintendo's servers.
- **Plugin Loader**, in Rosalina (L + Down + SELECT), can be turned off if you have no other plugins.

## Privacy

- Reviews, wish list, balance and history are kept on the server you use, tied to your console or its network account.
- The server's owner sees which consoles come: the name in System Settings, the country, the plugin's version and when. Your IP address, serial number and account number are not in that list. A console not seen for a year is removed. To use another name, change it in **System Settings > Other Settings > Profile**.
- Reviews show your Mii's name and picture, never your account's number.
- eShop-U Config installs updates only with eShop-U's signature. A server cannot change them.
- `sd:/luma/titles/000400300000CE02/code.ips` (`D602` in Europe, `C602` in Japan) and `sd:/eshopu/themes/applet.ips` identify your console to eShop-U. Never share them.
- eShop-U Config tells the server which eShop-U themes are on your SD card, with the console number the Theme Shop already uses, so that you keep them when you change servers. The number is kept only as a keyed hash.
- eShop-U Config's **Theme Plaza** section takes the lists, pictures and themes through your server: themeplaza.art does not see your console.
- On an own server, its owner can see what your console asks for. Only use servers of people you trust.

## Credits

- [Luma3DS](https://github.com/LumaTeam/Luma3DS), [devkitPro](https://devkitpro.org), [libctru](https://github.com/devkitPro/libctru) and [CTRPluginFramework](https://gitlab.com/thepixellizeross/ctrpluginframework)
- [Pretendo Network](https://pretendo.network) and Nimbus
- [Universal-DB](https://db.universal-team.net) (Universal-Team), and the author of each program
- [Badge Arcade Reclawed](https://github.com/giunzione/badge-arcade-reclawed) (giunzione, MIT)
- [Theme Plaza](https://themeplaza.art), which let eShop-U offer its themes, and the author of each one
- [BadgeCade](https://github.com/Home-Arcade/badgecade-themeshop) (theme pack code, GPL-2.0-or-later) and shopdeck (Aftendo)
- [NetPass](https://gitlab.com/3ds-netpass/netpass-server) (Mii format, GPL-3.0) and [3DS-Theme-Editor](https://github.com/usagirei/3DS-Theme-Editor) (theme layout, MIT)
- [pycgfx](https://github.com/skyfloogle/pycgfx) (banner conversion, MIT)

Nintendo 3DS, Nintendo eShop, Nintendo Zone, StreetPass and Badge Arcade are trademarks of Nintendo. eShop-U is not affiliated with Nintendo. Nintendo's images, themes, badges and program code are not in this repository.
