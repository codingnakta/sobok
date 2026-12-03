// Item catalog = config/items.json + footprints from the sprite manifest.
import items from '@/config/items.json';
import economy from '@/config/economy.json';
import starter from '@/config/starter-village.json';
import type { PlacedObject, Scene, Tile } from './types';

export interface ItemDef {
  key: string;
  sprite: string;
  name: string;
  price: number | null;
  fixed?: boolean;
  hint?: string;
  scene?: Scene;
  /** 'floor' items (rugs) lie under furniture and can be walked over. */
  layer?: 'object' | 'floor';
  /** Can face 4 ways (sprites key@1..3 exist). */
  rotatable?: boolean;
}

export const ITEMS: ItemDef[] = items.items as ItemDef[];
const byKey = new Map(ITEMS.map((i) => [i.key, i]));

export function item(key: string): ItemDef {
  const it = byKey.get(key);
  if (!it) throw new Error(`unknown item: ${key}`);
  return it;
}

export const ECONOMY = economy;

export const CABIN = { size: starter.cabin.size as Tile, spawn: starter.cabin.spawn as Tile };

export const sceneOfItem = (key: string): Scene => item(key).scene ?? 'outside';
export const isFloorItem = (key: string): boolean => item(key).layer === 'floor';
export const sceneOf = (o: PlacedObject): Scene => o.scene ?? 'outside';

/** Footprints come from the sprite manifest so art and rules never disagree. */
let footprints: Record<string, Tile> = {};
export function setFootprints(fp: Record<string, Tile>): void {
  footprints = fp;
}
/** Sprite key for an item turned `rot` quarter turns. */
export function spriteKeyOf(itemKey: string, rot = 0): string {
  const def = item(itemKey);
  return def.rotatable && rot % 4 ? `${def.sprite}@${rot % 4}` : def.sprite;
}

export function footprintOf(itemKey: string, rot = 0): Tile {
  const fp = footprints[spriteKeyOf(itemKey, rot)];
  if (!fp) throw new Error(`no footprint for ${itemKey}`);
  return fp;
}

export const isRotatable = (itemKey: string): boolean => !!item(itemKey).rotatable;
