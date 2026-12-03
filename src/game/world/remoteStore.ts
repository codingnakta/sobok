// Village backed by the database. Applies results locally right away and re-reads the
// village every so often, so new ornaments show up while the page is open.
import { api, errorText, toVillageState } from '@/lib/api';
import { checkPlacement, PLACE_ERROR_TEXT } from '../rules/placement';
import { sceneOfItem } from './catalog';
import type { PlaceResult, RemoveResult, Tile, VillageSource, VillageState } from './types';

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

  async place(itemKey: string, at: Tile, standingOn?: Tile): Promise<PlaceResult> {
    const local = checkPlacement(this.state, itemKey, at, standingOn);
    if (local) return { ok: false, message: PLACE_ERROR_TEXT[local] };
    try {
      const r = await api.placeObject(itemKey, at);
      if (!r.ok || !r.id) return { ok: false, message: errorText(r.error) };
      const object = { id: r.id, item: itemKey, at, scene: sceneOfItem(itemKey) };
      this.set({ ...this.state, objects: [...this.state.objects, object], snowflakes: r.snowflakes ?? this.state.snowflakes });
      return { ok: true, object };
    } catch {
      return { ok: false, message: errorText(undefined) };
    }
  }

  async remove(id: string): Promise<RemoveResult> {
    try {
      const r = await api.removeObject(id);
      if (!r.ok) return { ok: false, message: errorText(r.error) };
      this.set({ ...this.state, objects: this.state.objects.filter((o) => o.id !== id), snowflakes: r.snowflakes ?? this.state.snowflakes });
      return { ok: true, refund: r.refund ?? 0 };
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
