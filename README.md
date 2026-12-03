# Truechip Football — Markdown Rules Editor

## What changes
- Admin rules editor is now a raw Markdown editor (`rule.md`) with live preview.
- Admin can download the current content as `rule.md`.
- Saving writes `content_markdown` and a rendered `content_html` compatibility copy to Supabase.
- Public Rules page renders the saved Markdown.
- Existing WYSIWYG HTML content is converted to Markdown when first loaded, where possible.
- Fixes the missing SQL table grants that caused `permission denied for table site_content`.

## Important: run the database migration first
In Supabase Dashboard → SQL Editor → New query:
1. Open `supabase/rules_markdown_migration.sql` from this ZIP.
2. Copy all contents into SQL Editor.
3. Click Run.
4. Expected: Success.

This migration adds `content_markdown`, grants the required table privileges, and keeps RLS restrictions:
- Public can only read the `rules` row.
- Only authenticated users listed in `admin_users` can insert/update site content.

## Replace these files in your GitHub repository
- `index.html` → `index.html`
- `js/backend.js` → `js/backend.js`
- `admin/index.html` → `admin/index.html`
- `admin/admin.js` → `admin/admin.js`
- `admin/admin.css` → `admin/admin.css`
- `rule.md` → `rule.md`
- `supabase/setup.sql` → `supabase/setup.sql` (for future fresh setup only)

Do NOT rerun the full `setup.sql` on an existing project; run only `rules_markdown_migration.sql`.

## How to use
1. Log in at `/admin/`.
2. Open Rules.
3. Edit Markdown in the left pane.
4. See the rendered preview in the right pane.
5. Click `Lưu thay đổi`.
6. Return to the public website → `Luật thi đấu` to see the updated rules.
7. Use `Tải file .md` to download the current Markdown source.

The `.md` file remains plain text. The database is the live published source after saving.


## Player Profiles + Admin Team Draft relocation

This update adds:
- A public `Player Profiles` page (`Hồ sơ cầu thủ` in Vietnamese) that lists every player in the shared player catalog.
- A shared bilingual player profile popup with season appearances, total goals, individual awards and championship seasons.
- Clickable player names and portraits in the public season viewer, Admin season tools and Team Draft results.
- Team Draft embedded in Admin Dashboard. The standalone Team Draft page still requires an Admin session; its embedded mode is accepted only when framed by this site's `/admin/` page.
- A separate historical goal-total table so Season 4's score sheet survives later roster edits. Player profiles refresh scorer events when opened and cross-check ongoing match scores against recorded scorer events.

### Required database migration

After the existing season database, live-update, award/player-catalog and public-viewer migrations have been applied:
1. Open `supabase/player_overall_migration.sql`.
2. Run the complete SQL in Supabase Dashboard → SQL Editor.
3. Check the final query result. An empty `unmatched_player_name` result means all Season 4 scorers were matched to the shared player catalog.

The migration creates `season_player_goal_totals`, opens read-only access to the public player catalog, and imports all 28 players from the supplied Season 4 score sheet, including zero-goal entries. The recorded goals sum to 25. It does not change Season 4's public season page or its match-goal event list.

### Deployment

Deploy the updated project files from this ZIP. In particular, keep these files together:
- `index.html`, `css/player-profile.css`
- `js/backend.js`, `js/main.js`, `js/i18n.js`, `js/season-view.js`, `js/player-profile.js`
- `admin/index.html`, `admin/admin.js`, `admin/admin.css`, `admin/seasons.js`
- `team-draft.html`
- `supabase/player_overall_migration.sql`

Team Draft's randomization, draft backup/restore, team confirmation, fixture generation and database RPC calls are intentionally unchanged. The only Team Draft behavior changes are the embedded Admin access gate and the shared profile popup for player names.


## OBS data export

See [`BROADCAST_EXPORT.md`](BROADCAST_EXPORT.md) for the two one-click ZIP export buttons: one in Team Draft and one directly below the team/member list on a configured upcoming/ongoing season viewer page. The ZIP contains only teams, rosters, player portraits and match fixtures. No Supabase SQL migration is required.
