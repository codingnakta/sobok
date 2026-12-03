-- Snowflake gifts between villages, and grants from the operator.

alter table private.snowflake_ledger drop constraint snowflake_ledger_reason_check;
alter table private.snowflake_ledger add constraint snowflake_ledger_reason_check
  check (reason in ('starter', 'letter_reward', 'buy', 'refund', 'admin', 'gift_sent', 'gift_received'));

-- gifts received after this moment are announced the next time the owner opens their village
alter table private.profiles add column gifts_seen_at timestamptz not null default now();

/**
 * Give some of your snowflakes to the owner of another village. Both sides need a village.
 * Only the amounts in the economy settings, and at most giftDailyLimit a day (Korean time).
 */
create function public.gift_snowflakes(p_slug text, p_amount int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  economy jsonb := private.setting('economy');
  lim int := (economy ->> 'giftDailyLimit')::int;
  v record;
  balance int;
  given int;
  gid uuid := gen_random_uuid();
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

/** Gifts (and operator grants) that arrived since the owner last looked; marks them seen. */
create function public.new_gifts()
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
  select coalesce(jsonb_agg(jsonb_build_object(
           'from', case when r.reason = 'admin' then '소복소복' else coalesce(sp.nickname, '누군가') end,
           'amount', r.delta,
           'at', r.created_at) order by r.created_at), '[]'::jsonb)
    into result
  from private.snowflake_ledger r
  left join private.snowflake_ledger s on s.ref_id = r.ref_id and s.reason = 'gift_sent'
  left join private.profiles sp on sp.id = s.user_id
  where r.user_id = uid and r.reason in ('gift_received', 'admin') and r.created_at > since;
  update private.profiles set gifts_seen_at = now() where id = uid;
  return result;
end $$;

revoke all on function public.gift_snowflakes(text, int), public.new_gifts() from public, anon, authenticated;
grant execute on function public.gift_snowflakes(text, int), public.new_gifts() to authenticated;
