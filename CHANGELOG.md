# Release notes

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
