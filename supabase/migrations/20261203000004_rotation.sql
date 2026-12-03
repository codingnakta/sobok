-- Rotation: objects can face 4 ways. Odd rotations swap the footprint.

alter table private.items add column rotatable boolean not null default false;
alter table private.village_objects add column rot smallint not null default 0 check (rot between 0 and 3);

drop function private.placement_error(uuid, text, int, int);

/**
 * Can `p_item`, turned `p_rot` quarter turns, go at (p_i, p_j) in its scene?
 * `p_exclude` ignores one existing object (used when rotating it in place).
 * Returns null when allowed, else out_of_bounds | occupied | blocks_path.
 */
create function private.placement_error(p_village uuid, p_item text, p_i int, p_j int, p_rot int default 0, p_exclude uuid default null)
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
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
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
    'ornaments', coalesce((
      select jsonb_agg(m.decoration order by m.created_at)
      from private.messages m where m.village_id = v.id
    ), '[]'::jsonb)
  )
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

drop function public.place_object(text, int, int);

create function public.place_object(p_item text, p_i int, p_j int, p_rot int default 0)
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
  if p_rot is null or p_rot not between 0 and 3 or (p_rot <> 0 and not it.rotatable) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < it.price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  err := private.placement_error(vid, p_item, p_i, p_j, p_rot);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;

  insert into private.village_objects (village_id, item, i, j, scene, rot) values (vid, p_item, p_i, p_j, it.scene, p_rot) returning id into oid;
  update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
  update private.villages set updated_at = now() where id = vid;

  return jsonb_build_object('ok', true, 'id', oid, 'snowflakes', balance);
end $$;

/** Turn an object you own to face another way, in place. Free. */
create function public.rotate_object(p_id uuid, p_rot int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  o record;
  err text;
begin
  select vo.id, vo.village_id, vo.item, vo.i, vo.j, x.rotatable into o
  from private.village_objects vo
  join private.villages v on v.id = vo.village_id
  join private.items x on x.key = vo.item
  where vo.id = p_id and v.owner_id = auth.uid()
  for update of vo;
  if o.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not o.rotatable or p_rot is null or p_rot not between 0 and 3 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  err := private.placement_error(o.village_id, o.item, o.i, o.j, p_rot, o.id);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  update private.village_objects set rot = p_rot where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.place_object(text, int, int, int), public.rotate_object(uuid, int) from public, anon, authenticated;
grant execute on function public.place_object(text, int, int, int), public.rotate_object(uuid, int) to authenticated;
