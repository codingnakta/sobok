// Typed calls to the database functions (supabase/migrations). Every rule runs there;
// these wrappers only shape inputs and translate error codes into friendly Korean.
import type { BakeryStatus, Tile, VillageState } from '@/game/world/types';
import type { Look } from '@/game/world/cosmetics';
import type { CabinLayout } from '@/game/world/catalog';
import type { VillageLink } from './recent';
import { supabaseBrowser } from './supabase/client';

export interface VillageView {
  slug: string;
  name: string;
  ownerNickname: string;
  size: Tile;
  spawn: Tile;
  messageCount: number;
  acceptsMessages: boolean;
  unlockAt: string;
  isOwner: boolean;
  objects: { id: string; item: string; at: Tile; scene?: 'outside' | 'cabin'; rot?: number }[];
  ornaments: string[];
  snowflakes?: number;
  nickname?: string;
  isPublic?: boolean;
  acceptsRandom?: boolean;
  /** Owner only: the operator account (snowflakes never run out when gifting). */
  isAdmin?: boolean;
  /** Owner only: the character's look and the clothes they own ("slot:key"). */
  look?: Partial<Look>;
  ownedCosmetics?: string[];
  /** Owner only: bread received from friends. */
  bread?: number;
  /** Owner only: the storage box. */
  inventory?: Record<string, number>;
  /** The cabin room's size and where its door and windows are. */
  cabin?: CabinLayout;
}

export interface MailboxMessage {
  id: string;
  senderName: string | null;
  content: string;
  decoration: string;
  kind: string | null;
  source: 'link' | 'random';
  isRead: boolean;
  createdAt: string;
  /** Bread tucked into the letter (bakery event). */
  bread?: string | null;
}

export type Mailbox =
  | { locked: true; unlockAt: string; serverTime: string; count: number }
  | { locked: false; unlockAt: string; serverTime: string; count: number; messages: MailboxMessage[] };

const ERROR_TEXT: Record<string, string> = {
  not_signed_in: '먼저 로그인해 주세요.',
  already_exists: '이미 마을이 있어요.',
  invalid_input: '입력한 내용을 다시 확인해 주세요.',
  bad_words: '이름에 쓸 수 없는 말이 있어요.',
  not_found: '마을을 찾을 수 없어요.',
  closed: '이 마을은 지금 편지를 받지 않아요.',
  own_village: '내 마을에는 편지를 남길 수 없어요. 친구 마을이나 모르는 누군가에게 보내 보세요.',
  too_many: '편지를 너무 빨리 보내고 있어요. 잠시 후에 다시 보내 주세요.',
  rejected: '상처가 될 수 있는 말이 있어요. 따뜻한 말로 다시 써 주세요.',
  no_village: '먼저 마을을 만들어 주세요.',
  not_for_sale: '이 아이템은 살 수 없어요.',
  not_enough: '눈송이가 모자라요. 편지를 보내면 눈송이를 받을 수 있어요.',
  occupied: '이미 다른 물건이 있어요.',
  blocks_path: '여기에 두면 길이 막혀요.',
  out_of_bounds: '섬 밖에는 둘 수 없어요.',
  fixed: '옮길 수 없는 물건이에요.',
  too_many_wishes: '소원은 5개까지 빌 수 있어요.',
  too_late: '크리스마스가 지나서 거둘 수 없어요.',
  no_cafe: '커피숍이 있는 마을 주인만 커피를 마실 수 있어요.',
  bake_limit: '오늘은 빵을 다 구웠어요. 내일 또 구워요!',
  no_bread: '그 빵은 다 보냈어요. 빵집에서 더 구워 주세요.',
  not_enough_bread: '빵이 모자라요. 빵은 친구가 편지에 넣어 보내 줘야 받을 수 있어요.',
  max_size: '이미 가장 큰 섬이에요.',
  not_owned: '아직 갖고 있지 않은 옷이에요.',
  not_on_wall: '뒤쪽 벽에 붙은 칸 중 창문과 문이 없는 곳에 걸 수 있어요.',
  contact: '모르는 사람에게 보내는 편지에는 연락처나 링크를 적을 수 없어요.',
  no_receiver: '지금은 편지를 받을 마을이 없어요. 조금 뒤에 다시 보내 주세요.',
  gift_limit: '오늘은 더 선물할 수 없어요. 내일 다시 선물해 주세요.',
  blocks_door: '문 앞은 비워 둬야 드나들 수 있어요.',
  max_room: '이미 가장 큰 방이에요.',
  wall_item_there: '그 벽에 장식이 걸려 있어요. 장식을 먼저 옮겨 주세요.',
  door_blocked: '그 자리 앞에 가구가 있어서 문을 옮길 수 없어요.',
};

export function errorText(code: string | undefined): string {
  return (code && ERROR_TEXT[code]) || '잠시 문제가 생겼어요. 다시 시도해 주세요.';
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabaseBrowser().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const api = {
  serverTime: () => rpc<string>('server_time'),
  getVillage: (slug: string) => rpc<VillageView | null>('get_village', { p_slug: slug }),
  myVillage: () => rpc<VillageView | null>('my_village'),
  createVillage: (name: string, nickname: string) =>
    rpc<{ ok: boolean; error?: string; village?: VillageView }>('create_village', { p_name: name, p_nickname: nickname }),
  placeObject: (item: string, at: Tile, rot = 0) =>
    rpc<{ ok: boolean; error?: string; id?: string; snowflakes?: number; bread?: number }>('place_object', { p_item: item, p_i: at[0], p_j: at[1], p_rot: rot }),
  rotateObject: (id: string, rot: number) => rpc<{ ok: boolean; error?: string }>('rotate_object', { p_id: id, p_rot: rot }),
  moveObject: (id: string, at: Tile, rot: number) => rpc<{ ok: boolean; error?: string }>('move_object', { p_id: id, p_i: at[0], p_j: at[1], p_rot: rot }),
  removeObject: (id: string) =>
    rpc<{ ok: boolean; error?: string; refund?: number; snowflakes?: number; bread?: number; currency?: string }>('remove_object', { p_id: id }),
  sendLetter: (l: { slug: string; senderName: string; content: string; anonymous: boolean; decoration: string; kind?: string | null; bread?: string | null }) =>
    rpc<{ ok: boolean; error?: string; masked?: boolean; reward?: number; snowflakes?: number | null; messageCount?: number; bread?: string }>('send_letter', {
      p_slug: l.slug,
      p_sender_name: l.senderName,
      p_content: l.content,
      p_anonymous: l.anonymous,
      p_decoration: l.decoration,
      p_kind: l.kind ?? null,
      p_bread: l.bread ?? null,
    }),
  sendRandomLetter: (l: { senderName: string; content: string; anonymous: boolean; decoration: string; kind?: string | null; bread?: string | null }) =>
    rpc<{ ok: boolean; error?: string; masked?: boolean; reward?: number; bread?: string; village?: { slug: string; name: string; ownerNickname: string } }>(
      'send_random_letter',
      { p_sender_name: l.senderName, p_content: l.content, p_anonymous: l.anonymous, p_decoration: l.decoration, p_kind: l.kind ?? null, p_bread: l.bread ?? null },
    ),
  mailbox: () => rpc<Mailbox | null>('mailbox'),
  updateVillage: (p: { name?: string | null; isPublic?: boolean | null; acceptsMessages?: boolean | null; acceptsRandom?: boolean | null }) =>
    rpc<{ ok: boolean; error?: string; village?: VillageView }>('update_village', {
      p_name: p.name ?? null,
      p_is_public: p.isPublic ?? null,
      p_accepts_messages: p.acceptsMessages ?? null,
      p_accepts_random: p.acceptsRandom ?? null,
    }),
  deleteAccount: () => rpc<{ ok: boolean; error?: string }>('delete_account'),
  giftSnowflakes: (slug: string, amount: number) =>
    rpc<{ ok: boolean; error?: string; snowflakes?: number; left?: number }>('gift_snowflakes', { p_slug: slug, p_amount: amount }),
  newGifts: () => rpc<{ from: string; amount: number; at: string; bread?: string }[]>('new_gifts'),
  recordVisit: (slug: string) => rpc<{ ok: boolean; error?: string; isFriend?: boolean }>('record_visit', { p_slug: slug }),
  setFriend: (slug: string, on: boolean) => rpc<{ ok: boolean; error?: string; isFriend?: boolean }>('set_friend', { p_slug: slug, p_on: on }),
  villageList: () => rpc<VillageLink[]>('village_list'),
  placeObjects: (list: { item: string; i: number; j: number; rot: number }[]) =>
    rpc<{ ok: boolean; error?: string; index?: number; ids?: string[]; snowflakes?: number; bread?: number; inventory?: Record<string, number> }>('place_objects', { p_list: list }),
  storeObject: (id: string) => rpc<{ ok: boolean; error?: string; inventory?: Record<string, number> }>('store_object', { p_id: id }),
  storeAll: (scene: string) => rpc<{ ok: boolean; error?: string; stored?: number; inventory?: Record<string, number> }>('store_all', { p_scene: scene }),
  bakeryStatus: () => rpc<BakeryStatus | null>('bakery_status'),
  drinkCoffee: (menu: string) => rpc<({ ok: boolean; error?: string; snowflakes?: number } & Partial<BakeryStatus>)>('drink_coffee', { p_menu: menu }),
  bakeBread: (kind: string) => rpc<({ ok: boolean; error?: string } & Partial<BakeryStatus>)>('bake_bread', { p_type: kind }),
  makeWish: (content: string) => rpc<{ ok: boolean; error?: string; id?: string }>('make_wish', { p_content: content }),
  myWishes: () => rpc<{ serverTime: string; unlockAt: string; wishes: { id: string; content: string; createdAt: string }[] }>('my_wishes'),
  deleteWish: (id: string) => rpc<{ ok: boolean; error?: string }>('delete_wish', { p_id: id }),
  expandVillage: () => rpc<{ ok: boolean; error?: string; snowflakes?: number; size?: Tile }>('expand_village'),
  expandCabin: () => rpc<{ ok: boolean; error?: string; snowflakes?: number; cabin?: CabinLayout }>('expand_cabin'),
  setCabinLayout: (door: number, windows: { back: number[]; left: number[] }) =>
    rpc<{ ok: boolean; error?: string; cabin?: CabinLayout }>('set_cabin_layout', { p_door: door, p_windows: windows }),
  randomVillage: (exclude: string | null) => rpc<{ slug: string; name: string } | null>('random_village', { p_exclude: exclude }),
  buyCosmetic: (slot: string, key: string) => rpc<{ ok: boolean; error?: string; snowflakes?: number }>('buy_cosmetic', { p_slot: slot, p_key: key }),
  setLook: (look: Look) => rpc<{ ok: boolean; error?: string; look?: Look }>('set_look', { p_look: look }),
  markRead: (id: string) => rpc<{ ok: boolean; error?: string }>('mark_read', { p_id: id }),
  hideMessage: (id: string, report: boolean) => rpc<{ ok: boolean; error?: string }>('hide_message', { p_id: id, p_report: report }),
};

export function toVillageState(v: VillageView): VillageState {
  return {
    name: v.name,
    size: v.size,
    spawn: v.spawn,
    objects: v.objects,
    messageCount: v.messageCount,
    ornaments: v.ornaments,
    snowflakes: v.snowflakes ?? 0,
    slug: v.slug,
    ownerNickname: v.ownerNickname,
    isOwner: v.isOwner,
    acceptsMessages: v.acceptsMessages,
    unlockAt: v.unlockAt,
    isPublic: v.isPublic,
    acceptsRandom: v.acceptsRandom,
    isAdmin: v.isAdmin,
    look: v.look,
    ownedCosmetics: v.ownedCosmetics,
    bread: v.bread,
    inventory: v.inventory,
    cabin: v.cabin,
  };
}

// ------------------------------------------------------------------ auth

export async function signInWithKakao(next: string): Promise<void> {
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
  const { error } = await supabaseBrowser().auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo } });
  if (error) throw new Error(error.message);
}

export async function currentUser() {
  const { data } = await supabaseBrowser().auth.getUser();
  return data.user;
}

export async function signOut(): Promise<void> {
  await supabaseBrowser().auth.signOut();
}

/** Nickname Kakao gave us, to prefill forms. */
export function kakaoNickname(user: { user_metadata?: Record<string, unknown> } | null): string {
  const m = user?.user_metadata ?? {};
  const n = (m.nickname ?? m.name ?? m.full_name ?? m.preferred_username ?? '') as string;
  return String(n).slice(0, 12);
}
