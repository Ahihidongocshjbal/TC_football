-- Run in Supabase Dashboard -> SQL Editor -> New query, AFTER the Cloudflare
-- Worker is deployed and scripts/migrate-images-to-r2.sh has finished copying
-- every existing file into the R2 bucket.
--
-- Replace the Supabase Storage public URL prefix with the new R2 public base
-- URL across every text column that stores an image URL, without having to
-- list every table by hand.

do $$
declare
  old_prefix constant text := 'https://wyvebldkuvrkokjkkksw.supabase.co/storage/v1/object/public/season-media/';
  new_prefix constant text := 'https://pub-37f930e7ebac4b9ba2fcf742925f9a7b.r2.dev/'; -- must end with a single slash
  rec record;
begin
  for rec in
    select table_name, column_name
    from information_schema.columns
    where table_schema = 'public'
      and data_type = 'text'
      and column_name ~ '(photo_url|logo_url|media_url|thumbnail_url)$'
  loop
    execute format(
      'update public.%I set %I = replace(%I, %L, %L) where %I like %L',
      rec.table_name, rec.column_name,
      rec.column_name, old_prefix, new_prefix,
      rec.column_name, old_prefix || '%'
    );
    raise notice 'Updated %.%', rec.table_name, rec.column_name;
  end loop;
end $$;
