// Demo village kept in localStorage (used for the landing page, /demo and the offline preview).
import starter from '@/config/starter-village.json';
import letters from '@/config/letters.json';
import { ECONOMY, footprintOf, item } from './catalog';
import { PLACE_ERROR_TEXT, checkPlacement, refundFor } from '../rules/placement';
import type { PlaceResult, PlacedObject, RemoveResult, Tile, VillageSource, VillageState } from './types';

const KEY = 'sobok.prototype.village.v2';
const DECORATIONS = letters.decorations.map((d) => d.key);

function demoOrnaments(n: number): string[] {
  return Array.from({ length: n }, (_, k) => DECORATIONS[(k * 3) % DECORATIONS.length]);
}

function starterVillage(): VillageState {
  return {
    name: starter.name,
    size: starter.size as Tile,
    spawn: starter.spawn as Tile,
    objects: starter.objects.map((o, n) => ({ id: `s${n}`, item: o.item, at: o.at as Tile })),
    messageCount: 3,
    ornaments: demoOrnaments(3),
    snowflakes: ECONOMY.starterSnowflakes,
    isOwner: true,
  };
}

let nextId = Date.now();

export class LocalVillageStore implements VillageSource {
  private state: VillageState;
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

  async place(itemKey: string, at: Tile, standingOn?: Tile): Promise<PlaceResult> {
    const err = checkPlacement(this.state, itemKey, at, standingOn);
    if (err) return { ok: false, message: PLACE_ERROR_TEXT[err] };
    const obj: PlacedObject = { id: `o${nextId++}`, item: itemKey, at };
    this.set({
      ...this.state,
      objects: [...this.state.objects, obj],
      snowflakes: this.state.snowflakes - (item(itemKey).price ?? 0),
    });
    return { ok: true, object: obj };
  }

  async remove(id: string): Promise<RemoveResult> {
    const o = this.state.objects.find((x) => x.id === id);
    if (!o || item(o.item).fixed) return { ok: false, message: '옮길 수 없는 물건이에요.' };
    const refund = refundFor(o.item);
    this.set({
      ...this.state,
      objects: this.state.objects.filter((x) => x.id !== id),
      snowflakes: this.state.snowflakes + refund,
    });
    return { ok: true, refund };
  }

  // ---- test helpers (dev panel)
  addMessages(n: number): void {
    this.setMessageCount(this.state.messageCount + n);
  }
  setMessageCount(n: number): void {
    const count = Math.max(0, n);
    this.set({ ...this.state, messageCount: count, ornaments: demoOrnaments(count) });
  }
  addSnowflakes(n: number): void {
    this.set({ ...this.state, snowflakes: Math.max(0, this.state.snowflakes + n) });
  }
  reset(): void {
    this.set(starterVillage());
  }
}
