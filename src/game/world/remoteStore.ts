// Village backed by the database. Applies results locally right away and re-reads the
// village every so often, so new ornaments show up while the page is open.
import { api, errorText, toVillageState } from '@/lib/api';
import { checkPlacement, PLACE_ERROR_TEXT, pendingCost } from '../rules/placement';
import { item, sceneOf, sceneOfItem } from './catalog';
import type { Outcome, PendingCost, PlaceResult, RemoveResult, Scene, Tile, VillageSource, VillageState } from './types';
import type { Look, Slot } from './cosmetics';

const POLL_MS = 45_000;

export class RemoteVillageStore implements VillageSource {
  private state: VillageState;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(initial: VillageState) {
    this.state = initial;
  }

  get = (): VillageState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    if (this.listeners.size === 1) this.startPolling();
    return () => {
      this.listeners.delete(fn);
      if (this.listeners.size === 0) this.stopPolling();
    };
  };

  private set(next: VillageState): void {
    this.state = next;
    this.listeners.forEach((l) => l());
  }

  private startPolling(): void {
    this.timer = setInterval(() => {
      if (document.visibilityState === 'visible') void this.refresh();
    }, POLL_MS);
  }

  private stopPolling(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async refresh(): Promise<void> {
    if (!this.state.slug) return;
    try {
      const v = this.state.isOwner ? await api.myVillage() : await api.getVillage(this.state.slug);
      if (v) this.set(this.keepPending({ ...toVillageState(v), snowflakes: v.snowflakes ?? this.state.snowflakes }));
    } catch {
      // offline for a moment; try again next round
    }
  }

  /** Things placed but not bought yet stay on screen when the village is re-read. */
  private keepPending(next: VillageState): VillageState {
    const pending = this.state.objects.filter((o) => o.pending);
    return pending.length ? { ...next, objects: [...next.objects, ...pending] } : next;
  }

  private pendingSeq = 0;

  /** Not bought yet: everything placed while decorating is bought together on 완료 (commitPending). */
  async place(itemKey: string, at: Tile, standingOn?: Tile, rot = 0): Promise<PlaceResult> {
    const local = checkPlacement(this.state, itemKey, at, standingOn, rot);
    if (local) return { ok: false, message: PLACE_ERROR_TEXT[local] };
    const object = { id: `pending-${++this.pendingSeq}`, item: itemKey, at, scene: sceneOfItem(itemKey), rot, pending: true };
    this.set({ ...this.state, objects: [...this.state.objects, object] });
    return { ok: true, object };
  }

  async commitPending(): Promise<{ ok: true; cost: PendingCost } | { ok: false; message: string }> {
    const pending = this.state.objects.filter((o) => o.pending);
    const cost = pendingCost(this.state);
    if (!pending.length) return { ok: true, cost };
    try {
      const r = await api.placeObjects(pending.map((o) => ({ item: o.item, i: o.at[0], j: o.at[1], rot: o.rot ?? 0 })));
      if (!r.ok || !r.ids) {
        const which = r.index !== undefined && pending[r.index] ? `${item(pending[r.index].item).name}: ` : '';
        return { ok: false, message: which + errorText(r.error) };
      }
      const real = new Map(pending.map((o, k) => [o.id, r.ids![k]]));
      this.set({
        ...this.state,
        objects: this.state.objects.map((o) => (o.pending ? { ...o, id: real.get(o.id)!, pending: false } : o)),
        snowflakes: r.snowflakes ?? this.state.snowflakes,
        bread: r.bread ?? this.state.bread,
        inventory: r.inventory ?? this.state.inventory,
      });
      return { ok: true, cost };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  discardPending(): void {
    if (this.state.objects.some((o) => o.pending)) this.set({ ...this.state, objects: this.state.objects.filter((o) => !o.pending) });
  }

  async storeAll(scene: Scene): Promise<{ ok: true; stored: number } | { ok: false; message: string }> {
    try {
      const r = await api.storeAll(scene);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      this.set({
        ...this.state,
        objects: this.state.objects.filter((o) => sceneOf(o) !== scene || item(o.item).fixed),
        inventory: r.inventory ?? this.state.inventory,
      });
      return { ok: true, stored: r.stored ?? 0 };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  /** Put it in the storage box (a thing not bought yet is simply taken back). */
  async remove(id: string): Promise<RemoveResult> {
    const o = this.state.objects.find((x) => x.id === id);
    if (o?.pending) {
      this.set({ ...this.state, objects: this.state.objects.filter((x) => x.id !== id) });
      return { ok: true, refund: 0 };
    }
    try {
      const r = await api.storeObject(id);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, objects: this.state.objects.filter((x) => x.id !== id), inventory: r.inventory ?? this.state.inventory });
      return { ok: true, refund: 0 };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async rotate(id: string, rot: number, standingOn?: Tile): Promise<{ ok: true } | { ok: false; message: string }> {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o) return { ok: false, message: errorText('not_found') };
    const local = checkPlacement(this.state, o.item, o.at, standingOn, rot, id);
    if (local) return { ok: false, message: PLACE_ERROR_TEXT[local] };
    if (o.pending) {
      this.set({ ...this.state, objects: this.state.objects.map((x) => (x.id === id ? { ...x, rot } : x)) });
      return { ok: true };
    }
    try {
      const r = await api.rotateObject(id, rot);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, objects: this.state.objects.map((x) => (x.id === id ? { ...x, rot } : x)) });
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async move(id: string, at: Tile, standingOn?: Tile, rot?: number): Promise<{ ok: true } | { ok: false; message: string }> {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o) return { ok: false, message: errorText('not_found') };
    const turn = rot ?? o.rot ?? 0;
    const local = checkPlacement(this.state, o.item, at, standingOn, turn, id);
    if (local) return { ok: false, message: PLACE_ERROR_TEXT[local] };
    if (o.pending) {
      this.set({ ...this.state, objects: this.state.objects.map((x) => (x.id === id ? { ...x, at, rot: turn } : x)) });
      return { ok: true };
    }
    try {
      const r = await api.moveObject(id, at, turn);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, objects: this.state.objects.map((x) => (x.id === id ? { ...x, at, rot: turn } : x)) });
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async expandLand(): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      const r = await api.expandVillage();
      if (!r.ok || !r.size) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, size: r.size, snowflakes: r.snowflakes ?? this.state.snowflakes });
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async expandCabin(): Promise<Outcome> {
    try {
      const r = await api.expandCabin();
      if (!r.ok || !r.cabin) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, cabin: r.cabin, snowflakes: r.snowflakes ?? this.state.snowflakes });
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async setCabinLayout(door: number, windows: { back: number[]; left: number[] }): Promise<Outcome> {
    try {
      const r = await api.setCabinLayout(door, windows);
      if (!r.ok || !r.cabin) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, cabin: r.cabin });
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async buyCosmetic(slot: Slot, key: string): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      const r = await api.buyCosmetic(slot, key);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      const owned = this.state.ownedCosmetics ?? [];
      const tag = `${slot}:${key}`;
      this.set({ ...this.state, snowflakes: r.snowflakes ?? this.state.snowflakes, ownedCosmetics: owned.includes(tag) ? owned : [...owned, tag] });
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async saveLook(look: Look): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      const r = await api.setLook(look);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, look: r.look ?? look });
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  /** Owner: rename the village or change who can visit and write. */
  async updateSettings(p: { name?: string; isPublic?: boolean; acceptsMessages?: boolean; acceptsRandom?: boolean }): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      const r = await api.updateVillage(p);
      if (!r.ok || !r.village) return { ok: false, message: errorText(r.error) };
      this.set(this.keepPending({ ...toVillageState(r.village), snowflakes: r.village.snowflakes ?? this.state.snowflakes }));
      return { ok: true };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  /** After a letter is sent here: show the new ornament immediately. */
  letterArrived(decoration: string, messageCount?: number): void {
    this.set({
      ...this.state,
      messageCount: messageCount ?? this.state.messageCount + 1,
      ornaments: [...this.state.ornaments, decoration],
    });
  }
}
