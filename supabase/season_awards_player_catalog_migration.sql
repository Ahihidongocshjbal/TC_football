-- Truechip Football: link historical tournament awards to the shared player catalog.
-- Run AFTER seasons_admin_migration.sql and seasons_live_update_migration.sql.
begin;

alter table public.season_awards
  add column if not exists player_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'season_awards_player_fk'
      and conrelid = 'public.season_awards'::regclass
  ) then
    alter table public.season_awards
      add constraint season_awards_player_fk
      foreign key (player_id) references public.players(id) on delete set null;
  end if;
end;
$$;

-- Remove the old rule that allowed only one row of every award type.
alter table public.season_awards
  drop constraint if exists season_awards_one_per_type;

alter table public.season_awards
  drop constraint if exists season_awards_recipient_required;

alter table public.season_awards
  add constraint season_awards_recipient_required
  check (
    nullif(trim(coalesce(recipient_name, '')), '') is not null
    or team_id is not null
    or player_id is not null
  );

-- Convert old comma-separated top-scorer names into separate rows when every
-- name can be matched unambiguously to the shared player catalog.
do $$
declare
  v_award record;
  v_name text;
  v_names text[];
  v_player_id uuid;
  v_player_name text;
  v_photo_url text;
  v_sort_order integer;
begin
  for v_award in
    select id, season_id, recipient_name, sort_order
    from public.season_awards
    where award_type = 'top_scorer'
      and player_id is null
      and position(',' in coalesce(recipient_name, '')) > 0
  loop
    v_names := regexp_split_to_array(v_award.recipient_name, '[[:space:]]*,[[:space:]]*');

    if array_length(v_names, 1) > 1 and not exists (
      select 1
      from unnest(v_names) as names(name)
      where not exists (
        select 1
        from public.players p
        where lower(trim(p.display_name)) = lower(trim(names.name))
      )
    ) then
      v_sort_order := v_award.sort_order;

      foreach v_name in array v_names loop
        select p.id, p.display_name, p.photo_url
          into v_player_id, v_player_name, v_photo_url
        from public.players p
        where lower(trim(p.display_name)) = lower(trim(v_name))
        limit 1;

        if not exists (
          select 1 from public.season_awards a
          where a.season_id = v_award.season_id
            and a.award_type = 'top_scorer'
            and a.player_id = v_player_id
        ) then
          insert into public.season_awards
            (season_id, award_type, recipient_name, player_id, photo_url, sort_order)
          values
            (v_award.season_id, 'top_scorer', v_player_name, v_player_id, v_photo_url, v_sort_order);
          v_sort_order := v_sort_order + 1;
        end if;
      end loop;

      delete from public.season_awards where id = v_award.id;
    end if;
  end loop;
end;
$$;

-- Backfill IDs and current catalog photos for old single-name awards.
update public.season_awards a
set player_id = p.id,
    photo_url = coalesce(a.photo_url, p.photo_url)
from public.players p
where a.award_type in ('top_scorer', 'best_player', 'best_goalkeeper')
  and a.player_id is null
  and lower(regexp_replace(trim(a.recipient_name), '[[:space:]]+', ' ', 'g')) =
      lower(regexp_replace(trim(p.display_name), '[[:space:]]+', ' ', 'g'));

-- One winner per single-winner category; multiple distinct top scorers are allowed.
create unique index if not exists season_awards_one_champion_uidx
  on public.season_awards (season_id) where award_type = 'champion';
create unique index if not exists season_awards_one_best_player_uidx
  on public.season_awards (season_id) where award_type = 'best_player';
create unique index if not exists season_awards_one_best_goalkeeper_uidx
  on public.season_awards (season_id) where award_type = 'best_goalkeeper';
create unique index if not exists season_awards_top_scorer_player_uidx
  on public.season_awards (season_id, player_id)
  where award_type = 'top_scorer' and player_id is not null;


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
  v_award_player_id uuid;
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

  -- Vua phá lưới supports multiple players. Each award is linked to the shared player catalog.
  for v_row in
    select value from jsonb_array_elements(coalesce(p_payload->'awards'->'top_scorer_player_ids', '[]'::jsonb))
  loop
    begin
      v_award_player_id := (v_row #>> '{}')::uuid;
    exception when others then
      raise exception 'Vua phá lưới có cầu thủ không hợp lệ.';
    end;

    select display_name, photo_url
      into v_player_name, v_player_photo
    from public.players
    where id = v_award_player_id;

    if not found then
      raise exception 'Không tìm thấy cầu thủ vua phá lưới trong danh mục database.';
    end if;

    insert into public.season_awards (
      season_id, award_type, recipient_name, player_id, photo_url, sort_order
    ) values (
      v_season_id, 'top_scorer', v_player_name, v_award_player_id, v_player_photo, 1
    );
  end loop;

  -- Best player: optional, at most one.
  v_award_player_id := nullif(p_payload->'awards'->>'best_player_id', '')::uuid;
  if v_award_player_id is not null then
    select display_name, photo_url
      into v_player_name, v_player_photo
    from public.players
    where id = v_award_player_id;

    if not found then
      raise exception 'Không tìm thấy cầu thủ xuất sắc nhất trong danh mục database.';
    end if;

    insert into public.season_awards (
      season_id, award_type, recipient_name, player_id, photo_url, sort_order
    ) values (
      v_season_id, 'best_player', v_player_name, v_award_player_id, v_player_photo, 2
    );
  end if;

  -- Best goalkeeper: optional, at most one.
  v_award_player_id := nullif(p_payload->'awards'->>'best_goalkeeper_id', '')::uuid;
  if v_award_player_id is not null then
    select display_name, photo_url
      into v_player_name, v_player_photo
    from public.players
    where id = v_award_player_id;

    if not found then
      raise exception 'Không tìm thấy thủ môn xuất sắc nhất trong danh mục database.';
    end if;

    insert into public.season_awards (
      season_id, award_type, recipient_name, player_id, photo_url, sort_order
    ) values (
      v_season_id, 'best_goalkeeper', v_player_name, v_award_player_id, v_player_photo, 3
    );
  end if;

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
  v_best_player_photo text;
  v_best_gk_name text;
  v_best_gk_team uuid;
  v_best_gk_photo text;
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

  select p.display_name, sp.team_id, p.photo_url
  into v_best_player_name, v_best_player_team, v_best_player_photo
  from public.season_players sp
  join public.players p on p.id = sp.player_id
  where sp.season_id = p_season_id and sp.player_id = p_best_player_id
  limit 1;

  if v_best_player_name is null then
    raise exception 'Cầu thủ xuất sắc nhất phải thuộc danh sách cầu thủ của mùa giải.';
  end if;

  select p.display_name, sp.team_id, p.photo_url
  into v_best_gk_name, v_best_gk_team, v_best_gk_photo
  from public.season_players sp
  join public.players p on p.id = sp.player_id
  where sp.season_id = p_season_id and sp.player_id = p_best_goalkeeper_id
  limit 1;

  if v_best_gk_name is null then
    raise exception 'Thủ môn xuất sắc nhất phải thuộc danh sách cầu thủ của mùa giải.';
  end if;

  -- Replace the two single-winner rows explicitly. The awards table now allows
  -- multiple top scorers and therefore no longer has a blanket unique key by award_type.
  delete from public.season_awards
  where season_id = p_season_id
    and award_type in ('best_player', 'best_goalkeeper');

  insert into public.season_awards
    (season_id, award_type, recipient_name, player_id, team_id, photo_url, sort_order)
  values
    (p_season_id, 'best_player', v_best_player_name, p_best_player_id, v_best_player_team, v_best_player_photo, 1),
    (p_season_id, 'best_goalkeeper', v_best_gk_name, p_best_goalkeeper_id, v_best_gk_team, v_best_gk_photo, 2);

  update public.seasons
  set status = 'completed',
      end_date = coalesce(end_date, current_date),
      updated_at = now()
  where id = p_season_id;
end;
$$;

revoke all on function public.admin_finish_ongoing_season(uuid, uuid, uuid) from public;
grant execute on function public.admin_finish_ongoing_season(uuid, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
