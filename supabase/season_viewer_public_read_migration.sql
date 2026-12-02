-- ============================================================
-- TRUECHIP FOOTBALL: PUBLIC VIEWER READ POLICIES
-- Run once in Supabase SQL Editor after the existing season migrations.
-- Safe to re-run. Does not modify or delete season data.
--
-- The Viewer needs to list historical seasons (including the cancelled
-- Season 3 seed) even when those season rows were created unpublished.
-- Tournament records are public content; writes remain Admin-only.
-- ============================================================

begin;

grant usage on schema public to anon, authenticated;
grant select on public.seasons,
  public.season_teams,
  public.season_players,
  public.season_standings,
  public.season_matches,
  public.season_awards,
  public.season_media,
  public.season_match_goals,
  public.players
 to anon, authenticated;

-- Public season directory: historical, cancelled, and live seasons are listed.
drop policy if exists "Public can read season directory" on public.seasons;
create policy "Public can read season directory"
on public.seasons for select to anon, authenticated
using (is_published = true or status in ('completed', 'cancelled', 'ongoing'));

-- Historical completed seasons must be readable even if an older Admin
-- save did not set is_published. Ongoing seasons are also public for LIVE.
drop policy if exists "Public can read viewer season teams" on public.season_teams;
create policy "Public can read viewer season teams"
on public.season_teams for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_teams.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

drop policy if exists "Public can read viewer season players" on public.season_players;
create policy "Public can read viewer season players"
on public.season_players for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_players.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

drop policy if exists "Public can read viewer season standings" on public.season_standings;
create policy "Public can read viewer season standings"
on public.season_standings for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_standings.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

drop policy if exists "Public can read viewer season matches" on public.season_matches;
create policy "Public can read viewer season matches"
on public.season_matches for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_matches.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

drop policy if exists "Public can read viewer season awards" on public.season_awards;
create policy "Public can read viewer season awards"
on public.season_awards for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_awards.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

drop policy if exists "Public can read viewer season media" on public.season_media;
create policy "Public can read viewer season media"
on public.season_media for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_media.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

drop policy if exists "Public can read viewer season goals" on public.season_match_goals;
create policy "Public can read viewer season goals"
on public.season_match_goals for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_match_goals.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

-- Shared player portraits are public only when that player belongs to a
-- public historical or live season. The Viewer itself uses season_players
-- snapshots for names/photos, but this policy also supports future joins.
drop policy if exists "Public can read players used in viewer seasons" on public.players;
create policy "Public can read players used in viewer seasons"
on public.players for select to anon, authenticated
using (exists (
  select 1
  from public.season_players sp
  join public.seasons s on s.id = sp.season_id
  where sp.player_id = players.id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

-- Enable Postgres Changes for the Viewer. The client also keeps a 10-second
-- polling fallback in case Realtime is unavailable in a project.
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'seasons', 'season_teams', 'season_players', 'season_standings',
      'season_matches', 'season_awards', 'season_media', 'season_match_goals'
    ] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;

-- No public INSERT / UPDATE / DELETE policies are created.
