// Cabin interior: the room (floor + two back walls) and the furniture that can be placed inside.
import { hash2 } from '../pixel/image.ts';
import {
  TILE, box, capsule, cone, cylinder, intersect, part, sphere, subtract,
  type MatFn, type Part,
} from '../pixel/iso.ts';
import type { MaterialKey } from '../pixel/palette.ts';
import type { ObjectRecipe } from './objects.ts';

const WALL_H = 44;
const T = 3; // wall thickness

const inRect = (a: number, b: number, a0: number, a1: number, b0: number, b1: number) => a > a0 && a < a1 && b > b0 && b < b1;

function windowPane(u: number, z: number, u0: number, u1: number, z0: number, z1: number): MaterialKey | { m: MaterialKey; shift: number } | null {
  if (!inRect(u, z, u0, u1, z0, z1)) return null;
  if (u < u0 + 1.2 || u > u1 - 1.2 || z < z0 + 1.2 || z > z1 - 1.2) return 'woodLight';
  if (Math.abs(u - (u0 + u1) / 2) < 0.6 || Math.abs(z - (z0 + z1) / 2) < 0.6) return 'woodLight';
  // a few snowflakes outside the glass
  if (hash2(Math.floor(u * 1.3), Math.floor(z * 1.3), 21) < 0.08) return 'snow';
  // the sky outside, drawn in its own layer and coloured by the time of day
  return { m: 'windowSky', shift: z > z1 - 6 ? -1 : z < z0 + 6 ? 1 : 0 };
}

/** Room with a plank floor and two plain papered back walls. Windows and the door hang on it as overlays. */
export function room(w: number, d: number): ObjectRecipe {
  const W = w * TILE, D = d * TILE;
  const floorMat: MatFn = (p, n) => {
    const [x, y] = p;
    if (n[2] > 0.5) {
      // planks run along Y; staggered seams
      const plank = Math.floor(x / 5);
      const seam = x % 5 < 0.6 || (y + hash2(plank, 1, 3) * 24) % 24 < 0.7;
      return { m: 'floor', shift: seam ? -1 : 0 };
    }
    return { m: 'floor', shift: -1 };
  };
  const wallMat = (along: number, z: number): MaterialKey | { m: MaterialKey; shift: number } => {
    if (z < 12) return { m: 'wood', shift: along % 8 < 0.8 ? -1 : 0 }; // wainscot panels
    if (z < 13.5) return 'woodLight';
    if (z > WALL_H - 2) return 'woodLight';
    return Math.floor(along / 4) % 2 === 0 ? 'wallpaper' : { m: 'wallpaper', shift: 1 };
  };
  // back-right wall (y < 0): faces the room with its +Y side
  const wallY: MatFn = (p, n) => {
    if (n[2] > 0.5) return 'woodLight';
    if (n[1] > 0.5) return wallMat(p[0], p[2]);
    return { m: 'wood', shift: -1 };
  };
  // back-left wall (x < 0): faces the room with its +X side
  const wallX: MatFn = (p, n) => {
    if (n[2] > 0.5) return 'woodLight';
    if (n[0] > 0.5) return wallMat(p[1], p[2]);
    return { m: 'wood', shift: -1 };
  };
  return {
    key: `room_${w}x${d}`,
    footprint: [w, d],
    parts: [
      part(box(0, 0, -6, W, D, 0), floorMat),
      part(box(-T, -T, -6, W, 0, WALL_H), wallY, { castShadow: false }),
      part(box(-T, 0, -6, 0, D, WALL_H), wallX, { castShadow: false }),
    ],
  };
}

/** A window for one wall tile: on the back wall (along x) or the left wall (along y). */
export function cabinWindow(side: 'back' | 'left'): ObjectRecipe {
  const u0 = 1.5, u1 = 14.5, z0 = 17, z1 = 33;
  const pane: MatFn = (p) => windowPane(side === 'back' ? p[0] : p[1], p[2], u0, u1, z0, z1) ?? 'woodLight';
  const parts: Part[] = side === 'back'
    ? [part(box(u0, 0, z0, u1, 0.5, z1), pane, { castShadow: false }), part(box(u0 - 0.5, 0, z0 - 1.2, u1 + 0.5, 1.6, z0), 'woodLight', { castShadow: false })]
    : [part(box(0, u0, z0, 0.5, u1, z1), pane, { castShadow: false }), part(box(0, u0 - 0.5, z0 - 1.2, 1.6, u1 + 0.5, z0), 'woodLight', { castShadow: false })];
  return { key: `cabin_window_${side}`, footprint: [1, 1], parts };
}

/** The front door on the back wall, with its wreath and a doormat in front. */
export function cabinDoor(): ObjectRecipe {
  const x0 = 2, x1 = 14;
  const door: MatFn = (p) => {
    const [x, , z] = p;
    if (x < x0 + 1 || x > x1 - 1 || z > 27) return 'woodLight';
    const r = Math.hypot(x - 8, z - 20);
    if (r < 3 && r > 1.6) return 'pine';
    if (Math.abs(x - 8) < 0.8 && z < 18 && z > 16.5) return 'red';
    return { m: 'door', shift: Math.floor(x) % 3 === 0 ? -1 : 0 };
  };
  const mat: MatFn = (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 3, 13 - x, y - 2, 13 - y);
    return edge < 1.2 ? 'cream' : { m: 'fabric', shift: Math.floor(y) % 2 ? -1 : 0 };
  };
  return {
    key: 'cabin_door_back', footprint: [1, 1],
    parts: [
      part(box(x0, 0, 0, x1, 0.5, 28), door, { castShadow: false }),
      part(box(3, 2, 0, 13, 13, 0.4), mat, { castShadow: false }),
    ],
  };
}

export const CABIN_PARTS = (): ObjectRecipe[] => [cabinWindow('back'), cabinWindow('left'), cabinDoor()];

// ----------------------------------------------------------------- furniture

export function fireplace(): ObjectRecipe {
  const fire: MatFn = () => 'fire';
  const stone: MatFn = (p) => ({ m: 'stone', shift: (Math.floor(p[2] / 3) + Math.floor((p[0] + p[1]) / 5)) % 2 ? -1 : 0 });
  const parts: Part[] = [
    part(subtract(box(2, 1, 0, 30, 12, 22), box(9, 6, 0.5, 23, 13, 12)), stone),
    part(box(9, 5, 0, 23, 6, 12), 'coal'),
    part(box(8, 0, 22, 24, 7, WALL_H), stone),
    part(box(0, 0, 22, 32, 14, 25), 'woodLight', { snowCap: false }),
    part(capsule([11, 9, 1.2], [21, 9, 1.2], 1.1), 'wood'),
    part(cone(14, 9, 1.5, 3.2, 8), fire),
    part(cone(18, 9, 1.5, 2.6, 6.5), fire),
  ];
  // stockings hanging from the mantle
  for (const [x, mat] of [[7, 'red'], [16, 'green'], [25, 'red']] as const) {
    parts.push(part(box(x - 1.6, 13.8, 13, x + 1.6, 15, 21), mat, { castShadow: false }));
    parts.push(part(box(x - 1.6, 13.8, 12, x + 3.2, 15, 14.5), mat, { castShadow: false }));
    parts.push(part(box(x - 1.8, 13.6, 19, x + 1.8, 15.2, 22), 'snow', { castShadow: false }));
  }
  return { key: 'fireplace', footprint: [2, 1], parts, glow: { radius: 10 }, groundLights: [{ x: 16, y: 20, r: 18, strength: 1.3 }], meta: { flicker: true } };
}

export function miniTree(): ObjectRecipe {
  const c = 8;
  const tiers = [
    { zb: 5, r: 6.2, h: 9 },
    { zb: 10, r: 5, h: 8 },
    { zb: 14.5, r: 3.6, h: 7 },
  ];
  const parts: Part[] = [part(box(c - 3, c - 3, 0, c + 3, c + 3, 5), 'red'), part(cylinder(c, c, 1, 4, 6), 'wood')];
  tiers.forEach((t, i) => {
    const mat: MatFn = (p) => {
      const a = Math.atan2(p[1] - c, p[0] - c);
      const frac = (p[2] - t.zb) / t.h;
      const h = hash2(Math.floor(a * 3), Math.floor(frac * 5) + i * 7, 31);
      if (h < 0.1) return 'bulb';
      if (h < 0.16) return 'bulbRed';
      return { m: 'pine', shift: frac < 0.16 ? -1 : 0 };
    };
    parts.push(part(cone(c, c, t.zb, t.r, t.h, 0.25, 9, i), mat));
  });
  parts.push(part(sphere(c, c, 22.5, 1.3), 'starGold'));
  return { key: 'mini_tree', footprint: [1, 1], parts, glow: { radius: 6 } };
}

export function sofa(): ObjectRecipe {
  const cushion: MatFn = (p) => ({ m: 'fabric', shift: Math.abs(p[0] - 16) < 0.5 ? -1 : 0 });
  return {
    key: 'sofa',
    footprint: [2, 1],
    parts: [
      part(box(3, 3, 1.5, 29, 13, 7), cushion),
      part(box(3, 2, 7, 29, 5, 15), 'fabric'),
      part(box(2, 3, 1.5, 5.5, 13, 11), 'fabric'),
      part(box(26.5, 3, 1.5, 30, 13, 11), 'fabric'),
      part(box(6, 5, 7, 26, 12, 8.4), cushion),
      part(sphere(9, 7, 10, 2.4), 'green'),
      ...[[4, 4], [28, 4], [4, 12], [28, 12]].map(([x, y]) => part(box(x - 0.8, y - 0.8, 0, x + 0.8, y + 0.8, 1.5), 'wood')),
    ],
  };
}

export function rug(): ObjectRecipe {
  const mat: MatFn = (p) => {
    const [x, y] = p;
    const edge = Math.min(x - 1, 31 - x, y - 1, 31 - y);
    if (edge < 2.4) return 'red';
    if (edge < 3.4) return 'cream';
    // snowflake dots in the middle
    const cx = ((x - 16) % 8 + 8) % 8, cy = ((y - 16) % 8 + 8) % 8;
    if ((Math.abs(cx - 4) < 0.6 && Math.abs(cy - 4) < 1.8) || (Math.abs(cy - 4) < 0.6 && Math.abs(cx - 4) < 1.8)) return 'cream';
    return 'green';
  };
  return { key: 'rug', footprint: [2, 2], parts: [part(box(1, 1, 0, 31, 31, 0.7), mat, { castShadow: false })] };
}

export function cocoaTable(): ObjectRecipe {
  const c = 8;
  return {
    key: 'cocoa_table',
    footprint: [1, 1],
    parts: [
      part(cylinder(c, c, 5.2, 7, 8.2), 'woodLight'),
      part(cylinder(c, c, 1, 0, 7), 'wood'),
      part(cylinder(c, c, 3, 0, 0.8), 'wood'),
      part(cylinder(c - 1.5, c + 1, 1.4, 8.2, 11), 'red'),
      part(cylinder(c - 1.5, c + 1, 1, 10.8, 11.1), 'woodLight'),
      part(cylinder(c + 2, c - 1.5, 1.8, 8.2, 8.7), 'snow'),
      part(sphere(c + 2, c - 1.5, 9, 0.9), 'carrot'),
    ],
  };
}

export function bed(): ObjectRecipe {
  const blanket: MatFn = (p) => (Math.abs(p[1] - 21) < 1.2 ? 'green' : 'fabric');
  return {
    key: 'bed',
    footprint: [1, 2],
    parts: [
      part(box(2, 2, 0, 14, 30, 6), 'wood'),
      part(box(3, 3, 6, 13, 29, 9), 'snow'),
      part(box(2.6, 12, 8, 13.4, 29.6, 10), blanket),
      part(box(4, 4, 9, 12, 10, 11.5), 'snow'),
      part(box(2, 0, 0, 14, 3, 17), 'wood'),
      part(box(2, 28.5, 0, 14, 31, 9), 'wood'),
    ],
  };
}

export function giftPile(): ObjectRecipe {
  const boxWith = (x0: number, y0: number, z0: number, s: number, h: number, body: MaterialKey, ribbon: MaterialKey): Part => {
    const cx = x0 + s / 2, cy = y0 + s / 2;
    const mat: MatFn = (p) => (Math.abs(p[0] - cx) < 0.7 || Math.abs(p[1] - cy) < 0.7 ? ribbon : body);
    return part(box(x0, y0, z0, x0 + s, y0 + s, z0 + h), mat);
  };
  return {
    key: 'gift_pile',
    footprint: [1, 1],
    parts: [
      boxWith(2, 2, 0, 7, 6, 'red', 'gold'),
      boxWith(8, 7, 0, 6, 5, 'green', 'red'),
      boxWith(3.5, 3.5, 6, 4.5, 4, 'gold', 'red'),
      boxWith(9, 2.5, 0, 4, 3.5, 'stone', 'red'),
      part(sphere(5.75, 5.75, 10.6, 1), 'red'),
    ],
  };
}

export function standLamp(): ObjectRecipe {
  const c = 8;
  const shade = intersect(cone(c, c, 18, 5.2, 14), box(0, 0, 18, 16, 16, 25));
  return {
    key: 'stand_lamp',
    footprint: [1, 1],
    parts: [
      part(cylinder(c, c, 2.6, 0, 1), 'gold'),
      part(cylinder(c, c, 0.7, 1, 19), 'gold'),
      part(shade, 'shade'),
    ],
    glow: { radius: 12 },
    groundLights: [{ x: c, y: c, r: 14 }],
  };
}

export function bookshelf(): ObjectRecipe {
  const books: MatFn = (p, n) => {
    if (n[1] < 0.7) return 'wood';
    const z = p[2], x = p[0];
    const shelf = Math.floor(z / 7.5);
    if (z % 7.5 < 1.2 || x < 3.2 || x > 12.8 || z > 29) return 'wood';
    const colors: MaterialKey[] = ['red', 'green', 'gold', 'stone', 'fabric', 'cream'];
    const k = Math.floor(hash2(Math.floor(x / 1.6), shelf, 17) * colors.length);
    return { m: colors[k], shift: (x % 1.6) < 0.4 ? -1 : 0 };
  };
  return {
    key: 'bookshelf',
    footprint: [1, 1],
    parts: [part(subtract(box(2, 1, 0, 14, 8, 31), box(3.2, 6, 1.2, 12.8, 9, 29)), books), part(box(3.2, 5, 1.2, 12.8, 6.5, 29), books)],
  };
}

export const INTERIOR_OBJECTS = (): ObjectRecipe[] => [
  fireplace(), miniTree(), sofa(), rug(), cocoaTable(), bed(), giftPile(), standLamp(), bookshelf(),
];
