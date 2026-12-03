import type { Look, Slot } from './cosmetics';
export type Tile = [number, number];
export type Scene = 'outside' | 'cabin';

export interface PlacedObject {
  id: string;
  item: string;
  /** Top-left tile of the footprint. */
  at: Tile;
  /** Where the object stands: on the island (default) or inside the cabin. */
  scene?: Scene;
  /** Quarter turns (0-3); odd turns swap the footprint. */
  rot?: number;
}

export interface VillageState {
  name: string;
  size: Tile;
  spawn: Tile;
  objects: PlacedObject[];
  /** Letters received (each one hangs an ornament on the wish tree). */
  messageCount: number;
  /** Decoration key of each received letter, in arrival order (colours the ornaments). */
  ornaments: string[];
  /** Currency earned by sending letters (only known to the owner). */
  snowflakes: number;
  slug?: string;
  ownerNickname?: string;
  isOwner?: boolean;
  acceptsMessages?: boolean;
  /** Owner only. */
  isPublic?: boolean;
  acceptsRandom?: boolean;
  /** Operator account: shown as unlimited snowflakes. */
  isAdmin?: boolean;
  /** The owner's character and wardrobe ("slot:key" for bought things). */
  look?: Partial<Look>;
  ownedCosmetics?: string[];
  unlockAt?: string;
}

export type PlaceResult = { ok: true; object: PlacedObject } | { ok: false; message: string };
export type RemoveResult = { ok: true; refund: number } | { ok: false; message: string };

/** What the screen and renderer need from a village, whether stored locally or on the server. */
export interface VillageSource {
  get(): VillageState;
  subscribe(fn: () => void): () => void;
  place(itemKey: string, at: Tile, standingOn?: Tile, rot?: number): Promise<PlaceResult>;
  remove(id: string): Promise<RemoveResult>;
  rotate(id: string, rot: number, standingOn?: Tile): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Move a placed object to another tile in the same place. */
  move(id: string, at: Tile, standingOn?: Tile, rot?: number): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Grow the island one tile wider and deeper (owner and demo). */
  expandLand?(): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Dress-up (owner and demo). */
  buyCosmetic?(slot: Slot, key: string): Promise<{ ok: true } | { ok: false; message: string }>;
  saveLook?(look: Look): Promise<{ ok: true } | { ok: false; message: string }>;
}
