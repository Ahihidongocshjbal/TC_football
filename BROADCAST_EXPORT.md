# Truechip Football — OBS Data Export

This adds exactly two one-click export buttons. It does not change Team Draft randomization,
team/group assignment, fixture generation, season data, or live match scoring.

## Export contents

Each button downloads the same ZIP format:

```text
truechip-obs-<season>.zip
├── tournament.json
└── players/
    ├── <player-id>.jpg
    └── ...
```

`tournament.json` contains only two top-level collections: `teams` and `matches`. Each team
contains its ID, name, group and members (player ID, name and local `photo_file` path). Each match
contains its order, round/stage/group, date, team references and unresolved knockout qualifiers.
Player portraits are bundled locally. No season metadata, team logos, standings, awards, goals,
livestream links, venue details or account data are exported.

## The two export buttons

1. **Team Draft:** appears below the generated team/member list after teams, groups and fixtures
   are complete.
2. **Public season viewer:** appears directly below the full team/member list on a configured
   ongoing/upcoming season that has completed setup and is waiting for its start date. It is not
   placed in Admin's live match score-update section.

Both buttons create the same ZIP format.

## Player photo download

The export attempts to fetch the public CDN image. If browser CORS prevents that, it uses the
Cloudflare Worker `GET /public-player/<players-path>` fallback. This read-only route is restricted
to `players/` objects, which are already displayed publicly on the season roster. Team Draft
can also use the existing authenticated `GET /download/<players-path>` endpoint when an Admin
session is available. Any photo that still fails is reported; the ZIP can still be generated.

## Deployment

Deploy the updated website files, including `index.html`, `js/season-view.js`,
`css/season-view.css`, `js/broadcast-export.js`, `team-draft.html`, and the unchanged Team Draft
export integration. Deploy `worker/src/index.js` to Cloudflare so the public CORS fallback is
available. No Supabase SQL migration is required and exporting does not modify database rows.

The public season page loads JSZip 3.10.1 from jsDelivr. The downloaded ZIP contains the player
portraits, so the future OBS broadcast tool will not need CDN access at runtime.
