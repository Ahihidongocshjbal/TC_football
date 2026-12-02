-- ============================================================
-- TRUECHIP FOOTBALL: TEAM DRAFT, GROUPS & FIXTURE SAVE
-- Run once in Supabase SQL Editor after seasons_admin_migration.sql
-- and seasons_live_update_migration.sql.
-- Safe to re-run.
-- ============================================================

alter table public.season_teams
  add column if not exists group_name text;

alter table public.season_matches
  add column if not exists stage_type text not null default 'league',
  add column if not exists group_name text,
  add column if not exists round_number integer,
  add column if not exists home_qualifier text,
  add column if not exists away_qualifier text,
  add column if not exists winner_team_id uuid references public.season_teams(id) on delete set null;

alter table public.season_standings
  add column if not exists group_name text;

create index if not exists season_teams_group_order_idx
  on public.season_teams (season_id, group_name, sort_order);

create index if not exists season_matches_stage_order_idx
  on public.season_matches (season_id, stage_type, round_number, sort_order);

create or replace function public.admin_save_team_draft(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_season_id uuid;
  v_season_status text;
  v_season_format text;
  v_format text;
  v_team jsonb;
  v_player jsonb;
  v_match jsonb;
  v_team_key text;
  v_team_name text;
  v_group_name text;
  v_team_id uuid;
  v_player_id uuid;
  v_player_name text;
  v_player_photo text;
  v_player_position text;
  v_player_count integer;
  v_gk_count integer;
  v_total_players integer := 0;
  v_team_map jsonb := '{}'::jsonb;
  v_home_id uuid;
  v_away_id uuid;
  v_home_key text;
  v_away_key text;
  v_home_qualifier text;
  v_away_qualifier text;
  v_stage_type text;
  v_match_group text;
  v_index integer := 0;
  v_match_count integer := 0;
  v_teams_count integer;
  v_group_a_count integer := 0;
  v_group_b_count integer := 0;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Bạn không có quyền lưu chia team và lịch thi đấu.';
  end if;

  begin
    v_season_id := (p_payload->>'season_id')::uuid;
  exception when others then
    raise exception 'Vui lòng chọn mùa giải hợp lệ.';
  end;

  select status, format
    into v_season_status, v_season_format
  from public.seasons
  where id = v_season_id
  for update;

  if not found then raise exception 'Không tìm thấy mùa giải.'; end if;
  if v_season_status <> 'ongoing' then
    raise exception 'Chỉ lưu chia team cho mùa giải đang diễn ra.';
  end if;

  v_format := nullif(trim(p_payload->>'format'), '');
  if v_format is null or v_format not in ('Vòng tròn 2 lượt', 'Chia bảng đá knock-out') then
    raise exception 'Thể thức thi đấu không hợp lệ.';
  end if;
  if v_season_format is distinct from v_format then
    raise exception 'Thể thức chia team (%) không khớp thể thức đã cấu hình của mùa giải (%). Hãy cập nhật lại thể thức hoặc tạo lại bảng/lịch đúng với mùa giải.',
      v_format, coalesce(v_season_format, 'chưa cấu hình');
  end if;

  v_teams_count := jsonb_array_length(coalesce(p_payload->'teams', '[]'::jsonb));
  if v_teams_count < 2 or v_teams_count > 12 then
    raise exception 'Phiên bản hiện tại hỗ trợ từ 2 đến 12 đội.';
  end if;
  if v_format = 'Chia bảng đá knock-out' and
     not (v_teams_count = 4 or (v_teams_count >= 6 and v_teams_count % 4 = 0)) then
    raise exception 'Số đội không phù hợp để chia hai bảng cân bằng.';
  end if;

  -- Remove the previous draft. Delete all fixtures explicitly because
  -- unresolved knockout placeholders do not reference concrete team IDs yet.
  -- Goal rows cascade from matches; roster and standings cascade from teams.
  delete from public.season_matches where season_id = v_season_id;
  delete from public.season_standings where season_id = v_season_id;
  delete from public.season_teams where season_id = v_season_id;

  update public.seasons
  set team_count = v_teams_count,
      format = v_format,
      is_published = true,
      updated_at = now()
  where id = v_season_id;

  for v_team in
    select value from jsonb_array_elements(coalesce(p_payload->'teams', '[]'::jsonb))
  loop
    v_team_key := nullif(trim(v_team->>'key'), '');
    v_team_name := nullif(trim(v_team->>'name'), '');
    v_group_name := nullif(trim(v_team->>'group_name'), '');

    if v_team_key is null or v_team_name is null then
      raise exception 'Mỗi đội phải có mã và tên hợp lệ.';
    end if;
    if v_team_map ? v_team_key then
      raise exception 'Mã đội bị trùng: %.', v_team_key;
    end if;

    if v_format = 'Chia bảng đá knock-out' then
      if v_group_name is null or v_group_name not in ('A','B') then
        raise exception 'Mỗi đội phải thuộc Bảng A hoặc B.';
      end if;
      if v_group_name = 'A' then v_group_a_count := v_group_a_count + 1; end if;
      if v_group_name = 'B' then v_group_b_count := v_group_b_count + 1; end if;
    else
      v_group_name := null;
    end if;

    insert into public.season_teams (season_id, team_name, group_name, sort_order)
    values (v_season_id, v_team_name, v_group_name, v_index)
    returning id into v_team_id;

    v_team_map := v_team_map || jsonb_build_object(v_team_key, v_team_id::text);
    v_player_count := 0;
    v_gk_count := 0;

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
        raise exception 'Không tìm thấy hồ sơ cầu thủ trong danh mục database.';
      end if;

      v_player_position := nullif(trim(v_player->>'position'), '');
      if v_player_position = 'GK' then
        v_gk_count := v_gk_count + 1;
      end if;

      insert into public.season_players (
        season_id, team_id, player_id, player_name, photo_url, position, sort_order
      ) values (
        v_season_id, v_team_id, v_player_id, v_player_name, v_player_photo,
        v_player_position, v_player_count
      );

      v_player_count := v_player_count + 1;
      v_total_players := v_total_players + 1;
    end loop;

    if v_player_count < 7 then
      raise exception 'Đội "%" chỉ có % người. Mỗi đội phải có tối thiểu 7 người (bao gồm thủ môn).',
        v_team_name, v_player_count;
    end if;
    if v_gk_count <> 1 then
      raise exception 'Đội "%" phải có đúng 1 thủ môn (hiện có %).',
        v_team_name, v_gk_count;
    end if;

    insert into public.season_standings (
      season_id, team_id, group_name, rank_position, played, won, drawn, lost,
      goals_for, goals_against, goal_difference, points, sort_order
    ) values (
      v_season_id, v_team_id, v_group_name, v_index + 1, 0, 0, 0, 0,
      0, 0, 0, 0, v_index
    );

    v_index := v_index + 1;
  end loop;

  if v_format = 'Chia bảng đá knock-out' and
     (v_group_a_count <> v_teams_count / 2 or v_group_b_count <> v_teams_count / 2) then
    raise exception 'Hai bảng phải có số đội bằng nhau.';
  end if;

  for v_match in
    select value from jsonb_array_elements(coalesce(p_payload->'matches', '[]'::jsonb))
  loop
    v_home_key := nullif(trim(v_match->>'home_team_key'), '');
    v_away_key := nullif(trim(v_match->>'away_team_key'), '');
    v_home_qualifier := nullif(trim(v_match->>'home_qualifier'), '');
    v_away_qualifier := nullif(trim(v_match->>'away_qualifier'), '');
    v_stage_type := coalesce(nullif(v_match->>'stage_type',''), 'league');
    v_match_group := nullif(trim(v_match->>'group_name'), '');

    if v_stage_type not in ('league','group','semifinal','third_place','final') then
      raise exception 'Loại trận đấu không hợp lệ.';
    end if;

    v_home_id := nullif(v_team_map->>v_home_key, '')::uuid;
    v_away_id := nullif(v_team_map->>v_away_key, '')::uuid;

    if v_stage_type in ('league','group') then
      if v_home_id is null or v_away_id is null then
        raise exception 'Trận vòng bảng/vòng tròn phải có đủ hai đội cụ thể.';
      end if;
      if v_stage_type = 'group' and (v_match_group is null or v_match_group not in ('A','B')) then
        raise exception 'Trận vòng bảng phải thuộc Bảng A hoặc B.';
      end if;
    else
      if v_home_qualifier is null or v_away_qualifier is null then
        raise exception 'Trận knock-out phải có hai suất chờ hợp lệ.';
      end if;
    end if;
    if v_home_id is not null and v_away_id is not null and v_home_id = v_away_id then
      raise exception 'Một đội không thể thi đấu với chính mình.';
    end if;

    insert into public.season_matches (
      season_id, match_number, round_name, home_team_id, away_team_id,
      home_score, away_score, status, sort_order,
      stage_type, group_name, round_number, home_qualifier, away_qualifier
    ) values (
      v_season_id,
      coalesce(nullif(v_match->>'match_number','')::integer, v_match_count + 1),
      nullif(trim(v_match->>'round_name'), ''),
      v_home_id, v_away_id,
      null, null, 'scheduled', v_match_count,
      v_stage_type,
      v_match_group,
      nullif(v_match->>'round_number','')::integer,
      v_home_qualifier, v_away_qualifier
    );
    v_match_count := v_match_count + 1;
  end loop;

  if v_match_count = 0 then
    raise exception 'Chưa có lịch thi đấu để lưu.';
  end if;

  update public.seasons
  set match_count = v_match_count,
      updated_at = now()
  where id = v_season_id;

  return jsonb_build_object(
    'season_id', v_season_id,
    'team_count', v_teams_count,
    'player_count', v_total_players,
    'match_count', v_match_count,
    'format', v_format
  );
end;
$$;

revoke all on function public.admin_save_team_draft(jsonb) from public;
grant execute on function public.admin_save_team_draft(jsonb) to authenticated;

notify pgrst, 'reload schema';


-- ============================================================
-- LIVE GROUP STANDINGS + AUTOMATIC KNOCKOUT QUALIFICATION
-- Group ranking order: points, goal difference, goals scored,
-- then original randomized team order as a stable tie-break.
-- ============================================================

drop function if exists public.admin_complete_season_match(uuid);

create or replace function public.admin_complete_season_match(
  p_match_id uuid,
  p_winner_team_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.season_matches%rowtype;
  v_next_match_id uuid;
  v_winner_id uuid;
  v_loser_id uuid;
  v_sf1_home uuid;
  v_sf1_away uuid;
  v_sf1_winner uuid;
  v_sf2_home uuid;
  v_sf2_away uuid;
  v_sf2_winner uuid;
  v_group_matches_open integer;
  v_semifinals_open integer;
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

  if not found then raise exception 'Không tìm thấy trận đấu thuộc mùa giải đang diễn ra.'; end if;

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

  if v_match.stage_type in ('semifinal', 'third_place', 'final') then
    if coalesce(v_match.home_score,0) = coalesce(v_match.away_score,0) then
      if p_winner_team_id is null or p_winner_team_id not in (v_match.home_team_id, v_match.away_team_id) then
        raise exception 'Trận knock-out hòa. Hãy chọn đội thắng sau loạt luân lưu.';
      end if;
      v_winner_id := p_winner_team_id;
    else
      v_winner_id := case
        when coalesce(v_match.home_score,0) > coalesce(v_match.away_score,0)
          then v_match.home_team_id
        else v_match.away_team_id
      end;
    end if;
  end if;

  update public.season_matches
  set home_score = coalesce(home_score, 0),
      away_score = coalesce(away_score, 0),
      status = 'completed',
      winner_team_id = v_winner_id,
      updated_at = now()
  where id = p_match_id;

  -- Recalculate the league table after every completed double-round-robin match.
  if v_match.stage_type = 'league' then
    with match_rows as (
      select home_team_id as team_id, home_score as gf, away_score as ga
      from public.season_matches
      where season_id = v_match.season_id
        and stage_type = 'league'
        and status = 'completed'
      union all
      select away_team_id as team_id, away_score as gf, home_score as ga
      from public.season_matches
      where season_id = v_match.season_id
        and stage_type = 'league'
        and status = 'completed'
    ),
    stats as (
      select team_id,
        count(*)::integer as played,
        count(*) filter (where gf > ga)::integer as won,
        count(*) filter (where gf = ga)::integer as drawn,
        count(*) filter (where gf < ga)::integer as lost,
        coalesce(sum(gf),0)::integer as goals_for,
        coalesce(sum(ga),0)::integer as goals_against,
        coalesce(sum(case when gf > ga then 3 when gf = ga then 1 else 0 end),0)::integer as points
      from match_rows
      group by team_id
    ),
    ranked as (
      select ss.team_id,
        coalesce(st.played,0) as played,
        coalesce(st.won,0) as won,
        coalesce(st.drawn,0) as drawn,
        coalesce(st.lost,0) as lost,
        coalesce(st.goals_for,0) as goals_for,
        coalesce(st.goals_against,0) as goals_against,
        coalesce(st.goals_for,0) - coalesce(st.goals_against,0) as goal_difference,
        coalesce(st.points,0) as points,
        row_number() over (
          order by coalesce(st.points,0) desc,
                   coalesce(st.goals_for,0) - coalesce(st.goals_against,0) desc,
                   coalesce(st.goals_for,0) desc,
                   t.sort_order asc
        )::integer as rank_position
      from public.season_standings ss
      join public.season_teams t on t.id = ss.team_id
      left join stats st on st.team_id = ss.team_id
      where ss.season_id = v_match.season_id
        and t.group_name is null
    )
    update public.season_standings ss
    set played = r.played, won = r.won, drawn = r.drawn, lost = r.lost,
        goals_for = r.goals_for, goals_against = r.goals_against,
        goal_difference = r.goal_difference, points = r.points,
        rank_position = r.rank_position, updated_at = now()
    from ranked r
    where ss.season_id = v_match.season_id and ss.team_id = r.team_id;
  end if;

  -- Recalculate the current group's standings after every completed group match.
  if v_match.stage_type = 'group' and v_match.group_name is not null then
    with match_rows as (
      select home_team_id as team_id, home_score as gf, away_score as ga
      from public.season_matches
      where season_id = v_match.season_id
        and stage_type = 'group'
        and group_name = v_match.group_name
        and status = 'completed'
      union all
      select away_team_id as team_id, away_score as gf, home_score as ga
      from public.season_matches
      where season_id = v_match.season_id
        and stage_type = 'group'
        and group_name = v_match.group_name
        and status = 'completed'
    ),
    stats as (
      select team_id,
        count(*)::integer as played,
        count(*) filter (where gf > ga)::integer as won,
        count(*) filter (where gf = ga)::integer as drawn,
        count(*) filter (where gf < ga)::integer as lost,
        coalesce(sum(gf),0)::integer as goals_for,
        coalesce(sum(ga),0)::integer as goals_against,
        coalesce(sum(case when gf > ga then 3 when gf = ga then 1 else 0 end),0)::integer as points
      from match_rows
      group by team_id
    ),
    ranked as (
      select ss.team_id,
        coalesce(st.played,0) as played,
        coalesce(st.won,0) as won,
        coalesce(st.drawn,0) as drawn,
        coalesce(st.lost,0) as lost,
        coalesce(st.goals_for,0) as goals_for,
        coalesce(st.goals_against,0) as goals_against,
        coalesce(st.goals_for,0) - coalesce(st.goals_against,0) as goal_difference,
        coalesce(st.points,0) as points,
        row_number() over (
          order by coalesce(st.points,0) desc,
                   coalesce(st.goals_for,0) - coalesce(st.goals_against,0) desc,
                   coalesce(st.goals_for,0) desc,
                   t.sort_order asc
        )::integer as rank_position
      from public.season_standings ss
      join public.season_teams t on t.id = ss.team_id
      left join stats st on st.team_id = ss.team_id
      where ss.season_id = v_match.season_id
        and t.group_name = v_match.group_name
    )
    update public.season_standings ss
    set played = r.played, won = r.won, drawn = r.drawn, lost = r.lost,
        goals_for = r.goals_for, goals_against = r.goals_against,
        goal_difference = r.goal_difference, points = r.points,
        rank_position = r.rank_position, updated_at = now()
    from ranked r
    where ss.season_id = v_match.season_id and ss.team_id = r.team_id;

    select count(*) into v_group_matches_open
    from public.season_matches
    where season_id = v_match.season_id
      and stage_type = 'group'
      and status <> 'completed';

    if v_group_matches_open = 0 then
      -- Group A winner vs Group B runner-up; Group B winner vs Group A runner-up.
      update public.season_matches m
      set home_team_id = (
            select t.id from public.season_teams t
            join public.season_standings ss on ss.season_id=t.season_id and ss.team_id=t.id
            where t.season_id=v_match.season_id and t.group_name='A'
            order by ss.rank_position asc, t.sort_order asc limit 1
          ),
          away_team_id = (
            select t.id from public.season_teams t
            join public.season_standings ss on ss.season_id=t.season_id and ss.team_id=t.id
            where t.season_id=v_match.season_id and t.group_name='B'
            order by ss.rank_position asc, t.sort_order asc offset 1 limit 1
          )
      where m.season_id=v_match.season_id
        and m.stage_type='semifinal'
        and m.home_qualifier='A1' and m.away_qualifier='B2';

      update public.season_matches m
      set home_team_id = (
            select t.id from public.season_teams t
            join public.season_standings ss on ss.season_id=t.season_id and ss.team_id=t.id
            where t.season_id=v_match.season_id and t.group_name='B'
            order by ss.rank_position asc, t.sort_order asc limit 1
          ),
          away_team_id = (
            select t.id from public.season_teams t
            join public.season_standings ss on ss.season_id=t.season_id and ss.team_id=t.id
            where t.season_id=v_match.season_id and t.group_name='A'
            order by ss.rank_position asc, t.sort_order asc offset 1 limit 1
          )
      where m.season_id=v_match.season_id
        and m.stage_type='semifinal'
        and m.home_qualifier='B1' and m.away_qualifier='A2';
    end if;
  end if;

  -- Once both semifinals are complete, fill the third-place and final fixtures.
  if v_match.stage_type = 'semifinal' then
    select count(*) into v_semifinals_open
    from public.season_matches
    where season_id=v_match.season_id
      and stage_type='semifinal'
      and status <> 'completed';

    if v_semifinals_open = 0 then
      select home_team_id, away_team_id, winner_team_id
        into v_sf1_home, v_sf1_away, v_sf1_winner
      from public.season_matches
      where season_id=v_match.season_id and stage_type='semifinal'
        and home_qualifier='A1' and away_qualifier='B2'
      limit 1;

      select home_team_id, away_team_id, winner_team_id
        into v_sf2_home, v_sf2_away, v_sf2_winner
      from public.season_matches
      where season_id=v_match.season_id and stage_type='semifinal'
        and home_qualifier='B1' and away_qualifier='A2'
      limit 1;

      if v_sf1_winner is null or v_sf2_winner is null then
        raise exception 'Không xác định được đội đi tiếp từ hai trận bán kết.';
      end if;

      v_loser_id := case when v_sf1_winner=v_sf1_home then v_sf1_away else v_sf1_home end;
      v_winner_id := case when v_sf2_winner=v_sf2_home then v_sf2_away else v_sf2_home end;

      update public.season_matches
      set home_team_id=v_loser_id, away_team_id=v_winner_id
      where season_id=v_match.season_id
        and stage_type='third_place';

      select case when v_sf1_winner=v_sf1_home then v_sf1_home else v_sf1_away end
        into v_sf1_home;
      select case when v_sf2_winner=v_sf2_home then v_sf2_home else v_sf2_away end
        into v_sf2_home;

      update public.season_matches
      set home_team_id=v_sf1_home, away_team_id=v_sf2_home
      where season_id=v_match.season_id
        and stage_type='final';
    end if;
  end if;

  update public.seasons set is_published=true, updated_at=now()
  where id=v_match.season_id;
end;
$$;

revoke all on function public.admin_complete_season_match(uuid, uuid) from public;
grant execute on function public.admin_complete_season_match(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
