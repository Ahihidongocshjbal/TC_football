# OBS Export — Local Player Photo Downloader Update

## What changed

The OBS export no longer downloads player image bytes from inside the browser. It now exports a `photo-manifest.json` containing public HTTPS CDN URLs and includes a Windows PowerShell downloader in the ZIP. This avoids browser CORS restrictions and does not depend on the Cloudflare Worker `/public-player/` route.

## Files changed

- `js/broadcast-export.js` — builds `tournament.json`, `photo-manifest.json`, and embeds the downloader files in the exported ZIP.
- `js/season-view.js` — updates the ongoing-season export progress and success/failure messages.
- `team-draft.html` — updates the Team Draft export copy and result messages.
- `js/backend.js` — updates the `photo_path` hydration comment to describe the local downloader.
- `BROADCAST_EXPORT.md` — documents the new export/download flow.
- `scripts/DOWNLOAD_IMAGES.bat` — developer copy of the one-click launcher.
- `scripts/download-players.ps1` — developer copy of the downloader.
- `scripts/README_OBS_IMAGE_DOWNLOAD.txt` — downloader instructions.

## Deploy

Deploy the changed website files as usual. No Worker deployment, Supabase SQL migration, database change, or API key is required for this image-download flow.

## User flow

1. Export OBS data from Team Draft or the configured public season page.
2. Extract the downloaded ZIP to a normal Windows folder.
3. Double-click `DOWNLOAD_IMAGES.bat`.
4. The script downloads the public CDN images into `players/` and updates `tournament.json` with `photo_file` paths.
5. Import/use the completed JSON and `players/` directory with the Truechip Broadcast application.

The script retries each image up to three times, validates PNG/JPEG/WEBP/GIF signatures, and writes `photo-download-report.txt` for any failed or missing URLs.
