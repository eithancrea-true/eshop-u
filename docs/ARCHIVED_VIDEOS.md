# Archived video shelf

Archived Nintendo eShop trailers are available in the **Archived Videos** shelf at the bottom of the home page.

## Source and playback

`shop/archived-videos.json` contains movie titles, genre labels, Nintendo CDN artwork URLs, and MP4 stream identifiers. Its `captures` map gives each MP4's Wayback timestamp and size. The video bytes are not stored in this repository. The static shop streams requested byte ranges through the `eshop-u-archive-stream` Cloudflare Worker, allowing playback and seeking without downloading the full movie first. The local Python server can also stream ranges at `/ninja/wayback/<sha256>.mp4`.

Video catalog cover JPEGs are packaged under `shop/archive-thumbs/` and served from the same site origin so the Wii U browser does not need to contact Nintendo's legacy image CDN or Wayback directly.

The browser preview is available at `/preview.html`. It embeds the same 1280×720 shop page and scales it to fit a desktop or mobile screen. Static video streaming requires an internet connection.

## Playback troubleshooting

If a video fails with error `11-2052`, change **Quality** and select **Play / retry**. Try **Low** first, or **High** if Low was already selected. This may not resolve every playback failure.

## Refreshing the metadata

Run the importer with a source ZIP containing archived video metadata:

```powershell
python tools/import_archived_videos.py C:\path\to\source.zip
```

The importer keeps only MP4 files with a successful Wayback capture, and writes a compact client catalog plus a server-side capture index. It does not extract video media.
