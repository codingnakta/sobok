-- Grow the island one tile wider and deeper, for snowflakes. Things already placed stay where they are.

create function public.expand_village()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  economy jsonb := private.setting('economy');
  price int := (economy ->> 'expandPrice')::int;
  max_size int := (economy ->> 'maxIslandSize')::int;
  v record;
  balance int;
begin
  select id, size_w, size_d into v from private.villages where owner_id = uid for update;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if v.size_w >= max_size or v.size_d >= max_size then
    return jsonb_build_object('ok', false, 'error', 'max_size');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  update private.profiles set snowflakes = snowflakes - price where id = uid returning snowflakes into balance;
  update private.villages set size_w = size_w + 1, size_d = size_d + 1 where id = v.id;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_village) values (uid, -price, 'buy', v.id);
  return jsonb_build_object('ok', true, 'snowflakes', balance, 'size', jsonb_build_array(v.size_w + 1, v.size_d + 1));
end $$;

revoke all on function public.expand_village() from public, anon, authenticated;
grant execute on function public.expand_village() to authenticated;
