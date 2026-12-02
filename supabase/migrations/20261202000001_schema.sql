-- 소복소복 schema.
--
-- Security model
--   * All tables live in the `private` schema, which the Data API does not expose.
--     RLS is enabled on every table with no policies, so even a misconfigured grant
--     cannot leak rows.
--   * The only way in is a small set of SECURITY DEFINER functions in `public`.
--     They enforce every rule: letter privacy until unlock time (server clock),
--     filtering, rate limits, rewards and purchases. Each runs as one transaction.
--   * EXECUTE is granted explicitly per function; nothing is granted by default.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, public;

create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------------ config (synced from src/config)

create table private.items (
  key text primary key,
  price int check (price is null or price >= 0),   -- null = not for sale
  fp_w int not null check (fp_w > 0),
  fp_d int not null check (fp_d > 0),
  fixed boolean not null default false
);

create table private.starter_objects (
  item text not null references private.items (key),
  i int not null,
  j int not null
);

create table private.settings (
  key text primary key,
  value jsonb not null
);

create table private.filter_patterns (
  pattern text not null,
  severity text not null check (severity in ('mask', 'reject', 'contact'))
);

-- ------------------------------------------------------------------ data

create table private.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 12),
  snowflakes int not null default 0 check (snowflakes >= 0),
  created_at timestamptz not null default now()
);

create table private.villages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references private.profiles (id) on delete cascade,
  slug text not null unique,
  name text not null check (char_length(name) between 1 and 20),
  size_w int not null,
  size_d int not null,
  spawn_i int not null,
  spawn_j int not null,
  message_count int not null default 0 check (message_count >= 0),
  is_public boolean not null default true,
  accepts_messages boolean not null default true,
  accepts_random boolean not null default true,
  unlock_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table private.village_objects (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references private.villages (id) on delete cascade,
  item text not null references private.items (key),
  i int not null,
  j int not null,
  created_at timestamptz not null default now()
);
create index village_objects_village_idx on private.village_objects (village_id);

create table private.messages (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references private.villages (id) on delete cascade,
  sender_user_id uuid references private.profiles (id) on delete set null,
  sender_name text not null check (char_length(sender_name) between 1 and 12),
  is_anonymous boolean not null default false,
  content text not null check (char_length(content) between 1 and 300),
  decoration text not null,
  kind text,
  source text not null default 'link' check (source in ('link', 'random')),
  masked boolean not null default false,
  status text not null default 'visible' check (status in ('visible', 'hidden', 'reported')),
  is_read boolean not null default false,
  sender_key text not null,           -- salted hash of IP (or user id); never the raw address
  created_at timestamptz not null default now()
);
create index messages_village_idx on private.messages (village_id, created_at);
create index messages_sender_idx on private.messages (sender_key, created_at);
create index messages_sender_user_idx on private.messages (sender_user_id, created_at);

create table private.snowflake_ledger (
  id bigserial primary key,
  user_id uuid not null references private.profiles (id) on delete cascade,
  delta int not null,
  reason text not null check (reason in ('starter', 'letter_reward', 'buy', 'refund')),
  ref_id uuid,
  ref_village uuid,
  created_at timestamptz not null default now()
);
create index snowflake_ledger_user_idx on private.snowflake_ledger (user_id, created_at);

alter table private.items enable row level security;
alter table private.starter_objects enable row level security;
alter table private.settings enable row level security;
alter table private.filter_patterns enable row level security;
alter table private.profiles enable row level security;
alter table private.villages enable row level security;
alter table private.village_objects enable row level security;
alter table private.messages enable row level security;
alter table private.snowflake_ledger enable row level security;

insert into private.settings (key, value)
values ('ip_salt', to_jsonb(encode(extensions.gen_random_bytes(24), 'hex')))
on conflict (key) do nothing;

-- ------------------------------------------------------------------ helpers (private, not callable over the API)

create function private.setting(p_key text)
returns jsonb language sql stable set search_path = '' as $$
  select value from private.settings where key = p_key
$$;

/** Who is sending: the signed-in user, else a salted hash of the client IP. */
create function private.sender_key()
returns text language plpgsql stable set search_path = '' as $$
declare
  headers json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  ip text := coalesce(headers ->> 'cf-connecting-ip', split_part(headers ->> 'x-forwarded-for', ',', 1), 'unknown');
begin
  if auth.uid() is not null then
    return 'u:' || auth.uid()::text;
  end if;
  return 'ip:' || encode(extensions.digest(trim(ip) || (private.setting('ip_salt') #>> '{}'), 'sha256'), 'hex');
end $$;

/** Returns the cleaned text and a verdict: ok | masked | reject | contact. */
create function private.check_text(p_text text, p_block_contact boolean default false)
returns table (clean text, verdict text) language plpgsql stable set search_path = '' as $$
declare
  r record;
  t text := p_text;
  hit boolean := false;
begin
  for r in select pattern from private.filter_patterns where severity = 'reject' loop
    if t ~* r.pattern then
      return query select null::text, 'reject'::text;
      return;
    end if;
  end loop;
  if p_block_contact then
    for r in select pattern from private.filter_patterns where severity = 'contact' loop
      if t ~* r.pattern then
        return query select null::text, 'contact'::text;
        return;
      end if;
    end loop;
  end if;
  for r in select pattern from private.filter_patterns where severity = 'mask' loop
    if t ~* r.pattern then
      t := regexp_replace(t, r.pattern, '♡♡', 'gi');
      hit := true;
    end if;
  end loop;
  return query select t, case when hit then 'masked' else 'ok' end;
end $$;

create function private.new_slug()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  s text;
  b bytea;
begin
  loop
    b := extensions.gen_random_bytes(6);
    s := '';
    for k in 0..5 loop
      s := s || substr(alphabet, (get_byte(b, k) % length(alphabet)) + 1, 1);
    end loop;
    exit when not exists (select 1 from private.villages where slug = s);
  end loop;
  return s;
end $$;

/**
 * Can `p_item` go at (p_i, p_j)? Returns null when allowed, else an error code:
 * out_of_bounds | occupied | blocks_path. Free tiles must stay connected so the
 * character can always walk everywhere.
 */
create function private.placement_error(p_village uuid, p_item text, p_i int, p_j int)
returns text language plpgsql stable set search_path = '' as $$
declare
  v record;
  it record;
  o record;
  occ boolean[];
  seen boolean[];
  queue int[];
  head int := 1;
  total_free int := 0;
  reached int := 0;
  start int := 0;
  k int; ci int; cj int; ni int; nj int; nk int;
begin
  select size_w, size_d into v from private.villages where id = p_village;
  select fp_w, fp_d into it from private.items where key = p_item;
  if p_i < 0 or p_j < 0 or p_i + it.fp_w > v.size_w or p_j + it.fp_d > v.size_d then
    return 'out_of_bounds';
  end if;

  occ := array_fill(false, array[v.size_w * v.size_d]);
  for o in
    select vo.i, vo.j, x.fp_w, x.fp_d
    from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = p_village
  loop
    for dj in 0..o.fp_d - 1 loop
      for di in 0..o.fp_w - 1 loop
        if o.i + di < v.size_w and o.j + dj < v.size_d then
          occ[(o.j + dj) * v.size_w + (o.i + di) + 1] := true;
        end if;
      end loop;
    end loop;
  end loop;

  for dj in 0..it.fp_d - 1 loop
    for di in 0..it.fp_w - 1 loop
      k := (p_j + dj) * v.size_w + (p_i + di) + 1;
      if occ[k] then
        return 'occupied';
      end if;
      occ[k] := true;
    end loop;
  end loop;

  -- breadth-first search over free tiles
  seen := array_fill(false, array[v.size_w * v.size_d]);
  for k in 1..v.size_w * v.size_d loop
    if not occ[k] then
      total_free := total_free + 1;
      if start = 0 then start := k; end if;
    end if;
  end loop;
  if total_free = 0 then
    return null;
  end if;
  queue := array[start];
  seen[start] := true;
  while head <= coalesce(array_length(queue, 1), 0) loop
    k := queue[head];
    head := head + 1;
    reached := reached + 1;
    ci := (k - 1) % v.size_w;
    cj := (k - 1) / v.size_w;
    for d in 0..3 loop
      ni := ci + (array[1, -1, 0, 0])[d + 1];
      nj := cj + (array[0, 0, 1, -1])[d + 1];
      if ni >= 0 and nj >= 0 and ni < v.size_w and nj < v.size_d then
        nk := nj * v.size_w + ni + 1;
        if not occ[nk] and not seen[nk] then
          seen[nk] := true;
          queue := queue || nk;
        end if;
      end if;
    end loop;
  end loop;
  if reached < total_free then
    return 'blocks_path';
  end if;
  return null;
end $$;

/** Public view of a village (never includes letter content or senders). */
create function private.village_json(p_village uuid)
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
      select jsonb_agg(jsonb_build_object('id', o.id, 'item', o.item, 'at', jsonb_build_array(o.i, o.j)) order by o.created_at, o.id)
      from private.village_objects o where o.village_id = v.id
    ), '[]'::jsonb),
    -- decoration keys in arrival order: colours the wish-tree ornaments, reveals nothing else
    'ornaments', coalesce((
      select jsonb_agg(m.decoration order by m.created_at)
      from private.messages m where m.village_id = v.id
    ), '[]'::jsonb)
  )
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

-- ------------------------------------------------------------------ public API

create function public.server_time()
returns timestamptz language sql stable set search_path = '' as $$ select now() $$;

create function public.get_village(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v record;
begin
  select id, owner_id, is_public into v from private.villages where slug = lower(p_slug);
  if v.id is null or (not v.is_public and v.owner_id is distinct from auth.uid()) then
    return null;
  end if;
  return private.village_json(v.id);
end $$;

create function public.my_village()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  vid uuid;
  p record;
begin
  if auth.uid() is null then
    return null;
  end if;
  select nickname, snowflakes into p from private.profiles where id = auth.uid();
  select id into vid from private.villages where owner_id = auth.uid();
  if vid is null then
    return null;
  end if;
  return private.village_json(vid) || jsonb_build_object('snowflakes', p.snowflakes, 'nickname', p.nickname);
end $$;

create function public.create_village(p_name text, p_nickname text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  name_check record;
  nick_check record;
  village jsonb := private.setting('starter_village');
  vid uuid;
  starter int := (private.setting('economy') ->> 'starterSnowflakes')::int;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  if exists (select 1 from private.villages where owner_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'already_exists');
  end if;
  p_name := btrim(coalesce(p_name, ''));
  p_nickname := btrim(coalesce(p_nickname, ''));
  if char_length(p_name) not between 1 and 20 or char_length(p_nickname) not between 1 and 12 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  select * into name_check from private.check_text(p_name, true);
  select * into nick_check from private.check_text(p_nickname, true);
  if name_check.verdict <> 'ok' or nick_check.verdict <> 'ok' then
    return jsonb_build_object('ok', false, 'error', 'bad_words');
  end if;

  insert into private.profiles (id, nickname, snowflakes)
  values (uid, p_nickname, starter)
  on conflict (id) do update set nickname = excluded.nickname;

  insert into private.villages (owner_id, slug, name, size_w, size_d, spawn_i, spawn_j, unlock_at)
  values (
    uid, private.new_slug(), p_name,
    (village -> 'size' ->> 0)::int, (village -> 'size' ->> 1)::int,
    (village -> 'spawn' ->> 0)::int, (village -> 'spawn' ->> 1)::int,
    (private.setting('unlock_at') #>> '{}')::timestamptz
  )
  returning id into vid;

  insert into private.village_objects (village_id, item, i, j)
  select vid, s.item, s.i, s.j from private.starter_objects s;

  insert into private.snowflake_ledger (user_id, delta, reason, ref_village)
  values (uid, starter, 'starter', vid);

  return jsonb_build_object('ok', true, 'village', public.my_village());
end $$;

create function public.place_object(p_item text, p_i int, p_j int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  vid uuid;
  it record;
  err text;
  balance int;
  oid uuid;
begin
  select id into vid from private.villages where owner_id = uid for update;
  if vid is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select * into it from private.items where key = p_item;
  if it.key is null or it.price is null or it.fixed then
    return jsonb_build_object('ok', false, 'error', 'not_for_sale');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < it.price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  err := private.placement_error(vid, p_item, p_i, p_j);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;

  insert into private.village_objects (village_id, item, i, j) values (vid, p_item, p_i, p_j) returning id into oid;
  update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
  update private.villages set updated_at = now() where id = vid;

  return jsonb_build_object('ok', true, 'id', oid, 'snowflakes', balance);
end $$;

create function public.remove_object(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  o record;
  refund int;
  balance int;
begin
  select vo.id, vo.item, vo.village_id, x.price, x.fixed into o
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
  refund := floor(coalesce(o.price, 0) * (private.setting('economy') ->> 'refundRate')::numeric);
  delete from private.village_objects where id = o.id;
  update private.profiles set snowflakes = snowflakes + refund where id = uid returning snowflakes into balance;
  if refund > 0 then
    insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, refund, 'refund', o.id, o.village_id);
  end if;
  return jsonb_build_object('ok', true, 'refund', refund, 'snowflakes', balance);
end $$;

/**
 * Leave a letter in a village. Works without signing in.
 * One transaction: validate, filter, rate-limit, store, bump the count, reward the sender.
 */
create function public.send_letter(
  p_slug text,
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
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
begin
  select id, owner_id, accepts_messages, message_count into v
  from private.villages where slug = lower(p_slug) for update;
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

  -- rate limits
  if (select count(*) from private.messages where sender_key = skey and created_at > now() - interval '1 minute')
       >= (limits -> 'rateLimits' ->> 'perIpPerMinute')::int
     or (select count(*) from private.messages where sender_key = skey and created_at > now() - interval '1 hour')
       >= (limits -> 'rateLimits' ->> 'perIpPerHour')::int
     or (select count(*) from private.messages where sender_key = skey and village_id = v.id and created_at > now() - interval '10 minutes')
       >= (limits -> 'rateLimits' ->> 'perSenderPerVillagePer10Min')::int then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  select * into name_check from private.check_text(p_sender_name, false);
  select * into body_check from private.check_text(p_content, false);
  if name_check.verdict = 'reject' or body_check.verdict = 'reject' then
    return jsonb_build_object('ok', false, 'error', 'rejected');
  end if;

  insert into private.messages (village_id, sender_user_id, sender_name, is_anonymous, content, decoration, kind, source, masked, sender_key)
  values (
    v.id,
    case when uid is not null and exists (select 1 from private.profiles where id = uid) then uid end,
    name_check.clean, coalesce(p_anonymous, false), body_check.clean, p_decoration, p_kind, 'link',
    name_check.verdict = 'masked' or body_check.verdict = 'masked', skey
  )
  returning id into mid;

  update private.villages set message_count = message_count + 1, updated_at = now() where id = v.id;

  -- reward signed-in senders who have a village, not for their own village,
  -- once per village per day, up to the daily limit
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

/**
 * The owner's mailbox. Before the unlock time (server clock) only the count is returned;
 * letter text and senders never leave the database early.
 */
create function public.mailbox()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v record;
begin
  select id, unlock_at, message_count into v from private.villages where owner_id = auth.uid();
  if v.id is null then
    return null;
  end if;
  if now() < v.unlock_at then
    return jsonb_build_object('locked', true, 'unlockAt', v.unlock_at, 'serverTime', now(), 'count', v.message_count);
  end if;
  return jsonb_build_object(
    'locked', false,
    'unlockAt', v.unlock_at,
    'serverTime', now(),
    'count', v.message_count,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'senderName', case when m.is_anonymous then null else m.sender_name end,
        'content', m.content,
        'decoration', m.decoration,
        'kind', m.kind,
        'source', m.source,
        'isRead', m.is_read,
        'createdAt', m.created_at
      ) order by m.created_at)
      from private.messages m where m.village_id = v.id and m.status = 'visible'
    ), '[]'::jsonb)
  );
end $$;

create function public.update_village(p_name text, p_is_public boolean, p_accepts_messages boolean, p_accepts_random boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c record;
begin
  if p_name is not null then
    p_name := btrim(p_name);
    if char_length(p_name) not between 1 and 20 then
      return jsonb_build_object('ok', false, 'error', 'invalid_input');
    end if;
    select * into c from private.check_text(p_name, true);
    if c.verdict <> 'ok' then
      return jsonb_build_object('ok', false, 'error', 'bad_words');
    end if;
  end if;
  update private.villages set
    name = coalesce(p_name, name),
    is_public = coalesce(p_is_public, is_public),
    accepts_messages = coalesce(p_accepts_messages, accepts_messages),
    accepts_random = coalesce(p_accepts_random, accepts_random),
    updated_at = now()
  where owner_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  return jsonb_build_object('ok', true, 'village', public.my_village());
end $$;

revoke all on function
  public.server_time(), public.get_village(text), public.my_village(), public.create_village(text, text),
  public.place_object(text, int, int), public.remove_object(uuid),
  public.send_letter(text, text, text, boolean, text, text), public.mailbox(),
  public.update_village(text, boolean, boolean, boolean)
from public, anon, authenticated;

grant execute on function public.server_time(), public.get_village(text),
  public.send_letter(text, text, text, boolean, text, text)
to anon, authenticated;

grant execute on function public.my_village(), public.create_village(text, text),
  public.place_object(text, int, int), public.remove_object(uuid),
  public.mailbox(), public.update_village(text, boolean, boolean, boolean)
to authenticated;
