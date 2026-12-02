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

create unique index if not exists season_teams_name_ci_uidx
  on public.season_teams (season_id, lower(regexp_replace(trim(team_name), '\\s+', ' ', 'g')));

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

-- ============================================================
-- PLAYER CATALOG (global player directory)
-- ============================================================
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(trim(display_name)) between 2 and 60),
  photo_url text not null,
  photo_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Case-insensitive + whitespace-normalized duplicate protection at DB level.
create unique index if not exists players_display_name_ci_uidx
  on public.players (lower(regexp_replace(trim(display_name), '\s+', ' ', 'g')));

alter table public.season_players
  add column if not exists player_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'season_players_player_fk'
      and conrelid = 'public.season_players'::regclass
  ) then
    alter table public.season_players
      add constraint season_players_player_fk
      foreign key (player_id) references public.players(id) on delete restrict;
  end if;
end $$;

create unique index if not exists season_players_one_team_per_player_uidx
  on public.season_players (season_id, player_id)
  where player_id is not null;

alter table public.players enable row level security;

grant select on public.players to anon, authenticated;
grant insert, update, delete on public.players to authenticated;

drop policy if exists "Admins can read all players" on public.players;
create policy "Admins can read all players"
on public.players for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Public can read players used in published seasons" on public.players;
create policy "Public can read players used in published seasons"
on public.players for select to anon, authenticated
using (exists (
  select 1
  from public.season_players sp
  join public.seasons s on s.id = sp.season_id
  where sp.player_id = players.id
    and s.is_published = true
));

drop policy if exists "Admins can manage players" on public.players;
create policy "Admins can manage players"
on public.players for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- ============================================================
-- TRANSACTIONAL ADMIN SAVE
-- The whole season is written in one database transaction via RPC.
-- This prevents half-saved seasons if any section contains invalid data.
-- ============================================================
create or replace function public.admin_save_season(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_mode text;
  v_season_id uuid;
  v_season_number integer;
  v_status text;
  v_team jsonb;
  v_player jsonb;
  v_row jsonb;
  v_media_url text;
  v_team_id uuid;
  v_home_id uuid;
  v_away_id uuid;
  v_player_id uuid;
  v_player_name text;
  v_player_photo text;
  v_player_count integer := 0;
  v_team_name text;
  v_team_key text;
  v_team_map jsonb := '{}'::jsonb;
  v_index integer := 0;
  v_award_type text;
  v_award_name text;
  v_champion_key text;
  v_champion_id uuid;
  v_champion_name text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền quản lý mùa giải.';
  end if;

  v_mode := coalesce(p_payload->>'mode', '');
  if v_mode not in ('past', 'new') then
    raise exception 'Loại mùa giải không hợp lệ.';
  end if;

  if v_mode = 'new' then
    if nullif(p_payload->>'team_count','') is null
       or nullif(trim(p_payload->>'format'),'') is null then
      raise exception 'Mùa giải mới cần có số đội và thể thức thi đấu.';
    end if;

    select coalesce(max(season_number), 0) + 1
      into v_season_number
      from public.seasons;

    insert into public.seasons (
      season_number, title, slug, status,
      team_count, format, match_count,
      venue_name, venue_address, google_maps_url,
      start_date, end_date, is_published, sort_order
    ) values (
      v_season_number, 'Mùa ' || v_season_number, 'mua-' || v_season_number, 'upcoming',
      nullif(p_payload->>'team_count','')::integer,
      nullif(trim(p_payload->>'format'),''),
      nullif(p_payload->>'match_count','')::integer,
      nullif(trim(p_payload->>'venue_name'),''),
      nullif(trim(p_payload->>'venue_address'),''),
      nullif(trim(p_payload->>'google_maps_url'),''),
      nullif(p_payload->>'start_date','')::date,
      nullif(p_payload->>'end_date','')::date,
      false, v_season_number
    )
    returning id into v_season_id;

    if nullif(trim(p_payload->>'livestream_url'),'') is not null then
      insert into public.season_media (season_id, media_type, media_url, sort_order)
      values (v_season_id, 'livestream', trim(p_payload->>'livestream_url'), 0);
    end if;

    return v_season_id;
  end if;

  begin
    v_season_id := (p_payload->>'season_id')::uuid;
  exception when others then
    raise exception 'Mùa giải đã qua chưa được chọn hợp lệ.';
  end;

  select status into v_status
  from public.seasons
  where id = v_season_id
  for update;

  if not found then
    raise exception 'Không tìm thấy mùa giải đã chọn.';
  end if;
  if v_status <> 'completed' then
    raise exception 'Chỉ có thể nhập dữ liệu lịch sử cho mùa giải đã hoàn thành.';
  end if;

  update public.seasons
  set team_count = nullif(p_payload->>'team_count','')::integer,
      format = nullif(trim(p_payload->>'format'),''),
      match_count = nullif(p_payload->>'match_count','')::integer,
      venue_name = nullif(trim(p_payload->>'venue_name'),''),
      venue_address = nullif(trim(p_payload->>'venue_address'),''),
      google_maps_url = nullif(trim(p_payload->>'google_maps_url'),''),
      start_date = nullif(p_payload->>'start_date','')::date,
      end_date = nullif(p_payload->>'end_date','')::date,
      updated_at = now()
  where id = v_season_id;

  -- Replace all season-specific records atomically when editing a past season.
  delete from public.season_awards where season_id = v_season_id;
  delete from public.season_media where season_id = v_season_id;
  delete from public.season_teams where season_id = v_season_id;

  for v_team in
    select value from jsonb_array_elements(coalesce(p_payload->'teams', '[]'::jsonb))
  loop
    v_team_key := nullif(v_team->>'key','');
    v_team_name := nullif(trim(v_team->>'name'),'');
    if v_team_key is null or v_team_name is null then
      raise exception 'Mỗi đội phải có mã và tên hợp lệ.';
    end if;

    insert into public.season_teams (season_id, team_name, sort_order)
    values (v_season_id, v_team_name, v_index)
    returning id into v_team_id;

    v_team_map := v_team_map || jsonb_build_object(v_team_key, v_team_id::text);
    v_player_count := 0;

    for v_player in
      select value from jsonb_array_elements(coalesce(v_team->'players', '[]'::jsonb))
    loop
      begin
        v_player_id := (v_player->>'player_id')::uuid;
      exception when others then
        raise exception 'Đội "%" có cầu thủ chưa được chọn từ database.', v_team_name;
      end;

      select display_name, photo_url
      into v_player_name, v_player_photo
      from public.players
      where id = v_player_id;

      if not found then
        raise exception 'Không tìm thấy hồ sơ cầu thủ trong database.';
      end if;

      insert into public.season_players (
        season_id, team_id, player_id, player_name, photo_url, sort_order
      ) values (
        v_season_id, v_team_id, v_player_id, v_player_name, v_player_photo, 0
      );
      v_player_count := v_player_count + 1;
    end loop;

    if v_player_count = 0 then
      raise exception 'Đội "%" phải có ít nhất một cầu thủ.', v_team_name;
    end if;

    v_index := v_index + 1;
  end loop;

  if jsonb_array_length(coalesce(p_payload->'teams','[]'::jsonb)) < 2 then
    raise exception 'Mùa giải đã qua cần ít nhất hai đội.';
  end if;
  if nullif(p_payload->>'team_count','')::integer <>
     jsonb_array_length(coalesce(p_payload->'teams','[]'::jsonb)) then
    raise exception 'Số đội phải khớp với danh sách đội đã nhập.';
  end if;

  for v_row in
    select value from jsonb_array_elements(coalesce(p_payload->'standings', '[]'::jsonb))
  loop
    v_team_id := nullif(v_team_map->>(v_row->>'team_key'),'')::uuid;
    if v_team_id is null then raise exception 'Bảng xếp hạng có đội không hợp lệ.'; end if;

    insert into public.season_standings (
      season_id, team_id, rank_position, played, won, drawn, lost,
      goal_difference, points, sort_order
    ) values (
      v_season_id, v_team_id,
      nullif(v_row->>'rank_position','')::integer,
      nullif(v_row->>'played','')::integer,
      nullif(v_row->>'won','')::integer,
      nullif(v_row->>'drawn','')::integer,
      nullif(v_row->>'lost','')::integer,
      nullif(v_row->>'goal_difference','')::integer,
      nullif(v_row->>'points','')::integer,
      coalesce(nullif(v_row->>'rank_position','')::integer, 0)
    );
  end loop;

  v_index := 0;
  for v_row in
    select value from jsonb_array_elements(coalesce(p_payload->'matches', '[]'::jsonb))
  loop
    v_home_id := nullif(v_team_map->>(v_row->>'home_team_key'),'')::uuid;
    v_away_id := nullif(v_team_map->>(v_row->>'away_team_key'),'')::uuid;
    if v_home_id is null or v_away_id is null or v_home_id = v_away_id then
      raise exception 'Trận đấu có đội nhà / đội khách không hợp lệ.';
    end if;

    insert into public.season_matches (
      season_id, match_number, round_name, home_team_id, away_team_id,
      home_score, away_score, status, sort_order
    ) values (
      v_season_id,
      coalesce(nullif(v_row->>'match_number','')::integer, v_index + 1),
      nullif(trim(v_row->>'round_name'),''),
      v_home_id, v_away_id,
      nullif(v_row->>'home_score','')::integer,
      nullif(v_row->>'away_score','')::integer,
      'completed', v_index
    );
    v_index := v_index + 1;
  end loop;

  v_champion_key := nullif(p_payload->'awards'->>'champion_team_key','');
  if coalesce(p_payload->'awards', '{}'::jsonb) <> '{}'::jsonb
     and v_champion_key is null then
    raise exception 'Nếu nhập kết quả giải đấu thì phải chọn đội vô địch.';
  end if;
  if v_champion_key is not null then
    v_champion_id := nullif(v_team_map->>v_champion_key,'')::uuid;
    if v_champion_id is null then raise exception 'Đội vô địch không hợp lệ.'; end if;
    select team_name into v_champion_name
    from public.season_teams where id = v_champion_id;

    insert into public.season_awards (season_id, award_type, recipient_name, team_id, sort_order)
    values (v_season_id, 'champion', v_champion_name, v_champion_id, 0);
  end if;

  for v_award_type, v_award_name in
    select * from (values
      ('top_scorer', nullif(trim(p_payload->'awards'->>'top_scorer'),'')),
      ('best_player', nullif(trim(p_payload->'awards'->>'best_player'),'')),
      ('best_goalkeeper', nullif(trim(p_payload->'awards'->>'best_goalkeeper'),''))
    ) as award_values(award_type, award_name)
  loop
    if v_award_name is not null then
      insert into public.season_awards (season_id, award_type, recipient_name, sort_order)
      values (v_season_id, v_award_type, v_award_name, 1);
    end if;
  end loop;

  if nullif(trim(p_payload->>'livestream_url'),'') is not null then
    insert into public.season_media (season_id, media_type, media_url, sort_order)
    values (v_season_id, 'livestream', trim(p_payload->>'livestream_url'), 0);
  end if;

  v_index := 0;
  for v_row in
    select value from jsonb_array_elements(coalesce(p_payload->'gallery', '[]'::jsonb))
  loop
    v_media_url := nullif(trim(v_row #>> '{}'),'');
    if v_media_url is not null then
      insert into public.season_media (season_id, media_type, media_url, sort_order)
      values (v_season_id, 'gallery_image', v_media_url, v_index);
      v_index := v_index + 1;
    end if;
  end loop;

  if jsonb_array_length(coalesce(p_payload->'gallery','[]'::jsonb)) < 1 then
    raise exception 'Mùa giải đã qua bắt buộc phải có ít nhất một hình ảnh.';
  end if;

  return v_season_id;
end;
$$;

revoke all on function public.admin_save_season(jsonb) from public;
grant execute on function public.admin_save_season(jsonb) to authenticated;

notify pgrst, 'reload schema';
