export type Tile = [number, number];
export type Scene = 'outside' | 'cabin';

export interface PlacedObject {
  id: string;
  item: string;
  /** Top-left tile of the footprint. */
  at: Tile;
  /** Where the object stands: on the island (default) or inside the cabin. */
  scene?: Scene;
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
  unlockAt?: string;
}

export type PlaceResult = { ok: true; object: PlacedObject } | { ok: false; message: string };
export type RemoveResult = { ok: true; refund: number } | { ok: false; message: string };

/** What the screen and renderer need from a village, whether stored locally or on the server. */
export interface VillageSource {
  get(): VillageState;
  subscribe(fn: () => void): () => void;
  place(itemKey: string, at: Tile, standingOn?: Tile): Promise<PlaceResult>;
  remove(id: string): Promise<RemoveResult>;
}
