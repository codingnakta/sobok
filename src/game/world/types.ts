export type Tile = [number, number];

export interface PlacedObject {
  id: string;
  item: string;
  /** Top-left tile of the footprint. */
  at: Tile;
}

export interface VillageState {
  name: string;
  size: Tile;
  spawn: Tile;
  objects: PlacedObject[];
  /** Letters received (each one hangs an ornament on the wish tree). */
  messageCount: number;
  /** Currency earned by sending letters. */
  snowflakes: number;
}
