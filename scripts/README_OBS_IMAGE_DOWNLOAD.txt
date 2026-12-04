TRUECHIP OBS - PLAYER PHOTO DOWNLOAD
===================================

The OBS export ZIP contains a photo-manifest.json with public HTTPS image URLs.
After extracting the ZIP, double-click DOWNLOAD_IMAGES.bat. It invokes
download-players.ps1, downloads images directly from the public CDN, saves them
under players\, and updates tournament.json with local photo_file paths.

No Cloudflare Worker, API key, browser CORS access, or Node.js is required.
The script supports PNG, JPEG, WEBP and GIF, retries each URL up to three times,
and writes photo-download-report.txt for failures.
