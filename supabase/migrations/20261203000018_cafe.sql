-- Coffee shop easter egg: once a village has a coffee shop, its owner can buy a coffee with
-- snowflakes. A coffee gives the baker a second wind: today's baking starts over.

alter table private.bread_ledger drop constraint bread_ledger_kind_check;
alter table private.bread_ledger add constraint bread_ledger_kind_check
  check (kind in ('bake', 'send', 'receive', 'buy', 'refund', 'admin', 'coffee'));

-- bakes count from the start of the day, or from the last coffee today if there was one
create or replace function private.baked_today(p_user uuid)
returns int language sql stable set search_path = '' as $$
  select count(*)::int from private.bread_ledger
  where user_id = p_user and kind = 'bake'
    and created_at > greatest(
      date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul',
      coalesce((select max(created_at) from private.bread_ledger where user_id = p_user and kind = 'coffee'), '-infinity'::timestamptz)
    )
$$;

create function public.drink_coffee(p_menu text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cfg jsonb := private.setting('cafe');
  price int := (cfg -> 'menu' ->> p_menu)::int;
  balance int;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if not exists (
    select 1 from private.village_objects o join private.villages v on v.id = o.village_id
    where v.owner_id = uid and o.item = cfg ->> 'shopItem'
  ) then
    return jsonb_build_object('ok', false, 'error', 'no_cafe');
  end if;
  if price is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  update private.profiles set snowflakes = snowflakes - price where id = uid returning snowflakes into balance;
  insert into private.snowflake_ledger (user_id, delta, reason) values (uid, -price, 'buy');
  insert into private.bread_ledger (user_id, kind, bread_type, delta) values (uid, 'coffee', p_menu, 0);
  return jsonb_build_object('ok', true, 'snowflakes', balance) || public.bakery_status();
end $$;

revoke all on function public.drink_coffee(text) from public, anon, authenticated;
grant execute on function public.drink_coffee(text) to authenticated;
