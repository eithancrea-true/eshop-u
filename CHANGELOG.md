# Release notes

## 1.7.3

### Nintendo 3DS (beta)

- Fixed: **theme download codes** stopped with error 009-4900 in the Theme Shop.
- **Check the setup** finds two mods that clash with eShop-U: **wumiibo**, which can make the console crash when you open Add Funds, and **BadgeCade's** files, which take the place of eShop-U's Badge Arcade. **Fix it** turns them off by renaming them (`.off`); nothing is deleted.
- Screenshots in 27 more programs of the store, and the squashed ones of a few others repaired.

## 1.7.2

### Nintendo 3DS (beta)

- eShop-U Config repairs **Nimbus** by itself. If its patches are missing from the SD card, which can happen even on Pretendo and stops the Theme Shop, choose **Check the setup** and then **Fix it**: the app downloads Nimbus, installs it and opens it. When Nimbus says that it has been updated, press START to restart.
- **Check the setup** now tells apart missing Nimbus patches from a console set to Nintendo.

## 1.7.1

### Wii U

- The store now lives at **nshop-u.com**, with the reviews and the archived videos on the same server. Consoles that had the old address (`eshop-u.surge.sh`) in their settings change by themselves; a server of your own is left as it is.
- Fixed: after changing user in the Wii U Menu, the store could show the previous user's name and Mii.

### Nintendo 3DS (beta)

- The plugin and eShop-U Config look for a new server address at **nshop-u.com**.

### Website

- The home page covers both consoles, and the 3DS web store also lists the programs published by eShop-U.

## 1.7.0

### Wii U

- Same as 1.6.9, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- New: **Check the setup** in eShop-U Config. It looks at Luma3DS, its settings, the Plugin Loader, the plugin, the chosen store, Nimbus and the server, says what is missing and how to put it right. It turns on the **Plugin Loader** and installs the plugin by itself. It also opens after **Install everything** if something is left.
- Fixed: **Install everything** did not install the plugin again when one region's eShop had it and another did not, as can happen on region-changed consoles.
- Fixed: a theme from **Theme Plaza** could stop with "The console did not take the theme" (D8A08004) when its pack was already on the console.

If you host your own 3DS server with a Theme Plaza key, download its package again to get this last fix.

## 1.6.9

### Wii U

- Same as 1.6.8, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- Fixed: **Juxt** (Miiverse) did not open with **Add funds** on, with **error 015-5016** or 003-4199. After updating, open **Add funds** once in the eShop: its patch is made again and put in place by itself.
- **Error 009-2720** in Add funds, when Nimbus's patches are not active: Add funds now accepts eShop-U's certificate by itself. Tell us if you still see it.
- New 3DS: the plugin stops its background work while the HOME Menu is open. This may help with the HOME Menu closing when you press HOME in the eShop. Not confirmed yet.
- Fixed on the server: the credits of eShop-U's own programs no longer name Universal-DB.

## 1.6.8

### Wii U

- Same as 1.6.7, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- New: **Store** in eShop-U Config chooses which store the eShop opens, eShop-U's or Nintendo's, without uninstalling anything.
- New: themes installed from eShop-U Config's **Theme Plaza** go to the HOME Menu's own list, like the Theme Shop's, and need no restart.
- The [guide](docs/3DS.md#uninstall) explains how to uninstall eShop-U, and more errors.

If you host your own 3DS server with a Theme Plaza key, download its package again: installing themes from the app needs it.

## 1.6.7

### Wii U

- Same as 1.6.6, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- Fixed: **error 007-2720** when Nimbus's patches were not active. The eShop now accepts eShop-U's certificate by itself. The Theme Shop and Add funds still need Nimbus.
- Fixed: consoles without a Nintendo or Pretendo Network ID were asked for one when installing. It is no longer needed.
- Fixed on the server: **error 010-0000**, "not implemented yet", mostly on consoles from Japan and Australia and on those whose region was changed.
- Fixed on the server: some of Theme Plaza's icons were missing in eShop-U Config.
- The [guide](docs/3DS.md) explains more errors.

If you host your own 3DS server, download its package again.

## 1.6.6

### Wii U

- Same as 1.6.5, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- Fixed: the icons and previews of eShop-U Config's **Theme Plaza** section did not load on real consoles. They now come through the server, several at once.
- Fixed: Up and Down did not move through Theme Plaza's list.
- Every row of a list makes the same sound.

If you host your own 3DS server with a Theme Plaza key, download its package again: the pictures need it.

## 1.6.5

### Wii U

- Same as 1.6.4, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- The **Theme Shop** now has more than a thousand themes from [Theme Plaza](https://themeplaza.art), with its permission.
- New **Theme Plaza** section in eShop-U Config: search all of its themes, see both screens, use one on the HOME Menu or save it to the SD card. Each theme shows its icon, and the chosen one its top screen.
- eShop-U Config looks better: the main menu is a large list that scrolls, also with the stylus, and the menus have sounds.
- The website has a [Theme Shop](http://eshop-u.surge.sh/themes/) page to search Theme Plaza's themes and download them.
- Fixed on the server: **error 007-2001** when downloading on United States consoles.

### Your own server

- Theme Plaza's themes need a key of your own from its administrators, in `keys/themeplaza.txt`. Without it, that section does not appear.

- New **3DS themes** section in the admin portal: upload a HOME Menu theme (`.zip`), see both screens, write who allowed it, and show, hide or delete it. Your 3DS server offers it in the Theme Shop by itself.

## 1.6.4

### Wii U

- Same as 1.6.3, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- Fixed: HOME Menu themes could disappear, and had to be downloaded again, after changing servers. eShop-U Config now tells the server which ones are on the SD card.
- Fixed: Badge Arcade stopped with **error 005-4270** when buying plays with the Theme Shop turned off. Turning on Badge Arcade now also sets up its purchases, without touching the HOME Menu. If you already had it, choose **Update** next to Badge Arcade in eShop-U Config and restart.
- The 3DS server keeps a daily copy of its data and uses it if the file is damaged.

## 1.6.3

### Wii U

- Same as 1.6.2, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- Fixed: the eShop stopped with **error 005-4069** on every console whose country was not Mexico. The plugin told the eShop that the account was from there; now it uses the console's own country.
- Fixed on the server, on the same day: New 3DS and New 2DS models outside Mexico still stopped on the eShop's logo. If you host your own 3DS server, download its package again.
- eShop-U Config installs updates only with eShop-U's signature, so a server cannot send another program in their place.
- The admin portal counts the 3DS consoles, with their name, country and plugin version. See [Privacy](docs/3DS.md#privacy).
- Fixed: 1.6.2's plugin said that it was 1.6.1, and could announce an update that was already installed.

### Privacy and security

- Reviews no longer carry the account number (PID) of who wrote them.
- The reviews server keeps IP addresses only as a keyed hash, and the 3DS server keeps the consoles' numbers the same way. Its logs cut the addresses and last two weeks.
- The 3DS server's installer gives its service fewer permissions.
- Your own server's address no longer lists the files of its folders.

## 1.6.2

### Wii U

- Same as 1.6.1, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- Fixed: the Theme Shop did not open on consoles from Europe, Australia and Japan ("could not obtain the data"). The server sent every console the Americas' pages and theme packs; now each region gets its own.
- Fixed: the **Add funds** patch went to the Americas' folder on every console. Now it goes to the one of the console's region.
- eShop-U Config says to turn on Plugin Loader when the normal eShop opens instead of eShop-U's.
- Not tried on a real console from Europe or Japan yet: reports are welcome.

## 1.6.1

### Wii U

- Same as 1.6.0, with the new number so that both consoles match.

### Nintendo 3DS (beta)

- Fixed: the console could stop with an error when the eShop opened a system applet, such as **Add funds**. The part of **Download later** that answers when the lid closes no longer needs the plugin in memory.
- Fixed: the console froze on the last image when pressing HOME inside the eShop. The plugin kept the screen backlight service open, and the HOME Menu needs it.

## 1.6.0

The Wii U plugin, the 3DS plugin and eShop-U Config now share the same version number.

### Wii U

- The wish list is kept on the eShop-U server under the console's account, so it is not lost when the store's saved data is cleared. Titles already on the console's wish list are sent to the server the first time.
- Admin portal: a Wii U or 3DS program can follow a GitHub project. The server downloads each new release, checks it and replaces the file at the same address.

### Nintendo 3DS (beta, first release)

See [the 3DS guide](docs/3DS.md). Earlier betas had higher numbers (plugin 1.8.1, eShop-U Config 1.10.1): 1.6.0 is newer than them and installs as an update.

- The 3DS's own Nintendo eShop, Theme Shop, Badge Arcade and Nintendo Zone work again with an eShop-U server.
- **Updates** finds newer versions of the installed programs and installs them.
- **Download later** downloads with the lid closed and the eShop open, or the next time the eShop opens.
- **Add funds** opens again after the server changes its address: the applet's patch is made again by itself.
- Programs without an icon or a banner have neutral ones.
- The admin portal counts the downloads of 3DS programs.
- Special Miis: in the admin portal, every part of the face is chosen from pictures of the Mii with that option.

## 1.5.9

- Turned off the experimental background homebrew downloads that 1.5.7 and 1.5.8 started in the Wii U Menu: no download thread and no queue routes. The code stays in the project for testing (`ESHOPU_BG_DOWNLOADS` in `src/config.h`).
- In the Wii U store, Nintendo 3DS titles mix in with the Wii U ones (by popularity they alternate) and appear in Recently Updated; Settings > Appearance can hide them, and search can filter for them.

## 1.5.8

- Fixed: the console didn't show the Nintendo 3DS titles' icons, banners and screenshots (the plugin's picture route in 1.5.7 never matched).

## 1.5.7

- Nintendo 3DS software in the Wii U store: Universal-DB's 3DS homebrew (the same catalogue as the eShop-U 3DS store) appears in the matching categories and in a new Nintendo 3DS category, in search, charts and the wish list. On the Wii U it can only be acquired and reviewed; it is downloaded on the 3DS. On a PC it can also be downloaded.
- 3DS titles look apart: big rounded-square icons kept at the 3DS icon's own resolution, and the platform in red.
- The plugin passes the 3DS titles' icons, banners and screenshots through the eShop-U server, which only lets through pictures Universal-DB lists, so the console shows them.
- Background homebrew downloads (prototype): queued homebrew files keep downloading to the SD while the Wii U Menu is open, checked by SHA-256 and size. Homebrew only (.wps, .wuhb, .rpx); see docs/BACKGROUND_DOWNLOADS.md.
- 3DS store page: each screen has its own address (browser Back and Forward work), the file downloads during the download animation so Save File saves it at once, the animation grows with the file size, 3DS-style dialogs and a News button.
- Global news can target the Wii U, the 3DS or both.

## 1.5.6

- The plugin downloads the eShop's own loading icon (checked by SHA-256), so the console shows it while changing screens.
- Changing screens on the console fades to a blank loading screen from the button press, then fades in the new screen (about 1 s). Opening or leaving app pages, Charts, News, categories and Enter Download Code is instant, as is every screen on the PC store.
- News items open on their own page with date, title and paragraphs, instead of a popup.
- Your Reviews also lists reviews you sent earlier or from another console with the same user.
- Manual and Help: buttons match the rest of the store in dark mode, black shadows, grey divider, the store background, and Manual / About centred on the screen.
- Charts bar starts at the top of the screen like the other list headers.

## 1.5.5

- Rebuilt more store screens to match the original eShop: My Menu (Help tab, Watch List, Submit Reviews, History), the settings list with Language and Notifications pages, Add Funds with the card tiles, amount grid and confirmation, search with filters that expand in place, and Titles You've Downloaded with its two-part tab and Loading box.
- Added Help with a full-screen electronic manual: 13 chapters in 5 sections, adapted from the eShop's own manual (English and Spanish; other languages show English), and a full-screen About eShop-U page.
- The plugin downloads the original icons of these pages (help, about, reviews, checkboxes, radio buttons, manual buttons) from the archive, checked by SHA-256, and makes themed and dark-mode copies on the console. The PC store loads the same icons from the archive and makes its dark copies in the browser.
- Radio buttons use the eShop's own lamp icons; the Search page button uses the original highlighted Search icon; each Settings & Other button has its own icon in the theme colour.
- Card number, security code and port fields open the Wii U number pad; the code field opens the code keyboard.
- Dark mode: no white outlines or halos on icons, darker checkboxes and radio buttons, card logos without a white box, and dark shadows on the manual buttons.
- Text fields have a grey border instead of blue; theme colour on radio buttons, checkboxes, search sections and the funds notice.
- Removed the Downloaded Content button from Your Downloads.
- Admin portal: catalog and featured ordering, private news drafts, more overview stats and dark mode.

## 1.5.0

- Added **Send to Wii U**: on the PC store, press "Send to Wii U" on any app, and a console on the same network with eShop-U open offers to open that app. Both sides show an animated PC-to-GamePad notification.
- Added a project site at `eshop-u.surge.sh` with an overview, install steps, FAQ, Discord and GitHub links, light and dark mode, and English and Spanish. The PC store moved to `/store`, and every store page now has its own address (for example `/store/title/<app>`). Old links still open.
- The PC store now follows the browser's language (the first one the store has, otherwise English) until a language is picked by hand.
- Dark-mode icons on the PC store and on the console no longer show leftover white pixels.
- The store reloads its language file if it fails to load, instead of showing text keys.
- Hid the background-music option while it is being reworked.
- Removed the experimental GamePad-camera QR scanner.

## 1.4.5

- Added the Archived Videos shelf with search, Nintendo and Switch collections, genre pages, cover art, and high/low quality playback.
- Routed Wii U video byte-range requests through the local plugin so playback and seeking use the store's same-origin connection. Added retry guidance for error 11-2052: change quality, try Low first, and retry.
- Added the archived video catalog importer, same-origin cover thumbnails, local Python streaming support, and setup/playback notes in `docs/ARCHIVED_VIDEOS.md`.
- Added a ready-to-run `eshop-u-server-v1.4.5.zip` release bundle with the PC server, storefront, admin portal, and documentation.
- Improved the PC portal's archived video paths, Nintendo interface sprites, review artwork, and top bar/category styling.
- Fixed an undefined QR banner reference that prevented all program detail pages from rendering.
- Disabled experimental QR scanning and PC-to-Wii U handoff.

## 1.4.4

- Moved currency-rate updates to the global publishing server; the Wii U reads rates from global store data without contacting a rate API.
- Removed the plugin's exchange-rate network endpoint and client requests.
- Abbreviated large converted amounts so currency values fit the Wii U balance and app layouts.

## 1.4.3

- Fixed currency selection on Wii U by fetching and caching daily exchange rates through the plugin; saved currency choices now apply to balances and program prices after reopening the store.
- Matched the currency picker to the category drop-down style and dark theme.
- Joined the Charts title, chart type, and category filter in a Wii U-style header that scrolls away with the page.
- Raised the simulated balance ceiling to $100,000 USD and return to Balance after deleting a saved card.
- Improved Back navigation across the store's pages.

## 1.4.2

- Added a plugin updater that checks the latest stable GitHub release, verifies the downloaded file, stages it safely, and asks for a console restart to load it.
- Added automatic console-language selection and eight storefront languages.
- Added dark mode and orange, blue, green, Pretendo purple, and Protarium red accent themes, with matching artwork and navigation icons.
- Fixed app ratings and review counts, wish-list artwork in dark mode, and icon sizing for square and wide artwork.
- Improved the storefront's category and featured-program layouts, paging controls, review graphics, and dark-mode readability.
- Added cancellation for downloads before installation begins.
- Fixed music selections not persisting after reopening the store and improved SD access during startup.
- Expanded the local admin portal's app editor with version, license, website, icon shape, and artwork guidance; translated the portal to English.
- Added support for global maintenance notices, return-time display, notice text color, and a moving eShop-U logo.

The plugin binary for this release is `eshop-u.wps`. Install it in `sd:/wiiu/environments/aroma/plugins/` and restart the console.
