// More: paths for the island, and another batch of cabin furniture (a queen bed among them).
import { hash2 } from '../pixel/image.ts';
import { box, capsule, cone, cylinder, part, sphere, subtract, type MatFn, type Part } from '../pixel/iso.ts';
import type { MaterialKey } from '../pixel/palette.ts';
import type { ObjectRecipe } from './objects.ts';

// ================================================================= paths (flat, 1x1, walkable)

const flatTile = (key: string, mat: MatFn): ObjectRecipe => ({
  key, footprint: [1, 1], parts: [part(box(0, 0, 0, 16, 16, 0.6), mat, { castShadow: false })],
});

/** Cobblestones with snow in the cracks. */
export function stonePath(): ObjectRecipe {
  return flatTile('stone_path', (p) => {
    const [x, y] = p;
    // offset rows of stones
    const row = Math.floor(y / 4);
    const cx = x + (row % 2) * 2.5;
    const gap = y % 4 < 0.7 || cx % 5 < 0.7;
    if (gap) return hash2(Math.floor(x), Math.floor(y), 8) < 0.5 ? 'snow' : { m: 'stone', shift: -1 };
    const k = hash2(Math.floor(cx / 5), row, 3);
    return { m: 'stone', shift: k < 0.3 ? 0 : k < 0.8 ? 1 : 2 };
  });
}

/** Winter grass peeking through the snow. */
export function grassPath(): ObjectRecipe {
  return flatTile('grass_path', (p) => {
    const h = hash2(Math.floor(p[0] * 1.2), Math.floor(p[1] * 1.2), 11);
    if (h < 0.12) return 'snow';
    return { m: 'green', shift: h > 0.85 ? 1 : h > 0.5 ? 0 : -1 };
  });
}

/** Packed dirt with footprints. */
export function dirtPath(): ObjectRecipe {
  return flatTile('dirt_path', (p) => {
    const [x, y] = p;
    const step = Math.floor(y / 4);
    const fx = 8 + (step % 2 ? 2 : -2);
    if (Math.hypot((x - fx) * 1.3, (y % 4) - 2) < 1.1) return { m: 'earth', shift: -1 };
    const h = hash2(Math.floor(x), Math.floor(y), 17);
    if (h < 0.06) return 'snow';
    return { m: 'earth', shift: h > 0.7 ? 1 : 0 };
  });
}

// ================================================================= cabin furniture

/** Queen-size bed with a plaid blanket and two pillows. Headboard against -Y; 2x2. */
export function queenBed(): ObjectRecipe {
  const plaid: MatFn = (p) => {
    const a = Math.floor(p[0] / 3) % 2, b = Math.floor(p[1] / 3) % 2;
    return a && b ? { m: 'red', shift: -1 } : a || b ? 'red' : { m: 'red', shift: 1 };
  };
  return {
    key: 'queen_bed', footprint: [2, 2],
    parts: [
      part(box(2, 4, 0, 30, 30, 6), 'wood'),
      part(box(3, 5, 6, 29, 29, 9), 'snow'),
      part(box(2.6, 14, 8, 29.4, 29.6, 10.4), plaid),
      part(box(2.6, 27.5, 4, 29.4, 29.8, 10.4), plaid),
      part(capsule([7, 8.5, 10.4], [14, 8.5, 10.4], 2), 'snow'),
      part(capsule([18, 8.5, 10.4], [25, 8.5, 10.4], 2), 'snow'),
      part(box(1.5, 2, 0, 30.5, 4.5, 20), (p) => ({ m: 'wood', shift: Math.abs(p[0] - 16) < 6 && p[2] > 13 ? 1 : 0 })),
      part(sphere(1.8, 3.2, 20.6, 1.2), 'woodLight'),
      part(sphere(30.2, 3.2, 20.6, 1.2), 'woodLight'),
      part(box(1.5, 29, 0, 30.5, 31, 9), 'wood'),
    ],
  };
}

/** Tall wardrobe with a wreath on the door. Faces +Y. */
export function wardrobe(): ObjectRecipe {
  const doors: MatFn = (p, n) => {
    if (n[1] < 0.7) return { m: 'wood', shift: -1 };
    if (Math.abs(p[0] - 8) < 0.4) return { m: 'wood', shift: -1 };
    if (Math.abs(p[2] - 16) < 0.6 && Math.abs(Math.abs(p[0] - 8) - 1.4) < 0.5) return 'gold';
    return { m: 'woodLight', shift: p[2] % 6 < 0.5 ? -1 : 0 };
  };
  return {
    key: 'wardrobe', footprint: [1, 1],
    parts: [
      part(box(1.5, 3, 0, 14.5, 11, 30), doors),
      part(box(1, 2.5, 30, 15, 11.5, 31.5), 'wood'),
      part(sphere(5, 11.2, 22, 1.7), (pp) => (Math.hypot(pp[0] - 5, pp[2] - 22) < 0.8 ? 'red' : 'pine')),
    ],
  };
}

/** Round table with two chairs (2x1). */
export function diningSet(): ObjectRecipe {
  const parts: Part[] = [
    part(cylinder(16, 8, 6, 9, 10.4), 'woodLight'),
    part(cylinder(16, 8, 1, 0, 9), 'wood'),
    part(cylinder(16, 8, 3, 0, 0.8), 'wood'),
    part(cylinder(16, 8, 5.5, 10.4, 10.7), (p) => (Math.floor((p[0] + p[1]) / 2) % 2 ? 'red' : 'snow')),
    part(cylinder(14, 7, 1.4, 10.7, 11.4), 'snow'),
    part(cylinder(18, 9.5, 0.9, 10.7, 13), (p) => (p[2] > 12.2 ? 'cream' : 'red')),
  ];
  for (const x of [5, 27]) {
    parts.push(part(box(x - 3, 5, 5.5, x + 3, 11, 6.8), 'wood'));
    for (const [dx, dy] of [[-2.4, 5.6], [2.4, 5.6], [-2.4, 10.4], [2.4, 10.4]]) parts.push(part(box(x + dx - 0.5, dy - 0.5, 0, x + dx + 0.5, dy + 0.5, 5.5), 'wood'));
    const back = x < 16 ? x - 3 : x + 2;
    parts.push(part(box(back, 5, 6.8, back + 1, 11, 14), 'wood'));
  }
  return { key: 'dining_set', footprint: [2, 1], parts };
}

/** Kitchen counter with a stove and a steaming pot (2x1). Faces +Y. */
export function kitchenStove(): ObjectRecipe {
  const front: MatFn = (p, n) => {
    if (n[2] > 0.5) return p[0] > 16 ? 'coal' : 'cream';
    if (n[1] > 0.7) {
      if (p[0] > 17 && p[0] < 29 && p[2] > 2 && p[2] < 8) return p[2] > 7.3 || p[2] < 2.7 || p[0] < 17.7 || p[0] > 28.3 ? 'metal' : 'coal';
      if (p[0] < 15 && Math.abs(p[2] - 7.5) < 0.4) return 'gold';
      if (Math.abs(p[0] - 8) < 0.4) return { m: 'woodLight', shift: -1 };
    }
    return { m: p[0] > 16 ? 'metal' : 'woodLight', shift: 0 };
  };
  return {
    key: 'kitchen_stove', footprint: [2, 1],
    parts: [
      part(box(1, 3, 0, 31, 13, 11), front),
      part(cylinder(21, 7, 2.2, 11, 11.3), 'stone'),
      part(cylinder(27, 8, 2.2, 11, 11.3), 'stone'),
      part(cylinder(21, 7, 3, 11.3, 15.5), 'red'),
      part(cylinder(21, 7, 3.2, 15.5, 16), 'red'),
      part(sphere(21, 7, 16.6, 0.8), 'metal'),
      part(capsule([6, 6, 11.5], [9, 9, 11.5], 0.8), 'woodLight'),
      part(box(1, 2, 11, 31, 3, 26), (p) => (Math.floor(p[0] / 2.5) % 2 ? 'cream' : 'snow')),
    ],
    meta: { emitters: [{ type: 'smoke', at: [21, 7, 17] }] },
  };
}

/** Standing mirror in a wooden frame. Faces +Y. */
export function standingMirror(): ObjectRecipe {
  const glass: MatFn = (p, n) => (n[1] > 0.7 ? ((p[0] + p[2]) % 6 < 1.2 ? 'snow' : 'ice') : 'woodLight');
  return {
    key: 'standing_mirror', footprint: [1, 1],
    parts: [
      part(box(4, 7, 3, 12, 8.6, 24), glass),
      part(subtract(box(3, 6.6, 2, 13, 9, 25), box(4, 5, 3, 12, 10, 24)), 'woodLight'),
      part(capsule([4, 8, 0], [5, 8, 3], 0.6), 'wood'),
      part(capsule([12, 8, 0], [11, 8, 3], 0.6), 'wood'),
      part(capsule([8, 12, 0], [8, 8.8, 8], 0.6), 'wood'),
    ],
  };
}

/** Big leafy plant in a pot. */
export function monstera(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [part(cylinder(c, c, 3.6, 0, 6), (p) => (p[2] > 5 ? 'cream' : { m: 'cream', shift: -1 })), part(cylinder(c, c, 3.2, 6, 6.4), 'earth')];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const r = 3.5 + (k % 3);
    const leaf: MatFn = (p) => ({ m: 'green', shift: hash2(Math.floor(p[0] * 2), Math.floor(p[2] * 2), k) < 0.2 ? -1 : k % 2 });
    parts.push(part(capsule([c, c, 7], [c + Math.cos(a) * r, c + Math.sin(a) * r, 12 + (k % 3) * 3], 0.4), 'green'));
    parts.push(part(sphere(c + Math.cos(a) * r, c + Math.sin(a) * r, 12 + (k % 3) * 3, 2.2), leaf));
  }
  return { key: 'monstera', footprint: [1, 1], parts };
}

/** Old radio on a little table, softly glowing dial. */
export function radio(): ObjectRecipe {
  const face: MatFn = (p, n) => {
    if (n[1] > 0.7 && p[2] > 12 && p[2] < 14.5 && p[0] > 4.5 && p[0] < 11.5) return 'lampGlass';
    if (n[1] > 0.7 && p[2] < 11.6 && Math.floor(p[0]) % 2 === 0 && p[0] > 4 && p[0] < 12) return 'coal';
    return 'woodLight';
  };
  return {
    key: 'radio', footprint: [1, 1],
    parts: [
      part(box(2, 3, 7, 14, 13, 8), 'wood'),
      ...[[3, 4], [13, 4], [3, 12], [13, 12]].map(([x, y]) => part(box(x - 0.5, y - 0.5, 0, x + 0.5, y + 0.5, 7), 'wood')),
      part(box(3.5, 5, 8, 12.5, 10, 15.5), face),
      part(capsule([6, 7.5, 15.5], [5, 6, 19], 0.25), 'metal'),
    ],
    glow: { radius: 3, strength: 0.7 },
  };
}

/** Toy box overflowing with toys. */
export function toyBox(): ObjectRecipe {
  return {
    key: 'toy_box', footprint: [1, 1],
    parts: [
      part(box(2, 3, 0, 14, 13, 7), (p) => (Math.floor(p[0] / 3) % 2 ? 'red' : 'gold')),
      part(box(1.8, 1, 7, 14.2, 3.4, 15), 'red'),
      part(sphere(6, 9, 8.5, 2.2), 'ice'),
      part(box(9, 6, 7, 12, 9, 10), 'green'),
      part(capsule([11, 10, 8], [12, 11, 12], 0.7), (p) => (Math.floor(p[2] * 1.4) % 2 ? 'red' : 'snow')),
      part(sphere(5, 6, 9.5, 1.4), 'woodLight'),
    ],
  };
}

// wall things (hung on the y = 0 wall; turned 3 for the x = 0 wall)

/** Advent calendar with numbered little doors. */
export function adventCalendar(): ObjectRecipe {
  const doors: MatFn = (p, n) => {
    if (n[1] < 0.6) return 'red';
    const gx = Math.floor((p[0] - 3) / 2.5), gz = Math.floor((p[2] - 18) / 2.5);
    if ((p[0] - 3) % 2.5 < 0.5 || (p[2] - 18) % 2.5 < 0.5) return 'red';
    return (gx + gz) % 3 === 0 ? 'gold' : (gx + gz) % 3 === 1 ? 'snow' : 'green';
  };
  return {
    key: 'advent_calendar', footprint: [1, 1],
    parts: [part(box(3, 0, 18, 13, 1.4, 31), doors, { castShadow: false }), part(sphere(8, 1, 32, 0.6), 'metal', { castShadow: false })],
  };
}

/** String of star lights on the wall. */
export function starLights(): ObjectRecipe {
  const parts: Part[] = [];
  const zAt = (x: number) => 33 - 1.6 * Math.sin((Math.PI * x) / 16);
  for (let x = 0; x < 16; x += 2) parts.push(part(capsule([x, 0.8, zAt(x)], [x + 2, 0.8, zAt(x + 2)], 0.3), 'coal', { castShadow: false }));
  const bulbs: MaterialKey[] = ['starGold', 'bulb', 'starGold', 'bulb'];
  [2, 6, 10, 14].forEach((x, k) => parts.push(part(cone(x, 1.6, zAt(x) - 3.2, 1.3, 2.8, 0.5, 5), bulbs[k], { castShadow: false })));
  return { key: 'star_lights', footprint: [1, 1], parts, glow: { radius: 5 } };
}

export const PATHS = (): ObjectRecipe[] => [stonePath(), grassPath(), dirtPath()];
export const INTERIOR3 = (): ObjectRecipe[] => [queenBed(), wardrobe(), diningSet(), kitchenStove(), standingMirror(), monstera(), radio(), toyBox(), adventCalendar(), starLights()];
