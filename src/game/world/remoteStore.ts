// Village backed by the database. Applies results locally right away and re-reads the
// village every so often, so new ornaments show up while the page is open.
import { api, errorText, toVillageState } from '@/lib/api';
import { checkPlacement, PLACE_ERROR_TEXT } from '../rules/placement';
import { sceneOfItem } from './catalog';
import type { PlaceResult, RemoveResult, Tile, VillageSource, VillageState } from './types';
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
      if (v) this.set({ ...toVillageState(v), snowflakes: v.snowflakes ?? this.state.snowflakes });
    } catch {
      // offline for a moment; try again next round
    }
  }

  async place(itemKey: string, at: Tile, standingOn?: Tile, rot = 0): Promise<PlaceResult> {
    const local = checkPlacement(this.state, itemKey, at, standingOn, rot);
    if (local) return { ok: false, message: PLACE_ERROR_TEXT[local] };
    try {
      const r = await api.placeObject(itemKey, at, rot);
      if (!r.ok || !r.id) return { ok: false, message: errorText(r.error) };
      const object = { id: r.id, item: itemKey, at, scene: sceneOfItem(itemKey), rot };
      this.set({ ...this.state, objects: [...this.state.objects, object], snowflakes: r.snowflakes ?? this.state.snowflakes, bread: r.bread ?? this.state.bread });
      return { ok: true, object };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async remove(id: string): Promise<RemoveResult> {
    try {
      const r = await api.removeObject(id);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, objects: this.state.objects.filter((o) => o.id !== id), snowflakes: r.snowflakes ?? this.state.snowflakes, bread: r.bread ?? this.state.bread });
      return { ok: true, refund: r.refund ?? 0, currency: r.currency === 'bread' ? 'bread' : 'snow' };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async rotate(id: string, rot: number, standingOn?: Tile): Promise<{ ok: true } | { ok: false; message: string }> {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o) return { ok: false, message: errorText('not_found') };
    const local = checkPlacement(this.state, o.item, o.at, standingOn, rot, id);
    if (local) return { ok: false, message: PLACE_ERROR_TEXT[local] };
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
      this.set({ ...toVillageState(r.village), snowflakes: r.village.snowflakes ?? this.state.snowflakes });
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
