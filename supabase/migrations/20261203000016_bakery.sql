-- Bakery event: bake bread (a few a day), tuck one into a letter, and spend the bread friends
-- send you on things that can only be bought with bread.

alter table private.items add column currency text not null default 'snow' check (currency in ('snow', 'bread'));
alter table private.profiles
  add column bread int not null default 0 check (bread >= 0),
  add column bread_oven jsonb not null default '{}'::jsonb;
alter table private.messages add column bread text;

create table private.bread_ledger (
  id bigserial primary key,
  user_id uuid not null references private.profiles (id) on delete cascade,
  -- bake/send change the oven (bread to give, by type); receive/buy/refund change bread to spend
  kind text not null check (kind in ('bake', 'send', 'receive', 'buy', 'refund', 'admin')),
  bread_type text,
  delta int not null,
  ref_id uuid,
  created_at timestamptz not null default now()
);
create index bread_ledger_user_idx on private.bread_ledger (user_id, created_at);
alter table private.bread_ledger enable row level security;

create function private.baked_today(p_user uuid)
returns int language sql stable set search_path = '' as $$
  select count(*)::int from private.bread_ledger
  where user_id = p_user and kind = 'bake'
    and created_at > date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
$$;

/** How the bakery looks for the signed-in owner. */
create function public.bakery_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'oven', p.bread_oven,
    'bread', p.bread,
    'bakedToday', private.baked_today(p.id),
    'dailyBakes', (private.setting('bakery') ->> 'dailyBakes')::int
  )
  from private.profiles p where p.id = auth.uid()
$$;

/** Bake one bread of a kind. A few a day (Korean time). */
create function public.bake_bread(p_type text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cfg jsonb := private.setting('bakery');
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if p_type is null or not (cfg -> 'types') @> to_jsonb(p_type) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  perform 1 from private.profiles where id = uid for update;
  if private.baked_today(uid) >= (cfg ->> 'dailyBakes')::int then
    return jsonb_build_object('ok', false, 'error', 'bake_limit');
  end if;
  update private.profiles
  set bread_oven = jsonb_set(bread_oven, array[p_type], to_jsonb(coalesce((bread_oven ->> p_type)::int, 0) + 1))
  where id = uid;
  insert into private.bread_ledger (user_id, kind, bread_type, delta) values (uid, 'bake', p_type, 1);
  return jsonb_build_object('ok', true) || public.bakery_status();
end $$;

/** Move one bread from the sender's oven to the receiver's bread, tied to a letter. */
create function private.give_bread(p_from uuid, p_to uuid, p_message uuid, p_type text)
returns boolean language plpgsql volatile set search_path = '' as $$
declare
  have int;
begin
  select coalesce((bread_oven ->> p_type)::int, 0) into have from private.profiles where id = p_from for update;
  if coalesce(have, 0) < 1 then
    return false;
  end if;
  update private.profiles set bread_oven = jsonb_set(bread_oven, array[p_type], to_jsonb(have - 1)) where id = p_from;
  update private.profiles set bread = bread + 1 where id = p_to;
  update private.messages set bread = p_type where id = p_message;
  insert into private.bread_ledger (user_id, kind, bread_type, delta, ref_id) values
    (p_from, 'send', p_type, -1, p_message),
    (p_to, 'receive', p_type, 1, p_message);
  return true;
end $$;

create function private.can_give_bread(p_type text)
returns text language plpgsql stable set search_path = '' as $$
begin
  if p_type is null then
    return null;
  end if;
  if auth.uid() is null or not exists (select 1 from private.profiles where id = auth.uid()) then
    return 'no_village';
  end if;
  if coalesce((select (bread_oven ->> p_type)::int from private.profiles where id = auth.uid()), 0) < 1 then
    return 'no_bread';
  end if;
  return null;
end $$;

drop function public.send_letter(text, text, text, boolean, text, text);
create function public.send_letter(
  p_slug text,
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text default null,
  p_bread text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
  err text;
  result jsonb;
  mid uuid;
begin
  select id, owner_id into v from private.villages where slug = lower(p_slug);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'own_village');
  end if;
  err := private.can_give_bread(p_bread);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  result := private.deliver_letter(v.id, 'link', p_sender_name, p_content, p_anonymous, p_decoration, p_kind);
  if p_bread is not null and (result ->> 'ok')::boolean then
    select id into mid from private.messages where village_id = v.id and sender_user_id = auth.uid() order by created_at desc limit 1;
    if private.give_bread(auth.uid(), v.owner_id, mid, p_bread) then
      result := result || jsonb_build_object('bread', p_bread);
    end if;
  end if;
  return result;
end $$;

drop function public.send_random_letter(text, text, boolean, text, text);
create function public.send_random_letter(
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text default null,
  p_bread text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  skey text := private.sender_key();
  pick record;
  result jsonb;
  err text;
  mid uuid;
begin
  err := private.can_give_bread(p_bread);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  select v.id, v.slug, v.name, v.owner_id, p.nickname into pick
  from private.villages v
  join private.profiles p on p.id = v.owner_id
  where v.accepts_random and v.accepts_messages and v.is_public
    and v.owner_id is distinct from auth.uid()
    and not exists (
      select 1 from private.messages m
      where m.village_id = v.id and m.sender_key = skey and m.created_at > now() - interval '3 days'
    )
  order by v.message_count + floor(random() * 4), random()
  limit 1;

  if pick.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_receiver');
  end if;

  result := private.deliver_letter(pick.id, 'random', p_sender_name, p_content, p_anonymous, p_decoration, p_kind);
  if (result ->> 'ok')::boolean then
    result := result || jsonb_build_object('village', jsonb_build_object('slug', pick.slug, 'name', pick.name, 'ownerNickname', pick.nickname));
    if p_bread is not null then
      select id into mid from private.messages where village_id = pick.id and sender_user_id = auth.uid() order by created_at desc limit 1;
      if private.give_bread(auth.uid(), pick.owner_id, mid, p_bread) then
        result := result || jsonb_build_object('bread', p_bread);
      end if;
    end if;
  end if;
  return result;
end $$;

-- buying and removing: some things cost bread instead of snowflakes
create or replace function public.place_object(p_item text, p_i int, p_j int, p_rot int default 0)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  vid uuid;
  it record;
  err text;
  balance int;
  bread_left int;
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
  select snowflakes, bread into balance, bread_left from private.profiles where id = uid for update;
  if (it.currency = 'bread' and bread_left < it.price) then
    return jsonb_build_object('ok', false, 'error', 'not_enough_bread');
  end if;
  if (it.currency = 'snow' and balance < it.price) then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  err := private.placement_error(vid, p_item, p_i, p_j, p_rot);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;

  insert into private.village_objects (village_id, item, i, j, scene, rot) values (vid, p_item, p_i, p_j, it.scene, p_rot) returning id into oid;
  if it.currency = 'bread' then
    update private.profiles set bread = bread - it.price where id = uid returning bread into bread_left;
    insert into private.bread_ledger (user_id, kind, delta, ref_id) values (uid, 'buy', -it.price, oid);
  else
    update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
    insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
  end if;
  update private.villages set updated_at = now() where id = vid;

  return jsonb_build_object('ok', true, 'id', oid, 'snowflakes', balance, 'bread', bread_left);
end $$;

create or replace function public.remove_object(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  o record;
  refund int;
  balance int;
  bread_left int;
begin
  select vo.id, vo.item, vo.village_id, x.price, x.fixed, x.currency into o
  from private.village_objects vo
  join private.villages v on v.id = vo.village_id
  join private.items x on x.key = vo.item
  where vo.id = p_id and v.owner_id = uid
  for update of vo;
  if o.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if o.fixed then
    return jsonb_build_object('ok', false, 'error', 'fixed');
  end if;
  refund := floor(coalesce(o.price, 0) * (private.setting('economy') ->> 'refundRate')::numeric);
  delete from private.village_objects where id = o.id;
  if o.currency = 'bread' then
    update private.profiles set bread = bread + refund where id = uid returning snowflakes, bread into balance, bread_left;
    if refund > 0 then
      insert into private.bread_ledger (user_id, kind, delta, ref_id) values (uid, 'refund', refund, o.id);
    end if;
  else
    update private.profiles set snowflakes = snowflakes + refund where id = uid returning snowflakes, bread into balance, bread_left;
    if refund > 0 then
      insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, refund, 'refund', o.id, o.village_id);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'refund', refund, 'currency', o.currency, 'snowflakes', balance, 'bread', bread_left);
end $$;

-- arrivals: bread joins gifts in the "while you were away" notes (the sender stays a secret till Christmas)
create or replace function public.new_gifts()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  since timestamptz;
  result jsonb;
begin
  if uid is null then
    return '[]'::jsonb;
  end if;
  select gifts_seen_at into since from private.profiles where id = uid for update;
  if since is null then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(x.item order by x.at), '[]'::jsonb) into result
  from (
    select r.created_at as at, jsonb_build_object(
             'from', case when r.reason = 'admin' then '소복소복' else coalesce(sp.nickname, '누군가') end,
             'amount', r.delta,
             'at', r.created_at) as item
    from private.snowflake_ledger r
    left join private.snowflake_ledger s on s.ref_id = r.ref_id and s.reason = 'gift_sent'
    left join private.profiles sp on sp.id = s.user_id
    where r.user_id = uid and r.reason in ('gift_received', 'admin') and r.created_at > since
    union all
    select b.created_at, jsonb_build_object('from', '누군가', 'bread', b.bread_type, 'amount', b.delta, 'at', b.created_at)
    from private.bread_ledger b
    where b.user_id = uid and b.kind = 'receive' and b.created_at > since
  ) x;
  update private.profiles set gifts_seen_at = now() where id = uid;
  return result;
end $$;

-- the owner's own view carries how much bread they can spend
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
       then jsonb_build_object('isPublic', v.is_public, 'acceptsRandom', v.accepts_random, 'isAdmin', p.is_admin,
         'look', p.look,
         'bread', p.bread,
         'ownedCosmetics', coalesce((select jsonb_agg(c.slot || ':' || c.key order by c.created_at) from private.owned_cosmetics c where c.user_id = p.id), '[]'::jsonb))
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

revoke all on function public.bakery_status(), public.bake_bread(text) from public, anon, authenticated;
grant execute on function public.bakery_status(), public.bake_bread(text) to authenticated;
revoke all on function public.send_letter(text, text, text, boolean, text, text, text), public.send_random_letter(text, text, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.send_letter(text, text, text, boolean, text, text, text), public.send_random_letter(text, text, boolean, text, text, text) to anon, authenticated;
