-- ============================================================
-- TRUECHIP FOOTBALL: LIVE SEASON UPDATE
-- Run once after seasons_admin_migration.sql / seasons_database_migration.sql.
-- Safe to re-run. Does not delete existing season data.
-- ============================================================

-- New seasons can be created as upcoming or ongoing from Admin.
-- Match progression gains an explicit in-progress state.
alter table public.season_matches
  drop constraint if exists season_matches_status_check;

alter table public.season_matches
  add constraint season_matches_status_check
  check (status in ('scheduled', 'in_progress', 'completed', 'postponed', 'cancelled'));

-- Awards can reference a player from the shared player catalog.
alter table public.season_awards
  add column if not exists player_id uuid references public.players(id) on delete set null;

-- Ensure a match belongs to exactly one season when referenced by goal events.
create unique index if not exists season_matches_season_id_id_uidx
  on public.season_matches (season_id, id);

-- One row per goal. The row records both the scorer and the team credited.
create table if not exists public.season_match_goals (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  match_id uuid not null,
  team_id uuid not null,
  player_id uuid not null references public.players(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint season_match_goals_match_fk
    foreign key (season_id, match_id)
    references public.season_matches (season_id, id) on delete cascade,
  constraint season_match_goals_team_fk
    foreign key (season_id, team_id)
    references public.season_teams (season_id, id) on delete cascade
);

create index if not exists season_match_goals_match_order_idx
  on public.season_match_goals (match_id, created_at, id);

create index if not exists season_match_goals_player_idx
  on public.season_match_goals (season_id, player_id);

alter table public.season_match_goals enable row level security;

grant select on public.season_match_goals to anon, authenticated;
grant insert, update, delete on public.season_match_goals to authenticated;

drop policy if exists "Public can read goals in published seasons" on public.season_match_goals;
create policy "Public can read goals in published seasons"
on public.season_match_goals for select to anon, authenticated
using (exists (
  select 1 from public.seasons s
  where s.id = season_match_goals.season_id and s.is_published = true
));

drop policy if exists "Admins can read all season match goals" on public.season_match_goals;
create policy "Admins can read all season match goals"
on public.season_match_goals for select to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

drop policy if exists "Admins can manage season match goals" on public.season_match_goals;
create policy "Admins can manage season match goals"
on public.season_match_goals for all to authenticated
using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- Existing ongoing seasons must be visible to public Viewer pages as well.
update public.seasons
set is_published = true, updated_at = now()
where status = 'ongoing' and is_published = false;

-- Set the initial state chosen by Admin when creating a new season.
create or replace function public.admin_set_new_season_status(
  p_season_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền quản lý mùa giải.';
  end if;

  if p_status not in ('upcoming', 'ongoing') then
    raise exception 'Trạng thái mùa giải không hợp lệ.';
  end if;

  update public.seasons
  set status = p_status,
      is_published = (p_status = 'ongoing'),
      updated_at = now()
  where id = p_season_id
    and status = 'upcoming';

  if not found then
    raise exception 'Không thể cập nhật trạng thái mùa giải mới.';
  end if;
end;
$$;

-- Update or remove the current livestream URL without creating duplicates.
create or replace function public.admin_update_season_livestream(
  p_season_id uuid,
  p_url text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_media_id uuid;
  v_url text := nullif(trim(coalesce(p_url, '')), '');
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền quản lý mùa giải.';
  end if;

  if not exists (
    select 1 from public.seasons where id = p_season_id and status = 'ongoing'
  ) then
    raise exception 'Chỉ có thể cập nhật livestream của mùa giải đang diễn ra.';
  end if;

  update public.seasons set is_published = true, updated_at = now()
  where id = p_season_id;

  select id into v_media_id
  from public.season_media
  where season_id = p_season_id and media_type = 'livestream'
  order by created_at desc
  limit 1
  for update;

  if v_url is null then
    delete from public.season_media
    where season_id = p_season_id and media_type = 'livestream';
  elsif v_media_id is null then
    insert into public.season_media (season_id, media_type, media_url, sort_order)
    values (p_season_id, 'livestream', v_url, 0);
  else
    update public.season_media
    set media_url = v_url
    where id = v_media_id;

    delete from public.season_media
    where season_id = p_season_id
      and media_type = 'livestream'
      and id <> v_media_id;
  end if;
end;
$$;

-- Add one goal and increment the matching team's score in the same transaction.
-- Only the first unfinished match in fixture order can be edited.
create or replace function public.admin_add_match_goal(
  p_match_id uuid,
  p_team_id uuid,
  p_player_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.season_matches%rowtype;
  v_next_match_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền cập nhật trận đấu.';
  end if;

  select m.* into v_match
  from public.season_matches m
  join public.seasons s on s.id = m.season_id
  where m.id = p_match_id and s.status = 'ongoing'
  for update of m;

  if not found then
    raise exception 'Không tìm thấy trận đấu thuộc mùa giải đang diễn ra.';
  end if;

  select id into v_next_match_id
  from public.season_matches
  where season_id = v_match.season_id
    and status <> 'completed'
  order by sort_order asc, match_number asc nulls last, created_at asc
  limit 1;

  if v_next_match_id is distinct from p_match_id then
    raise exception 'Chỉ được cập nhật trận đấu theo đúng thứ tự từ trên xuống.';
  end if;

  if v_match.status not in ('scheduled', 'in_progress') then
    raise exception 'Trận đấu này không ở trạng thái có thể cập nhật.';
  end if;

  if p_team_id not in (v_match.home_team_id, v_match.away_team_id) then
    raise exception 'Đội ghi bàn không thuộc trận đấu này.';
  end if;

  if not exists (
    select 1 from public.season_players sp
    where sp.season_id = v_match.season_id
      and sp.team_id = p_team_id
      and sp.player_id = p_player_id
  ) then
    raise exception 'Cầu thủ ghi bàn không thuộc đội đã chọn trong mùa giải này.';
  end if;

  insert into public.season_match_goals (season_id, match_id, team_id, player_id)
  values (v_match.season_id, p_match_id, p_team_id, p_player_id);

  update public.season_matches
  set home_score = coalesce(home_score, 0) + case when home_team_id = p_team_id then 1 else 0 end,
      away_score = coalesce(away_score, 0) + case when away_team_id = p_team_id then 1 else 0 end,
      status = 'in_progress',
      updated_at = now()
  where id = p_match_id;

  update public.seasons set is_published = true, updated_at = now()
  where id = v_match.season_id;
end;
$$;

-- Undo a wrongly attributed goal while the current match is still open.
create or replace function public.admin_remove_match_goal(p_goal_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_goal public.season_match_goals%rowtype;
  v_match public.season_matches%rowtype;
  v_next_match_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền cập nhật trận đấu.';
  end if;

  select * into v_goal
  from public.season_match_goals
  where id = p_goal_id
  for update;

  if not found then raise exception 'Không tìm thấy bàn thắng cần gỡ.'; end if;

  select m.* into v_match
  from public.season_matches m
  join public.seasons s on s.id = m.season_id
  where m.id = v_goal.match_id and s.status = 'ongoing'
  for update of m;

  if not found or v_match.status <> 'in_progress' then
    raise exception 'Chỉ có thể gỡ bàn thắng khi trận hiện tại đang được cập nhật.';
  end if;

  select id into v_next_match_id
  from public.season_matches
  where season_id = v_match.season_id and status <> 'completed'
  order by sort_order asc, match_number asc nulls last, created_at asc
  limit 1;

  if v_next_match_id is distinct from v_match.id then
    raise exception 'Không thể sửa bàn thắng của trận không phải trận hiện tại.';
  end if;

  delete from public.season_match_goals where id = p_goal_id;

  update public.season_matches
  set home_score = greatest(0, coalesce(home_score, 0) - case when home_team_id = v_goal.team_id then 1 else 0 end),
      away_score = greatest(0, coalesce(away_score, 0) - case when away_team_id = v_goal.team_id then 1 else 0 end),
      updated_at = now()
  where id = v_match.id;
end;
$$;

-- Close the current fixture. This unlocks exactly the next match in sort order.
create or replace function public.admin_complete_season_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.season_matches%rowtype;
  v_next_match_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền cập nhật trận đấu.';
  end if;

  select m.* into v_match
  from public.season_matches m
  join public.seasons s on s.id = m.season_id
  where m.id = p_match_id and s.status = 'ongoing'
  for update of m;

  if not found then raise exception 'Không tìm thấy trận đấu.'; end if;

  select id into v_next_match_id
  from public.season_matches
  where season_id = v_match.season_id and status <> 'completed'
  order by sort_order asc, match_number asc nulls last, created_at asc
  limit 1;

  if v_next_match_id is distinct from p_match_id then
    raise exception 'Phải kết thúc các trận theo đúng thứ tự từ trên xuống.';
  end if;

  if v_match.status not in ('scheduled', 'in_progress') then
    raise exception 'Trận đấu không thể kết thúc ở trạng thái hiện tại.';
  end if;

  update public.season_matches
  set home_score = coalesce(home_score, 0),
      away_score = coalesce(away_score, 0),
      status = 'completed',
      updated_at = now()
  where id = p_match_id;

  update public.seasons set is_published = true, updated_at = now()
  where id = v_match.season_id;
end;
$$;

-- Finish the season only after every scheduled match is complete.
-- Top scorer calculation is deliberately deferred to a later step.
create or replace function public.admin_finish_ongoing_season(
  p_season_id uuid,
  p_best_player_id uuid,
  p_best_goalkeeper_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_best_player_name text;
  v_best_player_team uuid;
  v_best_gk_name text;
  v_best_gk_team uuid;
  v_total_matches integer;
  v_open_matches integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền kết thúc mùa giải.';
  end if;

  if not exists (
    select 1 from public.seasons where id = p_season_id and status = 'ongoing'
  ) then
    raise exception 'Mùa giải không còn ở trạng thái đang diễn ra.';
  end if;

  select count(*), count(*) filter (where status <> 'completed')
  into v_total_matches, v_open_matches
  from public.season_matches
  where season_id = p_season_id;

  if v_total_matches = 0 then
    raise exception 'Mùa giải chưa có lịch thi đấu.';
  end if;
  if v_open_matches > 0 then
    raise exception 'Vẫn còn trận chưa kết thúc. Hãy hoàn tất toàn bộ lịch thi đấu trước.';
  end if;

  select p.display_name, sp.team_id
  into v_best_player_name, v_best_player_team
  from public.season_players sp
  join public.players p on p.id = sp.player_id
  where sp.season_id = p_season_id and sp.player_id = p_best_player_id
  limit 1;

  if v_best_player_name is null then
    raise exception 'Cầu thủ xuất sắc nhất phải thuộc danh sách cầu thủ của mùa giải.';
  end if;

  select p.display_name, sp.team_id
  into v_best_gk_name, v_best_gk_team
  from public.season_players sp
  join public.players p on p.id = sp.player_id
  where sp.season_id = p_season_id and sp.player_id = p_best_goalkeeper_id
  limit 1;

  if v_best_gk_name is null then
    raise exception 'Thủ môn xuất sắc nhất phải thuộc danh sách cầu thủ của mùa giải.';
  end if;

  insert into public.season_awards
    (season_id, award_type, recipient_name, player_id, team_id, sort_order)
  values
    (p_season_id, 'best_player', v_best_player_name, p_best_player_id, v_best_player_team, 1),
    (p_season_id, 'best_goalkeeper', v_best_gk_name, p_best_goalkeeper_id, v_best_gk_team, 2)
  on conflict (season_id, award_type)
  do update set
    recipient_name = excluded.recipient_name,
    player_id = excluded.player_id,
    team_id = excluded.team_id,
    updated_at = now();

  update public.seasons
  set status = 'completed',
      end_date = coalesce(end_date, current_date),
      updated_at = now()
  where id = p_season_id;
end;
$$;

revoke all on function public.admin_set_new_season_status(uuid, text) from public;
revoke all on function public.admin_update_season_livestream(uuid, text) from public;
revoke all on function public.admin_add_match_goal(uuid, uuid, uuid) from public;
revoke all on function public.admin_remove_match_goal(uuid) from public;
revoke all on function public.admin_complete_season_match(uuid) from public;
revoke all on function public.admin_finish_ongoing_season(uuid, uuid, uuid) from public;

grant execute on function public.admin_set_new_season_status(uuid, text) to authenticated;
grant execute on function public.admin_update_season_livestream(uuid, text) to authenticated;
grant execute on function public.admin_add_match_goal(uuid, uuid, uuid) to authenticated;
grant execute on function public.admin_remove_match_goal(uuid) to authenticated;
grant execute on function public.admin_complete_season_match(uuid) to authenticated;
grant execute on function public.admin_finish_ongoing_season(uuid, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

-- ============================================================
-- END
-- ============================================================
