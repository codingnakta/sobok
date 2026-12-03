-- Mailbox actions after the unlock time: mark as read, hide, report.
-- Like every other function, they check ownership and the server clock themselves.

create function private.owned_unlocked_message(p_id uuid)
returns uuid language sql stable set search_path = '' as $$
  select m.id
  from private.messages m
  join private.villages v on v.id = m.village_id
  where m.id = p_id and v.owner_id = auth.uid() and now() >= v.unlock_at
$$;

create function public.mark_read(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.owned_unlocked_message(p_id) is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  update private.messages set is_read = true where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

/** Hide a letter from the mailbox; with p_report it is also flagged for review. */
create function public.hide_message(p_id uuid, p_report boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.owned_unlocked_message(p_id) is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  update private.messages
  set status = case when coalesce(p_report, false) then 'reported' else 'hidden' end
  where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.mark_read(uuid), public.hide_message(uuid, boolean) from public, anon, authenticated;
grant execute on function public.mark_read(uuid), public.hide_message(uuid, boolean) to authenticated;
