-- Move a placed object to another tile in the same place (island or cabin). Free; keeps its turn.

create function public.move_object(p_id uuid, p_i int, p_j int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  o record;
  err text;
begin
  select vo.id, vo.village_id, vo.item, vo.rot into o
  from private.village_objects vo
  join private.villages v on v.id = vo.village_id
  where vo.id = p_id and v.owner_id = auth.uid()
  for update of vo;
  if o.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if p_i is null or p_j is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  err := private.placement_error(o.village_id, o.item, p_i, p_j, o.rot, o.id);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  update private.village_objects set i = p_i, j = p_j where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.move_object(uuid, int, int) from public, anon, authenticated;
grant execute on function public.move_object(uuid, int, int) to authenticated;
