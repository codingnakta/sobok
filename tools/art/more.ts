// Another big batch: rugs in many sizes, piano chairs, cabin furniture and props, wall things,
// and outdoor pieces (animals, a gazebo, an ice rink...).
import { hash2 } from '../pixel/image.ts';
import { box, capsule, cone, cylinder, intersect, part, sphere, subtract, type MatFn, type Part } from '../pixel/iso.ts';
import type { MaterialKey } from '../pixel/palette.ts';
import type { ObjectRecipe } from './objects.ts';

const flat = (key: string, w: number, d: number, mat: MatFn, inset = 1): ObjectRecipe => ({
  key, footprint: [w, d],
  parts: [part(box(inset, inset, 0, w * 16 - inset, d * 16 - inset, 0.7), mat, { castShadow: false })],
});
const legs = (pts: [number, number][], h: number, mat: MaterialKey = 'wood', r = 0.7): Part[] =>
  pts.map(([x, y]) => part(box(x - r, y - r, 0, x + r, y + r, h), mat));

// ================================================================= rugs (flat, walkable)

/** Big blue rug with a gold star (3x3). */
export function starRug(): ObjectRecipe {
  return flat('star_rug', 3, 3, (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 1, 47 - x, y - 1, 47 - y);
    if (edge < 2) return 'cream';
    if (edge < 3.2) return 'red';
    const dx = x - 24, dy = y - 24;
    const a = Math.atan2(dy, dx) + Math.PI / 2;
    const R = 13 * (0.42 + 0.58 * Math.abs(Math.cos(2.5 * a)) ** 3);
    if (Math.hypot(dx, dy) < R) return { m: 'gold', shift: Math.hypot(dx, dy) < R - 2 ? 0 : -1 };
    if (hash2(Math.floor(x / 3), Math.floor(y / 3), 5) < 0.07) return 'snow';
    return { m: 'ice', shift: -2 };
  });
}

/** Red tartan rug (3x3). */
export function plaidRug(): ObjectRecipe {
  return flat('plaid_rug', 3, 3, (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 1, 47 - x, y - 1, 47 - y);
    if (edge < 1.4) return { m: 'red', shift: -1 };
    const sx = Math.floor(x / 4) % 3 === 0, sy = Math.floor(y / 4) % 3 === 0;
    if (Math.abs((x % 12) - 6) < 0.4 || Math.abs((y % 12) - 6) < 0.4) return 'cream';
    if (sx && sy) return { m: 'green', shift: -1 };
    if (sx || sy) return 'green';
    return 'red';
  });
}

/** Big round braided rug (3x3). */
export function bigRoundRug(): ObjectRecipe {
  const ring: MaterialKey[] = ['cream', 'green', 'cream', 'red', 'cream', 'gold', 'green', 'cream', 'red'];
  const mat: MatFn = (p) => {
    const r = Math.hypot(p[0] - 24, p[1] - 24);
    return { m: ring[Math.floor(r / 2.2) % ring.length], shift: r % 2.2 < 0.4 ? -1 : 0 };
  };
  return { key: 'big_round_rug', footprint: [3, 3], parts: [part(cylinder(24, 24, 22.5, 0, 0.7), mat, { castShadow: false })] };
}

/** Long hallway runner (1x3). */
export function runnerRug(): ObjectRecipe {
  return flat('runner_rug', 1, 3, (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 2, 14 - x, y - 1, 47 - y);
    if (edge < 1.3) return 'red';
    const cy = ((y - 8) % 10 + 10) % 10;
    const dia = Math.abs(x - 8) + Math.abs(cy - 5);
    if (dia < 3.2) return dia < 1.6 ? 'gold' : 'green';
    return 'cream';
  }, 0);
}

/** Nordic rug with zigzag bands (2x3). */
export function nordicRug(): ObjectRecipe {
  return flat('nordic_rug', 2, 3, (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 1, 31 - x, y - 1, 47 - y);
    if (edge < 1.6) return 'green';
    const band = Math.floor(y / 8);
    const zig = Math.abs(((x + (band % 2) * 3) % 6) - 3);
    if (Math.abs((y % 8) - 4 - (zig - 1.5)) < 0.9) return band % 2 ? 'red' : 'green';
    return 'cream';
  });
}

/** Large rug with a gold medallion (4x4). */
export function medallionRug(): ObjectRecipe {
  return flat('medallion_rug', 4, 4, (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 1, 63 - x, y - 1, 63 - y);
    if (edge < 2.4) return { m: 'red', shift: -1 };
    if (edge < 3.4) return 'gold';
    if (edge < 6 && (Math.floor((x + y) / 3) % 2 === 0)) return 'cream';
    if (edge < 6.6) return 'gold';
    const dx = Math.abs(x - 32), dy = Math.abs(y - 32);
    const d = dx + dy;
    if (d < 12) return d < 4 ? 'cream' : d < 8 ? 'gold' : { m: 'red', shift: 1 };
    if (Math.abs(d - 16) < 0.8) return 'gold';
    // little corner flowers
    if (Math.hypot(dx - 22, dy - 22) < 3) return 'green';
    return 'red';
  });
}

/** Small mat with a snowflake (1x1). */
export function snowflakeMat(): ObjectRecipe {
  return flat('snowflake_mat', 1, 1, (p) => {
    const dx = p[0] - 8, dy = p[1] - 8;
    const edge = Math.min(p[0] - 2, 14 - p[0], p[1] - 2, 14 - p[1]);
    if (edge < 1) return 'cream';
    const a = Math.atan2(dy, dx), r = Math.hypot(dx, dy);
    const arm = Math.abs(Math.sin(3 * a)) * r;
    if (r < 4.5 && arm < 0.7) return 'snow';
    return 'ice';
  }, 1.5);
}

// ================================================================= piano chairs

/** One-seat piano stool with a red cushion. */
export function pianoStool(): ObjectRecipe {
  return {
    key: 'piano_stool', footprint: [1, 1],
    parts: [
      ...legs([[4.5, 4.5], [11.5, 4.5], [4.5, 11.5], [11.5, 11.5]], 6.5),
      part(box(3.5, 3.5, 6.5, 12.5, 12.5, 8), 'wood'),
      part(box(4, 4, 8, 12, 12, 9.6), (p) => ({ m: 'red', shift: (Math.floor(p[0] / 2) + Math.floor(p[1] / 2)) % 2 ? -1 : 0 })),
    ],
  };
}

/** Two-seat piano bench (2x1). */
export function pianoBench(): ObjectRecipe {
  return {
    key: 'piano_bench', footprint: [2, 1],
    parts: [
      ...legs([[4, 5], [28, 5], [4, 11], [28, 11]], 6.5),
      part(box(3, 4, 6.5, 29, 12, 8), 'wood'),
      part(box(3.5, 4.5, 8, 15.7, 11.5, 9.6), 'red'),
      part(box(16.3, 4.5, 8, 28.5, 11.5, 9.6), 'red'),
    ],
  };
}

// ================================================================= cabin furniture and props

/** Low living-room table with a mug and a book (2x1). */
export function coffeeTable(): ObjectRecipe {
  return {
    key: 'coffee_table', footprint: [2, 1],
    parts: [
      ...legs([[5, 5], [27, 5], [5, 11], [27, 11]], 5),
      part(box(3, 3.5, 5, 29, 12.5, 6.4), (p) => ({ m: 'woodLight', shift: p[0] % 5 < 0.5 ? -1 : 0 })),
      part(box(4, 4.5, 1.5, 28, 11.5, 2.2), 'wood'),
      part(cylinder(10, 8, 1.4, 6.4, 9), 'red'),
      part(cylinder(10, 8, 1, 8.6, 9.05), 'earth'),
      part(box(17, 5.5, 6.4, 24, 10.5, 7.4), 'green'),
      part(box(17.3, 5.8, 7.4, 23.7, 10.2, 8), 'cream'),
    ],
  };
}

/** Round floor cushion. */
export function floorCushion(): ObjectRecipe {
  return {
    key: 'floor_cushion', footprint: [1, 1],
    parts: [
      part(intersect(sphere(8, 8, -3.5, 7.2), box(0, 0, 0, 16, 16, 4)), (p) => ({ m: 'fabric', shift: Math.floor(Math.atan2(p[1] - 8, p[0] - 8) * 2.5) % 2 ? -1 : 0 }), { dither: true }),
      part(sphere(8, 8, 3.7, 0.8), 'gold'),
    ],
  };
}

/** Squishy bean bag. */
export function beanBag(): ObjectRecipe {
  return {
    key: 'bean_bag', footprint: [1, 1],
    parts: [
      part(intersect(sphere(8, 8.5, 3.5, 6), box(0, 0, 0, 16, 16, 16)), 'green', { dither: true }),
      part(sphere(8, 6.2, 9, 3.6), 'green', { dither: true }),
    ],
  };
}

/** Chest of drawers with a little plant on top. Faces +Y. */
export function dresser(): ObjectRecipe {
  const front: MatFn = (p, n) => {
    if (n[1] > 0.7) {
      const dz = p[2] % 5;
      if (dz < 0.5) return { m: 'wood', shift: -1 };
      if (Math.abs(p[0] - 8) < 1 && Math.abs(dz - 2.7) < 0.6) return 'gold';
      return 'woodLight';
    }
    return 'wood';
  };
  return {
    key: 'dresser', footprint: [1, 1],
    parts: [
      part(box(2, 4, 0, 14, 12, 15), front),
      part(box(1.6, 3.6, 15, 14.4, 12.4, 16), 'wood'),
      part(cylinder(11, 8, 1.4, 16, 18), 'red'),
      part(sphere(11, 8, 19.4, 1.8), 'pine'),
      part(box(3, 6, 16, 7, 9, 21), 'gold'),
      part(box(3.4, 8.9, 16.4, 6.6, 9.2, 20.6), 'ice'),
    ],
  };
}

/** Fish tank on a little stand. Faces +Y. */
export function fishTank(): ObjectRecipe {
  const water: MatFn = (p, n) => {
    if (n[2] > 0.5) return { m: 'ice', shift: 1 };
    if (Math.hypot(p[0] - 6, p[2] - 11) < 1.1 || Math.hypot(p[0] - 10.5, p[2] - 13) < 0.9) return 'carrot';
    if (p[2] < 9.2) return 'stone';
    if (hash2(Math.floor(p[0] * 2), Math.floor(p[2] * 2), 4) < 0.05) return 'snow';
    return 'ice';
  };
  return {
    key: 'fish_tank', footprint: [1, 1],
    parts: [
      part(box(2, 4.5, 0, 14, 11.5, 7.5), 'wood'),
      part(box(2.5, 5, 7.5, 13.5, 11, 15.5), water),
      part(box(2.2, 4.7, 15.5, 13.8, 11.3, 16), 'coal'),
      part(capsule([4, 8, 9], [4, 8, 13], 0.5), 'green'),
    ],
  };
}

/** Gramophone on a side table. */
export function gramophone(): ObjectRecipe {
  return {
    key: 'gramophone', footprint: [1, 1],
    parts: [
      ...legs([[5, 5], [11, 5], [5, 11], [11, 11]], 7),
      part(box(4, 4, 7, 12, 12, 8), 'wood'),
      part(box(5, 5, 8, 11, 11, 10.5), 'woodLight'),
      part(cylinder(8, 8, 2.6, 10.5, 10.9), 'coal'),
      part(capsule([10, 6, 10.8], [10, 9, 14], 0.5), 'gold'),
      part(subtract(cone(8.5, 10.5, 13, 4.2, 6), cone(8.5, 10.5, 13.4, 3.6, 6)), 'gold'),
    ],
  };
}

/** Globe on a stand. */
export function globe(): ObjectRecipe {
  const earth: MatFn = (p) => {
    const a = Math.atan2(p[1] - 8, p[0] - 8), z = p[2];
    return hash2(Math.floor(a * 2.4), Math.floor(z / 1.6), 9) < 0.45 ? 'green' : 'ice';
  };
  return {
    key: 'globe', footprint: [1, 1],
    parts: [
      part(cylinder(8, 8, 3.4, 0, 1.2), 'wood'),
      part(cylinder(8, 8, 0.6, 1.2, 8), 'wood'),
      part(sphere(8, 8, 12, 4), earth, { dither: true }),
      part(subtract(intersect(sphere(8, 8, 12, 5), box(7.6, 0, 0, 8.4, 16, 20)), sphere(8, 8, 12, 4.4)), 'gold'),
    ],
  };
}

/** Acoustic guitar on a stand. Faces +Y. */
export function guitar(): ObjectRecipe {
  const body: MatFn = (p, n) => (n[1] > 0.6 && Math.hypot(p[0] - 8, p[2] - 9.6) < 1.1 ? 'coal' : 'woodLight');
  return {
    key: 'guitar', footprint: [1, 1],
    parts: [
      part(box(5, 5, 0, 11, 8, 1), 'metal'),
      part(capsule([8, 7, 1], [8, 6, 10], 0.4), 'metal'),
      part(intersect(sphere(8, 8, 6.2, 3.8), box(0, 6.8, 0, 16, 9.2, 20)), body),
      part(intersect(sphere(8, 8, 11, 2.8), box(0, 6.8, 0, 16, 9.2, 20)), body),
      part(box(7.4, 7.4, 12, 8.6, 8.6, 21), 'wood'),
      part(box(7, 7.2, 21, 9, 8.8, 23.5), 'wood'),
    ],
  };
}

/** Clawfoot bathtub full of bubbles (2x1). */
export function bathtub(): ObjectRecipe {
  const parts: Part[] = [
    part(subtract(box(2, 3, 2, 30, 13, 10), box(3.5, 4.5, 4, 28.5, 11.5, 11)), 'snow'),
    part(box(3.5, 4.5, 4, 28.5, 11.5, 8), 'ice'),
    ...[[4, 4.5], [28, 4.5], [4, 11.5], [28, 11.5]].map(([x, y]) => part(sphere(x, y, 1.2, 1.4), 'gold')),
    part(capsule([3, 8, 10], [3, 8, 13], 0.6), 'metal'),
    part(capsule([3, 8, 13], [5.5, 8, 13], 0.6), 'metal'),
    part(box(9, 3.6, 10, 23, 4, 10.4), 'red'),
  ];
  for (let k = 0; k < 9; k++) parts.push(part(sphere(7 + hash2(k, 1, 3) * 20, 6 + hash2(k, 2, 3) * 4, 8.2, 1.4 + hash2(k, 3, 3)), 'snow'));
  return { key: 'bathtub', footprint: [2, 1], parts };
}

/** Old-fashioned fridge with magnets. Faces +Y. */
export function fridge(): ObjectRecipe {
  const door: MatFn = (p, n) => {
    if (n[1] > 0.7) {
      if (Math.abs(p[2] - 18) < 0.35) return { m: 'snow', shift: -1 };
      if (p[0] > 11.5 && p[0] < 12.6 && ((p[2] > 20 && p[2] < 25) || (p[2] > 11 && p[2] < 16))) return 'metal';
      if (Math.hypot(p[0] - 5, p[2] - 22) < 0.9) return 'red';
      if (Math.hypot(p[0] - 7.5, p[2] - 23.5) < 0.9) return 'green';
      if (p[0] > 4 && p[0] < 8.5 && p[2] > 12 && p[2] < 16.5) return p[2] > 15.6 ? 'red' : 'cream';
    }
    return 'snow';
  };
  return { key: 'fridge', footprint: [1, 1], parts: [part(box(2, 4, 0.5, 14, 12, 28), door), part(box(2.5, 4.5, 0, 13.5, 11.5, 0.5), 'coal')] };
}

/** Nutcracker soldier. Faces +Y. */
export function nutcracker(): ObjectRecipe {
  return {
    key: 'nutcracker', footprint: [1, 1],
    parts: [
      part(cylinder(8, 8, 4, 0, 1.4), 'wood'),
      part(box(6, 6.6, 1.4, 7.6, 9.4, 7), 'coal'),
      part(box(8.4, 6.6, 1.4, 10, 9.4, 7), 'coal'),
      part(box(5.4, 6, 7, 10.6, 10, 13.5), (p) => (Math.abs(p[2] - 8.2) < 0.6 ? 'gold' : Math.abs(p[0] - 8) < 0.4 && p[1] > 9.5 ? 'gold' : 'red')),
      part(capsule([4.6, 8, 12.6], [4.4, 8.5, 8.6], 0.9), 'red'),
      part(capsule([11.4, 8, 12.6], [11.6, 8.5, 8.6], 0.9), 'red'),
      part(cylinder(8, 8, 2.4, 13.5, 17.4), (p, n) => (n[1] > 0.4 && Math.abs(p[2] - 14.6) < 0.5 ? 'snow' : n[1] > 0.4 && Math.abs(p[0] - 8) > 0.9 && Math.abs(p[2] - 16) < 0.5 ? 'coal' : 'cream')),
      part(cylinder(8, 8, 2.6, 17.4, 22), (p) => (p[2] < 18.2 ? 'gold' : 'coal')),
      part(sphere(8, 8, 22.3, 0.9), 'gold'),
    ],
  };
}

/** A tower of books with a candle on top. */
export function stackedBooks(): ObjectRecipe {
  const cols: MaterialKey[] = ['red', 'green', 'woodLight', 'ice', 'red', 'cream'];
  const parts: Part[] = cols.map((m, k) => {
    const ox = (hash2(k, 1, 7) - 0.5) * 2.4, oy = (hash2(k, 2, 7) - 0.5) * 2.4;
    return part(box(4 + ox, 5 + oy, k * 2.2, 12 + ox, 11 + oy, k * 2.2 + 2.1), (p, n) => (n[2] > 0.5 || n[2] < -0.5 ? m : n[1] > 0.5 && p[2] % 2.2 > 0.5 ? 'cream' : m));
  });
  parts.push(part(cylinder(8, 8, 1, 13.2, 16), 'cream'), part(cone(8, 8, 16, 0.7, 2.2), 'fire'));
  return { key: 'stacked_books', footprint: [1, 1], parts, glow: { radius: 5 } };
}

// ================================================================= on the wall (back wall, y = 0)

/** Little shelf with jars and a book. */
export function wallShelf(): ObjectRecipe {
  return {
    key: 'wall_shelf', footprint: [1, 1],
    parts: [
      part(box(1, 0, 21.8, 15, 4.4, 23), 'woodLight', { castShadow: false }),
      part(box(3, 0, 19, 4, 3.4, 21.8), 'wood', { castShadow: false }),
      part(box(12, 0, 19, 13, 3.4, 21.8), 'wood', { castShadow: false }),
      part(cylinder(4, 2.2, 1.3, 23, 26.4), 'red', { castShadow: false }),
      part(cylinder(4, 2.2, 1.5, 26.4, 27), 'cream', { castShadow: false }),
      part(cylinder(7.5, 2.2, 1.1, 23, 25.4), 'green', { castShadow: false }),
      part(box(10, 0.8, 23, 11.4, 3.6, 28), 'ice', { castShadow: false }),
      part(box(11.6, 0.8, 23, 13, 3.6, 27.4), 'red', { castShadow: false }),
    ],
  };
}

/** Mistletoe hanging from a ribbon. */
export function mistletoe(): ObjectRecipe {
  const parts: Part[] = [
    part(capsule([8, 1.4, 41], [8, 1.4, 34], 0.25), 'red', { castShadow: false }),
    part(box(6.4, 1, 35, 9.6, 1.8, 36.4), 'red', { castShadow: false }),
  ];
  for (const [x, z] of [[6, 32], [10, 32], [8, 30.5], [7, 33.6], [9.2, 33.6]]) parts.push(part(sphere(x, 2, z, 1.6), 'pine', { castShadow: false }));
  for (const [x, z] of [[7.4, 31.2], [8.8, 31], [8.1, 32.4]]) parts.push(part(sphere(x, 3.4, z, 0.55), 'snow', { castShadow: false }));
  return { key: 'mistletoe', footprint: [1, 1], parts };
}

/** Framed family photo: two little figures in the snow. */
export function familyPhoto(): ObjectRecipe {
  const pic: MatFn = (p, n) => {
    if (n[1] < 0.7) return 'gold';
    const [x, , z] = p;
    if (x < 3.8 || x > 12.2 || z < 18.8 || z > 28.2) return 'gold';
    if (Math.hypot(x - 6.5, z - 22.6) < 1.5 || (Math.abs(x - 6.5) < 1.2 && z < 22 && z > 20)) return 'red';
    if (Math.hypot(x - 9.6, z - 22.2) < 1.3 || (Math.abs(x - 9.6) < 1 && z < 21.6 && z > 20)) return 'green';
    if (z < 21) return 'snow';
    return hash2(Math.floor(x * 2), Math.floor(z * 2), 3) < 0.06 ? 'snow' : 'ice';
  };
  return { key: 'family_photo', footprint: [1, 1], parts: [part(box(3, 0, 18, 13, 1.2, 29), pic, { castShadow: false })] };
}

/** Brass wall lamp with a warm shade. */
export function wallLamp(): ObjectRecipe {
  return {
    key: 'wall_lamp', footprint: [1, 1],
    parts: [
      part(box(6.6, 0, 22, 9.4, 0.8, 26), 'gold', { castShadow: false }),
      part(capsule([8, 0.8, 24], [8, 4, 26], 0.4), 'gold', { castShadow: false }),
      part(subtract(cone(8, 4, 25, 3.4, 5.4), cone(8, 4, 24.4, 2.8, 5.4)), 'shade', { castShadow: false }),
      part(sphere(8, 4, 26.6, 1), 'bulb', { castShadow: false }),
    ],
    glow: { radius: 9 },
  };
}

// ================================================================= outside

/** Snow fort with a little flag (2x1). */
export function snowFort(): ObjectRecipe {
  const parts: Part[] = [part(box(1, 4, 0, 31, 11, 8), (p) => ({ m: 'snow', shift: (Math.floor(p[0] / 4) + Math.floor(p[2] / 3)) % 2 ? -1 : 0 }))];
  for (let x = 1; x < 31; x += 6) parts.push(part(box(x, 4, 8, x + 3.6, 11, 10.6), 'snow'));
  for (const [x, y] of [[6, 13.4], [9, 13.6], [7.5, 13.5]]) parts.push(part(sphere(x, y, x === 7.5 ? 3.4 : 1.4, 1.4), 'snow'));
  parts.push(part(capsule([27, 7, 10], [27, 7, 19], 0.35), 'wood'), part(box(27.3, 6.9, 15.5, 31, 7.1, 18.6), 'red'));
  return { key: 'snow_fort', footprint: [2, 1], parts };
}

/** Wooden sled with a red rope. */
export function woodenSled(): ObjectRecipe {
  const parts: Part[] = [
    part(capsule([4, 2, 1], [4, 13, 1], 0.6), 'metal'),
    part(capsule([12, 2, 1], [12, 13, 1], 0.6), 'metal'),
    part(capsule([4, 13, 1], [4, 14.5, 3], 0.6), 'metal'),
    part(capsule([12, 13, 1], [12, 14.5, 3], 0.6), 'metal'),
    part(capsule([4, 14.5, 3], [12, 14.5, 3], 0.5), 'red'),
  ];
  for (let y = 3; y < 13; y += 2.5) parts.push(part(box(3, y, 2.6, 13, y + 1.9, 3.6), 'woodLight', { snowCap: true }));
  for (const x of [5, 11]) parts.push(part(box(x - 0.5, 3, 1, x + 0.5, 12, 2.6), 'wood'));
  return { key: 'wooden_sled', footprint: [1, 1], parts };
}

/** Skis and poles leaning on a rack. */
export function skiRack(): ObjectRecipe {
  return {
    key: 'ski_rack', footprint: [1, 1],
    parts: [
      part(box(2, 4, 0, 3.4, 5.4, 14), 'wood'),
      part(box(12.6, 4, 0, 14, 5.4, 14), 'wood'),
      part(box(2, 4, 12.6, 14, 5.4, 14), 'wood', { snowCap: true }),
      part(box(4.5, 6, 0, 6, 7, 17), 'red'),
      part(box(7, 6, 0, 8.5, 7, 17), 'red'),
      part(box(9.5, 6.2, 0, 11, 7.2, 16), 'ice'),
      part(capsule([12, 8, 0], [11.5, 6, 15], 0.3), 'metal'),
      part(cylinder(12, 8, 1, 2, 2.3), 'coal'),
    ],
  };
}

/** Signpost with two arrows. */
export function signpost(): ObjectRecipe {
  const board: MatFn = (p, n) => (n[1] > 0.6 && Math.abs(p[2] % 3.4 - 1.7) < 0.3 ? 'wood' : 'woodLight');
  return {
    key: 'signpost', footprint: [1, 1],
    parts: [
      part(box(7.2, 7.2, 0, 8.8, 8.8, 20), 'wood', { snowCap: true }),
      part(box(4, 8.8, 14, 14, 10, 17), board, { snowCap: true }),
      part(box(2, 8.8, 9.5, 11, 10, 12.5), board, { snowCap: true }),
      part(cone(8, 8, 20, 1.6, 2), 'snow'),
      part(cylinder(8, 8, 3, 0, 1.4), 'snow'),
    ],
  };
}

/** A neat pyramid of snowballs. */
export function snowballPile(): ObjectRecipe {
  const parts: Part[] = [];
  for (const [x, y] of [[5, 5], [11, 5], [5, 11], [11, 11]]) parts.push(part(sphere(x, y, 2.8, 2.9), 'snow', { dither: true }));
  parts.push(part(sphere(8, 8, 7, 2.9), 'snow', { dither: true }), part(sphere(12.5, 13, 1.8, 1.8), 'snow'));
  return { key: 'snowball_pile', footprint: [1, 1], parts };
}

/** Frozen skating rink with skate marks (3x3, walkable). */
export function iceRink(): ObjectRecipe {
  const mat: MatFn = (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 1, 47 - x, y - 1, 47 - y);
    if (edge < 2.2) return { m: 'snow', shift: edge < 1 ? -1 : 0 };
    const r = Math.hypot(x - 24, y - 24);
    if (Math.abs(r - 12) < 0.35 || Math.abs(r - 6.5) < 0.3) return 'snow';
    if (Math.abs(Math.sin((x + y) / 5) * 3 - (x - y) / 6) < 0.25) return 'snow';
    return { m: 'ice', shift: hash2(Math.floor(x / 5), Math.floor(y / 5), 2) < 0.3 ? -1 : -2 };
  };
  return flat('ice_rink', 3, 3, mat, 0.5);
}

/** Stacked firewood under snow (2x1). */
export function woodpile(): ObjectRecipe {
  const parts: Part[] = [];
  const log: MatFn = (p, n) => (Math.abs(n[0]) > 0.7 ? { m: 'woodLight', shift: Math.hypot(p[1] % 3.4 - 1.7, p[2] % 3.4 - 1.7) < 0.7 ? -1 : 1 } : 'wood');
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 3 - row; k++) {
      const y = 5 + k * 3.4 + row * 1.7, z = 1.7 + row * 3;
      parts.push(part(intersect(capsule([2, y, z], [30, y, z], 1.7), box(3, 0, 0, 29, 16, 20)), log));
    }
  }
  parts.push(part(intersect(sphere(16, 8.4, -6, 14.8), box(3, 2, 8.6, 29, 14, 11)), 'snow'));
  return { key: 'woodpile', footprint: [2, 1], parts };
}

/** Round gazebo with lights under a snowy roof (2x2). */
export function gazebo(): ObjectRecipe {
  const parts: Part[] = [
    part(cylinder(16, 16, 13.5, 0, 1.6), (p) => ({ m: 'woodLight', shift: Math.floor(p[0] / 2.5) % 2 ? -1 : 0 })),
    part(cone(16, 16, 17, 15.5, 9), 'roof', { snowCap: true }),
    part(cylinder(16, 16, 15, 16, 17.2), 'wood'),
    part(sphere(16, 16, 26.5, 1.2), 'gold'),
  ];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    const x = 16 + Math.cos(a) * 12, y = 16 + Math.sin(a) * 12;
    parts.push(part(cylinder(x, y, 0.9, 1.6, 16), 'snow'));
    parts.push(part(sphere(16 + Math.cos(a + 0.52) * 13.8, 16 + Math.sin(a + 0.52) * 13.8, 15.4, 0.7), k % 2 ? 'bulbRed' : 'bulb'));
  }
  return { key: 'gazebo', footprint: [2, 2], parts, glow: { radius: 6 }, groundLights: [{ x: 16, y: 16, r: 14, strength: 0.6 }] };
}

/** Arch of lights. */
export function lightArch(): ObjectRecipe {
  const parts: Part[] = [part(box(1, 7, 0, 3, 9, 16), 'snow'), part(box(13, 7, 0, 15, 9, 16), 'snow')];
  const bulbs: MaterialKey[] = ['bulbRed', 'bulb', 'bulbGreen', 'bulbBlue'];
  let prev: [number, number] | null = null;
  for (let k = 0; k <= 8; k++) {
    const a = Math.PI * (k / 8);
    const pt: [number, number] = [8 - Math.cos(a) * 7, 16 + Math.sin(a) * 6];
    if (prev) parts.push(part(capsule([prev[0], 8, prev[1]], [pt[0], 8, pt[1]], 0.9), 'pine'));
    if (k % 2 === 1) parts.push(part(sphere(pt[0], 9.2, pt[1], 0.8), bulbs[(k >> 1) % 4]));
    prev = pt;
  }
  parts.push(part(box(6.6, 9, 20.6, 9.4, 9.6, 23), 'red'));
  return { key: 'light_arch', footprint: [1, 1], parts, glow: { radius: 5 } };
}

/** Snow bunny. Faces +Y. */
export function snowBunny(): ObjectRecipe {
  return {
    key: 'snow_bunny', footprint: [1, 1],
    parts: [
      part(sphere(8, 7, 3, 3.2), 'snow', { dither: true }),
      part(sphere(8, 9.4, 6.4, 2.2), 'snow', { dither: true }),
      part(capsule([7.1, 9, 8], [6.4, 8.4, 11.6], 0.7), 'snow'),
      part(capsule([8.9, 9, 8], [9.6, 8.4, 11.6], 0.7), 'snow'),
      part(sphere(7.2, 11.3, 6.9, 0.4), 'coal'),
      part(sphere(8.8, 11.3, 6.9, 0.4), 'coal'),
      part(sphere(8, 11.6, 6, 0.4), 'red'),
      part(sphere(8, 3.6, 2.4, 1.2), 'snow'),
    ],
  };
}

/** Red fox curled with its tail. Faces +Y. */
export function fox(): ObjectRecipe {
  return {
    key: 'fox', footprint: [1, 1],
    parts: [
      part(capsule([8, 5, 3], [8, 9, 3.4], 2.6), 'carrot', { dither: true }),
      part(sphere(8, 11, 6.6, 2.4), 'carrot'),
      part(capsule([8, 12.4, 6], [8, 14, 5.6], 1), 'snow'),
      part(sphere(8, 14.6, 5.7, 0.45), 'coal'),
      part(cone(6.6, 10.6, 8, 1, 2.6), 'carrot'),
      part(cone(9.4, 10.6, 8, 1, 2.6), 'carrot'),
      part(sphere(7, 12.8, 7.2, 0.35), 'coal'),
      part(sphere(9, 12.8, 7.2, 0.35), 'coal'),
      part(capsule([10, 4, 1.6], [12.5, 9, 1.6], 1.6), 'carrot'),
      part(sphere(12.8, 10, 1.6, 1.5), 'snow'),
      part(box(6, 8.5, 0, 7.2, 10, 1.2), 'coal'),
      part(box(8.8, 8.5, 0, 10, 10, 1.2), 'coal'),
    ],
  };
}

/** Owl on a snowy stump. */
export function owl(): ObjectRecipe {
  const body: MatFn = (p, n) => {
    if (n[1] > 0.5 && p[2] < 10.5 && Math.abs(p[0] - 8) < 1.8) return 'cream';
    return { m: 'earth', shift: hash2(Math.floor(p[0] * 1.5), Math.floor(p[2] * 1.5), 6) < 0.3 ? 1 : 0 };
  };
  return {
    key: 'owl', footprint: [1, 1],
    parts: [
      part(cylinder(8, 8, 4.6, 0, 6.5), (p, n) => (n[2] > 0.5 ? { m: 'woodLight', shift: Math.hypot(p[0] - 8, p[1] - 8) % 1.5 < 0.4 ? -1 : 0 } : 'wood'), { snowCap: true }),
      part(sphere(8, 8, 10, 3), body, { dither: true }),
      part(sphere(8, 8.4, 13.6, 2.4), 'earth'),
      part(sphere(7, 10.2, 13.9, 0.9), 'gold'),
      part(sphere(9, 10.2, 13.9, 0.9), 'gold'),
      part(sphere(7, 10.9, 13.9, 0.4), 'coal'),
      part(sphere(9, 10.9, 13.9, 0.4), 'coal'),
      part(cone(8, 10.6, 12.6, 0.4, 0.9), 'carrot'),
      part(cone(6.6, 8.4, 15.4, 0.8, 1.8), 'earth'),
      part(cone(9.4, 8.4, 15.4, 0.8, 1.8), 'earth'),
    ],
  };
}

/** Frozen fountain (2x2). */
export function frozenFountain(): ObjectRecipe {
  const stone: MatFn = (p) => ({ m: 'stone', shift: (Math.floor(Math.atan2(p[1] - 16, p[0] - 16) * 4) + Math.floor(p[2] / 2.5)) % 2 ? -1 : 0 });
  return {
    key: 'frozen_fountain', footprint: [2, 2],
    parts: [
      part(subtract(cylinder(16, 16, 13.5, 0, 5), cylinder(16, 16, 11.5, 1, 6)), stone, { snowCap: true }),
      part(cylinder(16, 16, 11.5, 0, 4), (p) => (hash2(Math.floor(p[0] / 2), Math.floor(p[1] / 2), 8) < 0.12 ? 'snow' : 'ice')),
      part(cylinder(16, 16, 2, 4, 13), stone),
      part(subtract(cylinder(16, 16, 5.5, 12, 14), cylinder(16, 16, 4.4, 13, 15)), stone, { snowCap: true }),
      part(cylinder(16, 16, 4.4, 12, 13.4), 'ice'),
      part(cone(16, 16, 13.4, 1.5, 5), 'ice'),
      ...[0, 1, 2, 3, 4, 5].map((k) => {
        const a = (k / 6) * Math.PI * 2;
        return part(cone(16 + Math.cos(a) * 4.8, 16 + Math.sin(a) * 4.8, 8.5, 0.6, 3.6), 'ice');
      }),
    ],
  };
}

/** Holly bush with red berries. */
export function hollyBush(): ObjectRecipe {
  const leaf: MatFn = (p) => {
    const h = hash2(Math.floor(p[0] * 1.4), Math.floor((p[1] + p[2]) * 1.4), 13);
    if (h < 0.08) return 'red';
    if (h > 0.93 && p[2] > 6) return 'snow';
    return { m: 'pine', shift: h > 0.6 ? 1 : 0 };
  };
  return {
    key: 'holly_bush', footprint: [1, 1],
    parts: [
      part(sphere(8, 8, 4.6, 4.6), leaf, { dither: true }),
      part(sphere(5.4, 9.4, 3.6, 3.2), leaf, { dither: true }),
      part(sphere(10.8, 9.6, 3.4, 3), leaf, { dither: true }),
      part(sphere(8, 7, 8, 3), leaf, { dither: true }),
    ],
  };
}

export const MORE_RUGS = (): ObjectRecipe[] => [starRug(), plaidRug(), bigRoundRug(), runnerRug(), nordicRug(), medallionRug(), snowflakeMat()];
export const MORE_INTERIOR = (): ObjectRecipe[] => [
  pianoStool(), pianoBench(), coffeeTable(), floorCushion(), beanBag(), dresser(), fishTank(), gramophone(), globe(), guitar(),
  bathtub(), fridge(), nutcracker(), stackedBooks(), wallShelf(), mistletoe(), familyPhoto(), wallLamp(),
];
export const MORE_OUTSIDE = (): ObjectRecipe[] => [
  snowFort(), woodenSled(), skiRack(), signpost(), snowballPile(), iceRink(), woodpile(), gazebo(), lightArch(), snowBunny(), fox(), owl(), frozenFountain(), hollyBush(),
];
