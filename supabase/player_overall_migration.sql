-- ============================================================
-- TRUECHIP FOOTBALL: PLAYER PROFILES / PROFILE DATA
-- Run once after seasons_admin_migration.sql,
-- seasons_live_update_migration.sql and season_viewer_public_read_migration.sql.
-- Safe to re-run.
-- ============================================================

begin;

-- Historical goal totals that were recorded per season but do not have
-- individual match events (Season 4's supplied score sheet).
-- This table is intentionally independent of season_players so that
-- re-saving a season roster never deletes historical goal statistics.
create table if not exists public.season_player_goal_totals (
  season_id uuid not null references public.seasons(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  goals_scored integer not null default 0 check (goals_scored >= 0),
  updated_at timestamptz not null default now(),
  primary key (season_id, player_id)
);

create index if not exists season_player_goal_totals_player_idx
  on public.season_player_goal_totals (player_id, season_id);

alter table public.season_player_goal_totals enable row level security;

grant select on public.season_player_goal_totals to anon, authenticated;
grant insert, update, delete on public.season_player_goal_totals to authenticated;

drop policy if exists "Public can read historical player goal totals" on public.season_player_goal_totals;
create policy "Public can read historical player goal totals"
on public.season_player_goal_totals for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_player_goal_totals.season_id
    and (s.is_published = true or s.status in ('completed', 'ongoing'))
));

drop policy if exists "Admins can read all player goal totals" on public.season_player_goal_totals;
create policy "Admins can read all player goal totals"
on public.season_player_goal_totals for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage player goal totals" on public.season_player_goal_totals;
create policy "Admins can manage player goal totals"
on public.season_player_goal_totals for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- Player Profiles is a public player directory, not just a list of players who have
-- already appeared in a published season. Public can select only the three
-- profile fields; the private CDN object path remains authenticated-only.
revoke select on public.players from anon, authenticated;
grant select (id, display_name, photo_url) on public.players to anon;
grant select (id, display_name, photo_url, photo_path, created_at, updated_at)
  on public.players to authenticated;

drop policy if exists "Public can read player profile catalog" on public.players;
create policy "Public can read player profile catalog"
on public.players for select to anon, authenticated
using (true);

-- Link older season roster snapshots to the shared player catalog where
-- names match exactly after case/whitespace normalization. This enables
-- historical appearance totals and clickable names in older season pages.
with roster_matches as (
  select
    sp.id as season_player_id,
    p.id as player_id,
    sp.season_id,
    row_number() over (
      partition by sp.season_id, p.id
      order by sp.created_at, sp.id
    ) as match_order
  from public.season_players sp
  join public.players p
    on lower(regexp_replace(trim(sp.player_name), '[[:space:]]+', ' ', 'g')) =
       lower(regexp_replace(trim(p.display_name), '[[:space:]]+', ' ', 'g'))
  where sp.player_id is null
)
update public.season_players sp
set player_id = roster_matches.player_id
from roster_matches
where sp.id = roster_matches.season_player_id
  and roster_matches.match_order = 1
  and not exists (
    select 1
    from public.season_players existing
    where existing.season_id = roster_matches.season_id
      and existing.player_id = roster_matches.player_id
  );

-- Season 4 score sheet supplied by the site owner.
-- Blank score cells are stored as zero recorded goals.
with score_sheet(display_name, goals_scored) as (
  values
    ('Duy nến', 6),
    ('LuuTheSon', 0),
    ('H.Tuấn', 2),
    ('Quân 2k4', 0),
    ('Tuấn 37', 0),
    ('Quanlee', 0),
    ('Nhân-chan', 0),
    ('Quốc', 1),
    ('MạnhTR', 2),
    ('Peeter', 0),
    ('Zigg Minh', 0),
    ('chú Dũng', 1),
    ('chú Quân', 0),
    ('aFu', 0),
    ('Huy Buddha', 6),
    ('Gia Heo', 0),
    ('aHui', 1),
    ('Hoàng 2k4', 2),
    ('Ánh Trần', 1),
    ('Sangle', 0),
    ('MinhMai', 0),
    ('Việt 69', 2),
    ('Link 2k4', 0),
    ('BìnhGolf', 0),
    ('Quint', 0),
    ('Hiếu', 0),
    ('Chiến', 0),
    ('Baro', 1)
)
insert into public.season_player_goal_totals (season_id, player_id, goals_scored)
select s.id, p.id, score_sheet.goals_scored
from score_sheet
join public.players p
  on lower(regexp_replace(trim(p.display_name), '[[:space:]]+', ' ', 'g')) =
     lower(regexp_replace(trim(score_sheet.display_name), '[[:space:]]+', ' ', 'g'))
cross join public.seasons s
where s.season_number = 4
on conflict (season_id, player_id)
do update set
  goals_scored = excluded.goals_scored,
  updated_at = now();

notify pgrst, 'reload schema';
commit;

-- Check whether any names from the score sheet did not match the player catalog.
-- An empty result means all 28 players were linked successfully.
with score_sheet(display_name) as (
  values
    ('Duy nến'), ('LuuTheSon'), ('H.Tuấn'), ('Quân 2k4'), ('Tuấn 37'),
    ('Quanlee'), ('Nhân-chan'), ('Quốc'), ('MạnhTR'), ('Peeter'),
    ('Zigg Minh'), ('chú Dũng'), ('chú Quân'), ('aFu'), ('Huy Buddha'),
    ('Gia Heo'), ('aHui'), ('Hoàng 2k4'), ('Ánh Trần'), ('Sangle'),
    ('MinhMai'), ('Việt 69'), ('Link 2k4'), ('BìnhGolf'), ('Quint'),
    ('Hiếu'), ('Chiến'), ('Baro')
)
select score_sheet.display_name as unmatched_player_name
from score_sheet
where not exists (
  select 1
  from public.players p
  where lower(regexp_replace(trim(p.display_name), '[[:space:]]+', ' ', 'g')) =
        lower(regexp_replace(trim(score_sheet.display_name), '[[:space:]]+', ' ', 'g'))
);
