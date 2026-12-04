# Truechip Football — OBS Data Export

This adds exactly two one-click export buttons. It does not change Team Draft randomization,
team/group assignment, fixture generation, season data, or live match scoring.

## Export contents

Each button downloads the same ZIP format:

```text
truechip-obs-<season>.zip
├── tournament.json
├── photo-manifest.json
├── DOWNLOAD_IMAGES.bat
├── download-players.ps1
├── README_IMAGES.txt
└── players/                 (created by the downloader)
    ├── <player-id>.jpg
    └── ...
```

`tournament.json` contains only two top-level collections: `teams` and `matches`. Each team
contains its ID, name, group and members (player ID, name and `photo_file`). `photo_file` is
filled after the local downloader finishes. `photo-manifest.json` contains only public HTTPS
CDN URLs needed to fetch player portraits. No season metadata, team logos, standings, awards,
goals, livestream links, venue details or account data are exported.

## The two export buttons

1. **Team Draft:** appears below the generated team/member list after teams, groups and fixtures
   are complete.
2. **Public season viewer:** appears directly below the full team/member list on a configured
   ongoing/upcoming season that has completed setup and is waiting for its start date. It is not
   placed in Admin's live match score-update section.

Both buttons create the same ZIP format.

## Player photo download — no Worker required

The website does not fetch image bytes in the browser anymore. This avoids browser CORS restrictions
and the previous Worker `/public-player/` HTTP 404 issue. Instead, the ZIP contains a manifest and
a Windows PowerShell downloader. After extracting the ZIP, double-click `DOWNLOAD_IMAGES.bat`.
The script downloads the public HTTPS image URLs directly from the CDN, validates PNG/JPEG/WEBP/GIF
file signatures, retries failed downloads up to three times, creates `players/`, and updates
`tournament.json` with local `photo_file` paths. It also writes `photo-download-report.txt`.

No Cloudflare credentials, Worker deployment, API key, Node.js, or browser CORS permission is needed
for the local image download. A normal internet connection and Windows PowerShell 5.1+ are enough.

## Deployment

Deploy the updated website files: `index.html`, `js/season-view.js`, `css/season-view.css`,
`js/broadcast-export.js`, `team-draft.html`, and the existing related files as usual. The export
no longer depends on a Cloudflare Worker route for image downloads. No Supabase SQL migration is
required and exporting does not modify database rows.

The public season page loads JSZip 3.10.1 from jsDelivr. The exported ZIP carries the local downloader
so the future OBS broadcast tool does not need CDN access at runtime.
