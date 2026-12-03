-- The mailbox says which bread came with each letter.

create or replace function public.mailbox()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v record;
begin
  select id, unlock_at, message_count into v from private.villages where owner_id = auth.uid();
  if v.id is null then
    return null;
  end if;
  if now() < v.unlock_at then
    return jsonb_build_object('locked', true, 'unlockAt', v.unlock_at, 'serverTime', now(), 'count', v.message_count);
  end if;
  return jsonb_build_object(
    'locked', false,
    'unlockAt', v.unlock_at,
    'serverTime', now(),
    'count', v.message_count,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'senderName', case when m.is_anonymous then null else m.sender_name end,
        'content', m.content,
        'decoration', m.decoration,
        'kind', m.kind,
        'source', m.source,
        'isRead', m.is_read,
        'createdAt', m.created_at,
        'bread', m.bread
      ) order by m.created_at)
      from private.messages m where m.village_id = v.id and m.status = 'visible'
    ), '[]'::jsonb)
  );
end $$;
