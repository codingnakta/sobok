-- "Ride the blizzard": jump to a random village. Only public villages that welcome strangers
-- (the same switch as random letters), never your own and never the one you are in.

create function public.random_village(p_exclude text default null)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object('slug', v.slug, 'name', v.name)
  from private.villages v
  where v.is_public and v.accepts_random
    and v.owner_id is distinct from auth.uid()
    and v.slug is distinct from lower(p_exclude)
  order by random()
  limit 1
$$;

revoke all on function public.random_village(text) from public, anon, authenticated;
grant execute on function public.random_village(text) to anon, authenticated;
