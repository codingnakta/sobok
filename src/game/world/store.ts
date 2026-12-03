// Demo village kept in localStorage (used for the landing page, /demo and the offline preview).
import starter from '@/config/starter-village.json';
import letters from '@/config/letters.json';
import { cabinOf, ECONOMY, footprintOf, item, sceneOf, sceneOfItem } from './catalog';
import { LAYOUT_ERROR_TEXT, PLACE_ERROR_TEXT, cabinLayoutError, checkPlacement, pendingCost } from '../rules/placement';
import type { PendingCost, PlaceResult, PlacedObject, RemoveResult, Scene, Tile, VillageSource, VillageState } from './types';
import { cosmetic, isOwned, type Look, type Slot } from './cosmetics';
import { CHRISTMAS, now } from '../env/clock';
import type { Mailbox, MailboxMessage } from '@/lib/api';

/** Sample letters so the demo can show what Christmas morning looks like. */
const SAMPLE_LETTERS: Omit<MailboxMessage, 'id' | 'createdAt'>[] = [
  { senderName: '눈사람 친구', content: '올해도 함께해 줘서 고마워! 내년에도 따뜻한 일만 가득하길 바라.', decoration: 'star', kind: '감사 인사', source: 'link', isRead: false },
  { senderName: null, content: '메리 크리스마스! 네 마을에 불빛이 하나 더 켜졌으면 해서 왔어.', decoration: 'bell', kind: '크리스마스 인사', source: 'link', isRead: false },
  { senderName: '산타', content: '새해에는 하고 싶은 일 다 이루자. 응원할게!', decoration: 'gift_red', kind: '새해 소원', source: 'link', isRead: false },
];

const KEY = 'sobok.prototype.village.v3';
const DECORATIONS = letters.decorations.map((d) => d.key);

function demoOrnaments(n: number): string[] {
  return Array.from({ length: n }, (_, k) => DECORATIONS[(k * 3) % DECORATIONS.length]);
}

function starterVillage(): VillageState {
  return {
    name: starter.name,
    size: starter.size as Tile,
    spawn: starter.spawn as Tile,
    objects: [
      ...starter.objects.map((o, n) => ({ id: `s${n}`, item: o.item, at: o.at as Tile, scene: 'outside' as const })),
      ...starter.cabin.objects.map((o, n) => ({ id: `c${n}`, item: o.item, at: o.at as Tile, scene: 'cabin' as const })),
    ],
    messageCount: 3,
    ornaments: demoOrnaments(3),
    snowflakes: ECONOMY.starterSnowflakes,
    isOwner: true,
  };
}

let nextId = Date.now();

export class LocalVillageStore implements VillageSource {
  private state: VillageState;
  private letters: MailboxMessage[] = SAMPLE_LETTERS.map((l, k) => ({ ...l, id: `sample${k}`, createdAt: new Date(2026, 11, 20 + k).toISOString() }));
  private listeners = new Set<() => void>();
  private persist: boolean;

  constructor(opts: { persist?: boolean } = {}) {
    this.persist = opts.persist ?? true;
    this.state = (this.persist && this.load()) || starterVillage();
  }

  get = (): VillageState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(next: VillageState): void {
    this.state = next;
    if (this.persist) {
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // storage can be unavailable (private mode, in-app browsers); the village still works for this visit
      }
    }
    this.listeners.forEach((l) => l());
  }

  private load(): VillageState | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const v = JSON.parse(raw) as VillageState;
      v.objects = v.objects.filter((o) => {
        try { item(o.item); footprintOf(o.item); return true; } catch { return false; }
      });
      v.ornaments ??= demoOrnaments(v.messageCount);
      return v;
    } catch {
      return null;
    }
  }

  async place(itemKey: string, at: Tile, standingOn?: Tile, rot = 0): Promise<PlaceResult> {
    const err = checkPlacement(this.state, itemKey, at, standingOn, rot);
    if (err) return { ok: false, message: PLACE_ERROR_TEXT[err] };
    // not bought yet: everything placed while decorating is bought together on 완료
    const obj: PlacedObject = { id: `p${nextId++}`, item: itemKey, at, scene: sceneOfItem(itemKey), rot, pending: true };
    this.set({ ...this.state, objects: [...this.state.objects, obj] });
    return { ok: true, object: obj };
  }

  async remove(id: string): Promise<RemoveResult> {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o || item(o.item).fixed) return { ok: false, message: '옮길 수 없는 물건이에요.' };
    const objects = this.state.objects.filter((x) => x.id !== id);
    if (o.pending) { this.set({ ...this.state, objects }); return { ok: true, refund: 0 }; }
    // into the storage box
    const inventory = { ...(this.state.inventory ?? {}), [o.item]: (this.state.inventory?.[o.item] ?? 0) + 1 };
    this.set({ ...this.state, objects, inventory });
    return { ok: true, refund: 0 };
  }

  async commitPending(): Promise<{ ok: true; cost: PendingCost } | { ok: false; message: string }> {
    const cost = pendingCost(this.state);
    if (this.state.snowflakes < cost.snow) return { ok: false, message: PLACE_ERROR_TEXT.not_enough };
    if ((this.state.bread ?? 0) < cost.bread) return { ok: false, message: PLACE_ERROR_TEXT.not_enough_bread };
    const inventory = { ...(this.state.inventory ?? {}) };
    for (const o of this.state.objects) if (o.pending && (inventory[o.item] ?? 0) > 0) inventory[o.item]--;
    this.set({
      ...this.state,
      objects: this.state.objects.map((o) => (o.pending ? { ...o, id: `o${nextId++}`, pending: false } : o)),
      snowflakes: this.state.snowflakes - cost.snow,
      bread: (this.state.bread ?? 0) - cost.bread,
      inventory,
    });
    return { ok: true, cost };
  }

  discardPending(): void {
    if (this.state.objects.some((o) => o.pending)) this.set({ ...this.state, objects: this.state.objects.filter((o) => !o.pending) });
  }

  async storeAll(scene: Scene): Promise<{ ok: true; stored: number } | { ok: false; message: string }> {
    const inventory = { ...(this.state.inventory ?? {}) };
    let stored = 0;
    const objects = this.state.objects.filter((o) => {
      if (sceneOf(o) !== scene || item(o.item).fixed) return true;
      if (!o.pending) { inventory[o.item] = (inventory[o.item] ?? 0) + 1; stored++; }
      return false;
    });
    this.set({ ...this.state, objects, inventory });
    return { ok: true, stored };
  }

  async rotate(id: string, rot: number, standingOn?: Tile): Promise<{ ok: true } | { ok: false; message: string }> {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o || !item(o.item).rotatable) return { ok: false, message: '돌릴 수 없는 물건이에요.' };
    const err = checkPlacement(this.state, o.item, o.at, standingOn, rot, id);
    if (err) return { ok: false, message: PLACE_ERROR_TEXT[err] };
    this.set({ ...this.state, objects: this.state.objects.map((x) => (x.id === id ? { ...x, rot } : x)) });
    return { ok: true };
  }

  async move(id: string, at: Tile, standingOn?: Tile, rot?: number): Promise<{ ok: true } | { ok: false; message: string }> {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o) return { ok: false, message: '물건을 찾을 수 없어요.' };
    const r = rot ?? o.rot ?? 0;
    const err = checkPlacement(this.state, o.item, at, standingOn, r, id);
    if (err) return { ok: false, message: PLACE_ERROR_TEXT[err] };
    this.set({ ...this.state, objects: this.state.objects.map((x) => (x.id === id ? { ...x, at, rot: r } : x)) });
    return { ok: true };
  }

  /** Demo mailbox: locked until Christmas on this device's (or the test panel's) clock. */
  async mailbox(): Promise<Mailbox> {
    const t = now();
    const base = { unlockAt: CHRISTMAS.toISOString(), serverTime: t.toISOString(), count: this.state.messageCount };
    if (t < CHRISTMAS) return { locked: true, ...base };
    return { locked: false, ...base, messages: this.letters };
  }

  /** Demo: keep a letter written in the demo so it shows up on Christmas. */
  keepLetter(l: { senderName: string; content: string; anonymous: boolean; decoration: string; kind: string | null; bread?: string | null }): void {
    this.letters.push({
      id: `demo${Date.now()}`,
      senderName: l.anonymous ? null : l.senderName,
      content: l.content,
      decoration: l.decoration,
      kind: l.kind,
      bread: l.bread ?? null,
      source: 'link',
      isRead: false,
      createdAt: new Date().toISOString(),
    });
    this.addMessages(1);
  }

  async markRead(id: string): Promise<void> {
    this.letters = this.letters.map((m) => (m.id === id ? { ...m, isRead: true } : m));
  }

  async hideMessage(id: string): Promise<void> {
    this.letters = this.letters.filter((m) => m.id !== id);
  }

  // ---- test helpers (dev panel)
  addMessages(n: number): void {
    this.setMessageCount(this.state.messageCount + n);
  }
  setMessageCount(n: number): void {
    const count = Math.max(0, n);
    this.set({ ...this.state, messageCount: count, ornaments: demoOrnaments(count) });
  }
  async expandLand(): Promise<{ ok: true } | { ok: false; message: string }> {
    const [w, d] = this.state.size;
    if (w >= ECONOMY.maxIslandSize) return { ok: false, message: '이미 가장 큰 섬이에요.' };
    if (this.state.snowflakes < ECONOMY.expandPrice) return { ok: false, message: PLACE_ERROR_TEXT.not_enough };
    this.set({ ...this.state, size: [w + 1, d + 1], snowflakes: this.state.snowflakes - ECONOMY.expandPrice });
    return { ok: true };
  }

  async expandCabin(): Promise<{ ok: true } | { ok: false; message: string }> {
    const c = cabinOf(this.state.cabin).layout;
    if (c.size >= ECONOMY.maxCabinSize) return { ok: false, message: '이미 가장 큰 방이에요.' };
    if (this.state.snowflakes < ECONOMY.cabinExpandPrice) return { ok: false, message: PLACE_ERROR_TEXT.not_enough };
    this.set({ ...this.state, cabin: { ...c, size: c.size + 1 }, snowflakes: this.state.snowflakes - ECONOMY.cabinExpandPrice });
    return { ok: true };
  }

  async setCabinLayout(door: number, windows: { back: number[]; left: number[] }): Promise<{ ok: true } | { ok: false; message: string }> {
    const err = cabinLayoutError(this.state, { door, windows });
    if (err) return { ok: false, message: LAYOUT_ERROR_TEXT[err] };
    this.set({ ...this.state, cabin: { ...cabinOf(this.state.cabin).layout, door, windows } });
    return { ok: true };
  }

  async buyCosmetic(slot: Slot, key: string): Promise<{ ok: true } | { ok: false; message: string }> {
    const def = cosmetic(slot, key);
    if (!def) return { ok: false, message: '살 수 없는 옷이에요.' };
    const owned = this.state.ownedCosmetics ?? [];
    if (isOwned(slot, key, owned)) return { ok: true };
    if (this.state.snowflakes < def.price) return { ok: false, message: PLACE_ERROR_TEXT.not_enough };
    this.set({ ...this.state, snowflakes: this.state.snowflakes - def.price, ownedCosmetics: [...owned, `${slot}:${key}`] });
    return { ok: true };
  }

  async saveLook(look: Look): Promise<{ ok: true } | { ok: false; message: string }> {
    const owned = this.state.ownedCosmetics ?? [];
    if (!(['hair', 'top', 'hat', 'face'] as const).every((s) => isOwned(s, look[s], owned))) return { ok: false, message: '아직 갖고 있지 않은 옷이에요.' };
    this.set({ ...this.state, look });
    return { ok: true };
  }

  /** Demo: bread tucked into a letter arrives back in this village. */
  receiveBread(): void {
    this.set({ ...this.state, bread: (this.state.bread ?? 0) + 1 });
  }

  addSnowflakes(n: number): void {
    this.set({ ...this.state, snowflakes: Math.max(0, this.state.snowflakes + n) });
  }
  reset(): void {
    this.set(starterVillage());
  }
}
