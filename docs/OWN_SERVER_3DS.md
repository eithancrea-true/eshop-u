# Your own eShop-U store for Nintendo 3DS

The Nintendo eShop of a 3DS with the eShop-U plugin can use your own server instead of the global one: your news, your scrolling text and your own homebrew, next to the [Universal-DB](https://db.universal-team.net) catalog.

What each part does on the console, and how to install it: [3DS.md](3DS.md).

> **Beta.** Tested with one Old 3DS from the Americas and the Azahar emulator. The console accepts the self-signed certificate of step 2 thanks to the patches of [Nimbus](https://github.com/PretendoNetwork/nimbus) (Pretendo Network).

| You want | Do this |
|---|---|
| A store at home, on your PC | Steps 1 to 6 |
| A store for other people | The same, and then [On the internet](#on-the-internet) |
| The Theme Shop from your server | [Theme Shop](#theme-shop) too |

Only offer homebrew of your own, or with a license that allows redistribution. Never upload commercial games.

## What you need

- A PC with Python 3 and Pillow (`pip install pillow`), always on while the store is in use.
- `openssl` (included with Git for Windows, in Git Bash; and with Linux and macOS).
- `eshop-u-3ds-server-v1.7.2.zip` from the [latest release](https://github.com/eithancrea-true/eshop-u/releases/latest). Extract it and run every command from its folder. It has the server, the admin portal, the plugin, eShop-U Config and these guides.
- The package includes [Nimbus](https://github.com/PretendoNetwork/nimbus) 2.2.0 by Pretendo Network, unchanged (GPL-3.0, source code in that link): your server gives it to the consoles that lack its patches.
- A 3DS with Luma3DS, Nimbus, the eShop-U plugin and the **eShop-U Config** app.

## 1. Choose the address

It is what the consoles will connect to: the PC's address on your network (`192.168.1.20:8443`) or a domain (`store.example.com`).

- At most **27 characters**, port included. A domain has to be short enough for the catalog too: `https://samurai.` + your address can be at most 37 characters, and `https://ccif.` + your address at most 34, so in practice **21 characters**, port included.
- With a **domain**, create DNS records for `samurai.`, `ccif.` and `eou.` in front of it (a wildcard record `*.store.example.com` covers them), pointing to the same PC.
- With an **IP address** you don't need DNS: the names are resolved by the public service [nip.io](https://nip.io), so the console needs internet access. Give the PC a fixed address in your router.

## 2. Create the certificate

In Git Bash (or a Linux/macOS terminal), from the project folder:

```
plugin3ds/tools/make_cert.sh 192.168.1.20 my-cert
```

This writes `plugin3ds/tools/my-cert/`. **`key.pem` is private: never share or publish it.** With your own domain you can use a certificate from a public authority instead; put its files there as `cert.pem` (full chain) and `key.pem`.

## 3. Download the catalog

```
python plugin3ds/tools/build_catalog.py
```

It takes the 3DS programs that have a `.cia` from Universal-DB, with their pictures. Run it again whenever you want to update them. The programs themselves are not copied: the server fetches each one from its official download when somebody installs it.

It also reads the title ID and version number inside each program, for the eShop's **Updates**. `build_catalog.py --versions` reads only those again.

Then draw the category icons and banners:

```
python plugin3ds/tools/make_category_art.py
```

Optionally, add the **Videos** category with trailers of the original eShop:

```
python plugin3ds/tools/import_videos.py
python plugin3ds/tools/import_videos.py --check
```

The first command lists the trailers that the Wayback Machine kept, and the second one hides those whose video is missing. Both are slow on purpose and can be stopped and run again. The videos are not copied: the server plays each one from the Wayback Machine, so the first one may take about 10 seconds to start. Each trailer was published in a single quality, so there is no high or low quality to choose.

## 4. Start the 3DS server

```
python plugin3ds/tools/dev_server.py --host 192.168.1.20:8443 --cert plugin3ds/tools/my-cert --store shop --accounts ""
```

| Option | What it does |
|---|---|
| `--host` | The address from step 1, exactly as you will type it on the console |
| `--cert` | The folder from step 2 |
| `--store` | Where your news and apps come from: your store's folder, or the address of a published store. Repeat it to join several, for example `--store shop --store http://nshop-u.com` to add the global ones |
| `--accounts ""` | No eShop-U accounts: each console keeps its own wish list and history on your server, and consoles cannot be linked |
| `--port` | Only if the server must listen on a port other than the address's |
| `--names` | Your other names, if they are not `samurai.`, `ccif.` and `eou.` in front of the address: `--names SAMURAI,CCIF,EOU`, with their port |
| `--no-zone` | Without the [Nintendo Zone](#nintendo-zone) pages |
| `--verbose` | Logs whole requests, to find problems. They include the consoles' private tokens: don't share those logs |

Allow Python through the PC's firewall when it asks. For consoles outside your home, open the port on your router.

## 5. Add your news, text and apps

They are managed in the same admin portal as the Wii U store ([OWN_SERVER.md](OWN_SERVER.md)). Start it with `python server/shop_server.py` and open `http://localhost/admin`:

| Section | For the 3DS |
|---|---|
| **3DS apps** | Upload a `.cia`. Its name, author, icon and title ID are read from the file; add a category, a description and, if you like, a banner (256×128) and up to 4 screenshots (400×240, or 400×480 with both screens) |
| **News** | Set **Show on** to *3DS* or *Wii U and 3DS*. The eShop shows a **Notifications** button while there are any |
| **Store** | The scrolling text of the gray bar on the top screen, one message per line |

An app can also be downloaded and kept up to date from its GitHub releases: see [Keeping programs up to date from GitHub](OWN_SERVER.md#keeping-programs-up-to-date-from-github). `server/shop_server.py` must be running for that.

Changes show the next time a console opens the eShop. There is no need to restart the server.

Only applications can be added (not updates, DLC or system titles), and each one needs its own title ID. If one of your apps has the same title ID as a Universal-DB program, yours is shown instead.

### Pictures

A program without an icon or a banner gets a neutral grey one. They are drawn by `plugin3ds/tools/make_default_art.py`; to use others, replace `no_icon.jpg` (48×48) and `no_banner.jpg` (400×240) in `plugin3ds/tools/mock/i/`.

### Updates and "Download later"

- When you replace a `.cia`, raise the version number inside it (`-ver` or `-major`, `-minor` and `-micro` in makerom). The eShop only compares that number: with the same one, consoles do not show an update. Upload the program again if you added it before this feature existed.
- **Download later** needs nothing on the server. Consoles ask for the program when their lid closes with the eShop open, or the next time it opens.
- The admin portal shows how many times each of your programs was downloaded.

### Reviews and rankings

Consoles can review any program they have installed, without having played it for an hour first. The stars, **Best rated**, **Most downloaded** and the other rankings come from your server's own reviews and downloads. The age and gender that the eShop asks for are kept only on your server and only shown to the console that sent them (`plugin3ds/tools/dev_data.json`: do not publish it).

A program has the **New** ribbon during its first 7 days in the store.

## 6. Connect the console

1. Open **eShop-U Config** and choose to use your own server.
2. Type the address from step 1 and let the app test the connection.
3. Open the Nintendo eShop.

To go back, choose the global server in the same app. The choice is stored in `sd:/3ds/eshopu/config.ini`; if that file is missing or not valid, the plugin uses the global server.

## Nintendo Zone

The same server revives the Nintendo Zone app of consoles from the Americas, with your programs, news and themes. In **eShop-U Config**, choose **Zone server** (search your network or type an address), then turn on **Nintendo Zone** and restart the console.

The app's own **Search for Nintendo Zone** button lists your server and the other Zones it knows. While searching, the top screen does not change: press the arrow to leave the search.

<img src="screenshots/3ds/zone-programs.jpg" alt="Programs in Nintendo Zone" width="400">

- The app only connects to port 443. If your server uses another one, it also opens 443 for the Zone; if 443 is taken, the Zone stays off and the server's window says so.
- The address has **18 characters** at most and no port.

To change how your Zone looks, put a `zone.json` in your store's folder (all of it is optional) and restart the server:

```json
{
  "name": "Living Room Zone",
  "welcome": "WELCOME TO",
  "color": "#7a4fc0",
  "announce": true,
  "zones": [{"name": "A friend's Zone", "host": "zone.example.com"}]
}
```

**Other Zones** lists the ones in `zones` and those found on the same network, and shows which are on. The original app found its places by their Wi-Fi access points and cannot look for servers, so the servers find each other: allow UDP port 24430 in the firewall. `"announce": false` keeps yours from being found.

A Zone made with other software can join: to a UDP packet `ESHOPU-ZONE?` on port 24430 it answers three lines, `ESHOPU-ZONE!`, its address and its name, and `https://<address>/zone/info.json` returns `{"zone": 1, "name": "..."}`. Its first page is `https://<address>/zone/home/` (`top.html` and `index.html`).

## Theme Shop

The HOME Menu's Theme Shop takes its lists from your server and its downloads through the console's shop module. In **eShop-U Config**, choose your server, turn on **Theme Shop** and restart. Your address can have up to **25 characters**.

The shop's pages must be packed the way the console expects. That needs one file, `plugin3ds/tools/themes/spotpass.bin`, made once by a 3DS of yours. No key is read:

1. Copy `plugin3ds/themes/eshopu-temas.3dsx` to `sd:/3ds/`.
2. Open it on the console and press **A**.
3. Copy `sd:/eshopu/themes/spotpass.bin` to `plugin3ds/tools/themes/` and restart the server. **Keep that file private.**

Without it, the Theme Shop does not open and everything else works.

`plugin3ds/tools/make_own_themes.py` draws eShop-U's own themes. To add another one:

1. In the admin portal, open **3DS themes** and choose **Add theme**.
2. Choose the usual `.zip` of 3DS themes: `body_LZ.bin`, `info.smdh`, `preview.png` and, with music, `bgm.bcstm`.
3. Check the name and the author, write where the pictures come from and who allowed you to share it, and save. Without permission it can only be saved hidden.

The server offers it in less than a minute. **Hidden**, nobody new can get it and the consoles that have it keep it; **deleted**, they may lose it.

Without the portal: `python plugin3ds/tools/add_theme.py theme.zip --permission "who allowed it, when and where"`

Only add your own themes, or ones whose author agreed, made with pictures you may share. Never Nintendo's games or characters.

**Theme Plaza** (more themes in the Theme Shop, and its section in eShop-U Config) is optional and needs a key: ask [its administrators](https://themeplaza.art) for one of your own and save it as `keys/themeplaza.txt`. Never share it; the consoles do not see it. On a machine on the internet it goes next to the consoles' data, as `themeplaza.txt`.

## Badge Arcade

Turn on **Badge Arcade** in eShop-U Config (Americas version 1.3.1). It also sets up buying plays, which goes through the console's shop module, with or without the Theme Shop; your server charges the simulated balance. The payment window needs **Add funds**: open it once in the eShop. Restart the console afterwards. Nothing has to be set up on the server.

## Special Miis

Your server can send its own Miis to StreetPass Mii Plaza. They arrive as special Miis, with golden trousers and your message.

1. In the admin portal, open **3DS Miis** and choose **Add Mii**.
2. Make the face: each part shows pictures of your Mii with every option, and the sliders show both ends. Or choose **Open Mii file** for one made in an editor such as [Mii Creator](https://mii.nxw.pw) and saved as **FFSD**.
3. Write its name (10 letters), message (16 letters) and where it comes from, and save it.

The plugin leaves them in the Plaza when somebody opens the eShop with your server. The Plaza needs StreetPass turned on. Each console receives a Mii once, and again if you change it. Up to 8 can be sent at the same time; the others stay **Paused**.

- With `--store http://nshop-u.com`, the global store's Miis are sent too.
- Anybody can turn them off, or receive them at once, under **Special Miis** in eShop-U Config.
- The panel's pictures are drawn by Nintendo's Mii Studio website: it needs internet, and only the numbers of the face are sent. Everything else works without it.
- Use your own characters.

## Updating

Download the new zip and extract it to another folder. Then copy these from the old one, over the new files:

| What | Where |
|---|---|
| Your news, programs, themes and Miis | `shop/` and `shop_cache/` |
| The certificate | `plugin3ds/tools/my-cert/` |
| Accounts, lists, balance and reviews | `plugin3ds/tools/dev_data.json` |
| The Theme Shop's file and your own themes | `plugin3ds/tools/themes/spotpass.bin` and your folders in `plugin3ds/tools/themes/` |

Run step 3 again to get the catalog.

If you use the project's source code instead of the zip, [build the plugin and the app](../plugin3ds/README.md#build) first, so that your server can offer their updates.

## If something fails

| What you see | What to check |
|---|---|
| Nothing appears in the server's window | The address in eShop-U Config, the firewall, and that the PC and the console are on the same network |
| The eShop opens but the catalog doesn't load | The `samurai.` name must reach your PC: check the DNS records, or that nip.io works on your network (some routers block names that point to private addresses) |
| Error 007-2001 | The server took too long to answer. Try again; if it stays, start it with `--accounts ""`, unless you run an accounts server |
| Error 005-4069 when the eShop opens | The plugin is 1.6.2 or older and the console is not from Mexico: update it in eShop-U Config |
| Error 005-4270 when buying plays in Badge Arcade | Its purchases are not set up: update eShop-U Config to 1.6.4 or newer, choose **Update** next to Badge Arcade and restart |
| The store opens without programs | Step 3 has not finished: `plugin3ds/tools/catalog/catalog.json` must exist |
| A program does not show under **Updates** | Its version number did not change, or the program was added before versions were read: run `build_catalog.py --versions`, or upload your `.cia` again |
| The Theme Shop does not open | `spotpass.bin` is missing ([Theme Shop](#theme-shop)), or the address has more than 25 characters |
| An app of yours doesn't appear | Check it under **3DS apps**, and that `--store` points to the folder that portal manages |

## On the internet

The 3DS's own HTTPS speaks TLS 1.1 at most and does not know ECDSA certificates, so free web hosts and Cloudflare's free plan do not work: the server needs a machine with its own port 443 (a small VPS: 1 GB of memory is enough; Ubuntu 24.04 or newer).

1. On your PC: `python plugin3ds/deploy/make_package.py` makes `plugin3ds/deploy/eshop-u-3ds-server.tar.gz` (no keys, no consoles' data).
2. In the provider's network rules, open TCP port 443.
3. Copy the package to the machine and, as root:

```
tar xzf eshop-u-3ds-server.tar.gz
OWN=1 eshop-u-3ds/install.sh store.example.com
```

The name has 25 characters at most (18 for Nintendo Zone), and its subdomains (`samurai.<name>`, `ccif.<name>`) must point to the same machine: DuckDNS names do that by themselves.

| Setting | What it does |
|---|---|
| `OWN=1` | Your own server: no accounts, and only the news and programs in the package. Without it, the machine is set up as eShop-U's global server |
| `STORE=http://nshop-u.com` | Adds the news and programs of a published store |
| `ACCOUNTS=https://…` | An accounts server |

The installer creates a certificate and a service without administrator rights that starts with the machine, and keeps a daily copy of the consoles' data for two weeks.

The package takes the programs, news, scrolling text, themes and Miis from `shop/`. The admin portal is not installed on the machine: keep it on your PC and, after a change, make the package and install it again.

Run `install.sh` again with a newer package to update it; the consoles' data and the certificate stay. Logs: `journalctl -u eshop-u-3ds`.

To make it the global server, build the plugin and the app with that address: `ESHOPU_NINJA_HOST`, `ESHOPU_SAMURAI_URL` and `ESHOPU_CCIF_URL` (see `plugin3ds/Includes/eshopu_config.h`).
