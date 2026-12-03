-- Cabin interior: objects belong to a scene ('outside' or 'cabin'), and floor-layer items
-- (rugs) can sit under furniture and be walked over.

alter table private.items
  add column scene text not null default 'outside' check (scene in ('outside', 'cabin')),
  add column layer text not null default 'object' check (layer in ('object', 'floor'));

alter table private.village_objects
  add column scene text not null default 'outside' check (scene in ('outside', 'cabin'));

alter table private.starter_objects
  add column scene text not null default 'outside' check (scene in ('outside', 'cabin'));

/** Grid size of a scene in a village. */
create function private.scene_size(p_village uuid, p_scene text)
returns int[] language sql stable set search_path = '' as $$
  select case when p_scene = 'cabin'
    then array[(private.setting('cabin') -> 'size' ->> 0)::int, (private.setting('cabin') -> 'size' ->> 1)::int]
    else array[v.size_w, v.size_d]
  end
  from private.villages v where v.id = p_village
$$;

/**
 * Can `p_item` go at (p_i, p_j) in its scene? null when allowed, else an error code.
 * Furniture may not overlap furniture and must keep every free tile reachable;
 * floor items (rugs) may not overlap other floor items and never block the way.
 */
create or replace function private.placement_error(p_village uuid, p_item text, p_i int, p_j int)
returns text language plpgsql stable set search_path = '' as $$
declare
  it record;
  o record;
  sz int[];
  w int; d int;
  occ boolean[];
  seen boolean[];
  queue int[];
  head int := 1;
  total_free int := 0;
  reached int := 0;
  start int := 0;
  k int; ci int; cj int; ni int; nj int; nk int;
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
  sz := private.scene_size(p_village, it.scene);
  w := sz[1]; d := sz[2];
  if p_i < 0 or p_j < 0 or p_i + it.fp_w > w or p_j + it.fp_d > d then
    return 'out_of_bounds';
  end if;

  occ := array_fill(false, array[w * d]);
  for o in
    select vo.i, vo.j, x.fp_w, x.fp_d
    from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = p_village and vo.scene = it.scene and x.layer = it.layer
  loop
    for dj in 0..o.fp_d - 1 loop
      for di in 0..o.fp_w - 1 loop
        if o.i + di < w and o.j + dj < d then
          occ[(o.j + dj) * w + (o.i + di) + 1] := true;
        end if;
      end loop;
    end loop;
  end loop;

  for dj in 0..it.fp_d - 1 loop
    for di in 0..it.fp_w - 1 loop
      k := (p_j + dj) * w + (p_i + di) + 1;
      if occ[k] then
        return 'occupied';
      end if;
      occ[k] := true;
    end loop;
  end loop;

  if it.layer = 'floor' then
    return null;
  end if;

  seen := array_fill(false, array[w * d]);
  for k in 1..w * d loop
    if not occ[k] then
      total_free := total_free + 1;
      if start = 0 then start := k; end if;
    end if;
  end loop;
  if total_free = 0 then
    return null;
  end if;
  queue := array[start];
  seen[start] := true;
  while head <= coalesce(array_length(queue, 1), 0) loop
    k := queue[head];
    head := head + 1;
    reached := reached + 1;
    ci := (k - 1) % w;
    cj := (k - 1) / w;
    for dd in 0..3 loop
      ni := ci + (array[1, -1, 0, 0])[dd + 1];
      nj := cj + (array[0, 0, 1, -1])[dd + 1];
      if ni >= 0 and nj >= 0 and ni < w and nj < d then
        nk := nj * w + ni + 1;
        if not occ[nk] and not seen[nk] then
          seen[nk] := true;
          queue := queue || nk;
        end if;
      end if;
    end loop;
  end loop;
  if reached < total_free then
    return 'blocks_path';
  end if;
  return null;
end $$;

create or replace function private.village_json(p_village uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'slug', v.slug,
    'name', v.name,
    'ownerNickname', p.nickname,
    'size', jsonb_build_array(v.size_w, v.size_d),
    'spawn', jsonb_build_array(v.spawn_i, v.spawn_j),
    'messageCount', v.message_count,
    'acceptsMessages', v.accepts_messages,
    'unlockAt', v.unlock_at,
    'isOwner', coalesce(v.owner_id = auth.uid(), false),
    'objects', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'item', o.item, 'at', jsonb_build_array(o.i, o.j), 'scene', o.scene) order by o.created_at, o.id)
      from private.village_objects o where o.village_id = v.id
    ), '[]'::jsonb),
    'ornaments', coalesce((
      select jsonb_agg(m.decoration order by m.created_at)
      from private.messages m where m.village_id = v.id
    ), '[]'::jsonb)
  )
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

create or replace function public.place_object(p_item text, p_i int, p_j int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  vid uuid;
  it record;
  err text;
  balance int;
  oid uuid;
begin
  select id into vid from private.villages where owner_id = uid for update;
  if vid is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select * into it from private.items where key = p_item;
  if it.key is null or it.price is null or it.fixed then
    return jsonb_build_object('ok', false, 'error', 'not_for_sale');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < it.price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  err := private.placement_error(vid, p_item, p_i, p_j);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;

  insert into private.village_objects (village_id, item, i, j, scene) values (vid, p_item, p_i, p_j, it.scene) returning id into oid;
  update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
  update private.villages set updated_at = now() where id = vid;

  return jsonb_build_object('ok', true, 'id', oid, 'snowflakes', balance);
end $$;

/** New villages get the starter layout of both scenes. */
create or replace function private.add_starter_objects(p_village uuid, p_scene text)
returns void language sql volatile set search_path = '' as $$
  insert into private.village_objects (village_id, item, i, j, scene)
  select p_village, s.item, s.i, s.j, s.scene from private.starter_objects s
  where p_scene is null or s.scene = p_scene
$$;

create or replace function public.create_village(p_name text, p_nickname text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  name_check record;
  nick_check record;
  village jsonb := private.setting('starter_village');
  vid uuid;
  starter int := (private.setting('economy') ->> 'starterSnowflakes')::int;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  if exists (select 1 from private.villages where owner_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'already_exists');
  end if;
  p_name := btrim(coalesce(p_name, ''));
  p_nickname := btrim(coalesce(p_nickname, ''));
  if char_length(p_name) not between 1 and 20 or char_length(p_nickname) not between 1 and 12 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  select * into name_check from private.check_text(p_name, true);
  select * into nick_check from private.check_text(p_nickname, true);
  if name_check.verdict <> 'ok' or nick_check.verdict <> 'ok' then
    return jsonb_build_object('ok', false, 'error', 'bad_words');
  end if;

  insert into private.profiles (id, nickname, snowflakes)
  values (uid, p_nickname, starter)
  on conflict (id) do update set nickname = excluded.nickname;

  insert into private.villages (owner_id, slug, name, size_w, size_d, spawn_i, spawn_j, unlock_at)
  values (
    uid, private.new_slug(), p_name,
    (village -> 'size' ->> 0)::int, (village -> 'size' ->> 1)::int,
    (village -> 'spawn' ->> 0)::int, (village -> 'spawn' ->> 1)::int,
    (private.setting('unlock_at') #>> '{}')::timestamptz
  )
  returning id into vid;

  perform private.add_starter_objects(vid, null);

  insert into private.snowflake_ledger (user_id, delta, reason, ref_village)
  values (uid, starter, 'starter', vid);

  return jsonb_build_object('ok', true, 'village', public.my_village());
end $$;
