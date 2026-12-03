// Placement and economy rules. Pure functions so the server can reuse them later.
import { cabinOf, type CabinLayout, ECONOMY, footprintOf, isFloorItem, isWallItem, item, layerOf, sceneOf, sceneOfItem, type Layer } from '../world/catalog';
import { Grid } from '../world/grid';
import type { PendingCost, Scene, Tile, VillageState } from '../world/types';

export type PlaceError = 'not_for_sale' | 'not_enough' | 'not_enough_bread' | 'occupied' | 'blocks_path' | 'out_of_bounds' | 'not_on_wall' | 'blocks_door';

export const PLACE_ERROR_TEXT: Record<PlaceError, string> = {
  not_for_sale: '이 아이템은 살 수 없어요.',
  not_enough: '눈송이가 모자라요. 편지를 보내면 눈송이를 받을 수 있어요.',
  not_enough_bread: '빵이 모자라요. 빵은 친구가 편지에 넣어 보내 줘야 받을 수 있어요.',
  occupied: '이미 다른 물건이 있어요.',
  blocks_path: '여기에 두면 길이 막혀요.',
  out_of_bounds: '섬 밖에는 둘 수 없어요.',
  not_on_wall: '뒤쪽 벽에 붙은 칸 중 창문과 문이 없는 곳에 걸 수 있어요.',
  blocks_door: '문 앞은 비워 둬야 드나들 수 있어요.',
};

export function sceneSize(v: VillageState, scene: Scene): Tile {
  return scene === 'cabin' ? cabinOf(v.cabin).size : v.size;
}

/** Tiles taken in one layer of a scene (rugs and wall decorations never block walking). */
export function gridOf(v: VillageState, scene: Scene = 'outside', layer: Layer = 'object', excludeId?: string): Grid {
  const objs = v.objects.filter((o) => o.id !== excludeId && sceneOf(o) === scene && layerOf(o.item) === layer);
  return Grid.from(sceneSize(v, scene), objs, footprintOf);
}

/**
 * Can the item go at `at`, turned `rot`? Pass `excludeId` to check an existing object
 * in a new orientation (no price check then).
 */
/** What the not-yet-bought things would cost. Things in the storage box come out first, for free. */
export function pendingCost(v: VillageState): PendingCost {
  const used: Record<string, number> = {};
  const out: PendingCost = { count: 0, snow: 0, bread: 0, fromStorage: 0 };
  for (const o of v.objects) {
    if (!o.pending) continue;
    out.count++;
    const k = o.item;
    used[k] = (used[k] ?? 0) + 1;
    if (used[k] <= (v.inventory?.[k] ?? 0)) { out.fromStorage++; continue; }
    const def = item(k);
    if (def.currency === 'bread') out.bread += def.price ?? 0;
    else out.snow += def.price ?? 0;
  }
  return out;
}

/** How many of this item are still in the storage box, after the pending ones. */
export function inStorage(v: VillageState, itemKey: string): number {
  const pending = v.objects.filter((o) => o.pending && o.item === itemKey).length;
  return Math.max(0, (v.inventory?.[itemKey] ?? 0) - pending);
}

/**
 * Which way a wall item hangs at `at`: 0 = on the back wall (j = 0), 3 = on the left wall (i = 0).
 * The corner tile fits both; `preferred` decides there. Null when the tile is not by a free wall spot.
 */
export function wallRotFor(v: VillageState, at: Tile, preferred = 0): 0 | 3 | null {
  const slots = cabinOf(v.cabin).wallSlots;
  const back = at[1] === 0 && slots.back.includes(at[0]);
  const left = at[0] === 0 && slots.left.includes(at[1]);
  if (back && left) return preferred === 3 ? 3 : 0;
  if (back) return 0;
  if (left) return 3;
  return null;
}

export function checkPlacement(v: VillageState, itemKey: string, at: Tile, standingOn?: Tile, rot = 0, excludeId?: string): PlaceError | null {
  const def = item(itemKey);
  if (!excludeId) {
    if (def.price === null) return 'not_for_sale';
    if (inStorage(v, itemKey) === 0) {
      // the new one plus everything already waiting to be bought
      const owed = pendingCost(v);
      if (def.currency === 'bread' ? (v.bread ?? 0) - owed.bread < def.price : v.snowflakes - owed.snow < def.price) {
        return def.currency === 'bread' ? 'not_enough_bread' : 'not_enough';
      }
    }
  }
  const fp = footprintOf(itemKey, rot);
  const scene = sceneOfItem(itemKey);
  const size = sceneSize(v, scene);
  if (at[0] < 0 || at[1] < 0 || at[0] + fp[0] > size[0] || at[1] + fp[1] > size[1]) return 'out_of_bounds';
  if (isWallItem(itemKey)) {
    const slots = cabinOf(v.cabin).wallSlots;
    const onWall = rot === 0 ? at[1] === 0 && slots.back.includes(at[0]) : rot === 3 ? at[0] === 0 && slots.left.includes(at[1]) : false;
    if (scene !== 'cabin' || !onWall) return 'not_on_wall';
    const taken = v.objects.some((o) => o.id !== excludeId && sceneOf(o) === scene && isWallItem(o.item) && o.at[0] === at[0] && o.at[1] === at[1] && (o.rot ?? 0) === rot);
    return taken ? 'occupied' : null;
  }
  if (isFloorItem(itemKey)) return gridOf(v, scene, 'floor', excludeId).fits(at, fp) ? null : 'occupied';
  const g = gridOf(v, scene, 'object', excludeId);
  if (!g.fits(at, fp)) return 'occupied';
  if (scene === 'cabin') {
    const [di, dj] = cabinOf(v.cabin).door;
    if (di >= at[0] && di < at[0] + fp[0] && dj >= at[1] && dj < at[1] + fp[1]) return 'blocks_door';
  }
  const after = g.clone();
  after.fill(at, fp, 'new');
  if (standingOn && !after.free(standingOn[0], standingOn[1])) return 'occupied';
  if (!after.connected()) return 'blocks_path';
  return null;
}

export function refundFor(itemKey: string): number {
  const p = item(itemKey).price;
  return p === null ? 0 : Math.floor(p * ECONOMY.refundRate);
}

export type LayoutError = 'invalid_input' | 'wall_item_there' | 'door_blocked';

export const LAYOUT_ERROR_TEXT: Record<LayoutError, string> = {
  invalid_input: '그렇게는 바꿀 수 없어요.',
  wall_item_there: '그 벽에 장식이 걸려 있어요. 장식을 먼저 옮겨 주세요.',
  door_blocked: '그 자리 앞에 가구가 있어서 문을 옮길 수 없어요.',
};

/** Can the cabin's door and windows move to these spots? (Same rules as set_cabin_layout.) */
export function cabinLayoutError(v: VillageState, next: Pick<CabinLayout, 'door' | 'windows'>): LayoutError | null {
  const n = cabinOf(v.cabin).size[0];
  const ok = (k: number) => Number.isInteger(k) && k >= 0 && k < n;
  const { back, left } = next.windows;
  if (!ok(next.door) || !back.every(ok) || !left.every(ok)) return 'invalid_input';
  if (new Set(back).size !== back.length || new Set(left).size !== left.length || back.includes(next.door)) return 'invalid_input';
  const inCabin = v.objects.filter((o) => sceneOf(o) === 'cabin');
  const hung = inCabin.filter((o) => isWallItem(o.item));
  if (hung.some((o) => ((o.rot ?? 0) === 3 ? left.includes(o.at[1]) : o.at[0] === next.door || back.includes(o.at[0])))) return 'wall_item_there';
  const blocked = inCabin.some((o) => {
    if (layerOf(o.item) !== 'object') return false;
    const fp = footprintOf(o.item, o.rot ?? 0);
    return next.door >= o.at[0] && next.door < o.at[0] + fp[0] && o.at[1] === 0;
  });
  return blocked ? 'door_blocked' : null;
}
