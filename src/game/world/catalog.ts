// Item catalog = config/items.json + footprints from the sprite manifest.
import items from '@/config/items.json';
import economy from '@/config/economy.json';
import starter from '@/config/starter-village.json';
import type { PlacedObject, Scene, Tile } from './types';

export type Layer = 'object' | 'floor' | 'wall';

export interface ItemDef {
  key: string;
  sprite: string;
  name: string;
  price: number | null;
  fixed?: boolean;
  hint?: string;
  scene?: Scene;
  /** 'floor' items (rugs) lie under furniture and can be walked over; 'wall' items hang on the cabin's back walls. */
  layer?: Layer;
  /** Can face 4 ways (sprites key@1..3 exist). */
  rotatable?: boolean;
  /** Paid in bread (friends' hearts) instead of snowflakes. */
  currency?: 'snow' | 'bread';
  /** Laid tile by tile: every tap puts one down straight away (paths). */
  brush?: boolean;
  /** Shop tab it shows up under. */
  category?: string;
}

/** Shop tabs, in order, for each place. */
export const CATEGORIES: Record<Scene, string[]> = {
  outside: ['건물', '자연·동물', '장식', '길·바닥'],
  cabin: ['가구', '소품', '러그', '벽 장식'],
};

export const ITEMS: ItemDef[] = items.items as ItemDef[];
const byKey = new Map(ITEMS.map((i) => [i.key, i]));

export function item(key: string): ItemDef {
  const it = byKey.get(key);
  if (!it) throw new Error(`unknown item: ${key}`);
  return it;
}

export const ECONOMY = economy;

/** Where the cabin's windows and door are, and how big the room is (square). */
export interface CabinLayout {
  size: number;
  /** Back-wall tile (i, j = 0) with the front door. */
  door: number;
  windows: { back: number[]; left: number[] };
}

export const DEFAULT_CABIN: CabinLayout = {
  size: starter.cabin.size[0],
  door: starter.cabin.door,
  windows: starter.cabin.windows,
};

export interface CabinInfo {
  size: Tile;
  /** Floor tile in front of the door: walking onto it leaves the cabin. Kept clear of furniture. */
  door: Tile;
  spawn: Tile;
  /** Wall tiles free of windows and the door: along the back wall (j = 0) and the left wall (i = 0). */
  wallSlots: { back: number[]; left: number[] };
  layout: CabinLayout;
}

export function cabinOf(layout: CabinLayout = DEFAULT_CABIN): CabinInfo {
  const n = layout.size;
  const all = Array.from({ length: n }, (_, k) => k);
  return {
    size: [n, n],
    door: [layout.door, 0],
    spawn: [layout.door, 1],
    wallSlots: {
      back: all.filter((k) => k !== layout.door && !layout.windows.back.includes(k)),
      left: all.filter((k) => !layout.windows.left.includes(k)),
    },
    layout,
  };
}

export const sceneOfItem = (key: string): Scene => item(key).scene ?? 'outside';
export const layerOf = (key: string): Layer => item(key).layer ?? 'object';
export const isFloorItem = (key: string): boolean => item(key).layer === 'floor';
export const isWallItem = (key: string): boolean => item(key).layer === 'wall';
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

export const isBrush = (key: string): boolean => !!item(key).brush;

export const paidInBread = (key: string): boolean => item(key).currency === 'bread';

export const isRotatable = (itemKey: string): boolean => !!item(itemKey).rotatable;
