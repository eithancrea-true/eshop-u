# Running your own eShop-U server

An own server is optional: the plugin already uses `eshop-u.surge.sh` by default. To host your own apps, users and reviews, you need a PC with Python 3.

For the Nintendo 3DS eShop, see [OWN_SERVER_3DS.md](OWN_SERVER_3DS.md).

The GitHub release includes `eshop-u-server-v1.6.5.zip` with the runnable server, storefront files, admin portal, and guides. Extract the ZIP and run the command below from its folder.

With your own server, global apps and news from the default store are also added to your store; your `/admin` manages only your own server.

Reviews of your own programs stay on your server. Homebrew App Store apps and the default store's global apps always use the global reviews, shared by every console, even in your store.

## 1. Start the server

On the PC (with Python 3), from the project folder:

```
python server/shop_server.py          # port 80
python server/shop_server.py 8080     # another port
```

What it serves:

| Path | What it is |
|---|---|
| `shop/ninja/` | The store page (no need to change it) |
| `shop/catalog.json` | Your catalog: programs, prices, news |
| `shop/files/` | The files that are downloaded (`.wuhb`, `.rpx`, `.wps`) |
| `shop_cache/reviews.json` | Reviews written by your store's users (created automatically) |

For consoles outside your home to connect, open the port on your router or use a domain. The connection is plain HTTP.

## 2. Admin portal

With the server running, open **`http://localhost/admin`** on the server PC.

- **First time:** create the admin password (8 characters or more). It can only be created from that PC.
- **After that:** you can sign in from any device on your network, at `http://<PC IP>/admin`.

What the portal does:

| Section | What it does |
|---|---|
| Overview | Users, activity, recorded visits, downloads, popular files, reviews, and the latest downloads |
| Users | Every console that opens the store (account, Mii, IP, visits). **Block**: the store shows them a notice and they cannot download or write reviews. You can also block the whole console (its IP) |
| Programs | Add, edit, remove, or reorder programs in the catalog: upload the `.wuhb`, `.rpx` or `.wps`, icon, banner and screenshots. Set price, version, release date, genre, license, website, category, featured status and icon shape. Curated sections retain their own order |
| 3DS apps | Add your own Nintendo 3DS programs (`.cia`) for the 3DS eShop |
| 3DS themes | Add HOME Menu themes (`.zip`) to the 3DS Theme Shop. It needs Pillow: `python -m pip install pillow` |
| 3DS Miis | Send special Miis with your message to StreetPass Mii Plaza |
| News | Publish, edit and delete news for the Wii U, the 3DS or both, or save private drafts with an optional planned time |
| Reviews | Read and delete reviews |
| Store | Store name, a notice shown when the store opens (for example, maintenance), the scrolling text of the 3DS eShop, and the password |

Changes are saved to `shop/catalog.json`, and consoles see them the next time they open the store. User data, statistics and the password (only its hash) are kept in `shop_cache/`, which is never published.

Drafts are kept in the server's private cache, not the catalog. A planned time is a reminder, not an automatic publication: use **Publish now** on the draft. In the global panel, publish the static site afterward as well; that panel also allows ordering featured apps separately. Both panels provide a dark-mode button and remember the choice in the browser. The portal's interface is in English.

For program artwork, the recommended sizes are **512×512** for a square icon or **512×300** for a wide icon (1024×1024 or 1024×600 for best quality), **1280×330** for a banner, and **1280×720** for screenshots.

Catalog prices are in USD. Each console can choose a display currency under **Settings → Currency**; exchange rates are refreshed daily when online. The simulated balance is limited to **$100,000 USD**.

## Keeping programs up to date from GitHub

Works for Wii U and 3DS programs. When you add or edit an app in the admin portal:

1. In **Keep it up to date from GitHub**, paste the project's address (for example `https://github.com/owner/program`) and press **Search**. Empty fields of the form are filled in with the project's data.
2. Choose which file of the release to follow. It can be the program itself (`.wuhb`, `.rpx`, `.wps` or `.cia`) or a `.zip` that has it inside.
3. Save. The server downloads the file and adds it to the store.

From then on, the server looks for a new release every hour while it is running. It downloads the new file, checks its size and SHA-256, and puts it in place of the old one with the new version number. The address does not change, so every download gets the new file. **Check GitHub now**, in the app list, does it at once.

- Only stable releases are used unless you tick **Include pre-releases**.
- If a release lacks the file, the download fails or a `.cia` has another title ID, the old file stays and the app shows **GitHub · error**. Open the app to read the reason.
- To stop, delete the address and save. The last file stays in the store.
- GitHub allows 60 questions an hour without an account. With many apps, set the `GITHUB_TOKEN` environment variable to a token without permissions.
- Only follow projects you trust: whatever they publish reaches your users without you seeing it first.

## Plugin updates

The console can check for the latest stable release of eShop-U from GitHub through the store server. When an update is available, download it from the store's settings; the plugin stages the file and applies it after the eShop applet closes. Restart the console to load the new plugin. The server needs outbound internet access to GitHub for this feature.

## 3. Adding programs to the catalog by hand

You can also edit `shop/catalog.json` directly. Each program is an entry in `"items"`:

```json
{
  "id": "my-game",
  "name": "My Game",
  "publisher": "Me",
  "price": "$2.99",
  "description": "A homebrew game I made.",
  "icon": "/img/my-game/icon.png",
  "banner": "/img/my-game/banner.png",
  "download": {
    "url": "/files/my-game.wuhb",
    "file": "my-game.wuhb",
    "dest": "apps",
    "size": 1048576,
    "sha256": "…"
  }
}
```

- **`id`**: unique; letters, numbers and hyphens only.
- **`price`**: text such as `"$2.99"`; `"price_cents": 299` also works. Without a price the program is free. Purchases use the store's simulated balance: no real money is charged.
- **`download.dest`**:
  - `"apps"` installs a `.wuhb` or `.rpx` to `sd:/wiiu/apps`.
  - `"plugins"` installs a `.wps` to the Aroma plugins folder.
- **`download.url`**: must be on your own server and start with `/`. The plugin refuses files from other sites.
- **`download.sha256`** (optional): the console checks the downloaded file against it.

From the command line instead of the portal:

```
python tools/add_app.py C:\path\myapp.wuhb --id myapp --name "My App" --dest apps --icon icon.png --banner banner.png --screens shot1.png shot2.png --desc "What it does"
```

It copies the file to `shop/files/` and the images to `shop/img/<id>/`, and computes the SHA-256 the plugin checks after downloading.
Only publish homebrew you made, or whose license allows redistribution (include its credits).

## 4. Connect the Wii U

In the store, go to **Settings → Store server**:

1. Type the address (IP or domain) and the port.
2. Press **Connect**.

The plugin checks that the server answers with a `catalog.json` before switching, then saves it to `sd:/wiiu/eshop-u.ini` (`server=` and `port=`). Servers you used stay in the list, so you can switch back with one tap.

If a server stops working and the store does not open, change `server=` in `sd:/wiiu/eshop-u.ini` from the PC, or in the plugin menu (L + Down + SELECT).

## Versions and updates

Put `"ver": "1.2"` inside `download`. When you upload a new version and change `ver`, users with the old one see "N updates available" on the store's home page.

## Categories

Add `"category": "games"` to each program. For nicer or translated names, add to the catalog:

```json
"categories": [
  { "id": "games", "name": "Games", "i18n": { "es": { "name": "Juegos" } } },
  { "id": "tools", "name": "Tools" }
]
```

They appear on the home page, under "Categories in this store".

## Homebrew channels (WUP)

A homebrew channel packaged as a WUP is installed to the console memory or a USB drive. Declare it in the catalog like this:

```json
"download": {
  "dest": "wup",
  "dir": "mychannel",
  "base": "/files/mychannel/",
  "title_id": "0005000013374842",
  "files": ["title.tmd", "title.tik", "title.cert", "00000000.app", "00000000.h3", "00000001.app"],
  "ver": "1.0"
}
```

- The files go in `shop/files/mychannel/`. The console downloads them to `sd:/install/mychannel/` and then installs them.
- The store asks where to install: console memory or USB drive.
- Mocha must be running in Aroma.
- **Homebrew only:** the plugin reads the ID from `title.tmd` and refuses commercial game IDs (`00050000-1xxxxx00`). Use your own ID, for example one that does not end in `00`.

## Security

- The plugin only downloads files from the server set in `server=`, only into `wiiu/apps` or the Aroma plugins folder, only `.wuhb` / `.rpx` / `.wps` (and homebrew WUP packages), and checks the SHA-256.
- The plugin's local server listens on `127.0.0.1` only, so other devices on the network cannot reach it.
- The connection to your server is plain HTTP: the Wii U eShop cannot open modern HTTPS.
