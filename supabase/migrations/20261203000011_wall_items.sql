-- Wall decorations for the cabin (wreaths, pictures, clocks). They hang on the two back walls,
-- never block walking, and moving one can switch it to the other wall.

alter table private.items drop constraint items_layer_check;
alter table private.items add constraint items_layer_check check (layer in ('object', 'floor', 'wall'));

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
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
  -- wall decorations: one per wall spot, only where the back walls have no window or door
  if it.layer = 'wall' then
    if not (
      (p_rot = 0 and p_j = 0 and (private.setting('cabin') -> 'wallSlots' -> 'back') @> to_jsonb(p_i))
      or (p_rot = 3 and p_i = 0 and (private.setting('cabin') -> 'wallSlots' -> 'left') @> to_jsonb(p_j))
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

drop function public.move_object(uuid, int, int);

/** Move a placed object; `p_rot` may change its turn at the same time (wall items switching walls). */
create function public.move_object(p_id uuid, p_i int, p_j int, p_rot int default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  o record;
  err text;
  turn int;
begin
  select vo.id, vo.village_id, vo.item, vo.rot, x.rotatable into o
  from private.village_objects vo
  join private.villages v on v.id = vo.village_id
  join private.items x on x.key = vo.item
  where vo.id = p_id and v.owner_id = auth.uid()
  for update of vo;
  if o.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  turn := coalesce(p_rot, o.rot);
  if p_i is null or p_j is null or turn not between 0 and 3 or (turn <> o.rot and not o.rotatable) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  err := private.placement_error(o.village_id, o.item, p_i, p_j, turn, o.id);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  update private.village_objects set i = p_i, j = p_j, rot = turn where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.move_object(uuid, int, int, int) from public, anon, authenticated;
grant execute on function public.move_object(uuid, int, int, int) to authenticated;
