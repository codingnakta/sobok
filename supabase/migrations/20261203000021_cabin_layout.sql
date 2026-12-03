-- A cabin room that can grow (one tile each way, for snowflakes) and whose door and windows can move.
-- Windows and the door sit on the two back walls: the door on the back wall (j = 0), windows on either.

alter table private.villages
  add column cabin_size int not null default 6 check (cabin_size between 4 and 12),
  add column cabin_door int not null default 4,
  add column cabin_windows jsonb not null default '{"back":[1,2],"left":[3,4]}'::jsonb;

create or replace function private.scene_size(p_village uuid, p_scene text)
returns int[] language sql stable set search_path = '' as $$
  select case when p_scene = 'cabin' then array[v.cabin_size, v.cabin_size] else array[v.size_w, v.size_d] end
  from private.villages v where v.id = p_village
$$;

create or replace function private.placement_error(p_village uuid, p_item text, p_i int, p_j int, p_rot int default 0, p_exclude uuid default null)
returns text language plpgsql stable set search_path = '' as $$
declare
  it record;
  o record;
  sz int[];
  w int; d int;
  fw int; fd int;
  occ boolean[];
  seen boolean[];
  queue int[];
  head int := 1;
  total_free int := 0;
  reached int := 0;
  start int := 0;
  k int; ci int; cj int; ni int; nj int; nk int;
  cab record;
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
  select cabin_size, cabin_door,
    array(select x::int from jsonb_array_elements_text(cabin_windows -> 'back') x) as back,
    array(select x::int from jsonb_array_elements_text(cabin_windows -> 'left') x) as lft
  into cab from private.villages where id = p_village;
  -- wall decorations: one per wall spot, only where the back walls have no window or door
  if it.layer = 'wall' then
    if not (
      (p_rot = 0 and p_j = 0 and p_i between 0 and cab.cabin_size - 1 and p_i <> cab.cabin_door and not p_i = any(cab.back))
      or (p_rot = 3 and p_i = 0 and p_j between 0 and cab.cabin_size - 1 and not p_j = any(cab.lft))
    ) then
      return 'not_on_wall';
    end if;
    if exists (
      select 1 from private.village_objects vo join private.items x on x.key = vo.item
      where vo.village_id = p_village and vo.scene = it.scene and x.layer = 'wall'
        and vo.i = p_i and vo.j = p_j and vo.rot = p_rot and vo.id is distinct from p_exclude
    ) then
      return 'occupied';
    end if;
    return null;
  end if;
  fw := case when p_rot % 2 = 1 then it.fp_d else it.fp_w end;
  fd := case when p_rot % 2 = 1 then it.fp_w else it.fp_d end;
  sz := private.scene_size(p_village, it.scene);
  w := sz[1]; d := sz[2];
  if p_i < 0 or p_j < 0 or p_i + fw > w or p_j + fd > d then
    return 'out_of_bounds';
  end if;

  occ := array_fill(false, array[w * d]);
  for o in
    select vo.i, vo.j,
      case when vo.rot % 2 = 1 then x.fp_d else x.fp_w end as ow,
      case when vo.rot % 2 = 1 then x.fp_w else x.fp_d end as od
    from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = p_village and vo.scene = it.scene and x.layer = it.layer
      and vo.id is distinct from p_exclude
  loop
    for dj in 0..o.od - 1 loop
      for di in 0..o.ow - 1 loop
        if o.i + di < w and o.j + dj < d then
          occ[(o.j + dj) * w + (o.i + di) + 1] := true;
        end if;
      end loop;
    end loop;
  end loop;

  for dj in 0..fd - 1 loop
    for di in 0..fw - 1 loop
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

  -- the floor tile in front of the cabin door stays clear, or nobody could get out
  if it.scene = 'cabin' and p_j = 0 and cab.cabin_door between p_i and p_i + fw - 1 then
    return 'blocks_door';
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
      select jsonb_agg(jsonb_build_object('id', o.id, 'item', o.item, 'at', jsonb_build_array(o.i, o.j), 'scene', o.scene, 'rot', o.rot)
        order by o.created_at, o.id)
      from private.village_objects o where o.village_id = v.id
    ), '[]'::jsonb),
    'cabin', jsonb_build_object('size', v.cabin_size, 'door', v.cabin_door, 'windows', v.cabin_windows),
    'ornaments', coalesce((
      select jsonb_agg(m.decoration order by m.created_at)
      from private.messages m where m.village_id = v.id
    ), '[]'::jsonb)
  )
  -- settings only the owner needs
  || case when v.owner_id = auth.uid()
       then jsonb_build_object('isPublic', v.is_public, 'acceptsRandom', v.accepts_random, 'isAdmin', p.is_admin,
         'look', p.look,
         'bread', p.bread,
         'inventory', private.inventory_json(p.id),
         'ownedCosmetics', coalesce((select jsonb_agg(c.slot || ':' || c.key order by c.created_at) from private.owned_cosmetics c where c.user_id = p.id), '[]'::jsonb))
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;


create function public.expand_cabin()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  economy jsonb := private.setting('economy');
  price int := (economy ->> 'cabinExpandPrice')::int;
  max_size int := (economy ->> 'maxCabinSize')::int;
  v record;
  balance int;
begin
  select id, cabin_size into v from private.villages where owner_id = uid for update;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if v.cabin_size >= max_size then
    return jsonb_build_object('ok', false, 'error', 'max_room');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  update private.profiles set snowflakes = snowflakes - price where id = uid returning snowflakes into balance;
  update private.villages set cabin_size = cabin_size + 1 where id = v.id;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_village) values (uid, -price, 'buy', v.id);
  return jsonb_build_object('ok', true, 'snowflakes', balance,
    'cabin', (select jsonb_build_object('size', cabin_size, 'door', cabin_door, 'windows', cabin_windows) from private.villages where id = v.id));
end $$;

/** Move the door (back wall) and choose which wall tiles have windows. Free. */
create function public.set_cabin_layout(p_door int, p_windows jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
  back int[];
  lft int[];
  n int;
begin
  select id, cabin_size into v from private.villages where owner_id = auth.uid() for update;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  n := v.cabin_size;
  if p_door is null or p_door < 0 or p_door >= n
    or p_windows is null or jsonb_typeof(p_windows) <> 'object'
    or jsonb_typeof(p_windows -> 'back') is distinct from 'array' or jsonb_typeof(p_windows -> 'left') is distinct from 'array'
    or exists (select 1 from jsonb_array_elements(p_windows -> 'back') e where jsonb_typeof(e) <> 'number')
    or exists (select 1 from jsonb_array_elements(p_windows -> 'left') e where jsonb_typeof(e) <> 'number')
  then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  back := array(select distinct (e #>> '{}')::numeric::int from jsonb_array_elements(p_windows -> 'back') e order by 1);
  lft := array(select distinct (e #>> '{}')::numeric::int from jsonb_array_elements(p_windows -> 'left') e order by 1);
  if cardinality(back) <> jsonb_array_length(p_windows -> 'back') or cardinality(lft) <> jsonb_array_length(p_windows -> 'left')
    or exists (select 1 from unnest(back || lft) k where k < 0 or k >= n)
    or p_door = any(back)
  then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  -- a decoration hangs where the window or door would go
  if exists (
    select 1 from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = v.id and vo.scene = 'cabin' and x.layer = 'wall'
      and case when vo.rot = 3 then vo.j = any(lft) else vo.i = p_door or vo.i = any(back) end
  ) then
    return jsonb_build_object('ok', false, 'error', 'wall_item_there');
  end if;
  -- furniture stands where the new door would open
  if exists (
    select 1 from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = v.id and vo.scene = 'cabin' and x.layer = 'object' and vo.j = 0
      and p_door between vo.i and vo.i + (case when vo.rot % 2 = 1 then x.fp_d else x.fp_w end) - 1
  ) then
    return jsonb_build_object('ok', false, 'error', 'door_blocked');
  end if;
  update private.villages
  set cabin_door = p_door, cabin_windows = jsonb_build_object('back', to_jsonb(back), 'left', to_jsonb(lft))
  where id = v.id;
  return jsonb_build_object('ok', true,
    'cabin', jsonb_build_object('size', n, 'door', p_door, 'windows', jsonb_build_object('back', to_jsonb(back), 'left', to_jsonb(lft))));
end $$;

revoke all on function public.expand_cabin(), public.set_cabin_layout(int, jsonb) from public, anon, authenticated;
grant execute on function public.expand_cabin(), public.set_cabin_layout(int, jsonb) to authenticated;
