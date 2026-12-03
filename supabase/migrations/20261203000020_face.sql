-- Glasses and noses for the character (a fourth dress-up slot, "face").

alter table private.cosmetics drop constraint cosmetics_slot_check;
alter table private.cosmetics add constraint cosmetics_slot_check check (slot in ('hair', 'top', 'hat', 'face'));

/** Wear a look. Every part must be free or owned; "face" may be left out (no glasses). */
create or replace function public.set_look(p_look jsonb)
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
  foreach s in array array['hair', 'top', 'hat', 'face'] loop
    k := coalesce(p_look ->> s, case when s = 'face' then 'none' end);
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
