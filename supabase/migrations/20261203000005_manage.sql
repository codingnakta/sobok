-- Village management: the owner sees their own settings, and can delete their account.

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
  -- settings only the owner needs
  || case when v.owner_id = auth.uid()
       then jsonb_build_object('isPublic', v.is_public, 'acceptsRandom', v.accepts_random)
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

/**
 * Delete the signed-in account. The profile, village, its objects, the letters it received
 * and the snowflake history go with it (foreign keys cascade). Letters this account sent to
 * other villages stay with their recipients, without any link back to the account.
 */
create function public.delete_account()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  update private.messages set sender_user_id = null, sender_key = 'deleted' where sender_user_id = uid or sender_key = 'u:' || uid::text;
  delete from auth.users where id = uid;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.delete_account() from public, anon, authenticated;
grant execute on function public.delete_account() to authenticated;
