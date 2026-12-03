-- Storage box: putting things away keeps them (no selling back), and they come back out for free.
-- Things newly placed while decorating are bought all at once (place_objects).

create table private.inventory (
  user_id uuid not null references private.profiles (id) on delete cascade,
  item text not null references private.items (key) on delete cascade,
  count int not null check (count >= 0),
  primary key (user_id, item)
);
alter table private.inventory enable row level security;

create function private.inventory_json(p_user uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(item, count), '{}'::jsonb) from private.inventory where user_id = p_user and count > 0
$$;

/** Put one placed thing into the storage box. */
create function public.store_object(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  o record;
begin
  select vo.id, vo.item, x.fixed into o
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
  delete from private.village_objects where id = o.id;
  insert into private.inventory (user_id, item, count) values (uid, o.item, 1)
  on conflict (user_id, item) do update set count = private.inventory.count + 1;
  return jsonb_build_object('ok', true, 'inventory', private.inventory_json(uid));
end $$;

/** Put everything in one place (island or cabin) into the storage box. */
create function public.store_all(p_scene text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  vid uuid;
  n int;
begin
  select id into vid from private.villages where owner_id = uid for update;
  if vid is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  with gone as (
    delete from private.village_objects o using private.items x
    where o.village_id = vid and o.scene = p_scene and x.key = o.item and not x.fixed
    returning o.item
  ), counted as (
    select item, count(*)::int as c from gone group by item
  ), saved as (
    insert into private.inventory (user_id, item, count) select uid, item, c from counted
    on conflict (user_id, item) do update set count = private.inventory.count + excluded.count
    returning 1
  )
  select coalesce((select sum(c) from counted), 0)::int into n;
  return jsonb_build_object('ok', true, 'stored', n, 'inventory', private.inventory_json(uid));
end $$;

/** Old clients still call this: it now puts the thing away instead of selling it back. */
create or replace function public.remove_object(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  r jsonb := public.store_object(p_id);
begin
  return r || jsonb_build_object('refund', 0) || coalesce((select jsonb_build_object('snowflakes', snowflakes, 'bread', bread) from private.profiles where id = auth.uid()), '{}'::jsonb);
end $$;

/**
 * Place several things at once (everything newly placed while decorating). Things in the storage
 * box come out first and cost nothing; the rest are bought. All or nothing.
 * p_list: [{ "item": "sofa", "i": 1, "j": 4, "rot": 0 }, ...]
 */
create function public.place_objects(p_list jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  vid uuid;
  el jsonb;
  it record;
  rot int;
  taken jsonb := '{}'::jsonb;
  have int;
  need_snow int := 0;
  need_bread int := 0;
  balance int;
  bread_left int;
  ids jsonb := '[]'::jsonb;
  err text;
  oid uuid;
  k int := 0;
begin
  select id into vid from private.villages where owner_id = uid for update;
  if vid is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if jsonb_typeof(p_list) is distinct from 'array' or jsonb_array_length(p_list) not between 1 and 80 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;

  -- what will it cost? (storage first)
  for el in select value from jsonb_array_elements(p_list) loop
    select * into it from private.items where key = el ->> 'item';
    if it.key is null or it.price is null or it.fixed then
      return jsonb_build_object('ok', false, 'error', 'not_for_sale');
    end if;
    rot := coalesce((el ->> 'rot')::int, 0);
    if rot not between 0 and 3 or (rot <> 0 and not it.rotatable) then
      return jsonb_build_object('ok', false, 'error', 'invalid_input');
    end if;
    have := coalesce((select count from private.inventory where user_id = uid and item = it.key), 0) - coalesce((taken ->> it.key)::int, 0);
    if have > 0 then
      taken := jsonb_set(taken, array[it.key], to_jsonb(coalesce((taken ->> it.key)::int, 0) + 1));
    elsif it.currency = 'bread' then
      need_bread := need_bread + it.price;
    else
      need_snow := need_snow + it.price;
    end if;
  end loop;
  select snowflakes, bread into balance, bread_left from private.profiles where id = uid for update;
  if balance < need_snow then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  if bread_left < need_bread then
    return jsonb_build_object('ok', false, 'error', 'not_enough_bread');
  end if;

  -- place them; a bad spot anywhere undoes the lot
  begin
    for el in select value from jsonb_array_elements(p_list) loop
      k := k + 1;
      select * into it from private.items where key = el ->> 'item';
      rot := coalesce((el ->> 'rot')::int, 0);
      err := private.placement_error(vid, it.key, (el ->> 'i')::int, (el ->> 'j')::int, rot);
      if err is not null then
        raise exception 'sobok:%:%', err, k;
      end if;
      insert into private.village_objects (village_id, item, i, j, scene, rot)
      values (vid, it.key, (el ->> 'i')::int, (el ->> 'j')::int, it.scene, rot) returning id into oid;
      ids := ids || to_jsonb(oid);
      update private.inventory set count = count - 1 where user_id = uid and item = it.key and count > 0;
      if not found then
        if it.currency = 'bread' then
          update private.profiles set bread = bread - it.price where id = uid;
          insert into private.bread_ledger (user_id, kind, delta, ref_id) values (uid, 'buy', -it.price, oid);
        else
          update private.profiles set snowflakes = snowflakes - it.price where id = uid;
          insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
        end if;
      end if;
    end loop;
  exception when raise_exception then
    return jsonb_build_object('ok', false, 'error', split_part(sqlerrm, ':', 2), 'index', split_part(sqlerrm, ':', 3)::int - 1);
  end;
  update private.villages set updated_at = now() where id = vid;
  select snowflakes, bread into balance, bread_left from private.profiles where id = uid;
  return jsonb_build_object('ok', true, 'ids', ids, 'snowflakes', balance, 'bread', bread_left, 'inventory', private.inventory_json(uid));
end $$;

-- the owner's own view carries the storage box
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
         'inventory', private.inventory_json(p.id),
         'ownedCosmetics', coalesce((select jsonb_agg(c.slot || ':' || c.key order by c.created_at) from private.owned_cosmetics c where c.user_id = p.id), '[]'::jsonb))
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

revoke all on function public.store_object(uuid), public.store_all(text), public.place_objects(jsonb) from public, anon, authenticated;
grant execute on function public.store_object(uuid), public.store_all(text), public.place_objects(jsonb) to authenticated;
