import type { Look, Slot } from './cosmetics';
import type { CabinLayout } from './catalog';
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
  /** Placed while decorating but not bought yet (bought together on 완료). */
  pending?: boolean;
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
  /** Bread received from friends, to spend on bread-only things. */
  bread?: number;
  /** Storage box: things put away, by item, that come back out for free. */
  inventory?: Record<string, number>;
  /** The owner's character and wardrobe ("slot:key" for bought things). */
  look?: Partial<Look>;
  ownedCosmetics?: string[];
  /** Room size and where its windows and door are (default layout when missing). */
  cabin?: CabinLayout;
  unlockAt?: string;
}

export type PlaceResult = { ok: true; object: PlacedObject } | { ok: false; message: string };
export type RemoveResult = { ok: true; refund: number; currency?: 'snow' | 'bread' } | { ok: false; message: string };
export type Outcome = { ok: true } | { ok: false; message: string };
export interface PendingCost { count: number; snow: number; bread: number; fromStorage: number }

/** What the screen and renderer need from a village, whether stored locally or on the server. */
export interface VillageSource {
  get(): VillageState;
  subscribe(fn: () => void): () => void;
  place(itemKey: string, at: Tile, standingOn?: Tile, rot?: number): Promise<PlaceResult>;
  remove(id: string): Promise<RemoveResult>;
  rotate(id: string, rot: number, standingOn?: Tile): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Move a placed object to another tile in the same place. */
  move(id: string, at: Tile, standingOn?: Tile, rot?: number): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Bakery (owner and demo): bake bread to put in letters. */
  bakery?: BakeryAccess;
  /** Buy everything placed while decorating (pending), all at once. */
  commitPending?(): Promise<{ ok: true; cost: PendingCost } | { ok: false; message: string }>;
  /** Take back everything placed but not bought. */
  discardPending?(): void;
  /** Put every (non-fixed) thing in a place into the storage box. */
  storeAll?(scene: Scene): Promise<{ ok: true; stored: number } | { ok: false; message: string }>;
  /** Grow the island one tile wider and deeper (owner and demo). */
  expandLand?(): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Grow the cabin room one tile each way (owner and demo). */
  expandCabin?(): Promise<Outcome>;
  /** Move the door or put windows in and take them out (owner and demo). */
  setCabinLayout?(door: number, windows: { back: number[]; left: number[] }): Promise<Outcome>;
  /** Dress-up (owner and demo). */
  buyCosmetic?(slot: Slot, key: string): Promise<{ ok: true } | { ok: false; message: string }>;
  saveLook?(look: Look): Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface BakeryStatus {
  /** Bread baked and waiting to be given, by kind. */
  oven: Record<string, number>;
  /** Bread received from friends (to spend). */
  bread: number;
  bakedToday: number;
  dailyBakes: number;
}
export interface BakeryAccess {
  status(): Promise<BakeryStatus>;
  bake(kind: string): Promise<{ ok: true; status: BakeryStatus } | { ok: false; message: string }>;
}

/** Coffee shop easter egg (owner with a coffee shop, and the demo). */
export interface CafeAccess {
  drink(menu: string): Promise<{ ok: true; status: BakeryStatus } | { ok: false; message: string }>;
}
