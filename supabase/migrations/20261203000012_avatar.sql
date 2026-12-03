-- Dress-up for the character: hair, hair colour, outfit and hat. Bought with snowflakes.

create table private.cosmetics (
  slot text not null check (slot in ('hair', 'top', 'hat')),
  key text not null,
  price int not null check (price >= 0),
  primary key (slot, key)
);
alter table private.cosmetics enable row level security;

create table private.owned_cosmetics (
  user_id uuid not null references private.profiles (id) on delete cascade,
  slot text not null,
  key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, slot, key),
  foreign key (slot, key) references private.cosmetics (slot, key) on delete cascade
);
alter table private.owned_cosmetics enable row level security;

alter table private.profiles add column look jsonb not null default '{}'::jsonb;

-- the owner's own view carries their look and what they own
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
         'ownedCosmetics', coalesce((select jsonb_agg(c.slot || ':' || c.key order by c.created_at) from private.owned_cosmetics c where c.user_id = p.id), '[]'::jsonb))
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

/** Buy a hair style, outfit or hat. Free ones need no buying. */
create function public.buy_cosmetic(p_slot text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it record;
  balance int;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select slot, key, price into it from private.cosmetics where slot = p_slot and key = p_key;
  if it.key is null then
    return jsonb_build_object('ok', false, 'error', 'not_for_sale');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if it.price = 0 or exists (select 1 from private.owned_cosmetics where user_id = uid and slot = p_slot and key = p_key) then
    return jsonb_build_object('ok', true, 'snowflakes', balance);
  end if;
  if balance < it.price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
  insert into private.owned_cosmetics (user_id, slot, key) values (uid, p_slot, p_key);
  insert into private.snowflake_ledger (user_id, delta, reason) values (uid, -it.price, 'buy');
  return jsonb_build_object('ok', true, 'snowflakes', balance);
end $$;

/** Wear a look. Every part must be free or owned; the hair colour must be one of the offered colours. */
create function public.set_look(p_look jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s text;
  k text;
  colour text := p_look ->> 'hairColor';
  chosen jsonb := '{}'::jsonb;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  foreach s in array array['hair', 'top', 'hat'] loop
    k := p_look ->> s;
    if k is null or not exists (
      select 1 from private.cosmetics c where c.slot = s and c.key = k
        and (c.price = 0 or exists (select 1 from private.owned_cosmetics o where o.user_id = uid and o.slot = s and o.key = k))
    ) then
      return jsonb_build_object('ok', false, 'error', 'not_owned');
    end if;
    chosen := chosen || jsonb_build_object(s, k);
  end loop;
  if colour is null or not (private.setting('cosmetics') -> 'hairColors') @> to_jsonb(colour) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  chosen := chosen || jsonb_build_object('hairColor', colour);
  update private.profiles set look = chosen where id = uid;
  return jsonb_build_object('ok', true, 'look', chosen);
end $$;

revoke all on function public.buy_cosmetic(text, text), public.set_look(jsonb) from public, anon, authenticated;
grant execute on function public.buy_cosmetic(text, text), public.set_look(jsonb) to authenticated;
