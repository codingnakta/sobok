-- You cannot leave a letter in your own village.

create or replace function public.send_letter(
  p_slug text,
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
begin
  select id, owner_id into v from private.villages where slug = lower(p_slug);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'own_village');
  end if;
  return private.deliver_letter(v.id, 'link', p_sender_name, p_content, p_anonymous, p_decoration, p_kind);
end $$;
