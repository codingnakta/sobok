-- 소복소복 데이터베이스 설정 (한 번에 붙여넣기용): supabase/migrations 전체를 순서대로 합친 파일

-- ===== 20261202000001_schema.sql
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

-- ===== 20261203000001_mailbox.sql
-- Mailbox actions after the unlock time: mark as read, hide, report.
-- Like every other function, they check ownership and the server clock themselves.

create function private.owned_unlocked_message(p_id uuid)
returns uuid language sql stable set search_path = '' as $$
  select m.id
  from private.messages m
  join private.villages v on v.id = m.village_id
  where m.id = p_id and v.owner_id = auth.uid() and now() >= v.unlock_at
$$;

create function public.mark_read(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.owned_unlocked_message(p_id) is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  update private.messages set is_read = true where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

/** Hide a letter from the mailbox; with p_report it is also flagged for review. */
create function public.hide_message(p_id uuid, p_report boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.owned_unlocked_message(p_id) is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  update private.messages
  set status = case when coalesce(p_report, false) then 'reported' else 'hidden' end
  where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.mark_read(uuid), public.hide_message(uuid, boolean) from public, anon, authenticated;
grant execute on function public.mark_read(uuid), public.hide_message(uuid, boolean) to authenticated;

-- ===== 20261203000002_random_letters.sql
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

-- ===== 20261203000003_cabin_interior.sql
-- Cabin interior: objects belong to a scene ('outside' or 'cabin'), and floor-layer items
-- (rugs) can sit under furniture and be walked over.

alter table private.items
  add column scene text not null default 'outside' check (scene in ('outside', 'cabin')),
  add column layer text not null default 'object' check (layer in ('object', 'floor'));

alter table private.village_objects
  add column scene text not null default 'outside' check (scene in ('outside', 'cabin'));

alter table private.starter_objects
  add column scene text not null default 'outside' check (scene in ('outside', 'cabin'));

/** Grid size of a scene in a village. */
create function private.scene_size(p_village uuid, p_scene text)
returns int[] language sql stable set search_path = '' as $$
  select case when p_scene = 'cabin'
    then array[(private.setting('cabin') -> 'size' ->> 0)::int, (private.setting('cabin') -> 'size' ->> 1)::int]
    else array[v.size_w, v.size_d]
  end
  from private.villages v where v.id = p_village
$$;

/**
 * Can `p_item` go at (p_i, p_j) in its scene? null when allowed, else an error code.
 * Furniture may not overlap furniture and must keep every free tile reachable;
 * floor items (rugs) may not overlap other floor items and never block the way.
 */
create or replace function private.placement_error(p_village uuid, p_item text, p_i int, p_j int)
returns text language plpgsql stable set search_path = '' as $$
declare
  it record;
  o record;
  sz int[];
  w int; d int;
  occ boolean[];
  seen boolean[];
  queue int[];
  head int := 1;
  total_free int := 0;
  reached int := 0;
  start int := 0;
  k int; ci int; cj int; ni int; nj int; nk int;
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
  sz := private.scene_size(p_village, it.scene);
  w := sz[1]; d := sz[2];
  if p_i < 0 or p_j < 0 or p_i + it.fp_w > w or p_j + it.fp_d > d then
    return 'out_of_bounds';
  end if;

  occ := array_fill(false, array[w * d]);
  for o in
    select vo.i, vo.j, x.fp_w, x.fp_d
    from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = p_village and vo.scene = it.scene and x.layer = it.layer
  loop
    for dj in 0..o.fp_d - 1 loop
      for di in 0..o.fp_w - 1 loop
        if o.i + di < w and o.j + dj < d then
          occ[(o.j + dj) * w + (o.i + di) + 1] := true;
        end if;
      end loop;
    end loop;
  end loop;

  for dj in 0..it.fp_d - 1 loop
    for di in 0..it.fp_w - 1 loop
      k := (p_j + dj) * w + (p_i + di) + 1;
      if occ[k] then
        return 'occupied';
      end if;
      occ[k] := true;
    end loop;
  end loop;

  if it.layer = 'floor' then
    return null;
  end if;

  seen := array_fill(false, array[w * d]);
  for k in 1..w * d loop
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
    ci := (k - 1) % w;
    cj := (k - 1) / w;
    for dd in 0..3 loop
      ni := ci + (array[1, -1, 0, 0])[dd + 1];
      nj := cj + (array[0, 0, 1, -1])[dd + 1];
      if ni >= 0 and nj >= 0 and ni < w and nj < d then
        nk := nj * w + ni + 1;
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
      select jsonb_agg(jsonb_build_object('id', o.id, 'item', o.item, 'at', jsonb_build_array(o.i, o.j), 'scene', o.scene) order by o.created_at, o.id)
      from private.village_objects o where o.village_id = v.id
    ), '[]'::jsonb),
    'ornaments', coalesce((
      select jsonb_agg(m.decoration order by m.created_at)
      from private.messages m where m.village_id = v.id
    ), '[]'::jsonb)
  )
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

create or replace function public.place_object(p_item text, p_i int, p_j int)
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

  insert into private.village_objects (village_id, item, i, j, scene) values (vid, p_item, p_i, p_j, it.scene) returning id into oid;
  update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
  update private.villages set updated_at = now() where id = vid;

  return jsonb_build_object('ok', true, 'id', oid, 'snowflakes', balance);
end $$;

/** New villages get the starter layout of both scenes. */
create or replace function private.add_starter_objects(p_village uuid, p_scene text)
returns void language sql volatile set search_path = '' as $$
  insert into private.village_objects (village_id, item, i, j, scene)
  select p_village, s.item, s.i, s.j, s.scene from private.starter_objects s
  where p_scene is null or s.scene = p_scene
$$;

create or replace function public.create_village(p_name text, p_nickname text)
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

  perform private.add_starter_objects(vid, null);

  insert into private.snowflake_ledger (user_id, delta, reason, ref_village)
  values (uid, starter, 'starter', vid);

  return jsonb_build_object('ok', true, 'village', public.my_village());
end $$;

-- ===== 20261203000004_rotation.sql
-- Rotation: objects can face 4 ways. Odd rotations swap the footprint.

alter table private.items add column rotatable boolean not null default false;
alter table private.village_objects add column rot smallint not null default 0 check (rot between 0 and 3);

drop function private.placement_error(uuid, text, int, int);

/**
 * Can `p_item`, turned `p_rot` quarter turns, go at (p_i, p_j) in its scene?
 * `p_exclude` ignores one existing object (used when rotating it in place).
 * Returns null when allowed, else out_of_bounds | occupied | blocks_path.
 */
create function private.placement_error(p_village uuid, p_item text, p_i int, p_j int, p_rot int default 0, p_exclude uuid default null)
returns text language plpgsql stable set search_path = '' as $$
declare
  it record;
  o record;
  sz int[];
  w int; d int;
  fw int; fd int;
  occ boolean[];
  seen boolean[];
  queue int[];
  head int := 1;
  total_free int := 0;
  reached int := 0;
  start int := 0;
  k int; ci int; cj int; ni int; nj int; nk int;
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
  fw := case when p_rot % 2 = 1 then it.fp_d else it.fp_w end;
  fd := case when p_rot % 2 = 1 then it.fp_w else it.fp_d end;
  sz := private.scene_size(p_village, it.scene);
  w := sz[1]; d := sz[2];
  if p_i < 0 or p_j < 0 or p_i + fw > w or p_j + fd > d then
    return 'out_of_bounds';
  end if;

  occ := array_fill(false, array[w * d]);
  for o in
    select vo.i, vo.j,
      case when vo.rot % 2 = 1 then x.fp_d else x.fp_w end as ow,
      case when vo.rot % 2 = 1 then x.fp_w else x.fp_d end as od
    from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = p_village and vo.scene = it.scene and x.layer = it.layer
      and vo.id is distinct from p_exclude
  loop
    for dj in 0..o.od - 1 loop
      for di in 0..o.ow - 1 loop
        if o.i + di < w and o.j + dj < d then
          occ[(o.j + dj) * w + (o.i + di) + 1] := true;
        end if;
      end loop;
    end loop;
  end loop;

  for dj in 0..fd - 1 loop
    for di in 0..fw - 1 loop
      k := (p_j + dj) * w + (p_i + di) + 1;
      if occ[k] then
        return 'occupied';
      end if;
      occ[k] := true;
    end loop;
  end loop;

  if it.layer = 'floor' then
    return null;
  end if;

  seen := array_fill(false, array[w * d]);
  for k in 1..w * d loop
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
    ci := (k - 1) % w;
    cj := (k - 1) / w;
    for dd in 0..3 loop
      ni := ci + (array[1, -1, 0, 0])[dd + 1];
      nj := cj + (array[0, 0, 1, -1])[dd + 1];
      if ni >= 0 and nj >= 0 and ni < w and nj < d then
        nk := nj * w + ni + 1;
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
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

drop function public.place_object(text, int, int);

create function public.place_object(p_item text, p_i int, p_j int, p_rot int default 0)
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
  if p_rot is null or p_rot not between 0 and 3 or (p_rot <> 0 and not it.rotatable) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < it.price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  err := private.placement_error(vid, p_item, p_i, p_j, p_rot);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;

  insert into private.village_objects (village_id, item, i, j, scene, rot) values (vid, p_item, p_i, p_j, it.scene, p_rot) returning id into oid;
  update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
  update private.villages set updated_at = now() where id = vid;

  return jsonb_build_object('ok', true, 'id', oid, 'snowflakes', balance);
end $$;

/** Turn an object you own to face another way, in place. Free. */
create function public.rotate_object(p_id uuid, p_rot int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  o record;
  err text;
begin
  select vo.id, vo.village_id, vo.item, vo.i, vo.j, x.rotatable into o
  from private.village_objects vo
  join private.villages v on v.id = vo.village_id
  join private.items x on x.key = vo.item
  where vo.id = p_id and v.owner_id = auth.uid()
  for update of vo;
  if o.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not o.rotatable or p_rot is null or p_rot not between 0 and 3 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  err := private.placement_error(o.village_id, o.item, o.i, o.j, p_rot, o.id);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  update private.village_objects set rot = p_rot where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.place_object(text, int, int, int), public.rotate_object(uuid, int) from public, anon, authenticated;
grant execute on function public.place_object(text, int, int, int), public.rotate_object(uuid, int) to authenticated;

-- ===== 20261203000005_manage.sql
-- Village management: the owner sees their own settings, and can delete their account.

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
       then jsonb_build_object('isPublic', v.is_public, 'acceptsRandom', v.accepts_random)
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

/**
 * Delete the signed-in account. The profile, village, its objects, the letters it received
 * and the snowflake history go with it (foreign keys cascade). Letters this account sent to
 * other villages stay with their recipients, without any link back to the account.
 */
create function public.delete_account()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  update private.messages set sender_user_id = null, sender_key = 'deleted' where sender_user_id = uid or sender_key = 'u:' || uid::text;
  delete from auth.users where id = uid;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.delete_account() from public, anon, authenticated;
grant execute on function public.delete_account() to authenticated;

-- ===== 20261203000006_move.sql
-- Move a placed object to another tile in the same place (island or cabin). Free; keeps its turn.

create function public.move_object(p_id uuid, p_i int, p_j int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  o record;
  err text;
begin
  select vo.id, vo.village_id, vo.item, vo.rot into o
  from private.village_objects vo
  join private.villages v on v.id = vo.village_id
  where vo.id = p_id and v.owner_id = auth.uid()
  for update of vo;
  if o.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if p_i is null or p_j is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  err := private.placement_error(o.village_id, o.item, p_i, p_j, o.rot, o.id);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  update private.village_objects set i = p_i, j = p_j where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.move_object(uuid, int, int) from public, anon, authenticated;
grant execute on function public.move_object(uuid, int, int) to authenticated;

-- ===== 20261203000007_no_self_letters.sql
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

-- ===== 20261203000008_gifts.sql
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

-- ===== 20261203000009_friends.sql
-- Villages you have visited, and the ones you marked as friends. Only for signed-in owners.

create table private.village_links (
  user_id uuid not null references private.profiles (id) on delete cascade,
  village_id uuid not null references private.villages (id) on delete cascade,
  is_friend boolean not null default false,
  last_visit_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, village_id)
);
create index village_links_recent_idx on private.village_links (user_id, last_visit_at desc);
alter table private.village_links enable row level security;

/** Remember that the signed-in owner looked at this village. Returns whether it is a friend. */
create function public.record_visit(p_slug text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v record;
  friend boolean;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select id, owner_id into v from private.villages where slug = lower(p_slug) and is_public;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = uid then
    return jsonb_build_object('ok', true, 'isFriend', false);
  end if;
  insert into private.village_links (user_id, village_id, last_visit_at) values (uid, v.id, now())
  on conflict (user_id, village_id) do update set last_visit_at = now()
  returning is_friend into friend;
  -- keep the history short: the 100 most recent visits, plus every friend
  delete from private.village_links l
  where l.user_id = uid and not l.is_friend
    and l.village_id not in (
      select village_id from private.village_links
      where user_id = uid and not is_friend order by last_visit_at desc nulls last limit 100
    );
  return jsonb_build_object('ok', true, 'isFriend', friend);
end $$;

/** Add or remove a village from your friends. */
create function public.set_friend(p_slug text, p_on boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v record;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select id, owner_id into v from private.villages where slug = lower(p_slug);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = uid then
    return jsonb_build_object('ok', false, 'error', 'own_village');
  end if;
  insert into private.village_links (user_id, village_id, is_friend) values (uid, v.id, coalesce(p_on, false))
  on conflict (user_id, village_id) do update set is_friend = coalesce(p_on, false);
  return jsonb_build_object('ok', true, 'isFriend', coalesce(p_on, false));
end $$;

/** Friends first, then recently visited. Villages that went private are left out. */
create function public.village_list()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.is_friend desc, x.seen desc), '[]'::jsonb)
  from (
    select l.is_friend, coalesce(l.last_visit_at, l.created_at) as seen,
      jsonb_build_object(
        'slug', v.slug,
        'name', v.name,
        'ownerNickname', p.nickname,
        'messageCount', v.message_count,
        'isFriend', l.is_friend,
        'lastVisitAt', l.last_visit_at
      ) as item
    from private.village_links l
    join private.villages v on v.id = l.village_id and v.is_public
    join private.profiles p on p.id = v.owner_id
    where l.user_id = auth.uid()
    order by l.is_friend desc, seen desc
    limit 100
  ) x
$$;

revoke all on function public.record_visit(text), public.set_friend(text, boolean), public.village_list() from public, anon, authenticated;
grant execute on function public.record_visit(text), public.set_friend(text, boolean), public.village_list() to authenticated;

-- ===== 20261203000010_admin.sql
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

-- ===== 20261203000011_wall_items.sql
-- Wall decorations for the cabin (wreaths, pictures, clocks). They hang on the two back walls,
-- never block walking, and moving one can switch it to the other wall.

alter table private.items drop constraint items_layer_check;
alter table private.items add constraint items_layer_check check (layer in ('object', 'floor', 'wall'));

create or replace function private.placement_error(p_village uuid, p_item text, p_i int, p_j int, p_rot int default 0, p_exclude uuid default null)
returns text language plpgsql stable set search_path = '' as $$
declare
  it record;
  o record;
  sz int[];
  w int; d int;
  fw int; fd int;
  occ boolean[];
  seen boolean[];
  queue int[];
  head int := 1;
  total_free int := 0;
  reached int := 0;
  start int := 0;
  k int; ci int; cj int; ni int; nj int; nk int;
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
  -- wall decorations: one per wall spot, only where the back walls have no window or door
  if it.layer = 'wall' then
    if not (
      (p_rot = 0 and p_j = 0 and (private.setting('cabin') -> 'wallSlots' -> 'back') @> to_jsonb(p_i))
      or (p_rot = 3 and p_i = 0 and (private.setting('cabin') -> 'wallSlots' -> 'left') @> to_jsonb(p_j))
    ) then
      return 'not_on_wall';
    end if;
    if exists (
      select 1 from private.village_objects vo join private.items x on x.key = vo.item
      where vo.village_id = p_village and vo.scene = it.scene and x.layer = 'wall'
        and vo.i = p_i and vo.j = p_j and vo.rot = p_rot and vo.id is distinct from p_exclude
    ) then
      return 'occupied';
    end if;
    return null;
  end if;
  fw := case when p_rot % 2 = 1 then it.fp_d else it.fp_w end;
  fd := case when p_rot % 2 = 1 then it.fp_w else it.fp_d end;
  sz := private.scene_size(p_village, it.scene);
  w := sz[1]; d := sz[2];
  if p_i < 0 or p_j < 0 or p_i + fw > w or p_j + fd > d then
    return 'out_of_bounds';
  end if;

  occ := array_fill(false, array[w * d]);
  for o in
    select vo.i, vo.j,
      case when vo.rot % 2 = 1 then x.fp_d else x.fp_w end as ow,
      case when vo.rot % 2 = 1 then x.fp_w else x.fp_d end as od
    from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = p_village and vo.scene = it.scene and x.layer = it.layer
      and vo.id is distinct from p_exclude
  loop
    for dj in 0..o.od - 1 loop
      for di in 0..o.ow - 1 loop
        if o.i + di < w and o.j + dj < d then
          occ[(o.j + dj) * w + (o.i + di) + 1] := true;
        end if;
      end loop;
    end loop;
  end loop;

  for dj in 0..fd - 1 loop
    for di in 0..fw - 1 loop
      k := (p_j + dj) * w + (p_i + di) + 1;
      if occ[k] then
        return 'occupied';
      end if;
      occ[k] := true;
    end loop;
  end loop;

  if it.layer = 'floor' then
    return null;
  end if;

  seen := array_fill(false, array[w * d]);
  for k in 1..w * d loop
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
    ci := (k - 1) % w;
    cj := (k - 1) / w;
    for dd in 0..3 loop
      ni := ci + (array[1, -1, 0, 0])[dd + 1];
      nj := cj + (array[0, 0, 1, -1])[dd + 1];
      if ni >= 0 and nj >= 0 and ni < w and nj < d then
        nk := nj * w + ni + 1;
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

drop function public.move_object(uuid, int, int);

/** Move a placed object; `p_rot` may change its turn at the same time (wall items switching walls). */
create function public.move_object(p_id uuid, p_i int, p_j int, p_rot int default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  o record;
  err text;
  turn int;
begin
  select vo.id, vo.village_id, vo.item, vo.rot, x.rotatable into o
  from private.village_objects vo
  join private.villages v on v.id = vo.village_id
  join private.items x on x.key = vo.item
  where vo.id = p_id and v.owner_id = auth.uid()
  for update of vo;
  if o.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  turn := coalesce(p_rot, o.rot);
  if p_i is null or p_j is null or turn not between 0 and 3 or (turn <> o.rot and not o.rotatable) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  err := private.placement_error(o.village_id, o.item, p_i, p_j, turn, o.id);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  update private.village_objects set i = p_i, j = p_j, rot = turn where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.move_object(uuid, int, int, int) from public, anon, authenticated;
grant execute on function public.move_object(uuid, int, int, int) to authenticated;

-- ===== 20261203000012_avatar.sql
-- Dress-up for the character: hair, hair colour, outfit and hat. Bought with snowflakes.

create table private.cosmetics (
  slot text not null check (slot in ('hair', 'top', 'hat')),
  key text not null,
  price int not null check (price >= 0),
  primary key (slot, key)
);
alter table private.cosmetics enable row level security;

create table private.owned_cosmetics (
  user_id uuid not null references private.profiles (id) on delete cascade,
  slot text not null,
  key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, slot, key),
  foreign key (slot, key) references private.cosmetics (slot, key) on delete cascade
);
alter table private.owned_cosmetics enable row level security;

alter table private.profiles add column look jsonb not null default '{}'::jsonb;

-- the owner's own view carries their look and what they own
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
         'ownedCosmetics', coalesce((select jsonb_agg(c.slot || ':' || c.key order by c.created_at) from private.owned_cosmetics c where c.user_id = p.id), '[]'::jsonb))
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

/** Buy a hair style, outfit or hat. Free ones need no buying. */
create function public.buy_cosmetic(p_slot text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  it record;
  balance int;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  select slot, key, price into it from private.cosmetics where slot = p_slot and key = p_key;
  if it.key is null then
    return jsonb_build_object('ok', false, 'error', 'not_for_sale');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if it.price = 0 or exists (select 1 from private.owned_cosmetics where user_id = uid and slot = p_slot and key = p_key) then
    return jsonb_build_object('ok', true, 'snowflakes', balance);
  end if;
  if balance < it.price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
  insert into private.owned_cosmetics (user_id, slot, key) values (uid, p_slot, p_key);
  insert into private.snowflake_ledger (user_id, delta, reason) values (uid, -it.price, 'buy');
  return jsonb_build_object('ok', true, 'snowflakes', balance);
end $$;

/** Wear a look. Every part must be free or owned; the hair colour must be one of the offered colours. */
create function public.set_look(p_look jsonb)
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
  foreach s in array array['hair', 'top', 'hat'] loop
    k := p_look ->> s;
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

revoke all on function public.buy_cosmetic(text, text), public.set_look(jsonb) from public, anon, authenticated;
grant execute on function public.buy_cosmetic(text, text), public.set_look(jsonb) to authenticated;

-- ===== 20261203000013_blizzard.sql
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

-- ===== 20261203000014_expand.sql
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

-- ===== 20261203000015_wishes.sql
-- Wishes to Santa. Only the person who made a wish can see it. From the unlock time (Christmas)
-- the app shows Santa's reply to each wish.

create table private.wishes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references private.profiles (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 100),
  created_at timestamptz not null default now()
);
create index wishes_user_idx on private.wishes (user_id, created_at);
alter table private.wishes enable row level security;

/** Make a wish (at most `maxWishes`, see the santa setting). */
create function public.make_wish(p_content text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  body text := btrim(coalesce(p_content, ''));
  lim int := coalesce((private.setting('santa') ->> 'maxWishes')::int, 5);
  wid uuid;
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if char_length(body) < 1 or char_length(body) > 100 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  perform 1 from private.profiles where id = uid for update;
  if (select count(*) from private.wishes where user_id = uid) >= lim then
    return jsonb_build_object('ok', false, 'error', 'too_many_wishes');
  end if;
  insert into private.wishes (user_id, content) values (uid, body) returning id into wid;
  return jsonb_build_object('ok', true, 'id', wid);
end $$;

/** My wishes, oldest first, with the server's clock so the app knows when Christmas has come. */
create function public.my_wishes()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'serverTime', now(),
    'unlockAt', private.setting('unlock_at'),
    'wishes', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'content', w.content, 'createdAt', w.created_at) order by w.created_at)
      from private.wishes w where w.user_id = auth.uid()
    ), '[]'::jsonb)
  )
$$;

/** Take a wish back (only before Christmas; after that the reply has come). */
create function public.delete_wish(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if now() >= (private.setting('unlock_at') #>> '{}')::timestamptz then
    return jsonb_build_object('ok', false, 'error', 'too_late');
  end if;
  delete from private.wishes where id = p_id and user_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.make_wish(text), public.my_wishes(), public.delete_wish(uuid) from public, anon, authenticated;
grant execute on function public.make_wish(text), public.my_wishes(), public.delete_wish(uuid) to authenticated;

-- ===== 20261203000016_bakery.sql
-- Bakery event: bake bread (a few a day), tuck one into a letter, and spend the bread friends
-- send you on things that can only be bought with bread.

alter table private.items add column currency text not null default 'snow' check (currency in ('snow', 'bread'));
alter table private.profiles
  add column bread int not null default 0 check (bread >= 0),
  add column bread_oven jsonb not null default '{}'::jsonb;
alter table private.messages add column bread text;

create table private.bread_ledger (
  id bigserial primary key,
  user_id uuid not null references private.profiles (id) on delete cascade,
  -- bake/send change the oven (bread to give, by type); receive/buy/refund change bread to spend
  kind text not null check (kind in ('bake', 'send', 'receive', 'buy', 'refund', 'admin')),
  bread_type text,
  delta int not null,
  ref_id uuid,
  created_at timestamptz not null default now()
);
create index bread_ledger_user_idx on private.bread_ledger (user_id, created_at);
alter table private.bread_ledger enable row level security;

create function private.baked_today(p_user uuid)
returns int language sql stable set search_path = '' as $$
  select count(*)::int from private.bread_ledger
  where user_id = p_user and kind = 'bake'
    and created_at > date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
$$;

/** How the bakery looks for the signed-in owner. */
create function public.bakery_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'oven', p.bread_oven,
    'bread', p.bread,
    'bakedToday', private.baked_today(p.id),
    'dailyBakes', (private.setting('bakery') ->> 'dailyBakes')::int
  )
  from private.profiles p where p.id = auth.uid()
$$;

/** Bake one bread of a kind. A few a day (Korean time). */
create function public.bake_bread(p_type text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cfg jsonb := private.setting('bakery');
begin
  if uid is null or not exists (select 1 from private.profiles where id = uid) then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if p_type is null or not (cfg -> 'types') @> to_jsonb(p_type) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  perform 1 from private.profiles where id = uid for update;
  if private.baked_today(uid) >= (cfg ->> 'dailyBakes')::int then
    return jsonb_build_object('ok', false, 'error', 'bake_limit');
  end if;
  update private.profiles
  set bread_oven = jsonb_set(bread_oven, array[p_type], to_jsonb(coalesce((bread_oven ->> p_type)::int, 0) + 1))
  where id = uid;
  insert into private.bread_ledger (user_id, kind, bread_type, delta) values (uid, 'bake', p_type, 1);
  return jsonb_build_object('ok', true) || public.bakery_status();
end $$;

/** Move one bread from the sender's oven to the receiver's bread, tied to a letter. */
create function private.give_bread(p_from uuid, p_to uuid, p_message uuid, p_type text)
returns boolean language plpgsql volatile set search_path = '' as $$
declare
  have int;
begin
  select coalesce((bread_oven ->> p_type)::int, 0) into have from private.profiles where id = p_from for update;
  if coalesce(have, 0) < 1 then
    return false;
  end if;
  update private.profiles set bread_oven = jsonb_set(bread_oven, array[p_type], to_jsonb(have - 1)) where id = p_from;
  update private.profiles set bread = bread + 1 where id = p_to;
  update private.messages set bread = p_type where id = p_message;
  insert into private.bread_ledger (user_id, kind, bread_type, delta, ref_id) values
    (p_from, 'send', p_type, -1, p_message),
    (p_to, 'receive', p_type, 1, p_message);
  return true;
end $$;

create function private.can_give_bread(p_type text)
returns text language plpgsql stable set search_path = '' as $$
begin
  if p_type is null then
    return null;
  end if;
  if auth.uid() is null or not exists (select 1 from private.profiles where id = auth.uid()) then
    return 'no_village';
  end if;
  if coalesce((select (bread_oven ->> p_type)::int from private.profiles where id = auth.uid()), 0) < 1 then
    return 'no_bread';
  end if;
  return null;
end $$;

drop function public.send_letter(text, text, text, boolean, text, text);
create function public.send_letter(
  p_slug text,
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text default null,
  p_bread text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
  err text;
  result jsonb;
  mid uuid;
begin
  select id, owner_id into v from private.villages where slug = lower(p_slug);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v.owner_id = auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'own_village');
  end if;
  err := private.can_give_bread(p_bread);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  result := private.deliver_letter(v.id, 'link', p_sender_name, p_content, p_anonymous, p_decoration, p_kind);
  if p_bread is not null and (result ->> 'ok')::boolean then
    select id into mid from private.messages where village_id = v.id and sender_user_id = auth.uid() order by created_at desc limit 1;
    if private.give_bread(auth.uid(), v.owner_id, mid, p_bread) then
      result := result || jsonb_build_object('bread', p_bread);
    end if;
  end if;
  return result;
end $$;

drop function public.send_random_letter(text, text, boolean, text, text);
create function public.send_random_letter(
  p_sender_name text,
  p_content text,
  p_anonymous boolean,
  p_decoration text,
  p_kind text default null,
  p_bread text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  skey text := private.sender_key();
  pick record;
  result jsonb;
  err text;
  mid uuid;
begin
  err := private.can_give_bread(p_bread);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;
  select v.id, v.slug, v.name, v.owner_id, p.nickname into pick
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
    if p_bread is not null then
      select id into mid from private.messages where village_id = pick.id and sender_user_id = auth.uid() order by created_at desc limit 1;
      if private.give_bread(auth.uid(), pick.owner_id, mid, p_bread) then
        result := result || jsonb_build_object('bread', p_bread);
      end if;
    end if;
  end if;
  return result;
end $$;

-- buying and removing: some things cost bread instead of snowflakes
create or replace function public.place_object(p_item text, p_i int, p_j int, p_rot int default 0)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  vid uuid;
  it record;
  err text;
  balance int;
  bread_left int;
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
  if p_rot is null or p_rot not between 0 and 3 or (p_rot <> 0 and not it.rotatable) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  select snowflakes, bread into balance, bread_left from private.profiles where id = uid for update;
  if (it.currency = 'bread' and bread_left < it.price) then
    return jsonb_build_object('ok', false, 'error', 'not_enough_bread');
  end if;
  if (it.currency = 'snow' and balance < it.price) then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  err := private.placement_error(vid, p_item, p_i, p_j, p_rot);
  if err is not null then
    return jsonb_build_object('ok', false, 'error', err);
  end if;

  insert into private.village_objects (village_id, item, i, j, scene, rot) values (vid, p_item, p_i, p_j, it.scene, p_rot) returning id into oid;
  if it.currency = 'bread' then
    update private.profiles set bread = bread - it.price where id = uid returning bread into bread_left;
    insert into private.bread_ledger (user_id, kind, delta, ref_id) values (uid, 'buy', -it.price, oid);
  else
    update private.profiles set snowflakes = snowflakes - it.price where id = uid returning snowflakes into balance;
    insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, -it.price, 'buy', oid, vid);
  end if;
  update private.villages set updated_at = now() where id = vid;

  return jsonb_build_object('ok', true, 'id', oid, 'snowflakes', balance, 'bread', bread_left);
end $$;

create or replace function public.remove_object(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  o record;
  refund int;
  balance int;
  bread_left int;
begin
  select vo.id, vo.item, vo.village_id, x.price, x.fixed, x.currency into o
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
  if o.currency = 'bread' then
    update private.profiles set bread = bread + refund where id = uid returning snowflakes, bread into balance, bread_left;
    if refund > 0 then
      insert into private.bread_ledger (user_id, kind, delta, ref_id) values (uid, 'refund', refund, o.id);
    end if;
  else
    update private.profiles set snowflakes = snowflakes + refund where id = uid returning snowflakes, bread into balance, bread_left;
    if refund > 0 then
      insert into private.snowflake_ledger (user_id, delta, reason, ref_id, ref_village) values (uid, refund, 'refund', o.id, o.village_id);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'refund', refund, 'currency', o.currency, 'snowflakes', balance, 'bread', bread_left);
end $$;

-- arrivals: bread joins gifts in the "while you were away" notes (the sender stays a secret till Christmas)
create or replace function public.new_gifts()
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
  select coalesce(jsonb_agg(x.item order by x.at), '[]'::jsonb) into result
  from (
    select r.created_at as at, jsonb_build_object(
             'from', case when r.reason = 'admin' then '소복소복' else coalesce(sp.nickname, '누군가') end,
             'amount', r.delta,
             'at', r.created_at) as item
    from private.snowflake_ledger r
    left join private.snowflake_ledger s on s.ref_id = r.ref_id and s.reason = 'gift_sent'
    left join private.profiles sp on sp.id = s.user_id
    where r.user_id = uid and r.reason in ('gift_received', 'admin') and r.created_at > since
    union all
    select b.created_at, jsonb_build_object('from', '누군가', 'bread', b.bread_type, 'amount', b.delta, 'at', b.created_at)
    from private.bread_ledger b
    where b.user_id = uid and b.kind = 'receive' and b.created_at > since
  ) x;
  update private.profiles set gifts_seen_at = now() where id = uid;
  return result;
end $$;

-- the owner's own view carries how much bread they can spend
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
         'ownedCosmetics', coalesce((select jsonb_agg(c.slot || ':' || c.key order by c.created_at) from private.owned_cosmetics c where c.user_id = p.id), '[]'::jsonb))
       else '{}'::jsonb end
  from private.villages v join private.profiles p on p.id = v.owner_id
  where v.id = p_village
$$;

revoke all on function public.bakery_status(), public.bake_bread(text) from public, anon, authenticated;
grant execute on function public.bakery_status(), public.bake_bread(text) to authenticated;
revoke all on function public.send_letter(text, text, text, boolean, text, text, text), public.send_random_letter(text, text, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.send_letter(text, text, text, boolean, text, text, text), public.send_random_letter(text, text, boolean, text, text, text) to anon, authenticated;

-- ===== 20261203000017_mailbox_bread.sql
-- The mailbox says which bread came with each letter.

create or replace function public.mailbox()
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
        'createdAt', m.created_at,
        'bread', m.bread
      ) order by m.created_at)
      from private.messages m where m.village_id = v.id and m.status = 'visible'
    ), '[]'::jsonb)
  );
end $$;

-- ===== 20261203000018_cafe.sql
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

-- ===== 20261203000019_inventory.sql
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

-- ===== 20261203000020_face.sql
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

-- ===== 20261203000021_cabin_layout.sql
-- A cabin room that can grow (one tile each way, for snowflakes) and whose door and windows can move.
-- Windows and the door sit on the two back walls: the door on the back wall (j = 0), windows on either.

alter table private.villages
  add column cabin_size int not null default 6 check (cabin_size between 4 and 12),
  add column cabin_door int not null default 4,
  add column cabin_windows jsonb not null default '{"back":[1,2],"left":[3,4]}'::jsonb;

create or replace function private.scene_size(p_village uuid, p_scene text)
returns int[] language sql stable set search_path = '' as $$
  select case when p_scene = 'cabin' then array[v.cabin_size, v.cabin_size] else array[v.size_w, v.size_d] end
  from private.villages v where v.id = p_village
$$;

create or replace function private.placement_error(p_village uuid, p_item text, p_i int, p_j int, p_rot int default 0, p_exclude uuid default null)
returns text language plpgsql stable set search_path = '' as $$
declare
  it record;
  o record;
  sz int[];
  w int; d int;
  fw int; fd int;
  occ boolean[];
  seen boolean[];
  queue int[];
  head int := 1;
  total_free int := 0;
  reached int := 0;
  start int := 0;
  k int; ci int; cj int; ni int; nj int; nk int;
  cab record;
begin
  select fp_w, fp_d, scene, layer into it from private.items where key = p_item;
  select cabin_size, cabin_door,
    array(select x::int from jsonb_array_elements_text(cabin_windows -> 'back') x) as back,
    array(select x::int from jsonb_array_elements_text(cabin_windows -> 'left') x) as lft
  into cab from private.villages where id = p_village;
  -- wall decorations: one per wall spot, only where the back walls have no window or door
  if it.layer = 'wall' then
    if not (
      (p_rot = 0 and p_j = 0 and p_i between 0 and cab.cabin_size - 1 and p_i <> cab.cabin_door and not p_i = any(cab.back))
      or (p_rot = 3 and p_i = 0 and p_j between 0 and cab.cabin_size - 1 and not p_j = any(cab.lft))
    ) then
      return 'not_on_wall';
    end if;
    if exists (
      select 1 from private.village_objects vo join private.items x on x.key = vo.item
      where vo.village_id = p_village and vo.scene = it.scene and x.layer = 'wall'
        and vo.i = p_i and vo.j = p_j and vo.rot = p_rot and vo.id is distinct from p_exclude
    ) then
      return 'occupied';
    end if;
    return null;
  end if;
  fw := case when p_rot % 2 = 1 then it.fp_d else it.fp_w end;
  fd := case when p_rot % 2 = 1 then it.fp_w else it.fp_d end;
  sz := private.scene_size(p_village, it.scene);
  w := sz[1]; d := sz[2];
  if p_i < 0 or p_j < 0 or p_i + fw > w or p_j + fd > d then
    return 'out_of_bounds';
  end if;

  occ := array_fill(false, array[w * d]);
  for o in
    select vo.i, vo.j,
      case when vo.rot % 2 = 1 then x.fp_d else x.fp_w end as ow,
      case when vo.rot % 2 = 1 then x.fp_w else x.fp_d end as od
    from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = p_village and vo.scene = it.scene and x.layer = it.layer
      and vo.id is distinct from p_exclude
  loop
    for dj in 0..o.od - 1 loop
      for di in 0..o.ow - 1 loop
        if o.i + di < w and o.j + dj < d then
          occ[(o.j + dj) * w + (o.i + di) + 1] := true;
        end if;
      end loop;
    end loop;
  end loop;

  for dj in 0..fd - 1 loop
    for di in 0..fw - 1 loop
      k := (p_j + dj) * w + (p_i + di) + 1;
      if occ[k] then
        return 'occupied';
      end if;
      occ[k] := true;
    end loop;
  end loop;

  if it.layer = 'floor' then
    return null;
  end if;

  -- the floor tile in front of the cabin door stays clear, or nobody could get out
  if it.scene = 'cabin' and p_j = 0 and cab.cabin_door between p_i and p_i + fw - 1 then
    return 'blocks_door';
  end if;

  seen := array_fill(false, array[w * d]);
  for k in 1..w * d loop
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
    ci := (k - 1) % w;
    cj := (k - 1) / w;
    for dd in 0..3 loop
      ni := ci + (array[1, -1, 0, 0])[dd + 1];
      nj := cj + (array[0, 0, 1, -1])[dd + 1];
      if ni >= 0 and nj >= 0 and ni < w and nj < d then
        nk := nj * w + ni + 1;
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
    'cabin', jsonb_build_object('size', v.cabin_size, 'door', v.cabin_door, 'windows', v.cabin_windows),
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


create function public.expand_cabin()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  economy jsonb := private.setting('economy');
  price int := (economy ->> 'cabinExpandPrice')::int;
  max_size int := (economy ->> 'maxCabinSize')::int;
  v record;
  balance int;
begin
  select id, cabin_size into v from private.villages where owner_id = uid for update;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  if v.cabin_size >= max_size then
    return jsonb_build_object('ok', false, 'error', 'max_room');
  end if;
  select snowflakes into balance from private.profiles where id = uid for update;
  if balance < price then
    return jsonb_build_object('ok', false, 'error', 'not_enough');
  end if;
  update private.profiles set snowflakes = snowflakes - price where id = uid returning snowflakes into balance;
  update private.villages set cabin_size = cabin_size + 1 where id = v.id;
  insert into private.snowflake_ledger (user_id, delta, reason, ref_village) values (uid, -price, 'buy', v.id);
  return jsonb_build_object('ok', true, 'snowflakes', balance,
    'cabin', (select jsonb_build_object('size', cabin_size, 'door', cabin_door, 'windows', cabin_windows) from private.villages where id = v.id));
end $$;

/** Move the door (back wall) and choose which wall tiles have windows. Free. */
create function public.set_cabin_layout(p_door int, p_windows jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
  back int[];
  lft int[];
  n int;
begin
  select id, cabin_size into v from private.villages where owner_id = auth.uid() for update;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_village');
  end if;
  n := v.cabin_size;
  if p_door is null or p_door < 0 or p_door >= n
    or p_windows is null or jsonb_typeof(p_windows) <> 'object'
    or jsonb_typeof(p_windows -> 'back') is distinct from 'array' or jsonb_typeof(p_windows -> 'left') is distinct from 'array'
    or exists (select 1 from jsonb_array_elements(p_windows -> 'back') e where jsonb_typeof(e) <> 'number')
    or exists (select 1 from jsonb_array_elements(p_windows -> 'left') e where jsonb_typeof(e) <> 'number')
  then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  back := array(select distinct (e #>> '{}')::numeric::int from jsonb_array_elements(p_windows -> 'back') e order by 1);
  lft := array(select distinct (e #>> '{}')::numeric::int from jsonb_array_elements(p_windows -> 'left') e order by 1);
  if cardinality(back) <> jsonb_array_length(p_windows -> 'back') or cardinality(lft) <> jsonb_array_length(p_windows -> 'left')
    or exists (select 1 from unnest(back || lft) k where k < 0 or k >= n)
    or p_door = any(back)
  then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  -- a decoration hangs where the window or door would go
  if exists (
    select 1 from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = v.id and vo.scene = 'cabin' and x.layer = 'wall'
      and case when vo.rot = 3 then vo.j = any(lft) else vo.i = p_door or vo.i = any(back) end
  ) then
    return jsonb_build_object('ok', false, 'error', 'wall_item_there');
  end if;
  -- furniture stands where the new door would open
  if exists (
    select 1 from private.village_objects vo join private.items x on x.key = vo.item
    where vo.village_id = v.id and vo.scene = 'cabin' and x.layer = 'object' and vo.j = 0
      and p_door between vo.i and vo.i + (case when vo.rot % 2 = 1 then x.fp_d else x.fp_w end) - 1
  ) then
    return jsonb_build_object('ok', false, 'error', 'door_blocked');
  end if;
  update private.villages
  set cabin_door = p_door, cabin_windows = jsonb_build_object('back', to_jsonb(back), 'left', to_jsonb(lft))
  where id = v.id;
  return jsonb_build_object('ok', true,
    'cabin', jsonb_build_object('size', n, 'door', p_door, 'windows', jsonb_build_object('back', to_jsonb(back), 'left', to_jsonb(lft))));
end $$;

revoke all on function public.expand_cabin(), public.set_cabin_layout(int, jsonb) from public, anon, authenticated;
grant execute on function public.expand_cabin(), public.set_cabin_layout(int, jsonb) to authenticated;

-- ===== 99990101000000_config.sql
-- GENERATED by tools/db/generate.ts from src/config and the sprite manifest. Do not edit by hand.

-- items
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$wish_tree$q$, null, 2, 2, true, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$cabin$q$, 40, 3, 3, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$pine_large$q$, 5, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$pine_small$q$, 3, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$lamp$q$, 6, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snowman$q$, 8, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_red$q$, 5, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_lantern$q$, 7, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_gift$q$, 7, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_trio$q$, 9, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_mushroom$q$, 8, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_chief$q$, 12, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gift_red$q$, 2, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gift_green$q$, 2, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$sleigh$q$, 12, 2, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$reindeer$q$, 10, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bench$q$, 5, 2, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$candy_cane$q$, 2, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$ice_pond$q$, 8, 2, 2, false, $q$outside$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$igloo$q$, 15, 2, 2, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$postbox$q$, 6, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$fence$q$, 1, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$light_tree$q$, 9, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$lantern_post$q$, 5, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snowy_rocks$q$, 2, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snow_angel$q$, 2, 1, 1, false, $q$outside$q$, $q$floor$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$stone_path$q$, 1, 1, 1, false, $q$outside$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$grass_path$q$, 1, 1, 1, false, $q$outside$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$dirt_path$q$, 1, 1, 1, false, $q$outside$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$birdhouse$q$, 6, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$penguin$q$, 9, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$campfire$q$, 12, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$well$q$, 14, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$ice_sculpture$q$, 11, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$giant_gift$q$, 16, 2, 2, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$polar_bear$q$, 18, 2, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$market_stall$q$, 22, 2, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bakery$q$, 38, 2, 2, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$coffee_shop$q$, 30, 2, 2, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gingerbread_statue$q$, 2, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$bread$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bungeoppang_stall$q$, 3, 2, 1, false, $q$outside$q$, $q$object$q$, true, $q$bread$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$cake_house$q$, 5, 2, 2, false, $q$outside$q$, $q$object$q$, true, $q$bread$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$fireplace$q$, 15, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$mini_tree$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$sofa$q$, 8, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$rug$q$, 4, 2, 2, false, $q$cabin$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$cocoa_table$q$, 3, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bed$q$, 10, 1, 2, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gift_pile$q$, 4, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$stand_lamp$q$, 5, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bookshelf$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$rocking_chair$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$piano$q$, 14, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$poinsettia$q$, 3, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$teddy$q$, 4, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$round_rug$q$, 4, 2, 2, false, $q$cabin$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$candles$q$, 3, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$cat_bed$q$, 7, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$log_basket$q$, 3, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$cookie_stool$q$, 4, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$coat_rack$q$, 5, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snow_globe$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$armchair$q$, 8, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gingerbread_house$q$, 8, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$rocking_horse$q$, 9, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$toy_train$q$, 10, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$writing_desk$q$, 10, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$big_tree$q$, 18, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$wreath$q$, 6, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$light_garland$q$, 4, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$wall_stocking$q$, 3, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$painting$q$, 9, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$cuckoo_clock$q$, 11, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bread_basket$q$, 1, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$bread$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$christmas_cake$q$, 2, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$bread$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gingerbread_garland$q$, 1, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$bread$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_book$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gnome_cookies$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$queen_bed$q$, 16, 2, 2, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$wardrobe$q$, 8, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$dining_set$q$, 10, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$kitchen_stove$q$, 14, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$standing_mirror$q$, 5, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$monstera$q$, 5, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$radio$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$toy_box$q$, 5, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$advent_calendar$q$, 4, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$star_lights$q$, 4, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$star_rug$q$, 8, 3, 3, false, $q$cabin$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$plaid_rug$q$, 8, 3, 3, false, $q$cabin$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$big_round_rug$q$, 9, 3, 3, false, $q$cabin$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$runner_rug$q$, 4, 1, 3, false, $q$cabin$q$, $q$floor$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$nordic_rug$q$, 6, 2, 3, false, $q$cabin$q$, $q$floor$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$medallion_rug$q$, 14, 4, 4, false, $q$cabin$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snowflake_mat$q$, 2, 1, 1, false, $q$cabin$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$piano_stool$q$, 3, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$piano_bench$q$, 5, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$coffee_table$q$, 6, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$floor_cushion$q$, 2, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bean_bag$q$, 5, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$dresser$q$, 7, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$fish_tank$q$, 9, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gramophone$q$, 11, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$globe$q$, 6, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$guitar$q$, 8, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$bathtub$q$, 15, 2, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$fridge$q$, 10, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$nutcracker$q$, 7, 1, 1, false, $q$cabin$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$stacked_books$q$, 3, 1, 1, false, $q$cabin$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$wall_shelf$q$, 5, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$mistletoe$q$, 4, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$family_photo$q$, 5, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$wall_lamp$q$, 6, 1, 1, false, $q$cabin$q$, $q$wall$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snow_fort$q$, 9, 2, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$wooden_sled$q$, 6, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$ski_rack$q$, 7, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$signpost$q$, 4, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snowball_pile$q$, 2, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$ice_rink$q$, 15, 3, 3, false, $q$outside$q$, $q$floor$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$woodpile$q$, 5, 2, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$gazebo$q$, 25, 2, 2, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$light_arch$q$, 8, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$snow_bunny$q$, 6, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$fox$q$, 10, 1, 1, false, $q$outside$q$, $q$object$q$, true, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$owl$q$, 8, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$frozen_fountain$q$, 20, 2, 2, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;
insert into private.items (key, price, fp_w, fp_d, fixed, scene, layer, rotatable, currency) values ($q$holly_bush$q$, 3, 1, 1, false, $q$outside$q$, $q$object$q$, false, $q$snow$q$) on conflict (key) do update set price = excluded.price, fp_w = excluded.fp_w, fp_d = excluded.fp_d, fixed = excluded.fixed, scene = excluded.scene, layer = excluded.layer, rotatable = excluded.rotatable, currency = excluded.currency;

-- character dress-up
insert into private.cosmetics (slot, key, price) values ($q$hair$q$, $q$short$q$, 0) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hair$q$, $q$bob$q$, 6) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hair$q$, $q$bun$q$, 6) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hair$q$, $q$pigtails$q$, 8) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hair$q$, $q$long$q$, 8) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$coat_blue$q$, 0) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$coat_red$q$, 6) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$sweater_green$q$, 9) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$puffer_white$q$, 12) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$santa_suit$q$, 16) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$hanbok$q$, 16) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$striped_sweater$q$, 7) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$plaid_pajama$q$, 8) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$pink_puffer$q$, 12) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$reindeer_hoodie$q$, 12) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$cat_hoodie$q$, 12) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$snowman_suit$q$, 12) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$elf_suit$q$, 14) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$top$q$, $q$tuxedo$q$, 18) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$santa$q$, 0) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$none$q$, 0) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$bow$q$, 3) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$beanie$q$, 6) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$earmuffs$q$, 7) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$antlers$q$, 10) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$cat_hood$q$, 8) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$top_hat$q$, 8) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$hat$q$, $q$crown$q$, 20) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$face$q$, $q$none$q$, 0) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$face$q$, $q$sunglasses$q$, 8) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$face$q$, $q$heart_glasses$q$, 10) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$face$q$, $q$round_glasses$q$, 6) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$face$q$, $q$ski_goggles$q$, 10) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$face$q$, $q$rudolph_nose$q$, 5) on conflict (slot, key) do update set price = excluded.price;
insert into private.cosmetics (slot, key, price) values ($q$face$q$, $q$carrot_nose$q$, 5) on conflict (slot, key) do update set price = excluded.price;

-- starter layout for new villages
truncate private.starter_objects;
insert into private.starter_objects (item, i, j, scene) values ($q$wish_tree$q$, 3, 3, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$cabin$q$, 5, 0, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$pine_large$q$, 0, 0, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$pine_small$q$, 1, 0, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$pine_large$q$, 0, 2, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$pine_small$q$, 7, 6, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$lamp$q$, 1, 4, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$lamp$q$, 6, 4, $q$outside$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$fireplace$q$, 1, 0, $q$cabin$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$mini_tree$q$, 0, 0, $q$cabin$q$);
insert into private.starter_objects (item, i, j, scene) values ($q$rug$q$, 1, 2, $q$cabin$q$);

-- settings
insert into private.settings (key, value) values ($q$economy$q$, $q${"starterSnowflakes":20,"rewardPerLetter":3,"dailyRewardLimit":10,"refundRate":1,"giftAmounts":[1,3,5,10],"giftDailyLimit":20,"expandPrice":50,"maxIslandSize":16,"cabinExpandPrice":40,"maxCabinSize":10}$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$letters$q$, $q${"limits":{"nickname":12,"villageName":20,"content":300,"minRewardLength":10},"decorations":[{"key":"gift_red","name":"빨간 선물 상자","ornament":"red"},{"key":"gift_green","name":"초록 선물 상자","ornament":"green"},{"key":"star","name":"별","ornament":"gold"},{"key":"bell","name":"종","ornament":"gold"},{"key":"cookie","name":"쿠키","ornament":"brown"},{"key":"sock","name":"양말","ornament":"red"},{"key":"snowflake","name":"눈송이","ornament":"silver"},{"key":"ribbon","name":"리본","ornament":"blue"}],"kinds":["크리스마스 인사","감사 인사","새해 소원","응원 메시지","자유 메시지"],"rateLimits":{"perIpPerMinute":5,"perIpPerHour":40,"perSenderPerVillagePer10Min":3}}$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$starter_village$q$, $q${"size":[8,8],"spawn":[3,6]}$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$cabin$q$, $q${"size":[6,6],"door":4,"windows":{"back":[1,2],"left":[3,4]}}$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$unlock_at$q$, $q$"2026-12-25T00:00:00+09:00"$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$cafe$q$, $q${"shopItem":"coffee_shop","menu":{"americano":3,"latte":4,"vanilla_latte":4,"cappuccino":4,"caramel_macchiato":5,"mocha":5,"einspanner":5,"gingerbread_latte":6,"peppermint_mocha":6,"eggnog_latte":7}}$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$santa$q$, $q${"maxWishes":5}$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$bakery$q$, $q${"dailyBakes":3,"types":["bungeoppang","gingerbread","croissant","stollen"]}$q$::jsonb) on conflict (key) do update set value = excluded.value;
insert into private.settings (key, value) values ($q$cosmetics$q$, $q${"default":{"hair":"short","hairColor":"brown","top":"coat_blue","hat":"santa","face":"none"},"hairColors":["brown","black","blonde","ginger","pink","silver","mint"]}$q$::jsonb) on conflict (key) do update set value = excluded.value;

-- word filter
truncate private.filter_patterns;
insert into private.filter_patterns (pattern, severity) values ($q$시[\s.,!?~*+=/_^:;0-9-]{0,2}발$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$씨[\s.,!?~*+=/_^:;0-9-]{0,2}발$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$씨[\s.,!?~*+=/_^:;0-9-]{0,2}바$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$시[\s.,!?~*+=/_^:;0-9-]{0,2}바$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$쉬[\s.,!?~*+=/_^:;0-9-]{0,2}발$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$쓰[\s.,!?~*+=/_^:;0-9-]{0,2}발$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$씌[\s.,!?~*+=/_^:;0-9-]{0,2}발$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$씨[\s.,!?~*+=/_^:;0-9-]{0,2}빨$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$시[\s.,!?~*+=/_^:;0-9-]{0,2}빨$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$싀[\s.,!?~*+=/_^:;0-9-]{0,2}발$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$ㅅ[\s.,!?~*+=/_^:;0-9-]{0,2}ㅂ$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$ㅆ[\s.,!?~*+=/_^:;0-9-]{0,2}ㅂ$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$ㅅ[\s.,!?~*+=/_^:;0-9-]{0,2}발$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$시[\s.,!?~*+=/_^:;0-9-]{0,2}ㅂ$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$좆$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$존[\s.,!?~*+=/_^:;0-9-]{0,2}나$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$졸[\s.,!?~*+=/_^:;0-9-]{0,2}라$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$ㅈ[\s.,!?~*+=/_^:;0-9-]{0,2}ㄴ$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$좃[\s.,!?~*+=/_^:;0-9-]{0,2}나$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$개[\s.,!?~*+=/_^:;0-9-]{0,2}새[\s.,!?~*+=/_^:;0-9-]{0,2}끼$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$개[\s.,!?~*+=/_^:;0-9-]{0,2}새[\s.,!?~*+=/_^:;0-9-]{0,2}기$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$개[\s.,!?~*+=/_^:;0-9-]{0,2}색[\s.,!?~*+=/_^:;0-9-]{0,2}기$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$개[\s.,!?~*+=/_^:;0-9-]{0,2}색[\s.,!?~*+=/_^:;0-9-]{0,2}끼$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$개[\s.,!?~*+=/_^:;0-9-]{0,2}쉐[\s.,!?~*+=/_^:;0-9-]{0,2}이$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$개[\s.,!?~*+=/_^:;0-9-]{0,2}세[\s.,!?~*+=/_^:;0-9-]{0,2}끼$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$ㄱ[\s.,!?~*+=/_^:;0-9-]{0,2}ㅅ[\s.,!?~*+=/_^:;0-9-]{0,2}ㄲ$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$병[\s.,!?~*+=/_^:;0-9-]{0,2}신$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$븅[\s.,!?~*+=/_^:;0-9-]{0,2}신$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$빙[\s.,!?~*+=/_^:;0-9-]{0,2}신$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$ㅂ[\s.,!?~*+=/_^:;0-9-]{0,2}ㅅ$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$병[\s.,!?~*+=/_^:;0-9-]{0,2}1[\s.,!?~*+=/_^:;0-9-]{0,2}신$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$지[\s.,!?~*+=/_^:;0-9-]{0,2}랄$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$ㅈ[\s.,!?~*+=/_^:;0-9-]{0,2}ㄹ$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$염[\s.,!?~*+=/_^:;0-9-]{0,2}병$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$씹[\s.,!?~*+=/_^:;0-9-]{0,2}새$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$씹[\s.,!?~*+=/_^:;0-9-]{0,2}창$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$씹[\s.,!?~*+=/_^:;0-9-]{0,2}년$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$썅$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$미[\s.,!?~*+=/_^:;0-9-]{0,2}친[\s.,!?~*+=/_^:;0-9-]{0,2}놈$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$미[\s.,!?~*+=/_^:;0-9-]{0,2}친[\s.,!?~*+=/_^:;0-9-]{0,2}년$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$미[\s.,!?~*+=/_^:;0-9-]{0,2}친[\s.,!?~*+=/_^:;0-9-]{0,2}새[\s.,!?~*+=/_^:;0-9-]{0,2}끼$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$닥[\s.,!?~*+=/_^:;0-9-]{0,2}쳐$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$꺼[\s.,!?~*+=/_^:;0-9-]{0,2}져$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$엿[\s.,!?~*+=/_^:;0-9-]{0,2}먹[\s.,!?~*+=/_^:;0-9-]{0,2}어$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$f[\s.,!?~*+=/_^:;0-9-]{0,2}u[\s.,!?~*+=/_^:;0-9-]{0,2}c[\s.,!?~*+=/_^:;0-9-]{0,2}k$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$s[\s.,!?~*+=/_^:;0-9-]{0,2}h[\s.,!?~*+=/_^:;0-9-]{0,2}i[\s.,!?~*+=/_^:;0-9-]{0,2}t$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$b[\s.,!?~*+=/_^:;0-9-]{0,2}i[\s.,!?~*+=/_^:;0-9-]{0,2}t[\s.,!?~*+=/_^:;0-9-]{0,2}c[\s.,!?~*+=/_^:;0-9-]{0,2}h$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$a[\s.,!?~*+=/_^:;0-9-]{0,2}s[\s.,!?~*+=/_^:;0-9-]{0,2}s[\s.,!?~*+=/_^:;0-9-]{0,2}h[\s.,!?~*+=/_^:;0-9-]{0,2}o[\s.,!?~*+=/_^:;0-9-]{0,2}l[\s.,!?~*+=/_^:;0-9-]{0,2}e$q$, 'mask');
insert into private.filter_patterns (pattern, severity) values ($q$느[\s.,!?~*+=/_^:;0-9-]{0,2}금[\s.,!?~*+=/_^:;0-9-]{0,2}마$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$니[\s.,!?~*+=/_^:;0-9-]{0,2}애[\s.,!?~*+=/_^:;0-9-]{0,2}미$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$니[\s.,!?~*+=/_^:;0-9-]{0,2}어[\s.,!?~*+=/_^:;0-9-]{0,2}미$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$니[\s.,!?~*+=/_^:;0-9-]{0,2}미[\s.,!?~*+=/_^:;0-9-]{0,2}럴$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$엠[\s.,!?~*+=/_^:;0-9-]{0,2}창$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$애[\s.,!?~*+=/_^:;0-9-]{0,2}미[\s.,!?~*+=/_^:;0-9-]{0,2}뒤$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$애[\s.,!?~*+=/_^:;0-9-]{0,2}비[\s.,!?~*+=/_^:;0-9-]{0,2}뒤$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$니[\s.,!?~*+=/_^:;0-9-]{0,2}엄[\s.,!?~*+=/_^:;0-9-]{0,2}마$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$죽[\s.,!?~*+=/_^:;0-9-]{0,2}어[\s.,!?~*+=/_^:;0-9-]{0,2}라$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$죽[\s.,!?~*+=/_^:;0-9-]{0,2}여[\s.,!?~*+=/_^:;0-9-]{0,2}버$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$죽[\s.,!?~*+=/_^:;0-9-]{0,2}일[\s.,!?~*+=/_^:;0-9-]{0,2}거$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$죽[\s.,!?~*+=/_^:;0-9-]{0,2}인[\s.,!?~*+=/_^:;0-9-]{0,2}다$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$자[\s.,!?~*+=/_^:;0-9-]{0,2}살[\s.,!?~*+=/_^:;0-9-]{0,2}해$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$뒤[\s.,!?~*+=/_^:;0-9-]{0,2}져[\s.,!?~*+=/_^:;0-9-]{0,2}라$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$뒈[\s.,!?~*+=/_^:;0-9-]{0,2}져$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$디[\s.,!?~*+=/_^:;0-9-]{0,2}져[\s.,!?~*+=/_^:;0-9-]{0,2}라$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$찾[\s.,!?~*+=/_^:;0-9-]{0,2}아[\s.,!?~*+=/_^:;0-9-]{0,2}간[\s.,!?~*+=/_^:;0-9-]{0,2}다$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$섹[\s.,!?~*+=/_^:;0-9-]{0,2}스$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$강[\s.,!?~*+=/_^:;0-9-]{0,2}간$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$성[\s.,!?~*+=/_^:;0-9-]{0,2}폭[\s.,!?~*+=/_^:;0-9-]{0,2}행$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$야[\s.,!?~*+=/_^:;0-9-]{0,2}동$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$따[\s.,!?~*+=/_^:;0-9-]{0,2}먹$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$한[\s.,!?~*+=/_^:;0-9-]{0,2}남[\s.,!?~*+=/_^:;0-9-]{0,2}충$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$김[\s.,!?~*+=/_^:;0-9-]{0,2}치[\s.,!?~*+=/_^:;0-9-]{0,2}녀$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$틀[\s.,!?~*+=/_^:;0-9-]{0,2}딱$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$급[\s.,!?~*+=/_^:;0-9-]{0,2}식[\s.,!?~*+=/_^:;0-9-]{0,2}충$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$맘[\s.,!?~*+=/_^:;0-9-]{0,2}충$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$장[\s.,!?~*+=/_^:;0-9-]{0,2}애[\s.,!?~*+=/_^:;0-9-]{0,2}인[\s.,!?~*+=/_^:;0-9-]{0,2}새[\s.,!?~*+=/_^:;0-9-]{0,2}끼$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$흑[\s.,!?~*+=/_^:;0-9-]{0,2}형$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$짱[\s.,!?~*+=/_^:;0-9-]{0,2}깨$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$쪽[\s.,!?~*+=/_^:;0-9-]{0,2}바[\s.,!?~*+=/_^:;0-9-]{0,2}리$q$, 'reject');
insert into private.filter_patterns (pattern, severity) values ($q$https?://$q$, 'contact');
insert into private.filter_patterns (pattern, severity) values ($q$www\.$q$, 'contact');
insert into private.filter_patterns (pattern, severity) values ($q$[a-z0-9-]+\.(com|net|kr|co|io|me|ly|gg)(?![a-z0-9])$q$, 'contact');
insert into private.filter_patterns (pattern, severity) values ($q$01[016789][ .-]?[0-9]{3,4}[ .-]?[0-9]{4}$q$, 'contact');
insert into private.filter_patterns (pattern, severity) values ($q$[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$q$, 'contact');
insert into private.filter_patterns (pattern, severity) values ($q$카톡|카카오톡|오픈채팅|오픈카톡|인스타|디엠|dm|텔레그램|라인아이디$q$, 'contact');
insert into private.filter_patterns (pattern, severity) values ($q$@[a-z0-9._]{3,}$q$, 'contact');

-- villages created before the cabin existed get the starter interior once
do $$ begin
  if not exists (select 1 from private.settings where key = 'cabin_backfilled') then
    insert into private.village_objects (village_id, item, i, j, scene)
    select v.id, s.item, s.i, s.j, s.scene from private.villages v cross join private.starter_objects s
    where s.scene = 'cabin' and not exists (select 1 from private.village_objects o where o.village_id = v.id and o.scene = 'cabin');
    insert into private.settings (key, value) values ('cabin_backfilled', 'true'::jsonb);
  end if;
end $$;
