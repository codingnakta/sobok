// Isometric projection shared by rendering and input.
// Tile (i, j) has its top corner at screen ((i - j) * 16, (i + j) * 8) in art pixels.
export const TILE_W = 32;
export const TILE_H = 16;

export function tileToWorld(i: number, j: number): { x: number; y: number } {
  return { x: (i - j) * (TILE_W / 2), y: (i + j) * (TILE_H / 2) };
}

/** Continuous tile coordinates under a world (art pixel) point. */
export function worldToTile(x: number, y: number): { i: number; j: number } {
  const a = x / (TILE_W / 2);
  const b = y / (TILE_H / 2);
  return { i: (a + b) / 2, j: (b - a) / 2 };
}
