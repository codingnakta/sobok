// Placement and economy rules. Pure functions so the server can reuse them later.
import { ECONOMY, footprintOf, item } from '../world/catalog';
import { Grid } from '../world/grid';
import type { Tile, VillageState } from '../world/types';

export type PlaceError = 'not_for_sale' | 'not_enough' | 'occupied' | 'blocks_path' | 'out_of_bounds';

export const PLACE_ERROR_TEXT: Record<PlaceError, string> = {
  not_for_sale: '이 아이템은 살 수 없어요.',
  not_enough: '눈송이가 모자라요. 편지를 보내면 눈송이를 받을 수 있어요.',
  occupied: '이미 다른 물건이 있어요.',
  blocks_path: '여기에 두면 길이 막혀요.',
  out_of_bounds: '섬 밖에는 둘 수 없어요.',
};

export function gridOf(v: VillageState): Grid {
  return Grid.from(v.size, v.objects, footprintOf);
}

export function checkPlacement(v: VillageState, itemKey: string, at: Tile, standingOn?: Tile): PlaceError | null {
  const def = item(itemKey);
  if (def.price === null) return 'not_for_sale';
  if (v.snowflakes < def.price) return 'not_enough';
  const fp = footprintOf(itemKey);
  if (at[0] < 0 || at[1] < 0 || at[0] + fp[0] > v.size[0] || at[1] + fp[1] > v.size[1]) return 'out_of_bounds';
  const g = gridOf(v);
  if (!g.fits(at, fp)) return 'occupied';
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
