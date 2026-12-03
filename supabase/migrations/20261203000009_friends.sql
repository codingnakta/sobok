-- Villages you have visited, and the ones you marked as friends. Only for signed-in owners.

create table private.village_links (
  user_id uuid not null references private.profiles (id) on delete cascade,
  village_id uuid not null references private.villages (id) on delete cascade,
  is_friend boolean not null default false,
  last_visit_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, village_id)
);
create index village_links_recent_idx on private.village_links (user_id, last_visit_at desc);
alter table private.village_links enable row level security;

/** Remember that the signed-in owner looked at this village. Returns whether it is a friend. */
create function public.record_visit(p_slug text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v record;
  friend boolean;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select id, owner_id into v from private.villages where slug = lower(p_slug) and is_public;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = uid then
    return jsonb_build_object('ok', true, 'isFriend', false);
  end if;
  insert into private.village_links (user_id, village_id, last_visit_at) values (uid, v.id, now())
  on conflict (user_id, village_id) do update set last_visit_at = now()
  returning is_friend into friend;
  -- keep the history short: the 100 most recent visits, plus every friend
  delete from private.village_links l
  where l.user_id = uid and not l.is_friend
    and l.village_id not in (
      select village_id from private.village_links
      where user_id = uid and not is_friend order by last_visit_at desc nulls last limit 100
    );
  return jsonb_build_object('ok', true, 'isFriend', friend);
end $$;

/** Add or remove a village from your friends. */
create function public.set_friend(p_slug text, p_on boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v record;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select id, owner_id into v from private.villages where slug = lower(p_slug);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = uid then
    return jsonb_build_object('ok', false, 'error', 'own_village');
  end if;
  insert into private.village_links (user_id, village_id, is_friend) values (uid, v.id, coalesce(p_on, false))
  on conflict (user_id, village_id) do update set is_friend = coalesce(p_on, false);
  return jsonb_build_object('ok', true, 'isFriend', coalesce(p_on, false));
end $$;

/** Friends first, then recently visited. Villages that went private are left out. */
create function public.village_list()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.is_friend desc, x.seen desc), '[]'::jsonb)
  from (
    select l.is_friend, coalesce(l.last_visit_at, l.created_at) as seen,
      jsonb_build_object(
        'slug', v.slug,
        'name', v.name,
        'ownerNickname', p.nickname,
        'messageCount', v.message_count,
        'isFriend', l.is_friend,
        'lastVisitAt', l.last_visit_at
      ) as item
    from private.village_links l
    join private.villages v on v.id = l.village_id and v.is_public
    join private.profiles p on p.id = v.owner_id
    where l.user_id = auth.uid()
    order by l.is_friend desc, seen desc
    limit 100
  ) x
$$;

revoke all on function public.record_visit(text), public.set_friend(text, boolean), public.village_list() from public, anon, authenticated;
grant execute on function public.record_visit(text), public.set_friend(text, boolean), public.village_list() to authenticated;
