-- Letters to strangers. Delivery (validation, filtering, rate limits, storing, counting,
-- rewards) moves into one private function shared by friend letters and random letters.

create function private.deliver_letter(
  p_village uuid,
  p_source text,
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text
)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v record;
  limits jsonb := private.setting('letters');
  economy jsonb := private.setting('economy');
  skey text := private.sender_key();
  name_check record;
  body_check record;
  mid uuid;
  reward int := 0;
  today_rewards int;
  balance int;
  strangers boolean := p_source = 'random';
begin
  select id, owner_id, accepts_messages, message_count into v
  from private.villages where id = p_village for update;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not v.accepts_messages then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;

  p_sender_name := btrim(coalesce(p_sender_name, ''));
  p_content := btrim(coalesce(p_content, ''));
  if char_length(p_sender_name) not between 1 and (limits -> 'limits' ->> 'nickname')::int
     or char_length(p_content) not between 1 and (limits -> 'limits' ->> 'content')::int then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  if not exists (select 1 from jsonb_array_elements(limits -> 'decorations') d where d ->> 'key' = p_decoration) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  if p_kind is not null and not (limits -> 'kinds') ? p_kind then
    p_kind := null;
  end if;

  if (select count(*) from private.messages where sender_key = skey and created_at > now() - interval '1 minute')
       >= (limits -> 'rateLimits' ->> 'perIpPerMinute')::int
     or (select count(*) from private.messages where sender_key = skey and created_at > now() - interval '1 hour')
       >= (limits -> 'rateLimits' ->> 'perIpPerHour')::int
     or (select count(*) from private.messages where sender_key = skey and village_id = v.id and created_at > now() - interval '10 minutes')
       >= (limits -> 'rateLimits' ->> 'perSenderPerVillagePer10Min')::int then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  select * into name_check from private.check_text(p_sender_name, strangers);
  select * into body_check from private.check_text(p_content, strangers);
  if name_check.verdict = 'reject' or body_check.verdict = 'reject' then
    return jsonb_build_object('ok', false, 'error', 'rejected');
  end if;
  if name_check.verdict = 'contact' or body_check.verdict = 'contact' then
    return jsonb_build_object('ok', false, 'error', 'contact');
  end if;

  insert into private.messages (village_id, sender_user_id, sender_name, is_anonymous, content, decoration, kind, source, masked, sender_key)
  values (
    v.id,
    case when uid is not null and exists (select 1 from private.profiles where id = uid) then uid end,
    name_check.clean, coalesce(p_anonymous, false), body_check.clean, p_decoration, p_kind, p_source,
    name_check.verdict = 'masked' or body_check.verdict = 'masked', skey
  )
  returning id into mid;

  update private.villages set message_count = message_count + 1, updated_at = now() where id = v.id;

  if uid is not null and uid <> v.owner_id
     and exists (select 1 from private.villages where owner_id = uid)
     and char_length(p_content) >= (limits -> 'limits' ->> 'minRewardLength')::int
     and not exists (
       select 1 from private.snowflake_ledger
       where user_id = uid and reason = 'letter_reward' and ref_village = v.id
         and created_at > date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
     ) then
    select count(*) into today_rewards from private.snowflake_ledger
    where user_id = uid and reason = 'letter_reward'
      and created_at > date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
    if today_rewards < (economy ->> 'dailyRewardLimit')::int then
      reward := (economy ->> 'rewardPerLetter')::int;
      update private.profiles set snowflakes = snowflakes + reward where id = uid returning snowflakes into balance;
      insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, reward, 'letter_reward', mid, v.id);
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'masked', name_check.verdict = 'masked' or body_check.verdict = 'masked',
    'reward', reward,
    'snowflakes', balance,
    'messageCount', v.message_count + 1
  );
end $$;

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
  vid uuid;
begin
  select id into vid from private.villages where slug = lower(p_slug);
  if vid is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return private.deliver_letter(vid, 'link', p_sender_name, p_content, p_anonymous, p_decoration, p_kind);
end $$;

/**
 * A letter to someone you do not know. The server picks the village: only villages that
 * opted in, never your own or one you wrote to in the last 3 days, and villages with
 * fewer letters are more likely, so quiet villages grow too. Contact details are blocked.
 */
create function public.send_random_letter(
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  skey text := private.sender_key();
  pick record;
  result jsonb;
begin
  select v.id, v.slug, v.name, p.nickname into pick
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
  end if;
  return result;
end $$;

revoke all on function public.send_random_letter(text, text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.send_random_letter(text, text, boolean, text, text) to anon, authenticated;
