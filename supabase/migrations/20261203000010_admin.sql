-- An operator account: unlimited snowflakes to give away. Set only by hand in the database.

alter table private.profiles add column is_admin boolean not null default false;

-- the owner's own view tells the app whether this is the operator account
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
       then jsonb_build_object('isPublic', v.is_public, 'acceptsRandom', v.accepts_random, 'isAdmin', p.is_admin)
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

create or replace function public.gift_snowflakes(p_slug text, p_amount int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  economy jsonb := private.setting('economy');
  lim int := (economy ->> 'giftDailyLimit')::int;
  v record;
  balance int;
  given int;
  gid uuid := gen_random_uuid();
  admin boolean;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  if not exists (select 1 from private.villages where owner_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select id, owner_id into v from private.villages where slug = lower(p_slug);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = uid then
    return jsonb_build_object('ok', false, 'error', 'own_village');
  end if;
  select is_admin into admin from private.profiles where id = uid;
  if admin then
    -- the operator's snowflakes never run out: any amount (up to 10000 at a time), no daily limit
    if p_amount is null or p_amount < 1 or p_amount > 10000 then
      return jsonb_build_object('ok', false, 'error', 'invalid_input');
    end if;
    update private.profiles set snowflakes = snowflakes + p_amount where id = v.owner_id;
    insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values
      (uid, 0, 'gift_sent', gid, v.id),
      (v.owner_id, p_amount, 'gift_received', gid, v.id);
    select snowflakes into balance from private.profiles where id = uid;
    return jsonb_build_object('ok', true, 'snowflakes', balance, 'left', lim);
  end if;
  if p_amount is null or not (economy -> 'giftAmounts') @> to_jsonb(p_amount) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  -- lock the sender's balance first so two quick gifts cannot both pass the checks
  select snowflakes into balance from private.profiles where id = uid for update;
  select coalesce(-sum(delta), 0) into given from private.snowflake_ledger
  where user_id = uid and reason = 'gift_sent'
    and created_at > date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  if given + p_amount > lim then
    return jsonb_build_object('ok', false, 'error', 'gift_limit', 'left', greatest(lim - given, 0));
  end if;
  if balance < p_amount then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  update private.profiles set snowflakes = snowflakes - p_amount where id = uid returning snowflakes into balance;
  update private.profiles set snowflakes = snowflakes + p_amount where id = v.owner_id;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values
    (uid, -p_amount, 'gift_sent', gid, v.id),
    (v.owner_id, p_amount, 'gift_received', gid, v.id);
  return jsonb_build_object('ok', true, 'snowflakes', balance, 'left', lim - given - p_amount);
end $$;
