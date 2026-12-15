# Background homebrew downloads

Downloading homebrew in the background: you queue files in the eShop page and they keep
downloading to the SD card after you leave the eShop, while the Wii U Menu is open.

## Why not the console's own Download Manager

The console already has a background download engine, but it cannot be reused for homebrew
without crossing into piracy, so this feature does **not** use it. The short version
(full notes in the research hand-off):

- The system pipeline is **eShop / `nn_ec` (entitlement + ticket) → NIM (`nn_nim.rpl`, the
  "Network Install Manager" — the actual background downloader; it pulls a title from Nintendo's
  NUS into the `/import` staging area) → MCP (the IOSU Master Control Process, `/dev/mcp`, which
  installs from `/import`)**.
- The signature boundary is in **MCP**: `VerifySignedContainer` (0xD1) and
  `MCP_RightCheckLaunchable` (0x100) check the container and the ticket, and `MCP_InstallTicket`
  (0x86) is **debug-only** on retail consoles.
- NIM only speaks **title-ID + ticket + NUS**, and hands off to MCP to install. To make it fetch
  homebrew you would need a fake title-ID + ticket and a server speaking NUS, then defeat MCP's
  signature/ticket check to install it. That same bypass is what installs pirated commercial
  titles, so it is out of scope here. Stopping at `/import` only leaves encrypted NUS content,
  which is useless as homebrew.

So the reason no homebrew has driven NIM is structural, not a missing switch: the only payoff
(installing) is signature-gated. What *is* valuable and clean is the **background-download idea**
— reimplemented in a plugin that writes plain files to the SD. No NIM, no MCP, no tickets, no
signatures.

> **Off in release builds since 1.5.9.** It was never tested on a console, so `ESHOPU_BG_DOWNLOADS` in
> `src/config.h` is `0`: the Wii U Menu starts no download thread and `/queue`, `/queuestatus` and
> `/queueclear` answer 404. Set it to `1` and rebuild to test it.

## What this prototype does

A background download queue, built the same way as `news_watch.cpp`:

- **`src/dlqueue.{h,cpp}`** — the queue and its worker thread.
- The queue lives in the plugin's static memory (shared between the eShop process and the Wii U
  Menu process, so it survives leaving the eShop) and is mirrored to `sd:/wiiu/eshop-u/queue.txt`
  (so it survives a reboot).
- The eShop page only **enqueues**. The **worker runs while the Wii U Menu has the screen**: when
  you exit the eShop it resumes and downloads each queued file to the SD, checking SHA-256 and
  the byte count, writing to a `.part` file and renaming on success. It blinks the GamePad HOME
  LED and posts a NotificationModule toast when a job finishes.
- Only two destinations, homebrew only: `plugins` (`.wps` → `wiiu/environments/aroma/plugins`)
  and `apps` (`.wuhb`/`.rpx` → `wiiu/apps`). The NUS/`wup`/`plugin-update` paths of `/dl` are
  deliberately not reachable from the queue.

### Lifecycle wiring (`src/main.cpp`, Wii U Menu only)

| Hook | Call |
|------|------|
| `ON_APPLICATION_START` (Wii U Menu) | `dlqueue_start()` |
| `ON_RELEASE_FOREGROUND` | `dlqueue_pause(true)` |
| `ON_ACQUIRED_FOREGROUND` | `dlqueue_pause(false)` |
| `ON_APPLICATION_REQUESTS_EXIT` / `ON_APPLICATION_ENDS` | `dlqueue_stop()` |

### Web endpoints (`src/local_server.cpp`)

Served at the in-eShop local server (under `/__plugin__/` in proxy mode):

- `GET /queue?url=<http url>&dest=plugins|apps&file=<name>&sha=<hex sha256>&size=<bytes>`
  → `{"ok":1}` / `{"ok":0,"err":"..."}`. Enqueues a job.
- `GET /queuestatus`
  → `{"running":1,"items":[{"file","dest","state","got","total","err"}, ...]}`.
  `state`: 0 queued, 1 active, 2 done, 3 failed.
- `GET /queueclear` → drops finished jobs from the list.

The page should send `url` as plain `http://` and `sha` as lowercase hex.

## Testing

No hardware test has been done. Build and try on a console:

```
wsl -d Ubuntu -- bash scripts/build-wsl.sh
```

Then, from the eShop page, call `/__plugin__/queue?...` for a small `.wps`, exit to the Wii U
Menu, and watch for the HOME LED blink / toast and the file appearing under
`wiiu/environments/aroma/plugins`.

## Known limitations / TODO

- **No mid-stream resume.** A job interrupted part-way (reboot, power loss) restarts from the
  start next time. `sd_open_write` truncates; adding an append/seek write and a `Range:` request
  would make it resumable. The queue itself persists, so no job is lost.
- **Plain HTTP only** (streaming), matching `/dl`. HTTPS would need streaming TLS (the existing
  `https_get` buffers the whole body, which is too much RAM for large apps).
- Notification text is plain English; it should move into the `i18n` tables.
- Cross-process safety relies on the foreground/background model (eShop foreground ⇒ menu worker
  paused) rather than a real cross-process lock.
