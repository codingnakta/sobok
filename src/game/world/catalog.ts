// Item catalog = config/items.json + footprints from the sprite manifest.
import items from '@/config/items.json';
import economy from '@/config/economy.json';
import type { Tile } from './types';

export interface ItemDef {
  key: string;
  sprite: string;
  name: string;
  price: number | null;
  fixed?: boolean;
  hint?: string;
}

export const ITEMS: ItemDef[] = items.items;
const byKey = new Map(ITEMS.map((i) => [i.key, i]));

export function item(key: string): ItemDef {
  const it = byKey.get(key);
  if (!it) throw new Error(`unknown item: ${key}`);
  return it;
}

export const ECONOMY = economy;

/** Footprints come from the sprite manifest so art and rules never disagree. */
let footprints: Record<string, Tile> = {};
export function setFootprints(fp: Record<string, Tile>): void {
  footprints = fp;
}
export function footprintOf(itemKey: string): Tile {
  const fp = footprints[item(itemKey).sprite];
  if (!fp) throw new Error(`no footprint for ${itemKey}`);
  return fp;
}
