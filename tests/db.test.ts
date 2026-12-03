// Database rule tests against a local PostgreSQL with a Supabase stub.
// Run with TEST_DATABASE_URL=postgres://user:pass@localhost:5432/postgres npm test
// (skipped when the variable is not set). Each run uses a fresh database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const ADMIN_URL = process.env.TEST_DATABASE_URL;
const DB = `sobok_test_${process.pid}`;
const dbUrl = ADMIN_URL ? ADMIN_URL.replace(/\/[^/]*$/, `/${DB}`) : '';

function psql(url: string, sql: string, file?: string): string {
  const args = [url, '-v', 'ON_ERROR_STOP=1', '-q', '-At'];
  if (file) args.push('-f', file);
  return execFileSync('psql', args, { encoding: 'utf8', input: file ? '' : sql, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}

const USERS = {
  owner: '11111111-1111-1111-1111-111111111111',
  friend: '22222222-2222-2222-2222-222222222222',
  stranger: '33333333-3333-3333-3333-333333333333',
};

/** Call SQL as an API role, like PostgREST does: role + JWT claims + request headers. */
function as(who: keyof typeof USERS | 'anon', sql: string, ip = '10.0.0.1'): any {
  const claims = who === 'anon' ? '' : JSON.stringify({ sub: USERS[who], role: 'authenticated' });
  const role = who === 'anon' ? 'anon' : 'authenticated';
  const headers = JSON.stringify({ 'x-forwarded-for': `${ip}, 172.16.0.1` });
  const out = psql(
    dbUrl,
    `select set_config('request.jwt.claims', '${claims}', false), set_config('request.headers', '${headers}', false) \\g /dev/null
set role ${role};
${sql}`,
  );
  const last = out.split('\n').pop() ?? '';
  try { return JSON.parse(last); } catch { return last; }
}

const skip = !ADMIN_URL;

before(() => {
  if (skip) return;
  psql(ADMIN_URL!, `create database ${DB}`);
  psql(dbUrl, '', 'tests/db/supabase-stub.sql');
  for (const f of readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()) {
    psql(dbUrl, '', `supabase/migrations/${f}`);
  }
  psql(dbUrl, `insert into auth.users (id) values ('${USERS.owner}'), ('${USERS.friend}'), ('${USERS.stranger}')`);
});

after(() => {
  if (skip) return;
  psql(ADMIN_URL!, `drop database if exists ${DB} with (force)`);
});

test('tables are not reachable directly over the API roles', { skip }, () => {
  assert.throws(() => as('anon', 'select * from private.messages'), /permission denied/);
  assert.throws(() => as('owner', 'select * from private.villages'), /permission denied/);
  assert.throws(() => as('anon', "select public.my_village()"), /permission denied/);
});

test('creating a village gives the starter layout and snowflakes', { skip }, () => {
  const r = as('owner', "select public.create_village('다연이의 눈꽃마을', '다연')");
  assert.equal(r.ok, true);
  assert.equal(r.village.name, '다연이의 눈꽃마을');
  assert.equal(r.village.snowflakes, 20);
  assert.equal(r.village.isOwner, true);
  assert.ok(r.village.objects.some((o: any) => o.item === 'wish_tree'));
  assert.match(r.village.slug, /^[a-z2-9]{6}$/);
  assert.equal(as('owner', "select public.create_village('또 다른 마을', '다연')").error, 'already_exists');
  assert.equal(as('friend', "select public.create_village('시발 마을', '친구')").error, 'bad_words');
});

test('visitors see the village but never letters; anyone can send one', { skip }, () => {
  const slug = as('owner', 'select public.my_village()').slug;
  const view = as('anon', `select public.get_village('${slug}')`);
  assert.equal(view.isOwner, false);
  assert.equal(view.snowflakes, undefined);

  const sent = as('anon', `select public.send_letter('${slug}', '익명의 산타', '메리 크리스마스! 올해도 고마웠어', false, 'star')`, '10.0.0.2');
  assert.equal(sent.ok, true);
  assert.equal(sent.reward, 0);
  assert.equal(sent.messageCount, 1);
  assert.deepEqual(as('anon', `select public.get_village('${slug}')`).ornaments, ['star']);
  assert.equal(JSON.stringify(as('anon', `select public.get_village('${slug}')`)).includes('메리'), false);
});

test('letters stay locked until the unlock time, even for the owner', { skip }, () => {
  const box = as('owner', 'select public.mailbox()');
  assert.equal(box.locked, true);
  assert.equal(box.messages, undefined);
  assert.equal(box.count, 1);

  psql(dbUrl, "update private.villages set unlock_at = now() - interval '1 second'");
  const open = as('owner', 'select public.mailbox()');
  assert.equal(open.locked, false);
  assert.equal(open.messages[0].content, '메리 크리스마스! 올해도 고마웠어');
  assert.equal(open.messages[0].senderName, '익명의 산타');
  psql(dbUrl, "update private.villages set unlock_at = '2026-12-25T00:00:00+09:00'");
});

test('swears are masked, severe words rejected', { skip }, () => {
  const slug = as('owner', 'select public.my_village()').slug;
  const masked = as('anon', `select public.send_letter('${slug}', '친구', '시1발 너무 보고싶다', false, 'bell')`, '10.0.0.3');
  assert.equal(masked.ok, true);
  assert.equal(masked.masked, true);
  const stored = psql(dbUrl, "select content from private.messages where decoration = 'bell'");
  assert.equal(stored, '♡♡ 너무 보고싶다');
  const rejected = as('anon', `select public.send_letter('${slug}', '친구', '느금마', false, 'bell')`, '10.0.0.3');
  assert.equal(rejected.error, 'rejected');
  assert.equal(as('anon', `select public.send_letter('${slug}', '친구', '안녕', false, 'not_a_decoration')`, '10.0.0.3').error, 'invalid_input');
});

test('rate limit per sender per village', { skip }, () => {
  const slug = as('owner', 'select public.my_village()').slug;
  const results = [1, 2, 3, 4].map(() => as('anon', `select public.send_letter('${slug}', '도배', '안녕안녕안녕', false, 'cookie')`, '10.9.9.9'));
  assert.deepEqual(results.map((r) => r.ok), [true, true, true, false]);
  assert.equal(results[3].error, 'too_many');
});

test('senders with a village earn snowflakes once per village per day', { skip }, () => {
  const ownerSlug = as('owner', 'select public.my_village()').slug;
  as('friend', "select public.create_village('친구네 마을', '친구')");
  const first = as('friend', `select public.send_letter('${ownerSlug}', '친구', '항상 고마워 메리 크리스마스', false, 'sock')`);
  assert.equal(first.reward, 3);
  assert.equal(first.snowflakes, 23);
  const second = as('friend', `select public.send_letter('${ownerSlug}', '친구', '한 번 더 보내는 편지야 안녕', false, 'sock')`);
  assert.equal(second.reward, 0);
  const friendSlug = as('friend', 'select public.my_village()').slug;
  // nobody can leave a letter in their own village
  const own = as('friend', `select public.send_letter('${friendSlug}', '친구', '내 마을에 보내는 편지 테스트', false, 'sock')`);
  assert.deepEqual([own.ok, own.error], [false, 'own_village']);
  const short = as('owner', `select public.send_letter('${friendSlug}', '다연', '짧아', false, 'sock')`);
  assert.equal(short.reward, 0);
});

test('buying and placing follows prices and keeps every tile reachable', { skip }, () => {
  const before = as('owner', 'select public.my_village()');
  assert.equal(as('owner', "select public.place_object('cabin', 0, 5)").error, 'not_enough');
  assert.equal(as('owner', "select public.place_object('wish_tree', 0, 6)").error, 'not_for_sale');
  assert.equal(as('owner', "select public.place_object('pine_small', 3, 3)").error, 'occupied');
  assert.equal(as('owner', "select public.place_object('pine_small', 8, 0)").error, 'out_of_bounds');

  const placed = as('owner', "select public.place_object('snowman', 2, 6)");
  assert.equal(placed.ok, true);
  assert.equal(placed.snowflakes, before.snowflakes - 8);

  // wall off the corner tile (7,7): (6,7) then (7,6) is already a pine in the starter layout
  const wall = as('owner', "select public.place_object('pine_small', 6, 7)");
  assert.equal(wall.error, 'blocks_path');

  // putting it away keeps it in the storage box (no money back)
  const removed = as('owner', `select public.remove_object('${placed.id}')`);
  assert.deepEqual([removed.refund, removed.snowflakes, removed.inventory.snowman], [0, before.snowflakes - 8, 1]);
  const tree = before.objects.find((o: any) => o.item === 'wish_tree');
  assert.equal(as('owner', `select public.remove_object('${tree.id}')`).error, 'fixed');
  assert.equal(as('friend', `select public.remove_object('${before.objects[1].id}')`).error, 'not_found');
});

test('read, hide and report only work for the owner after unlock', { skip }, () => {
  const id = psql(dbUrl, "select m.id from private.messages m join private.villages v on v.id = m.village_id where v.owner_id = '11111111-1111-1111-1111-111111111111' order by m.created_at limit 1");
  assert.equal(as('owner', `select public.mark_read('${id}')`).error, 'not_found'); // still locked
  psql(dbUrl, "update private.villages set unlock_at = now() - interval '1 second'");
  assert.equal(as('friend', `select public.mark_read('${id}')`).error, 'not_found'); // not the owner
  assert.equal(as('owner', `select public.mark_read('${id}')`).ok, true);
  const before = as('owner', 'select public.mailbox()');
  assert.equal(before.messages.find((m: any) => m.id === id).isRead, true);
  assert.equal(as('owner', `select public.hide_message('${id}', true)`).ok, true);
  const after = as('owner', 'select public.mailbox()');
  assert.equal(after.messages.some((m: any) => m.id === id), false);
  assert.equal(psql(dbUrl, `select status from private.messages where id = '${id}'`), 'reported');
  assert.throws(() => as('anon', `select public.mark_read('${id}')`), /permission denied/);
  psql(dbUrl, "update private.villages set unlock_at = '2026-12-25T00:00:00+09:00'");
});

test('random letters go to someone else, never twice in a row, and block contact details', { skip }, () => {
  const ownerSlug = as('owner', 'select public.my_village()').slug;
  const friendSlug = as('friend', 'select public.my_village()').slug;
  // the friend already wrote to the owner and never gets their own village
  assert.equal(as('friend', "select public.send_random_letter('친구', '모르는 누군가에게 보내는 편지', false, 'ribbon')").error, 'no_receiver');
  // a signed-in sender without a village reaches both villages, one after the other
  const first = as('stranger', "select public.send_random_letter('나그네', '모르는 누군가에게 보내는 따뜻한 편지', false, 'ribbon')");
  const second = as('stranger', "select public.send_random_letter('나그네', '두 번째로 보내는 따뜻한 편지예요', false, 'ribbon')");
  assert.equal(first.ok && second.ok, true);
  assert.deepEqual([first.village.slug, second.village.slug].sort(), [ownerSlug, friendSlug].sort());
  assert.equal(as('stranger', "select public.send_random_letter('나그네', '세 번째 편지도 보내 볼게요', false, 'ribbon')").error, 'no_receiver');
  assert.equal(psql(dbUrl, "select distinct source from private.messages where decoration = 'ribbon'"), 'random');
  // contact details are blocked for strangers, but fine in a friend letter
  assert.equal(as('anon', "select public.send_random_letter('익명', '카톡 아이디 알려줘', false, 'star')", '10.8.8.8').error, 'contact');
  assert.equal(as('anon', `select public.send_letter('${ownerSlug}', '익명', '카톡으로 연락해!', false, 'star')`, '10.8.8.9').ok, true);
  // villages that opt out are skipped
  psql(dbUrl, "update private.villages set accepts_random = false");
  assert.equal(as('anon', "select public.send_random_letter('익명', '안녕하세요 메리 크리스마스', false, 'star')", '10.9.1.1').error, 'no_receiver');
  psql(dbUrl, "update private.villages set accepts_random = true");
});

test('the cabin interior is its own scene with its own grid', { skip }, () => {
  const v = as('owner', 'select public.my_village()');
  const inside = v.objects.filter((o: any) => o.scene === 'cabin').map((o: any) => o.item).sort();
  assert.deepEqual(inside, ['fireplace', 'mini_tree', 'rug']);
  psql(dbUrl, "update private.profiles set snowflakes = snowflakes + 50 where id = '11111111-1111-1111-1111-111111111111'");
  psql(dbUrl, "insert into private.snowflake_ledger (user_id, delta, reason) values ('11111111-1111-1111-1111-111111111111', 50, 'refund')");
  // the room is 6x6, smaller than the 8x8 island
  assert.equal(as('owner', "select public.place_object('sofa', 6, 4)").error, 'out_of_bounds');
  // furniture may stand on the rug (rug at 1,2 covers 1..2 x 2..3)
  const sofa = as('owner', "select public.place_object('sofa', 1, 3)");
  assert.equal(sofa.ok, true);
  // but rugs may not overlap rugs
  assert.equal(as('owner', "select public.place_object('rug', 2, 3)").error, 'occupied');
  // a fresh rug elsewhere is fine and never blocks the way
  assert.equal(as('owner', "select public.place_object('rug', 3, 4)").ok, true);
  // outside tiles are independent: (1,3) outside is still free for an outside item
  assert.equal(psql(dbUrl, "select scene from private.village_objects where item = 'sofa'"), 'cabin');
  assert.equal(as('owner', `select public.remove_object('${sofa.id}')`).ok, true);
});

test('rotating swaps the footprint and is checked like placing', { skip }, () => {
  psql(dbUrl, "update private.profiles set snowflakes = snowflakes + 30 where id = '11111111-1111-1111-1111-111111111111'");
  psql(dbUrl, "insert into private.snowflake_ledger (user_id, delta, reason) values ('11111111-1111-1111-1111-111111111111', 30, 'refund')");
  // sofa is 2x1; turned once it is 1x2. At column 5 of the 6-wide room only the turned sofa fits.
  assert.equal(as('owner', "select public.place_object('sofa', 5, 3)").error, 'out_of_bounds');
  const sofa = as('owner', "select public.place_object('sofa', 5, 3, 1)");
  assert.equal(sofa.ok, true);
  const v = as('owner', 'select public.my_village()');
  assert.equal(v.objects.find((o: any) => o.id === sofa.id).rot, 1);
  // turning it back to 2x1 at column 5 would stick out of the room
  assert.equal(as('owner', `select public.rotate_object('${sofa.id}', 0)`).error, 'out_of_bounds');
  assert.equal(as('owner', `select public.rotate_object('${sofa.id}', 3)`).ok, true);
  // round things do not rotate
  assert.equal(as('owner', "select public.place_object('cocoa_table', 4, 4, 1)").error, 'invalid_input');
  assert.equal(as('friend', `select public.rotate_object('${sofa.id}', 1)`).error, 'not_found');
  // moving keeps the turn (1x2 now), is free, and is checked like placing
  const before = as('owner', 'select public.my_village()').snowflakes;
  assert.equal(as('owner', `select public.move_object('${sofa.id}', 5, 5)`).error, 'out_of_bounds');
  assert.equal(as('owner', `select public.move_object('${sofa.id}', 1, 0)`).error, 'occupied');
  assert.equal(as('friend', `select public.move_object('${sofa.id}', 0, 4)`).error, 'not_found');
  assert.equal(as('owner', `select public.move_object('${sofa.id}', 0, 4)`).ok, true);
  const moved = as('owner', 'select public.my_village()');
  const m = moved.objects.find((o: any) => o.id === sofa.id);
  assert.deepEqual([m.at, m.rot, m.scene], [[0, 4], 3, 'cabin']);
  assert.equal(moved.snowflakes, before);
  as('owner', `select public.remove_object('${sofa.id}')`);
});

test('owners see their settings and can change them; visitors cannot', { skip }, () => {
  const mine = as('owner', 'select public.my_village()');
  assert.equal(mine.isPublic, true);
  assert.equal(mine.acceptsRandom, true);
  assert.equal(as('anon', `select public.get_village('${mine.slug}')`).isPublic, undefined);
  const r = as('owner', "select public.update_village('새 이름 마을', null, false, false)");
  assert.equal(r.ok, true);
  assert.equal(r.village.name, '새 이름 마을');
  assert.equal(r.village.acceptsMessages, false);
  assert.equal(as('anon', `select public.send_letter('${mine.slug}', '익명', '편지 받나요?', false, 'star')`, '10.5.5.5').error, 'closed');
  as('owner', "select public.update_village(null, null, true, true)");
});

test('owners can gift snowflakes to other villages, within a daily limit', { skip }, () => {
  const F = '22222222-2222-2222-2222-222222222222';
  psql(dbUrl, `update private.profiles set snowflakes = snowflakes + 30 where id = '${F}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) values ('${F}', 30, 'admin')`);
  const ownerSlug = as('owner', 'select public.my_village()').slug;
  const friendSlug = as('friend', 'select public.my_village()').slug;
  as('owner', 'select public.new_gifts()'); // clear anything earlier
  const before = as('owner', 'select public.my_village()').snowflakes;
  const fBefore = as('friend', 'select public.my_village()').snowflakes;

  assert.equal(as('friend', `select public.gift_snowflakes('${ownerSlug}', 4)`).error, 'invalid_input');
  assert.equal(as('friend', `select public.gift_snowflakes('${friendSlug}', 5)`).error, 'own_village');
  assert.equal(as('stranger', `select public.gift_snowflakes('${ownerSlug}', 5)`).error, 'no_village');
  assert.throws(() => as('anon', `select public.gift_snowflakes('${ownerSlug}', 5)`), /permission denied/);

  const g = as('friend', `select public.gift_snowflakes('${ownerSlug}', 5)`);
  assert.deepEqual([g.ok, g.snowflakes, g.left], [true, fBefore - 5, 15]);
  assert.equal(as('friend', `select public.gift_snowflakes('${ownerSlug}', 10)`).ok, true);
  assert.equal(as('friend', `select public.gift_snowflakes('${ownerSlug}', 5)`).ok, true);
  const over = as('friend', `select public.gift_snowflakes('${ownerSlug}', 1)`);
  assert.deepEqual([over.error, over.left], ['gift_limit', 0]);
  assert.equal(as('owner', 'select public.my_village()').snowflakes, before + 20);

  // the owner hears about it once
  const news = as('owner', 'select public.new_gifts()');
  assert.deepEqual(news.map((n: any) => [n.from, n.amount]), [['친구', 5], ['친구', 10], ['친구', 5]]);
  assert.deepEqual(as('owner', 'select public.new_gifts()'), []);
  // operator grants are announced too
  psql(dbUrl, "insert into private.snowflake_ledger (user_id, delta, reason) values ('11111111-1111-1111-1111-111111111111', 100, 'admin')");
  psql(dbUrl, "update private.profiles set snowflakes = snowflakes + 100 where id = '11111111-1111-1111-1111-111111111111'");
  assert.deepEqual(as('owner', 'select public.new_gifts()').map((n: any) => [n.from, n.amount]), [['소복소복', 100]]);
});

test('visited villages and friends are listed per owner', { skip }, () => {
  const ownerSlug = as('owner', 'select public.my_village()').slug;
  const friendSlug = as('friend', 'select public.my_village()').slug;
  assert.deepEqual(as('owner', 'select public.village_list()'), []);
  // visiting your own village is not recorded; visiting a friend's is
  assert.deepEqual(as('owner', `select public.record_visit('${ownerSlug}')`), { ok: true, isFriend: false });
  assert.deepEqual(as('owner', `select public.record_visit('${friendSlug}')`), { ok: true, isFriend: false });
  let list = as('owner', 'select public.village_list()');
  assert.deepEqual(list.map((v: any) => [v.slug, v.isFriend, v.ownerNickname]), [[friendSlug, false, '친구']]);
  assert.equal(as('owner', `select public.set_friend('${ownerSlug}', true)`).error, 'own_village');
  assert.equal(as('owner', `select public.set_friend('${friendSlug}', true)`).isFriend, true);
  assert.equal(as('owner', `select public.record_visit('${friendSlug}')`).isFriend, true);
  // someone without a village has nothing stored
  assert.equal(as('stranger', `select public.record_visit('${friendSlug}')`).error, 'no_village');
  assert.throws(() => as('anon', 'select public.village_list()'), /permission denied/);
  // the list belongs to its owner only
  assert.deepEqual(as('friend', 'select public.village_list()'), []);
  // a village that goes private drops out of the list
  as('friend', "select public.update_village(null, false, null, null)");
  assert.deepEqual(as('owner', 'select public.village_list()'), []);
  as('friend', "select public.update_village(null, true, null, null)");
  list = as('owner', 'select public.village_list()');
  assert.equal(list[0].isFriend, true);
});

test('the operator account can give any amount without running out', { skip }, () => {
  const ownerSlug = as('owner', 'select public.my_village()').slug;
  const F = '22222222-2222-2222-2222-222222222222';
  assert.equal(as('owner', 'select public.my_village()').isAdmin, false);
  psql(dbUrl, `update private.profiles set is_admin = true where id = '${F}'`);
  const me = as('friend', 'select public.my_village()');
  assert.equal(me.isAdmin, true);
  // visitors never see the flag
  assert.equal(as('owner', `select public.get_village('${me.slug}')`).isAdmin, undefined);
  const before = as('owner', 'select public.my_village()').snowflakes;
  const g = as('friend', `select public.gift_snowflakes('${ownerSlug}', 777)`);
  assert.deepEqual([g.ok, g.snowflakes], [true, me.snowflakes]);
  assert.equal(as('owner', 'select public.my_village()').snowflakes, before + 777);
  assert.equal(as('friend', `select public.gift_snowflakes('${ownerSlug}', 0)`).error, 'invalid_input');
  assert.equal(as('friend', `select public.gift_snowflakes('${ownerSlug}', 10001)`).error, 'invalid_input');
  assert.deepEqual(as('owner', 'select public.new_gifts()').map((n: any) => [n.from, n.amount]), [['친구', 777]]);
  psql(dbUrl, `update private.profiles set is_admin = false where id = '${F}'`);
});

test('wall decorations hang on free back-wall spots and never block the floor', { skip }, () => {
  const O = '11111111-1111-1111-1111-111111111111';
  psql(dbUrl, `update private.profiles set snowflakes = snowflakes + 50 where id = '${O}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) values ('${O}', 50, 'admin')`);
  assert.equal(as('owner', "select public.place_object('wreath', 1, 0, 0)").error, 'not_on_wall'); // window there
  assert.equal(as('owner', "select public.place_object('wreath', 2, 2, 0)").error, 'not_on_wall'); // middle of the room
  assert.equal(as('owner', "select public.place_object('wreath', 0, 3, 3)").error, 'not_on_wall'); // left-wall window
  const w = as('owner', "select public.place_object('wreath', 3, 0, 0)");
  assert.equal(w.ok, true);
  assert.equal(as('owner', "select public.place_object('painting', 3, 0, 0)").error, 'occupied');
  // furniture can stand under it
  const lamp = as('owner', "select public.place_object('stand_lamp', 3, 0)");
  assert.equal(lamp.ok, true);
  // moving it to the left wall turns it to face the room
  assert.equal(as('owner', `select public.move_object('${w.id}', 0, 2, 0)`).error, 'not_on_wall');
  assert.equal(as('owner', `select public.move_object('${w.id}', 0, 2, 3)`).ok, true);
  const v = as('owner', 'select public.my_village()');
  const moved = v.objects.find((o: any) => o.id === w.id);
  assert.deepEqual([moved.at, moved.rot], [[0, 2], 3]);
  // furniture cannot be turned by a move unless it turns
  assert.equal(as('owner', `select public.move_object('${lamp.id}', 3, 0, 2)`).ok, true);
  as('owner', `select public.remove_object('${w.id}')`);
  as('owner', `select public.remove_object('${lamp.id}')`);
});

test('the character can be dressed in free or bought clothes', { skip }, () => {
  const v0 = as('owner', 'select public.my_village()');
  assert.deepEqual(v0.look, {});
  assert.deepEqual(v0.ownedCosmetics, []);
  // free things can be worn straight away
  const free = { hair: 'short', hairColor: 'pink', top: 'coat_blue', hat: 'none' };
  // leaving out the face slot means no glasses
  assert.deepEqual(as('owner', `select public.set_look('${JSON.stringify(free)}'::jsonb)`).look, { ...free, face: 'none' });
  // bought things only after buying
  const fancy = { hair: 'pigtails', hairColor: 'mint', top: 'hanbok', hat: 'crown', face: 'sunglasses' };
  assert.equal(as('owner', `select public.set_look('${JSON.stringify(fancy)}'::jsonb)`).error, 'not_owned');
  const before = as('owner', 'select public.my_village()').snowflakes;
  for (const [slot, key] of [['hair', 'pigtails'], ['top', 'hanbok'], ['hat', 'crown'], ['face', 'sunglasses']]) {
    assert.equal(as('owner', `select public.buy_cosmetic('${slot}', '${key}')`).ok, true);
  }
  // buying twice costs nothing more
  const again = as('owner', "select public.buy_cosmetic('hat', 'crown')");
  assert.equal(again.snowflakes, before - 8 - 16 - 20 - 8);
  assert.equal(as('owner', `select public.set_look('${JSON.stringify(fancy)}'::jsonb)`).ok, true);
  const v = as('owner', 'select public.my_village()');
  assert.deepEqual(v.look, fancy);
  assert.deepEqual(v.ownedCosmetics, ['hair:pigtails', 'top:hanbok', 'hat:crown', 'face:sunglasses']);
  // checks
  assert.equal(as('owner', `select public.set_look('${JSON.stringify({ ...fancy, hairColor: 'plaid' })}'::jsonb)`).error, 'invalid_input');
  assert.equal(as('owner', "select public.buy_cosmetic('hat', 'tiara')").error, 'not_for_sale');
  assert.equal(as('friend', `select public.set_look('${JSON.stringify(fancy)}'::jsonb)`).error, 'not_owned');
  assert.equal(as('stranger', "select public.buy_cosmetic('hat', 'crown')").error, 'no_village');
  // visitors never see someone's look or wardrobe
  assert.equal(as('friend', `select public.get_village('${v.slug}')`).look, undefined);
});

test('the blizzard lands in some other public village', { skip }, () => {
  const ownerSlug = as('owner', 'select public.my_village()').slug;
  const friendSlug = as('friend', 'select public.my_village()').slug;
  for (let k = 0; k < 5; k++) {
    // the owner never lands at home
    assert.equal(as('owner', 'select public.random_village()').slug, friendSlug);
  }
  // anyone may ride, but not to the village they are already in
  assert.equal(as('anon', `select public.random_village('${friendSlug}')`).slug, ownerSlug);
  // villages that do not welcome strangers are skipped
  as('friend', 'select public.update_village(null, null, null, false)');
  assert.ok(!as('owner', 'select public.random_village()'));
  as('friend', 'select public.update_village(null, null, null, true)');
});

test('the island grows one tile each way for snowflakes, up to a limit', { skip }, () => {
  const O = '11111111-1111-1111-1111-111111111111';
  psql(dbUrl, `update private.profiles set snowflakes = 30 where id = '${O}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) select '${O}', 30 - coalesce(sum(delta), 0), 'admin' from private.snowflake_ledger where user_id = '${O}'`);
  const v0 = as('owner', 'select public.my_village()');
  assert.equal(as('owner', 'select public.expand_village()').error, 'not_enough');
  psql(dbUrl, `update private.profiles set snowflakes = snowflakes + 100 where id = '${O}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) values ('${O}', 100, 'admin')`);
  const r = as('owner', 'select public.expand_village()');
  assert.deepEqual([r.ok, r.snowflakes, r.size], [true, 80, [v0.size[0] + 1, v0.size[1] + 1]]);
  const v1 = as('owner', 'select public.my_village()');
  assert.deepEqual(v1.size, r.size);
  // things stay put, and the new edge can be built on
  assert.deepEqual(v1.objects.filter((o: any) => o.scene === 'outside').map((o: any) => o.at), v0.objects.filter((o: any) => o.scene === 'outside').map((o: any) => o.at));
  assert.equal(as('owner', `select public.place_object('gift_red', ${v1.size[0] - 1}, ${v1.size[1] - 1})`).ok, true);
  // never bigger than the limit
  psql(dbUrl, "update private.villages set size_w = 16, size_d = 16 where owner_id = '11111111-1111-1111-1111-111111111111'");
  assert.equal(as('owner', 'select public.expand_village()').error, 'max_size');
  assert.equal(as('stranger', 'select public.expand_village()').error, 'no_village');
});

test('the cabin room grows and its door and windows move', { skip }, () => {
  const F = USERS.friend;
  psql(dbUrl, `update private.profiles set snowflakes = 10 where id = '${F}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) select '${F}', 10 - coalesce(sum(delta), 0), 'admin' from private.snowflake_ledger where user_id = '${F}'`);
  const v0 = as('friend', 'select public.my_village()');
  assert.deepEqual(v0.cabin, { size: 6, door: 4, windows: { back: [1, 2], left: [3, 4] } });
  // visitors see the layout too (they can walk in)
  assert.deepEqual(as('anon', `select public.get_village('${v0.slug}')`).cabin, v0.cabin);
  // the tile in front of the door stays clear
  assert.equal(as('friend', "select public.place_object('stand_lamp', 4, 0)").error, 'blocks_door');
  assert.equal(as('friend', "select public.place_object('sofa', 3, 0)").error, 'blocks_door');
  // grow the room: costs snowflakes, new tiles can be used
  assert.equal(as('friend', 'select public.expand_cabin()').error, 'not_enough');
  psql(dbUrl, `update private.profiles set snowflakes = snowflakes + 100 where id = '${F}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) values ('${F}', 100, 'admin')`);
  const g = as('friend', 'select public.expand_cabin()');
  assert.deepEqual([g.ok, g.snowflakes, g.cabin.size], [true, 70, 7]);
  assert.equal(as('friend', "select public.place_object('stand_lamp', 6, 6)").ok, true);
  // move the door and the windows
  const lamp = as('friend', "select public.place_object('stand_lamp', 5, 0)");
  assert.equal(lamp.ok, true);
  assert.equal(as('friend', `select public.set_cabin_layout(5, '{"back":[1],"left":[2]}')`).error, 'door_blocked');
  assert.equal(as('friend', `select public.set_cabin_layout(6, '{"back":[6],"left":[]}')`).error, 'invalid_input');
  assert.equal(as('friend', `select public.set_cabin_layout(7, '{"back":[],"left":[]}')`).error, 'invalid_input');
  assert.equal(as('friend', `select public.set_cabin_layout(6, '{"back":["x"],"left":[]}')`).error, 'invalid_input');
  const r = as('friend', `select public.set_cabin_layout(6, '{"back":[4,1],"left":[0]}')`);
  assert.deepEqual(r.cabin, { size: 7, door: 6, windows: { back: [1, 4], left: [0] } });
  // the old door spot is free now, the new one is not; wall spots follow the windows
  assert.equal(as('friend', "select public.place_object('cocoa_table', 4, 1)").ok, true);
  assert.equal(as('friend', "select public.place_object('poinsettia', 6, 0)").error, 'blocks_door');
  assert.equal(as('friend', "select public.place_object('wreath', 4, 0, 0)").error, 'not_on_wall');
  assert.equal(as('friend', "select public.place_object('wreath', 0, 0, 3)").error, 'not_on_wall');
  const w = as('friend', "select public.place_object('wreath', 0, 3, 3)");
  assert.equal(w.ok, true);
  // a window cannot go where a decoration hangs
  assert.equal(as('friend', `select public.set_cabin_layout(6, '{"back":[1,4],"left":[3]}')`).error, 'wall_item_there');
  assert.equal(as('stranger', 'select public.expand_cabin()').error, 'no_village');
  assert.equal(as('stranger', `select public.set_cabin_layout(1, '{"back":[],"left":[]}')`).error, 'no_village');
  // never bigger than the limit
  psql(dbUrl, `update private.villages set cabin_size = 10 where owner_id = '${F}'`);
  assert.equal(as('friend', 'select public.expand_cabin()').error, 'max_room');
  psql(dbUrl, `update private.villages set cabin_size = 7 where owner_id = '${F}'`);
});

test('wishes to Santa are private and limited', { skip }, () => {
  assert.deepEqual(as('owner', 'select public.my_wishes()').wishes, []);
  const w = as('owner', "select public.make_wish('내년에는 시험에 꼭 합격하고 싶어요')");
  assert.equal(w.ok, true);
  for (let k = 0; k < 4; k++) assert.equal(as('owner', `select public.make_wish('소원 ${k}')`).ok, true);
  assert.equal(as('owner', "select public.make_wish('여섯 번째 소원')").error, 'too_many_wishes');
  assert.equal(as('owner', "select public.make_wish('   ')").error, 'invalid_input');
  assert.equal(as('owner', `select public.make_wish('${'가'.repeat(101)}')`).error, 'invalid_input');
  const mine = as('owner', 'select public.my_wishes()');
  assert.equal(mine.wishes.length, 5);
  assert.equal(mine.wishes[0].content, '내년에는 시험에 꼭 합격하고 싶어요');
  // nobody else sees them, and nobody else can take them back
  assert.deepEqual(as('friend', 'select public.my_wishes()').wishes, []);
  assert.equal(as('friend', `select public.delete_wish('${w.id}')`).error, 'not_found');
  assert.throws(() => as('anon', 'select public.my_wishes()'), /permission denied/);
  assert.equal(as('stranger', "select public.make_wish('나도 소원')").error, 'no_village');
  // taking one back frees a place
  assert.equal(as('owner', `select public.delete_wish('${w.id}')`).ok, true);
  assert.equal(as('owner', "select public.make_wish('다시 빈 소원')").ok, true);
});

test('bake bread, send it in a letter, spend received bread on bread-only things', { skip }, () => {
  const friendSlug = as('friend', 'select public.my_village()').slug;
  const s0 = as('owner', 'select public.bakery_status()');
  assert.deepEqual([s0.bakedToday, s0.dailyBakes], [0, 3]);
  assert.equal(as('owner', "select public.bake_bread('pizza')").error, 'invalid_input');
  as('owner', "select public.bake_bread('bungeoppang')");
  as('owner', "select public.bake_bread('bungeoppang')");
  const s1 = as('owner', "select public.bake_bread('gingerbread')");
  assert.deepEqual([s1.oven.bungeoppang, s1.oven.gingerbread, s1.bakedToday], [2, 1, 3]);
  assert.equal(as('owner', "select public.bake_bread('croissant')").error, 'bake_limit');
  // you need bread in the oven, and a village, to put bread in a letter
  assert.equal(as('owner', `select public.send_letter('${friendSlug}', '다연', '빵을 담아 보내요 메리 크리스마스', false, 'star', null, 'croissant')`).error, 'no_bread');
  assert.equal(as('anon', `select public.send_letter('${friendSlug}', '익명', '빵 있어요 메리 크리스마스', false, 'star', null, 'bungeoppang')`, '10.9.9.9').error, 'no_village');
  as('friend', 'select public.new_gifts()');
  const sent = as('owner', `select public.send_letter('${friendSlug}', '다연', '붕어빵 하나 넣었어 메리 크리스마스', false, 'star', null, 'bungeoppang')`);
  assert.deepEqual([sent.ok, sent.bread], [true, 'bungeoppang']);
  assert.equal(as('owner', 'select public.bakery_status()').oven.bungeoppang, 1);
  assert.equal(as('friend', 'select public.my_village()').bread, 1);
  // after Christmas the letter shows which bread came with it
  psql(dbUrl, "update private.villages set unlock_at = now() - interval '1 minute' where owner_id = '22222222-2222-2222-2222-222222222222'");
  const box = as('friend', 'select public.mailbox()');
  assert.equal(box.messages.find((m: any) => m.content === '붕어빵 하나 넣었어 메리 크리스마스').bread, 'bungeoppang');
  psql(dbUrl, "update private.villages set unlock_at = '2026-12-25T00:00:00+09:00' where owner_id = '22222222-2222-2222-2222-222222222222'");
  // the friend hears that bread arrived, but not from whom
  assert.deepEqual(as('friend', 'select public.new_gifts()').map((g: any) => [g.from, g.bread]), [['누군가', 'bungeoppang']]);
  // bread buys bread things (not snowflake things), and comes back when removed
  const snow = as('friend', 'select public.my_village()').snowflakes;
  const basket = as('friend', "select public.place_object('bread_basket', 2, 4)");
  assert.deepEqual([basket.ok, basket.bread, basket.snowflakes], [true, 0, snow]);
  assert.equal(as('friend', "select public.place_object('bread_basket', 3, 4)").error, 'not_enough_bread');
  // put away, it waits in the storage box and comes back out without more bread
  const back = as('friend', `select public.store_object('${basket.id}')`);
  assert.deepEqual([back.ok, back.inventory.bread_basket], [true, 1]);
  const again = as('friend', `select public.place_objects('[{"item":"bread_basket","i":2,"j":4}]'::jsonb)`);
  assert.deepEqual([again.ok, again.bread, again.inventory], [true, 0, {}]);
  as('friend', `select public.store_object('${again.ids[0]}')`);
  // the bread books add up
  const rows = psql(dbUrl, `select p.bread, coalesce(sum(b.delta) filter (where b.kind in ('receive', 'buy', 'refund', 'admin')), 0)
    from private.profiles p left join private.bread_ledger b on b.user_id = p.id group by p.id, p.bread`);
  for (const line of rows.split('\n')) { const [have, sum] = line.split('|'); assert.equal(have, sum, line); }
});

test('a coffee from your own coffee shop lets you bake again today', { skip }, () => {
  const O = '11111111-1111-1111-1111-111111111111';
  psql(dbUrl, `update private.profiles set snowflakes = snowflakes + 60 where id = '${O}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) values ('${O}', 60, 'admin')`);
  // the owner already baked 3 today (see the bakery test)
  assert.equal(as('owner', "select public.bake_bread('stollen')").error, 'bake_limit');
  // no coffee shop yet: no coffee
  assert.equal(as('owner', "select public.drink_coffee('latte')").error, 'no_cafe');
  const v = as('owner', 'select public.my_village()');
  const shop = as('owner', `select public.place_object('coffee_shop', 0, ${v.size[1] - 2})`);
  assert.equal(shop.ok, true, JSON.stringify(shop));
  assert.equal(as('owner', "select public.drink_coffee('frappuccino')").error, 'invalid_input');
  const before = as('owner', 'select public.my_village()').snowflakes;
  const c = as('owner', "select public.drink_coffee('latte')");
  assert.deepEqual([c.ok, c.snowflakes, c.bakedToday], [true, before - 4, 0]);
  assert.equal(as('owner', "select public.bake_bread('stollen')").ok, true);
  assert.equal(as('owner', 'select public.bakery_status()').bakedToday, 1);
  // only your own coffee shop counts
  assert.equal(as('friend', "select public.drink_coffee('latte')").error, 'no_cafe');
  as('owner', `select public.remove_object('${shop.id}')`);
});

test('decorating: storage box, put everything away, buy what was placed all at once', { skip }, () => {
  const O = '11111111-1111-1111-1111-111111111111';
  psql(dbUrl, `update private.profiles set snowflakes = snowflakes + 40 where id = '${O}'`);
  psql(dbUrl, `insert into private.snowflake_ledger (user_id, delta, reason) values ('${O}', 40, 'admin')`);
  const v0 = as('owner', 'select public.my_village()');
  const outside0 = v0.objects.filter((o: any) => o.scene === 'outside');
  // put away everything on the island except the wish tree
  const all = as('owner', "select public.store_all('outside')");
  assert.equal(all.stored, outside0.length - 1);
  const v1 = as('owner', 'select public.my_village()');
  assert.deepEqual(v1.objects.filter((o: any) => o.scene === 'outside').map((o: any) => o.item), ['wish_tree']);
  assert.equal(v1.snowflakes, v0.snowflakes);
  assert.ok(v1.inventory.cabin >= 1 && v1.inventory.lamp >= 1);
  // several at once: stored things are free, new ones are bought; one bad spot undoes everything
  const bad = as('owner', `select public.place_objects('[{"item":"cabin","i":5,"j":0},{"item":"gift_red","i":3,"j":3}]'::jsonb)`);
  assert.deepEqual([bad.ok, bad.error, bad.index], [false, 'occupied', 1]);
  assert.equal(as('owner', 'select public.my_village()').objects.length, v1.objects.length);
  const lamps = v1.inventory.lamp;
  const ok = as('owner', `select public.place_objects('[{"item":"cabin","i":5,"j":0},{"item":"lamp","i":1,"j":4},{"item":"gift_red","i":0,"j":6},{"item":"gift_red","i":1,"j":6}]'::jsonb)`);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.ids.length, 4);
  // cabin and lamp came from storage; the two gifts cost 2 each (unless gifts were stored too)
  const storedGifts = v1.inventory.gift_red ?? 0;
  assert.equal(ok.snowflakes, v1.snowflakes - 2 * Math.max(0, 2 - storedGifts));
  assert.equal(ok.inventory.lamp ?? 0, lamps - 1);
  // not enough money: nothing happens
  const tooMuch = as('owner', `select public.place_objects('${JSON.stringify(Array.from({ length: 30 }, (_, k) => ({ item: 'bakery', i: k % 8, j: 7 })))}'::jsonb)`);
  assert.equal(tooMuch.error, 'not_enough');
  assert.equal(as('friend', "select public.store_all('outside')").ok, true);
  assert.equal(as('stranger', "select public.place_objects('[]'::jsonb)").error, 'no_village');
});

test('deleting an account removes its village but keeps letters it sent', { skip }, () => {
  const strangerSent = Number(psql(dbUrl, "select count(*) from private.messages where sender_key = 'u:33333333-3333-3333-3333-333333333333'"));
  assert.ok(strangerSent > 0);
  as('stranger', "select public.create_village('곧 사라질 마을', '나그네')");
  assert.equal(as('stranger', 'select public.delete_account()').ok, true);
  assert.equal(psql(dbUrl, "select count(*) from auth.users where id = '33333333-3333-3333-3333-333333333333'"), '0');
  assert.equal(psql(dbUrl, "select count(*) from private.villages where name = '곧 사라질 마을'"), '0');
  // letters the stranger sent are still in other people's mailboxes, unlinked
  assert.equal(Number(psql(dbUrl, "select count(*) from private.messages where sender_key = 'deleted'")), strangerSent);
  assert.throws(() => as('anon', 'select public.delete_account()'), /permission denied/);
});

test('the ledger always matches balances', { skip }, () => {
  const rows = psql(dbUrl, `select p.id, p.snowflakes, coalesce(sum(l.delta), 0)
    from private.profiles p left join private.snowflake_ledger l on l.user_id = p.id group by p.id, p.snowflakes`);
  for (const line of rows.split('\n')) {
    const [, bal, sum] = line.split('|');
    assert.equal(bal, sum, line);
  }
});
