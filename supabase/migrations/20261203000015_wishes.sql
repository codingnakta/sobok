-- Wishes to Santa. Only the person who made a wish can see it. From the unlock time (Christmas)
-- the app shows Santa's reply to each wish.

create table private.wishes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references private.profiles (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 100),
  created_at timestamptz not null default now()
);
create index wishes_user_idx on private.wishes (user_id, created_at);
alter table private.wishes enable row level security;

/** Make a wish (at most `maxWishes`, see the santa setting). */
create function public.make_wish(p_content text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  body text := btrim(coalesce(p_content, ''));
  lim int := coalesce((private.setting('santa') ->> 'maxWishes')::int, 5);
  wid uuid;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if char_length(body) < 1 or char_length(body) > 100 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  perform 1 from private.profiles where id = uid for update;
  if (select count(*) from private.wishes where user_id = uid) >= lim then
    return jsonb_build_object('ok', false, 'error', 'too_many_wishes');
  end if;
  insert into private.wishes (user_id, content) values (uid, body) returning id into wid;
  return jsonb_build_object('ok', true, 'id', wid);
end $$;

/** My wishes, oldest first, with the server's clock so the app knows when Christmas has come. */
create function public.my_wishes()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'serverTime', now(),
    'unlockAt', private.setting('unlock_at'),
    'wishes', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'content', w.content, 'createdAt', w.created_at) order by w.created_at)
      from private.wishes w where w.user_id = auth.uid()
    ), '[]'::jsonb)
  )
$$;

/** Take a wish back (only before Christmas; after that the reply has come). */
create function public.delete_wish(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if now() >= (private.setting('unlock_at') #>> '{}')::timestamptz then
    return jsonb_build_object('ok', false, 'error', 'too_late');
  end if;
  delete from private.wishes where id = p_id and user_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.make_wish(text), public.my_wishes(), public.delete_wish(uuid) from public, anon, authenticated;
grant execute on function public.make_wish(text), public.my_wishes(), public.delete_wish(uuid) to authenticated;
