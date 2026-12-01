# Truechip Football Championship

## Run locally
Open `index.html` in a modern browser. No build tools or backend are required.

## GitHub Pages
Upload the contents of this folder to the repository root. In Settings → Pages, deploy `main` / `/(root)`.

## Assets
- `truechip_logo.png`: optional brand logo in the project root (the header hides the image if absent).
- `images/homepage/banner.png`: homepage banner image. Recommended landscape ratio around 3:1; the page crops it responsively with `object-fit: cover`.

## Features in this first website shell
- Homepage with a banner and three navigation sections.
- TeamDraft embedded in its own tab using `team-draft.html`.
- Dark/light theme toggle, persisted in the browser.
- Vietnamese/English language selector, persisted in the browser. The current TeamDraft interface also responds to language changes.
- Competition rules are available in the Rules section; the source document is `rule.md`.

## TeamDraft
The existing 4/5-team randomizer logic is preserved in `team-draft.html`.

## Admin & persistent rules (new)
- Admin page: `/admin/` (username is mapped to an internal Supabase Auth email).
- TeamDraft is gated behind an admin session, including direct access to `team-draft.html`.
- Rules can be edited in Admin and saved to Supabase; public Rules reads the saved version.
- Setup: follow `HUONG_DAN_ADMIN.md` and run `supabase/setup.sql` in the Supabase SQL Editor.
- Add the Supabase Project URL and anon/publishable key to `js/supabase-config.js`. Never use a service-role key in frontend code.
- Until Supabase is configured and the admin account is created/authorized, admin login and database saving are intentionally unavailable. Existing static site content remains available.
