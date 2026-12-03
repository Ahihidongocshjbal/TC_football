-- Additive only. Existing seasons, teams, scores, rules and media remain unchanged.
begin;
alter table public.site_content add column if not exists translations jsonb not null default '{}'::jsonb;
alter table public.seasons add column if not exists translations jsonb not null default '{}'::jsonb;
alter table public.season_media add column if not exists translations jsonb not null default '{}'::jsonb;
commit;
notify pgrst, 'reload schema';
