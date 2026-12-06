// Where the character sits or lies on a piece of furniture, for any of its four turns.
// Pure (config passed in) so it can be tested without the app's module aliases.

export interface SeatDef {
  pose: 'sit' | 'lie';
  /** Where a seated character looks, in the unturned footprint ([0, 1] = +Y). */
  face?: [number, number];
  /** Per-spot facing, when the spots look different ways. */
  spotFaces?: [number, number][];
  /** Where a lying character's head points. */
  head?: [number, number];
  /** Pixel rows hidden inside the seat. */
  sink?: number;
  /** [x, y, z] in world units of the unturned footprint (16 per tile). */
  spots: [number, number, number][];
}

export type Facing = 'downLeft' | 'downRight' | 'upLeft' | 'upRight';

export interface SeatSpot {
  pose: 'sit' | 'lie';
  /** Continuous tile coordinates of the spot, and its height in pixels. */
  i: number;
  j: number;
  z: number;
  facing: Facing;
  sink: number;
  /** Lying: the head is drawn towards the right of the screen. */
  headRight: boolean;
  /** Lying: which way the head points, in tile axes. */
  head: [number, number];
}

const turnPoint = (x: number, y: number, q: number, W: number, D: number): [number, number] =>
  q === 1 ? [D - y, x] : q === 2 ? [W - x, D - y] : q === 3 ? [y, W - x] : [x, y];
const turnDir = (dx: number, dy: number, q: number): [number, number] =>
  q === 1 ? [-dy, dx] : q === 2 ? [-dx, -dy] : q === 3 ? [dy, -dx] : [dx, dy];

export function facingOf(dx: number, dy: number): Facing {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'downRight' : 'upLeft') : dy > 0 ? 'downLeft' : 'upRight';
}

/**
 * The spot on furniture `def` (turned `rot`, top-left tile `at`, unturned footprint `fp`)
 * closest to the tile the character stands on.
 */
export function seatSpot(def: SeatDef, at: [number, number], rot: number, fp: [number, number], from: [number, number]): SeatSpot {
  const q = ((rot % 4) + 4) % 4;
  const W = fp[0] * 16, D = fp[1] * 16;
  const spots = def.spots.map((s, k) => {
    const [x, y] = turnPoint(s[0], s[1], q, W, D);
    return { k, i: at[0] + x / 16, j: at[1] + y / 16, z: s[2] };
  });
  const best = spots.sort((a, b) => Math.hypot(a.i - from[0] - 0.5, a.j - from[1] - 0.5) - Math.hypot(b.i - from[0] - 0.5, b.j - from[1] - 0.5))[0];
  const face = turnDir(...(def.spotFaces?.[best.k] ?? def.face ?? [0, 1]), q);
  const head = turnDir(...(def.head ?? [0, -1]), q);
  return {
    pose: def.pose,
    i: best.i, j: best.j, z: best.z,
    facing: def.pose === 'lie' ? 'downLeft' : facingOf(face[0], face[1]),
    sink: def.sink ?? 3,
    // screen x of a tile step is (di - dj)
    headRight: head[0] - head[1] > 0,
    head,
  };
}
