// Prototype village state. Lives in localStorage until the backend (phase 2) exists.
import starter from '@/config/starter-village.json';
import { ECONOMY, footprintOf, item } from './catalog';
import { checkPlacement, refundFor, type PlaceError } from '../rules/placement';
import type { PlacedObject, Tile, VillageState } from './types';

const KEY = 'sobok.prototype.village.v1';

function starterVillage(): VillageState {
  return {
    name: starter.name,
    size: starter.size as Tile,
    spawn: starter.spawn as Tile,
    objects: starter.objects.map((o, n) => ({ id: `s${n}`, item: o.item, at: o.at as Tile })),
    messageCount: 3,
    snowflakes: ECONOMY.starterSnowflakes,
  };
}

let nextId = Date.now();

export class VillageStore {
  private state: VillageState;
  private listeners = new Set<() => void>();

  constructor() {
    this.state = this.load() ?? starterVillage();
  }

  get = (): VillageState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(next: VillageState): void {
    this.state = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage can be unavailable (private mode, in-app browsers); the village still works for this visit
    }
    this.listeners.forEach((l) => l());
  }

  private load(): VillageState | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const v = JSON.parse(raw) as VillageState;
      // drop objects whose item no longer exists in the catalog
      v.objects = v.objects.filter((o) => {
        try { item(o.item); footprintOf(o.item); return true; } catch { return false; }
      });
      return v;
    } catch {
      return null;
    }
  }

  place(itemKey: string, at: Tile, standingOn?: Tile): PlaceError | PlacedObject {
    const err = checkPlacement(this.state, itemKey, at, standingOn);
    if (err) return err;
    const obj: PlacedObject = { id: `o${nextId++}`, item: itemKey, at };
    this.set({
      ...this.state,
      objects: [...this.state.objects, obj],
      snowflakes: this.state.snowflakes - (item(itemKey).price ?? 0),
    });
    return obj;
  }

  remove(id: string): number {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o || item(o.item).fixed) return 0;
    const refund = refundFor(o.item);
    this.set({
      ...this.state,
      objects: this.state.objects.filter((x) => x.id !== id),
      snowflakes: this.state.snowflakes + refund,
    });
    return refund;
  }

  // ---- test helpers (dev panel)
  addMessages(n: number): void {
    this.set({ ...this.state, messageCount: Math.max(0, this.state.messageCount + n) });
  }
  setMessageCount(n: number): void {
    this.set({ ...this.state, messageCount: Math.max(0, n) });
  }
  addSnowflakes(n: number): void {
    this.set({ ...this.state, snowflakes: Math.max(0, this.state.snowflakes + n) });
  }
  reset(): void {
    this.set(starterVillage());
  }
}
