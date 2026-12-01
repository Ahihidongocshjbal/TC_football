-- ============================================================
-- TRUECHIP FOOTBALL CHAMPIONSHIP
-- Seasons database migration
--
-- Run this ONCE (safe to re-run) in:
-- Supabase Dashboard -> SQL Editor -> New query
--
-- Existing project: run THIS file only.
-- Do NOT rerun the full setup.sql on an existing project.
-- ============================================================

-- ------------------------------------------------------------
-- 1. SEASONS
-- ------------------------------------------------------------
create table if not exists public.seasons (
  id uuid primary key default gen_random_uuid(),
  season_number integer not null unique check (season_number > 0),
  title text not null,
  slug text not null unique,
  status text not null default 'completed'
    check (status in ('upcoming', 'ongoing', 'completed', 'cancelled')),
  cancellation_reason text,
  team_count integer check (team_count is null or team_count >= 0),
  format text,
  match_count integer check (match_count is null or match_count >= 0),
  venue_name text,
  venue_address text,
  google_maps_url text,
  start_date date,
  end_date date,
  description text,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seasons_cancel_reason_required
    check (status <> 'cancelled' or nullif(trim(cancellation_reason), '') is not null),
  constraint seasons_date_order
    check (start_date is null or end_date is null or end_date >= start_date)
);

create index if not exists seasons_public_order_idx
  on public.seasons (is_published, sort_order, season_number);

-- ------------------------------------------------------------
-- 2. TEAMS IN A SEASON
-- ------------------------------------------------------------
create table if not exists public.season_teams (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  team_name text not null,
  team_logo_url text,
  team_color text,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (season_id, team_name),
  unique (season_id, id)
);

create index if not exists season_teams_season_order_idx
  on public.season_teams (season_id, sort_order);

-- ------------------------------------------------------------
-- 3. PLAYERS / TEAM MEMBERS
-- ------------------------------------------------------------
create table if not exists public.season_players (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  team_id uuid not null,
  player_name text not null,
  jersey_number integer,
  position text,
  photo_url text,
  is_captain boolean not null default false,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint season_players_team_fk
    foreign key (season_id, team_id)
    references public.season_teams (season_id, id)
    on delete cascade,
  constraint season_players_jersey_nonnegative
    check (jersey_number is null or jersey_number >= 0)
);

create index if not exists season_players_team_order_idx
  on public.season_players (season_id, team_id, sort_order);

-- ------------------------------------------------------------
-- 4. LEAGUE TABLE / STANDINGS
-- ------------------------------------------------------------
create table if not exists public.season_standings (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null,
  team_id uuid not null,
  rank_position integer,
  played integer,
  won integer,
  drawn integer,
  lost integer,
  goals_for integer,
  goals_against integer,
  goal_difference integer,
  points integer,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint season_standings_team_fk
    foreign key (season_id, team_id)
    references public.season_teams (season_id, id)
    on delete cascade,
  constraint season_standings_one_row_per_team
    unique (season_id, team_id),
  constraint season_standings_nonnegative_stats
    check (
      (rank_position is null or rank_position > 0) and
      (played is null or played >= 0) and
      (won is null or won >= 0) and
      (drawn is null or drawn >= 0) and
      (lost is null or lost >= 0) and
      (goals_for is null or goals_for >= 0) and
      (goals_against is null or goals_against >= 0) and
      (points is null or points >= 0)
    )
);

create index if not exists season_standings_order_idx
  on public.season_standings (season_id, rank_position, sort_order);

-- ------------------------------------------------------------
-- 5. MATCHES / RESULTS
-- ------------------------------------------------------------
create table if not exists public.season_matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  match_number integer,
  round_name text,
  match_date timestamptz,
  home_team_id uuid,
  away_team_id uuid,
  home_score integer,
  away_score integer,
  status text not null default 'completed'
    check (status in ('scheduled', 'completed', 'postponed', 'cancelled')),
  venue_name text,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint season_matches_home_team_fk
    foreign key (season_id, home_team_id)
    references public.season_teams (season_id, id)
    on delete cascade,
  constraint season_matches_away_team_fk
    foreign key (season_id, away_team_id)
    references public.season_teams (season_id, id)
    on delete cascade,
  constraint season_matches_distinct_teams
    check (home_team_id is null or away_team_id is null or home_team_id <> away_team_id),
  constraint season_matches_nonnegative_scores
    check (
      (home_score is null or home_score >= 0) and
      (away_score is null or away_score >= 0) and
      (match_number is null or match_number > 0)
    )
);

create index if not exists season_matches_order_idx
  on public.season_matches (season_id, match_date, sort_order);

-- ------------------------------------------------------------
-- 6. AWARDS / TOURNAMENT RESULTS
-- ------------------------------------------------------------
create table if not exists public.season_awards (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  award_type text not null
    check (award_type in ('champion', 'top_scorer', 'best_player', 'best_goalkeeper')),
  recipient_name text,
  team_id uuid references public.season_teams(id) on delete set null,
  photo_url text,
  detail text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint season_awards_one_per_type
    unique (season_id, award_type),
  constraint season_awards_recipient_required
    check (nullif(trim(coalesce(recipient_name, '')), '') is not null or team_id is not null)
);

create index if not exists season_awards_season_order_idx
  on public.season_awards (season_id, sort_order);

-- ------------------------------------------------------------
-- 7. LIVESTREAMS AND GALLERY PHOTOS
-- ------------------------------------------------------------
create table if not exists public.season_media (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  media_type text not null
    check (media_type in ('livestream', 'gallery_image')),
  media_url text not null,
  thumbnail_url text,
  caption text,
  alt_text text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists season_media_season_type_order_idx
  on public.season_media (season_id, media_type, sort_order);

-- ------------------------------------------------------------
-- 8. UPDATED_AT TRIGGER FOR SEASON RECORDS
-- ------------------------------------------------------------
create or replace function public.set_seasons_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists seasons_set_updated_at on public.seasons;
create trigger seasons_set_updated_at
before update on public.seasons
for each row execute function public.set_seasons_updated_at();

drop trigger if exists season_standings_set_updated_at on public.season_standings;
create trigger season_standings_set_updated_at
before update on public.season_standings
for each row execute function public.set_seasons_updated_at();

drop trigger if exists season_matches_set_updated_at on public.season_matches;
create trigger season_matches_set_updated_at
before update on public.season_matches
for each row execute function public.set_seasons_updated_at();

drop trigger if exists season_awards_set_updated_at on public.season_awards;
create trigger season_awards_set_updated_at
before update on public.season_awards
for each row execute function public.set_seasons_updated_at();

-- ------------------------------------------------------------
-- 9. ROW LEVEL SECURITY
-- Public viewers can read published seasons only.
-- Admins can read all seasons and perform all writes.
-- Admin identity is checked against the existing admin_users table.
-- ------------------------------------------------------------
alter table public.seasons enable row level security;
alter table public.season_teams enable row level security;
alter table public.season_players enable row level security;
alter table public.season_standings enable row level security;
alter table public.season_matches enable row level security;
alter table public.season_awards enable row level security;
alter table public.season_media enable row level security;

-- Required SQL privileges; RLS below decides which rows are accessible.
grant usage on schema public to anon, authenticated;
grant select on public.admin_users to authenticated;

grant select on public.seasons,
  public.season_teams,
  public.season_players,
  public.season_standings,
  public.season_matches,
  public.season_awards,
  public.season_media
to anon, authenticated;

grant insert, update, delete on public.seasons,
  public.season_teams,
  public.season_players,
  public.season_standings,
  public.season_matches,
  public.season_awards,
  public.season_media
to authenticated;

-- SEASONS
drop policy if exists "Public can read published seasons" on public.seasons;
create policy "Public can read published seasons"
on public.seasons for select to anon, authenticated
using (is_published = true);

drop policy if exists "Admins can read all seasons" on public.seasons;
create policy "Admins can read all seasons"
on public.seasons for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage seasons" on public.seasons;
create policy "Admins can manage seasons"
on public.seasons for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- SEASON TEAMS
drop policy if exists "Public can read teams in published seasons" on public.season_teams;
create policy "Public can read teams in published seasons"
on public.season_teams for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_teams.season_id and s.is_published = true
));

drop policy if exists "Admins can read all season teams" on public.season_teams;
create policy "Admins can read all season teams"
on public.season_teams for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage season teams" on public.season_teams;
create policy "Admins can manage season teams"
on public.season_teams for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- SEASON PLAYERS
drop policy if exists "Public can read players in published seasons" on public.season_players;
create policy "Public can read players in published seasons"
on public.season_players for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_players.season_id and s.is_published = true
));

drop policy if exists "Admins can read all season players" on public.season_players;
create policy "Admins can read all season players"
on public.season_players for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage season players" on public.season_players;
create policy "Admins can manage season players"
on public.season_players for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- STANDINGS
drop policy if exists "Public can read standings in published seasons" on public.season_standings;
create policy "Public can read standings in published seasons"
on public.season_standings for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_standings.season_id and s.is_published = true
));

drop policy if exists "Admins can read all season standings" on public.season_standings;
create policy "Admins can read all season standings"
on public.season_standings for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage season standings" on public.season_standings;
create policy "Admins can manage season standings"
on public.season_standings for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- MATCHES
drop policy if exists "Public can read matches in published seasons" on public.season_matches;
create policy "Public can read matches in published seasons"
on public.season_matches for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_matches.season_id and s.is_published = true
));

drop policy if exists "Admins can read all season matches" on public.season_matches;
create policy "Admins can read all season matches"
on public.season_matches for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage season matches" on public.season_matches;
create policy "Admins can manage season matches"
on public.season_matches for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- AWARDS
drop policy if exists "Public can read awards in published seasons" on public.season_awards;
create policy "Public can read awards in published seasons"
on public.season_awards for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_awards.season_id and s.is_published = true
));

drop policy if exists "Admins can read all season awards" on public.season_awards;
create policy "Admins can read all season awards"
on public.season_awards for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage season awards" on public.season_awards;
create policy "Admins can manage season awards"
on public.season_awards for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- MEDIA
drop policy if exists "Public can read media in published seasons" on public.season_media;
create policy "Public can read media in published seasons"
on public.season_media for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_media.season_id and s.is_published = true
));

drop policy if exists "Admins can read all season media" on public.season_media;
create policy "Admins can read all season media"
on public.season_media for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage season media" on public.season_media;
create policy "Admins can manage season media"
on public.season_media for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- ------------------------------------------------------------
-- 10. PUBLIC IMAGE STORAGE (admin uploads, viewers read)
-- Photos are stored in Supabase Storage; database rows store URLs.
-- Livestream videos remain external embed URLs (e.g. YouTube).
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'season-media',
  'season-media',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view season media files" on storage.objects;
create policy "Public can view season media files"
on storage.objects for select to public
using (bucket_id = 'season-media');

drop policy if exists "Admins can upload season media files" on storage.objects;
create policy "Admins can upload season media files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'season-media'
  and exists (select 1 from public.admin_users a where a.user_id = auth.uid())
);

drop policy if exists "Admins can update season media files" on storage.objects;
create policy "Admins can update season media files"
on storage.objects for update to authenticated
using (
  bucket_id = 'season-media'
  and exists (select 1 from public.admin_users a where a.user_id = auth.uid())
)
with check (
  bucket_id = 'season-media'
  and exists (select 1 from public.admin_users a where a.user_id = auth.uid())
);

drop policy if exists "Admins can delete season media files" on storage.objects;
create policy "Admins can delete season media files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'season-media'
  and exists (select 1 from public.admin_users a where a.user_id = auth.uid())
);

-- ------------------------------------------------------------
-- 11. SEED THE FOUR EXISTING SEASONS
-- Only the known facts are prefilled. All other details are entered
-- manually later through the Admin dashboard.
-- All seasons start unpublished until Admin reviews the data.
-- ------------------------------------------------------------
insert into public.seasons
  (season_number, title, slug, status, cancellation_reason, is_published, sort_order)
values
  (1, 'Mùa 1', 'mua-1', 'completed', null, false, 1),
  (2, 'Mùa 2', 'mua-2', 'completed', null, false, 2),
  (3, 'Mùa 3', 'mua-3', 'cancelled', 'Do thời tiết xấu', false, 3),
  (4, 'Mùa 4', 'mua-4', 'completed', null, false, 4)
on conflict (season_number) do nothing;

-- Refresh PostgREST's schema cache so the new tables are available via API.
notify pgrst, 'reload schema';

-- ============================================================
-- END
-- ============================================================
