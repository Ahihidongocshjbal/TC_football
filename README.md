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
