// Third batch of decorations: more for the island, more cabin furniture, and things that hang
// on the cabin's back walls (layer "wall"; drawn against the y = 0 wall, turned 3 for the x = 0 wall).
import { hash2 } from '../pixel/image.ts';
import {
  aboveGround, box, capsule, cone, cylinder, intersect, part, pyramid, roofX, sphere, subtract,
  type MatFn, type Part, type Shape, type V3,
} from '../pixel/iso.ts';
import type { MaterialKey } from '../pixel/palette.ts';
import type { ObjectRecipe } from './objects.ts';

/** Ring standing upright, facing +Y (like a wreath on a wall). */
function torusY(cx: number, cy: number, cz: number, R: number, r: number): Shape {
  return {
    f: (x, y, z) => Math.hypot(Math.hypot(x - cx, z - cz) - R, y - cy) - r,
    bbox: [[cx - R - r, cy - r, cz - R - r], [cx + R + r, cy + r, cz + R + r]],
  };
}

/** Five-pointed star standing upright, facing +Y, `t` thick. */
function starY(cx: number, cy: number, cz: number, outer: number, inner: number, t: number): Shape {
  return {
    f: (x, y, z) => {
      const dx = x - cx, dz = z - cz;
      const a = Math.atan2(dx, dz);
      const k = Math.PI / 5;
      const m = ((a % (2 * k)) + 2 * k) % (2 * k);
      const edge = inner + (outer - inner) * Math.abs(1 - m / k);
      return Math.max(Math.hypot(dx, dz) - edge, Math.abs(y - cy) - t / 2);
    },
    bbox: [[cx - outer, cy - t / 2, cz - outer], [cx + outer, cy + t / 2, cz + outer]],
  };
}

const flat = (parts: Part[]): Part[] => parts.map((p) => ({ ...p, castShadow: false }));

// ================================================================= island

/** Christmas market stall with a striped awning and lights. Faces +Y; 2x1. */
export function marketStall(): ObjectRecipe {
  const stripes: MatFn = (p) => (Math.floor(p[0] / 4) % 2 ? 'cream' : 'red');
  const parts: Part[] = [
    part(box(2, 3, 0, 30, 12, 9), (p, n) => (n[2] > 0.5 ? 'woodLight' : { m: 'wood', shift: p[0] % 4 < 0.6 ? -1 : 0 }), { snowCap: false }),
    ...[[2.5, 3.5], [29.5, 3.5], [2.5, 13], [29.5, 13]].map(([x, y]) => part(box(x - 0.8, y - 0.8, 0, x + 0.8, y + 0.8, 22), 'wood')),
  ];
  // awning: steps down towards the front
  for (let k = 0; k < 4; k++) {
    parts.push(part(box(0.5, 1 + k * 3.6, 23 - k * 1.4, 31.5, 4.6 + k * 3.6, 24.4 - k * 1.4), stripes, { snowCap: true }));
  }
  // goods on the counter
  const goods: [number, number, MaterialKey][] = [[6, 7, 'red'], [9, 8, 'gold'], [12, 7, 'green'], [20, 8, 'red'], [23, 7, 'gold']];
  for (const [x, y, m] of goods) parts.push(part(sphere(x, y, 10.3, 1.3), m));
  parts.push(part(box(15, 5, 9, 18, 9, 12.5), (p) => (Math.abs(p[0] - 16.5) < 0.5 ? 'red' : 'cream')));
  parts.push(part(cylinder(26.5, 7, 1.2, 9, 12), 'gold'));
  // little lights under the front edge
  for (let x = 3; x < 30; x += 3) parts.push(part(sphere(x, 15, 18.6, 0.7), (x / 3) % 2 ? 'bulb' : 'bulbRed', { castShadow: false }));
  return { key: 'market_stall', footprint: [2, 1], parts, glow: { radius: 5 }, groundLights: [{ x: 16, y: 16, r: 12, strength: 0.8 }] };
}

/** Campfire ringed with stones. */
export function campfire(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    parts.push(part(aboveGround(sphere(c + Math.cos(a) * 5.4, c + Math.sin(a) * 5.4, 0.4, 1.7)), 'stone', { snowCap: true, dither: true }));
  }
  parts.push(part(capsule([c - 3.5, c - 2, 1.2], [c + 3.5, c + 2, 1.2], 0.9), 'wood'));
  parts.push(part(capsule([c - 3.5, c + 2, 1.6], [c + 3.5, c - 2, 1.6], 0.9), 'wood'));
  parts.push(part(cone(c, c, 1.5, 2.8, 8, 0.3, 5), 'fire'));
  parts.push(part(cone(c + 1.4, c - 1, 1.5, 1.6, 5), 'fire'));
  return {
    key: 'campfire', footprint: [1, 1], parts,
    glow: { radius: 12 }, groundLights: [{ x: c, y: c, r: 22, strength: 1.3 }],
    meta: { flicker: true, emitters: [{ type: 'smoke', at: [c, c, 11] }] },
  };
}

/** Stone well with a little roof. */
export function well(): ObjectRecipe {
  const c = 8;
  const stones: MatFn = (p) => ({ m: 'stone', shift: (Math.floor(p[2] / 2) + Math.floor(Math.atan2(p[1] - c, p[0] - c) * 3)) % 2 ? -1 : 0 });
  return {
    key: 'well', footprint: [1, 1],
    parts: [
      part(subtract(cylinder(c, c, 5.6, 0, 6), cylinder(c, c, 4.2, 1, 7)), stones, { snowCap: true }),
      part(cylinder(c, c, 4.2, 0, 4.5), 'ice'),
      part(box(c - 0.6, 2, 0, c + 0.6, 3.2, 17), 'wood'),
      part(box(c - 0.6, 12.8, 0, c + 0.6, 14, 17), 'wood'),
      part(capsule([c, 2.6, 13], [c, 13.4, 13], 0.6), 'wood'),
      part(roofX(c - 5, c + 5, c, 7, 16.5, 5), 'roof', { snowCap: true }),
      part(cylinder(c + 1.2, c, 1.1, 9.5, 11.5), 'metal'),
    ],
  };
}

/** A few snowy rocks. */
export function snowyRocks(): ObjectRecipe {
  return {
    key: 'snowy_rocks', footprint: [1, 1],
    parts: [
      part(aboveGround(sphere(6, 7, 0.5, 4)), 'stone', { snowCap: true, dither: true }),
      part(aboveGround(sphere(11, 10, 0, 3)), 'stone', { snowCap: true, dither: true }),
      part(aboveGround(sphere(10.5, 4.5, -0.5, 2.2)), 'stone', { snowCap: true, dither: true }),
    ],
  };
}

/** Birdhouse on a pole, with a robin. */
export function birdhouse(): ObjectRecipe {
  const c = 8;
  const front: MatFn = (p, n) => (n[1] > 0.7 && Math.hypot(p[0] - c, p[2] - 21) < 1.2 ? 'coal' : 'woodLight');
  return {
    key: 'birdhouse', footprint: [1, 1],
    parts: [
      part(aboveGround(sphere(c, c, -1, 3)), 'snow', { dither: true }),
      part(box(c - 0.8, c - 0.8, 0, c + 0.8, c + 0.8, 17), 'wood'),
      part(box(c - 3.5, c - 3, 17, c + 3.5, c + 3.2, 24), front),
      part(roofX(c - 4.5, c + 4.5, c, 4.6, 24, 3.6), 'roof', { snowCap: true }),
      part(capsule([c, c + 3.2, 19], [c, c + 5, 19], 0.35), 'wood'),
      part(sphere(c, c + 5, 20.2, 1.1), (p) => (p[1] > c + 5.3 && p[2] < 20.3 ? 'carrot' : 'earth')),
      part(sphere(c, c + 5.6, 21.3, 0.8), 'earth'),
      part(sphere(c, c + 6.5, 21.2, 0.3), 'gold'),
    ],
  };
}

/** Penguin in a red scarf. Faces +X. */
export function penguin(): ObjectRecipe {
  const c = 8;
  const body: MatFn = (p) => (p[0] > c + 1.4 && p[2] < 9.5 ? 'snow' : 'coal');
  const head: MatFn = (p) => {
    if (p[0] > c + 1.8 && Math.abs(Math.abs(p[1] - c) - 1.1) < 0.45 && p[2] > 12.6 && p[2] < 13.4) return 'snow';
    return 'coal';
  };
  return {
    key: 'penguin', footprint: [1, 1],
    parts: [
      part(capsule([c, c, 3.5], [c, c, 8], 3.4), body, { dither: true }),
      part(sphere(c + 0.3, c, 12.6, 2.6), head, { dither: true }),
      part(capsule([c + 2.4, c, 12.2], [c + 4, c, 11.8], 0.6), 'carrot'),
      part(cylinder(c + 0.2, c, 2.9, 9.6, 10.8), 'red'),
      part(capsule([c - 1.5, c + 2.2, 10.2], [c - 3.2, c + 2.8, 6.5], 0.7), 'red'),
      part(capsule([c, c - 3.4, 8], [c + 0.6, c - 4.4, 4.5], 0.7), 'coal'),
      part(capsule([c, c + 3.4, 8], [c + 0.6, c + 4.4, 4.5], 0.7), 'coal'),
      part(box(c + 0.5, c - 2.2, 0, c + 3.4, c - 0.6, 0.8), 'carrot'),
      part(box(c + 0.5, c + 0.6, 0, c + 3.4, c + 2.2, 0.8), 'carrot'),
    ],
  };
}

/** A gift box big enough to hide in. 2x2. */
export function giantGift(): ObjectRecipe {
  const c = 16;
  const mat: MatFn = (p) => (Math.abs(p[0] - c) < 1.8 || Math.abs(p[1] - c) < 1.8 ? 'gold' : { m: 'red', shift: (Math.floor(p[0] / 3) + Math.floor(p[1] / 3) + Math.floor(p[2] / 3)) % 2 ? 0 : -1 });
  return {
    key: 'giant_gift', footprint: [2, 2],
    parts: [
      part(box(5, 5, 0, 27, 27, 17), mat),
      part(box(4, 4, 17, 28, 28, 20), (p) => (Math.abs(p[0] - c) < 1.8 || Math.abs(p[1] - c) < 1.8 ? 'gold' : 'red'), { snowCap: true }),
      part(sphere(c - 2.6, c + 2.6, 22, 3), 'gold', { dither: true }),
      part(sphere(c + 2.6, c - 2.6, 22, 3), 'gold', { dither: true }),
      part(sphere(c, c, 21.5, 1.5), 'gold'),
    ],
  };
}

/** Snow angel pressed into the snow (flat). */
export function snowAngel(): ObjectRecipe {
  const c = 8;
  const mat: MatFn = (p) => {
    const x = p[0] - c, y = p[1] - c;
    const head = Math.hypot(x, y + 4.5) < 2;
    const body = Math.abs(x) < 2.2 && y > -3 && y < 3;
    // wings and skirt: fans either side
    const wings = Math.abs(x) < 6 && y > -3.5 && y < 0.5 && Math.abs(x) > 1.5 && y > -3.5 + Math.abs(x) * 0.1;
    const skirt = y > 1 && y < 6 && Math.abs(x) < 1.6 + (y - 1) * 0.8;
    if (head || body || wings || skirt) return { m: 'ice', shift: Math.abs(x) > 5 || y > 5 ? 0 : -1 };
    return 'snow';
  };
  return { key: 'snow_angel', footprint: [1, 1], parts: [part(cylinder(c, c, 7.6, 0, 0.6), mat, { castShadow: false })] };
}

/** Lantern hanging from a short post. */
export function lanternPost(): ObjectRecipe {
  const c = 8;
  return {
    key: 'lantern_post', footprint: [1, 1],
    parts: [
      part(aboveGround(sphere(c, c, -1, 2.5)), 'snow', { dither: true }),
      part(box(c - 0.7, c - 0.7, 0, c + 0.7, c + 0.7, 15), 'wood'),
      part(box(c - 0.6, c, 14, c + 0.6, c + 5, 15), 'wood', { snowCap: true }),
      part(capsule([c, c + 4.4, 14], [c, c + 4.4, 12.5], 0.25), 'metal'),
      part(box(c - 1.5, c + 2.9, 8, c + 1.5, c + 5.9, 12.2), (p) => (Math.abs(p[2] - 10) < 1.6 && (Math.abs(p[0] - c) < 1 || Math.abs(p[1] - c - 4.4) < 1) ? 'lampGlass' : 'metal')),
      part(pyramid(c, c + 4.4, 12.2, 1.8, 1.4), 'metal', { snowCap: true }),
    ],
    glow: { radius: 9 }, groundLights: [{ x: c, y: c + 4.4, r: 11 }], meta: { flicker: true },
  };
}

/** Ice sculpture of a star on a snow block. */
export function iceSculpture(): ObjectRecipe {
  const c = 8;
  const ice: MatFn = (p, n) => ({ m: 'ice', shift: n[2] > 0.5 ? 1 : (p[0] + p[2]) % 5 < 0.8 ? 1 : 0 });
  return {
    key: 'ice_sculpture', footprint: [1, 1],
    parts: [
      part(box(c - 4, c - 3, 0, c + 4, c + 3, 4), 'snow'),
      part(starY(c, c, 12, 7, 3, 3.2), ice),
      part(box(c - 1, c - 0.8, 4, c + 1, c + 0.8, 6), ice),
    ],
  };
}

/** Little bakery with warm windows and a smoking chimney. Faces +Y; 2x2. */
export function bakery(): ObjectRecipe {
  const X0 = 4, X1 = 28, Y0 = 6, Y1 = 26;
  const walls: MatFn = (p, n) => {
    const [x, y, z] = p;
    if (n[1] > 0.7 && y > Y1 - 0.5) {
      if (x > 13 && x < 19 && z < 11) return x < 13.8 || x > 18.2 || z > 10.2 ? 'frame' : { m: 'door', shift: Math.floor(x) % 2 ? -1 : 0 };
      if (x > 20.5 && x < 26 && z > 4 && z < 10.5) return x < 21.3 || x > 25.2 || z < 4.8 || z > 9.7 || Math.abs(x - 23.25) < 0.4 ? 'frame' : 'window';
      if (x > 6 && x < 11.5 && z > 4 && z < 10.5) return x < 6.8 || x > 10.7 || z < 4.8 || z > 9.7 || Math.abs(x - 8.75) < 0.4 ? 'frame' : 'window';
      if (x > 11 && x < 21 && z > 12 && z < 15) return x < 11.6 || x > 20.4 || z < 12.6 || z > 14.4 ? 'woodLight' : 'gold';
    }
    if (n[0] > 0.7 && x > X1 - 0.5 && y > 11 && y < 21 && z > 4 && z < 10.5) {
      return y < 11.8 || y > 20.2 || z < 4.8 || z > 9.7 || Math.abs(y - 16) < 0.4 ? 'frame' : 'window';
    }
    return { m: 'cream', shift: z % 3.5 < 0.6 ? -1 : 0 };
  };
  const roof: MatFn = (p, n) => (n[2] > 0.3 && p[2] > 18.5 ? 'snow' : { m: 'roof', shift: Math.floor(p[0] / 2) % 2 ? -1 : 0 });
  return {
    key: 'bakery', footprint: [2, 2],
    parts: [
      part(box(X0, Y0, 0, X1, Y1, 16), walls),
      part(roofX(X0 - 2, X1 + 2, (Y0 + Y1) / 2, 12.5, 16, 10), roof),
      part(box(21, 9, 14, 25, 13, 29), (p) => ({ m: 'stone', shift: p[2] % 3 < 0.7 ? -1 : 0 }), { snowCap: true }),
      // striped awning over the shop window
      part(box(5.5, Y1, 10.6, 12, Y1 + 2.4, 11.6), (p) => (Math.floor(p[0] / 1.6) % 2 ? 'cream' : 'red'), { snowCap: true }),
      part(box(20, Y1, 10.6, 26.5, Y1 + 2.4, 11.6), (p) => (Math.floor(p[0] / 1.6) % 2 ? 'cream' : 'red'), { snowCap: true }),
      // a big pretzel sign
      part(cylinder(16, Y1 + 0.8, 1.6, 15.2, 15.8), 'gold'),
      part(aboveGround(sphere(X1 + 1, Y1 + 1, -2, 3.5)), 'snow', { dither: true }),
    ],
    glow: { radius: 5 },
    groundLights: [{ x: 9, y: Y1 + 5, r: 7 }, { x: 23, y: Y1 + 5, r: 7 }],
    meta: { emitters: [{ type: 'smoke', at: [23, 11, 29.5] }] },
  };
}

/** Polar bear lying in the snow. Faces +X; 2x1. */
export function polarBear(): ObjectRecipe {
  const fur: MatFn = (p) => ({ m: 'cream', shift: 1 });
  const head: MatFn = (p) => {
    if (p[0] > 27.6 && Math.abs(Math.abs(p[1] - 8) - 1.4) < 0.45 && p[2] > 9 && p[2] < 9.9) return 'coal';
    return { m: 'cream', shift: 1 };
  };
  return {
    key: 'polar_bear', footprint: [2, 1],
    parts: [
      part(capsule([7, 8, 5.2], [21, 8, 5.6], 5), fur, { dither: true }),
      part(sphere(26, 8, 7.6, 3.6), head, { dither: true }),
      part(capsule([28, 8, 6.8], [30.2, 8, 6.4], 1.5), 'cream'),
      part(sphere(31, 8, 6.6, 0.7), 'coal'),
      part(sphere(25, 6, 10.6, 1.1), 'cream'),
      part(sphere(25, 10, 10.6, 1.1), 'cream'),
      part(capsule([22, 4, 1.5], [27, 4.5, 1.2], 1.6), 'cream'),
      part(capsule([22, 12, 1.5], [27, 11.5, 1.2], 1.6), 'cream'),
      part(sphere(2.4, 8, 6.5, 1.2), 'cream'),
    ],
  };
}

/** Outdoor pine strung with coloured bulbs and a star. */
export function lightTree(): ObjectRecipe {
  const c = 8;
  const tiers = [{ zb: 3, r: 7.2, h: 11 }, { zb: 9, r: 5.8, h: 10 }, { zb: 14.5, r: 4.2, h: 9 }];
  const parts: Part[] = [part(cylinder(c, c, 1.1, 0, 4), 'wood')];
  const bulbs: MaterialKey[] = ['bulb', 'bulbRed', 'bulbBlue', 'bulbGreen'];
  tiers.forEach((t, i) => {
    const mat: MatFn = (p) => {
      const frac = (p[2] - t.zb) / t.h;
      const a = Math.atan2(p[1] - c, p[0] - c);
      // a spiral string of lights
      const spiral = ((a / (Math.PI * 2) + frac * 1.5 + i * 0.3) % 0.5 + 0.5) % 0.5;
      if (spiral < 0.05) {
        const k = Math.floor((a + Math.PI) * 2 + frac * 7);
        return bulbs[((k % 4) + 4) % 4];
      }
      if (frac > 0.5 + 0.12 * Math.sin(a * 5 + i)) return 'snow';
      return { m: 'pine', shift: frac < 0.15 ? -1 : 0 };
    };
    parts.push(part(cone(c, c, t.zb, t.r, t.h, 0.25, 10, i), mat));
  });
  parts.push(part(sphere(c, c, 24.5, 1.4), 'starGold'));
  return { key: 'light_tree', footprint: [1, 1], parts, glow: { radius: 6 }, groundLights: [{ x: c, y: c, r: 12, strength: 0.7 }] };
}

// ================================================================= cabin

/** Tall Christmas tree with baubles, lights and presents underneath. */
export function bigTree(): ObjectRecipe {
  const c = 8;
  const tiers = [{ zb: 5, r: 7.4, h: 12 }, { zb: 12, r: 6.2, h: 11 }, { zb: 18.5, r: 4.8, h: 10 }, { zb: 24.5, r: 3.4, h: 9 }];
  const parts: Part[] = [part(box(c - 2.5, c - 2.5, 0, c + 2.5, c + 2.5, 4), 'gold'), part(cylinder(c, c, 1.1, 3, 6), 'wood')];
  tiers.forEach((t, i) => {
    const mat: MatFn = (p) => {
      const a = Math.atan2(p[1] - c, p[0] - c);
      const frac = (p[2] - t.zb) / t.h;
      const h = hash2(Math.floor(a * 3.2), Math.floor(frac * 5) + i * 9, 77);
      if (h < 0.07) return 'bulb';
      if (h < 0.11) return 'bulbBlue';
      if (h < 0.16) return 'red';
      if (h < 0.2) return 'gold';
      return { m: 'pine', shift: frac < 0.15 ? -1 : 0 };
    };
    parts.push(part(cone(c, c, t.zb, t.r, t.h, 0.22, 10, i * 1.7), mat));
  });
  parts.push(part(starY(c, c, 35.5, 2.6, 1.1, 1.2), 'starGold'));
  parts.push(part(box(c + 2.6, c + 3, 0, c + 6.2, c + 6.6, 3.2), (p) => (Math.abs(p[0] - c - 4.4) < 0.5 ? 'gold' : 'green')));
  parts.push(part(box(c - 6.4, c + 3.4, 0, c - 3, c + 6.6, 2.6), (p) => (Math.abs(p[1] - c - 5) < 0.5 ? 'gold' : 'red')));
  return { key: 'big_tree', footprint: [1, 1], parts, glow: { radius: 7 }, groundLights: [{ x: c, y: c, r: 14, strength: 0.8 }] };
}

/** Gingerbread house on a little table. */
export function gingerbreadHouse(): ObjectRecipe {
  const c = 8;
  const walls: MatFn = (p, n) => {
    const [x, y, z] = p;
    if (n[1] > 0.7 && Math.abs(x - c) < 1 && z < 12.3) return 'door';
    if ((n[1] > 0.7 || n[0] > 0.7) && Math.abs(z - 13.6) < 0.4) return 'snow';
    if ((n[1] > 0.7 || n[0] > 0.7) && hash2(Math.floor(x * 1.3), Math.floor((y + z) * 1.3), 5) < 0.06) return hash2(Math.floor(x), Math.floor(z), 6) < 0.5 ? 'red' : 'green';
    return { m: 'earth', shift: 1 };
  };
  const roof: MatFn = (p, n) => (n[2] > 0.3 && Math.floor(p[0] * 1.2) % 3 === 0 ? 'red' : 'snow');
  return {
    key: 'gingerbread_house', footprint: [1, 1],
    parts: [
      part(box(2, 2, 7, 14, 14, 8.4), 'woodLight'),
      ...[[3, 3], [13, 3], [3, 13], [13, 13]].map(([x, y]) => part(box(x - 0.7, y - 0.7, 0, x + 0.7, y + 0.7, 7), 'wood')),
      part(box(4, 4.5, 8.4, 12, 11.5, 14), walls),
      part(roofX(3.3, 12.7, 8, 4.4, 14, 3.6), roof),
      part(sphere(5, 12.6, 9.2, 0.8), 'red'),
      part(sphere(11, 12.6, 9.2, 0.8), 'green'),
    ],
  };
}

/** Wooden rocking horse. Faces +X. */
export function rockingHorse(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [];
  for (const y of [5, 11]) {
    parts.push(part(capsule([2, y, 2.6], [8, y, 0.9], 0.6), 'red'));
    parts.push(part(capsule([8, y, 0.9], [14, y, 2.6], 0.6), 'red'));
  }
  for (const [x, y] of [[5, 6], [11, 6], [5, 10], [11, 10]]) parts.push(part(capsule([x, y, 1.4], [x + (x < c ? 0.6 : -0.6), c + (y < c ? -0.8 : 0.8), 7], 0.5), 'woodLight'));
  parts.push(part(capsule([4.5, c, 8], [11, c, 8.4], 2.4), 'cream', { dither: true }));
  parts.push(part(box(6.5, c - 2.5, 9.6, 9.5, c + 2.5, 10.8), 'red'));
  parts.push(part(capsule([11, c, 9], [12.5, c, 13], 1.4), 'cream'));
  parts.push(part(capsule([12.5, c, 13.5], [14.6, c, 12.6], 1.3), (p) => (p[0] > 14 ? 'coal' : 'cream')));
  parts.push(part(capsule([11, c, 12], [11.6, c, 15.2], 0.7), 'earth'));
  parts.push(part(capsule([4.4, c, 8.5], [2.6, c, 5.5], 0.6), 'earth'));
  return { key: 'rocking_horse', footprint: [1, 1], parts };
}

/** Plush armchair with a cushion. Faces +Y. */
export function armchair(): ObjectRecipe {
  const plush: MatFn = (p) => ({ m: 'green', shift: p[2] % 3 < 0.5 ? -1 : 0 });
  return {
    key: 'armchair', footprint: [1, 1],
    parts: [
      part(box(2.5, 3, 1.5, 13.5, 13, 6.5), plush),
      part(box(2.5, 2, 6.5, 13.5, 5, 16), 'green'),
      part(box(1.5, 3, 1.5, 4.2, 13, 10), 'green'),
      part(box(11.8, 3, 1.5, 14.5, 13, 10), 'green'),
      part(box(4.4, 5, 6.5, 11.6, 12.5, 8), 'green'),
      part(box(5.5, 5.4, 8, 10.5, 7.4, 12.5), (p) => (Math.abs(p[0] - 8) < 0.5 || Math.abs(p[2] - 10.2) < 0.5 ? 'gold' : 'red')),
      ...[[3, 4], [13, 4], [3, 12], [13, 12]].map(([x, y]) => part(box(x - 0.6, y - 0.6, 0, x + 0.6, y + 0.6, 1.5), 'wood')),
    ],
  };
}

/** Toy train with two cars. Runs along X; 2x1. */
export function toyTrain(): ObjectRecipe {
  const y = 8;
  const parts: Part[] = [
    // track
    part(box(0, y - 3, 0, 32, y - 2.2, 0.6), 'metal', { castShadow: false }),
    part(box(0, y + 2.2, 0, 32, y + 3, 0.6), 'metal', { castShadow: false }),
    ...[2, 6, 10, 14, 18, 22, 26, 30].map((x) => part(box(x - 0.6, y - 4, 0, x + 0.6, y + 4, 0.4), 'wood', { castShadow: false })),
    // engine
    part(box(20, y - 2.6, 1.6, 30, y + 2.6, 3.4), 'coal'),
    part(capsule([22, y, 5.6], [29, y, 5.6], 2.2), 'red'),
    part(box(19.5, y - 2.8, 3.4, 23.5, y + 2.8, 9.6), (p, n) => (n[1] > 0.7 && p[2] > 6 && p[2] < 8.4 && Math.abs(p[0] - 21.5) < 1.2 ? 'window' : 'red')),
    part(box(19, y - 3.3, 9.6, 24, y + 3.3, 10.6), 'coal'),
    part(cylinder(27.5, y, 0.9, 7, 10.5), 'coal'),
    part(cylinder(27.5, y, 1.4, 10.5, 11.2), 'coal'),
    part(sphere(25, y, 8, 0.8), 'gold'),
    // cars
    part(box(11, y - 2.4, 1.6, 18, y + 2.4, 5.4), 'green'),
    part(box(12, y - 1.6, 5.4, 15, y + 1.4, 8), (p) => (Math.abs(p[0] - 13.5) < 0.4 ? 'gold' : 'red')),
    part(box(2, y - 2.4, 1.6, 9, y + 2.4, 5.4), 'gold'),
    part(sphere(5.5, y, 6.4, 1.6), 'snow'),
  ];
  for (const x of [3.5, 7.5, 12.5, 16.5, 21.5, 25, 28.5]) {
    for (const s of [-1, 1]) parts.push(part(sphere(x, y + s * 2.6, 1.5, 1.2), 'metal'));
  }
  return { key: 'toy_train', footprint: [2, 1], parts, glow: { radius: 3, strength: 0.6 } };
}

/** Coat rack with a red coat, scarf and hat. */
export function coatRack(): ObjectRecipe {
  const c = 8;
  return {
    key: 'coat_rack', footprint: [1, 1],
    parts: [
      part(cylinder(c, c, 3, 0, 0.8), 'wood'),
      part(cylinder(c, c, 0.7, 0.8, 26), 'woodLight'),
      part(sphere(c, c, 26.3, 1), 'woodLight'),
      ...[0, 1, 2, 3].map((k) => {
        const a = Math.PI / 4 + (k * Math.PI) / 2;
        return part(capsule([c, c, 23], [c + Math.cos(a) * 3, c + Math.sin(a) * 3, 24.5], 0.4), 'wood');
      }),
      part(capsule([c + 1.8, c + 1.8, 22.5], [c + 2.4, c + 2.4, 12], 2.2), (p) => (Math.abs(p[2] - 17) < 0.5 ? 'coal' : 'fabric')),
      part(capsule([c - 1.4, c + 2.6, 23], [c - 1.8, c + 3.2, 14], 0.9), (p) => (Math.floor(p[2] / 1.5) % 2 ? 'green' : 'snow')),
      part(cylinder(c - 2.1, c - 2.1, 2.2, 24, 25), 'red'),
      part(cylinder(c - 2.1, c - 2.1, 1.5, 25, 27), 'red'),
      part(sphere(c - 2.1, c - 2.1, 27.6, 0.8), 'snow'),
    ],
  };
}

/** Writing desk with letters, a quill and a candle. Faces +Y. */
export function writingDesk(): ObjectRecipe {
  return {
    key: 'writing_desk', footprint: [1, 1],
    parts: [
      part(box(1.5, 2, 9, 14.5, 12, 10.4), 'woodLight'),
      part(box(1.5, 2, 3, 5.5, 12, 9), (p, n) => (n[1] > 0.7 && Math.abs(p[2] - 6) < 0.4 ? 'gold' : 'wood')),
      part(box(12.8, 2.5, 0, 14, 3.7, 9), 'wood'),
      part(box(12.8, 10.3, 0, 14, 11.5, 9), 'wood'),
      part(box(2, 2.5, 0, 3.2, 3.7, 3), 'wood'),
      part(box(2, 10.3, 0, 3.2, 11.5, 3), 'wood'),
      // letters: one open, one sealed with red wax
      part(box(6, 6, 10.4, 11, 10, 10.8), (p) => (Math.floor(p[1] * 1.6) % 2 && p[0] > 6.6 && p[0] < 10.4 ? { m: 'cream', shift: -1 } : 'cream'), { castShadow: false }),
      part(box(7.5, 3, 10.4, 11.5, 5.6, 11.2), 'snow'),
      part(sphere(9.5, 4.3, 11.3, 0.6), 'red'),
      part(capsule([11.5, 7, 10.9], [13.8, 9.5, 14], 0.35), 'snow'),
      part(cylinder(4, 4, 1.2, 10.4, 11), 'gold'),
      part(cylinder(4, 4, 0.7, 11, 14), 'cream'),
      part(cone(4, 4, 14, 0.6, 1.8), 'fire'),
      part(box(1.5, 1.2, 10.4, 14.5, 2.4, 13.5), 'wood'),
    ],
    glow: { radius: 6, strength: 0.8 }, groundLights: [{ x: 6, y: 8, r: 9, strength: 0.6 }], meta: { flicker: true },
  };
}

/** Basket of firewood. */
export function logBasket(): ObjectRecipe {
  const c = 8;
  return {
    key: 'log_basket', footprint: [1, 1],
    parts: [
      part(subtract(cylinder(c, c, 5, 0, 5), cylinder(c, c, 4, 1, 6)), (p) => ({ m: 'woodLight', shift: Math.floor(p[2] / 1.2) % 2 ? -1 : 0 })),
      part(capsule([c - 4, c - 1.5, 5], [c + 4, c - 1.5, 5.5], 1.2), (p) => (p[0] > c + 3.6 ? 'cream' : 'wood')),
      part(capsule([c - 4, c + 1.2, 5.2], [c + 4, c + 1, 5], 1.2), (p) => (p[0] > c + 3.6 ? 'cream' : 'wood')),
      part(capsule([c - 3, c, 7], [c + 4, c - 0.4, 7.4], 1.1), (p) => (p[0] > c + 3.6 ? 'cream' : 'wood')),
      part(capsule([c - 4.5, c, 4.5], [c - 2.5, c, 8], 0.4), 'woodLight'),
      part(capsule([c + 4.5, c, 4.5], [c + 2.5, c, 8], 0.4), 'woodLight'),
    ],
  };
}

/** Snow globe on a small stand. */
export function snowGlobe(): ObjectRecipe {
  const c = 8;
  const glass: MatFn = (p) => {
    if (p[2] < 8.6) return 'snow';
    if (hash2(Math.floor(p[0] * 2), Math.floor((p[1] + p[2]) * 2), 9) < 0.08) return 'snow';
    // a little tree seen through the glass
    if (Math.abs(p[0] - p[1]) < 1.4 - (p[2] - 8.6) * 0.3 && p[2] < 13 && p[0] + p[1] > 2 * c) return 'pine';
    return 'ice';
  };
  return {
    key: 'snow_globe', footprint: [1, 1],
    parts: [
      part(cylinder(c, c, 3.4, 0, 1), 'wood'),
      part(cylinder(c, c, 0.9, 1, 6), 'wood'),
      part(cylinder(c, c, 3, 6, 6.8), 'wood'),
      part(cylinder(c, c, 2.8, 6.8, 8.6), 'gold'),
      part(sphere(c, c, 11.4, 3.6), glass, { dither: true }),
    ],
  };
}

/** Stool with cookies and a glass of milk, for Santa. */
export function cookieStool(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [
    part(cylinder(c, c, 4.2, 6.5, 7.6), 'woodLight'),
    ...[0, 1, 2].map((k) => {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      return part(capsule([c + Math.cos(a) * 3, c + Math.sin(a) * 3, 6.6], [c + Math.cos(a) * 3.8, c + Math.sin(a) * 3.8, 0.4], 0.5), 'wood');
    }),
    part(cylinder(c - 0.5, c + 0.5, 2.8, 7.6, 8), 'snow'),
    part(cylinder(c + 2.2, c - 1.6, 0.9, 7.6, 11.4), (p) => (p[2] > 10.6 ? 'ice' : 'snow')),
  ];
  for (const [x, y, z] of [[c - 1.6, c + 0.4, 8.4], [c + 0.2, c + 1.8, 8.4], [c - 0.6, c - 0.6, 8.9]] as const) {
    parts.push(part(cylinder(x, y, 1.2, z - 0.3, z + 0.3), (p) => (hash2(Math.floor(p[0] * 3), Math.floor(p[1] * 3), 2) < 0.2 ? 'coal' : 'carrot')));
  }
  return { key: 'cookie_stool', footprint: [1, 1], parts };
}

// ================================================================= cabin walls

/** Pine wreath with a red bow. */
export function wreath(): ObjectRecipe {
  const ring: MatFn = (p) => {
    const h = hash2(Math.floor(p[0] * 1.4), Math.floor(p[2] * 1.4), 13);
    if (h < 0.07) return 'red';
    if (h < 0.1) return 'gold';
    return { m: 'pine', shift: h > 0.8 ? 1 : 0 };
  };
  return {
    key: 'wreath', footprint: [1, 1],
    parts: flat([
      part(torusY(8, 1.8, 28, 4.4, 1.8), ring),
      part(sphere(6.4, 3.6, 23.8, 1.3), 'red'),
      part(sphere(9.6, 3.6, 23.8, 1.3), 'red'),
      part(sphere(8, 3.9, 23.8, 0.8), 'red'),
      part(capsule([7.6, 3.6, 23.4], [6.6, 3.6, 20.6], 0.5), 'red'),
      part(capsule([8.4, 3.6, 23.4], [9.4, 3.6, 20.6], 0.5), 'red'),
    ]),
  };
}

/** Pine garland with coloured lights; neighbours join into one long string. */
export function lightGarland(): ObjectRecipe {
  const parts: Part[] = [];
  const zAt = (x: number) => 35 - 2.6 * Math.sin((Math.PI * x) / 16);
  for (let x = 0; x < 16; x += 2) parts.push(part(capsule([x, 1.6, zAt(x)], [x + 2, 1.6, zAt(x + 2)], 1.3), (p) => ({ m: 'pine', shift: Math.floor(p[0] * 1.5) % 2 ? -1 : 0 })));
  const bulbs: MaterialKey[] = ['bulbRed', 'bulb', 'bulbBlue', 'bulbGreen'];
  [2, 6, 10, 14].forEach((x, k) => parts.push(part(sphere(x, 3, zAt(x) - 2.2, 1.25), bulbs[k])));
  return { key: 'light_garland', footprint: [1, 1], parts: flat(parts), glow: { radius: 4 } };
}

/** Framed painting of a snowy night village. */
export function painting(): ObjectRecipe {
  const canvas: MatFn = (p, n) => {
    if (n[1] < 0.7) return 'gold';
    const x = p[0], z = p[2];
    const hill = 22 + 1.6 * Math.sin(x * 0.7);
    if (z < hill) {
      if (x > 9 && x < 11.5 && z > hill - 3.4 && z < hill - 0.6) return Math.abs(z - (hill - 2)) < 0.5 && Math.abs(x - 10.2) < 0.5 ? 'window' : 'wood';
      return 'snow';
    }
    if (Math.abs(x - 5.5) < (31 - z) * 0.35 && z < 30) return 'pine';
    if (hash2(Math.floor(x * 1.5), Math.floor(z * 1.5), 4) < 0.08) return 'snow';
    if (Math.hypot(x - 11.5, z - 30) < 1.2) return 'cream';
    return 'nightGlass';
  };
  return {
    key: 'painting', footprint: [1, 1],
    parts: flat([
      part(subtract(box(2, 0, 18, 14, 1.6, 33), box(3.2, -1, 19.2, 12.8, 2, 31.8)), (p) => ({ m: 'gold', shift: (p[0] + p[2]) % 3 < 0.6 ? -1 : 0 })),
      part(box(3.2, 0, 19.2, 12.8, 1, 31.8), canvas),
    ]),
  };
}

/** Cuckoo clock with pine-cone weights. */
export function cuckooClock(): ObjectRecipe {
  const c = 8;
  const face: MatFn = (p, n) => {
    if (n[1] < 0.7) return { m: 'wood', shift: -1 };
    const dx = p[0] - c, dz = p[2] - 22;
    const r = Math.hypot(dx, dz);
    if (r < 2.6) {
      if (r < 0.5 || (Math.abs(dx) < 0.35 && dz > 0 && dz < 2) || (Math.abs(dz) < 0.35 && dx > 0 && dx < 1.5)) return 'coal';
      return 'cream';
    }
    if (p[2] > 26 && Math.abs(dx) < 1) return 'coal';
    return { m: 'wood', shift: Math.floor(p[2] / 2) % 2 ? 0 : -1 };
  };
  return {
    key: 'cuckoo_clock', footprint: [1, 1],
    parts: flat([
      part(box(4, 0, 17, 12, 3.2, 28), face),
      part(intersect(pyramid(c, 1.6, 28, 5.2, 4), box(2, 0, 28, 14, 4, 33)), 'roof'),
      part(sphere(c, 3.6, 27, 0.8), 'gold'),
      part(capsule([6, 2, 17], [6, 2, 9], 0.4), 'gold'),
      part(capsule([10, 2, 17], [10, 2, 11], 0.4), 'gold'),
      part(capsule([6, 2, 9], [6, 2, 7], 0.9), 'earth'),
      part(capsule([10, 2, 11], [10, 2, 9], 0.9), 'earth'),
      part(capsule([c, 2.2, 17], [c, 2.2, 13], 0.2), 'gold'),
      part(cylinder(c, 2.2, 1.1, 12.6, 13.2), 'gold'),
    ]),
  };
}

/** Big stocking hung on a nail, a candy cane poking out. */
export function wallStocking(): ObjectRecipe {
  return {
    key: 'wall_stocking', footprint: [1, 1],
    parts: flat([
      part(box(6, 0.5, 17, 10, 2.8, 26), (p) => (Math.floor(p[2] / 2) % 3 === 0 ? 'green' : 'red')),
      part(box(6, 0.5, 14.5, 13, 2.8, 18), 'red'),
      part(box(11, 0.5, 14.5, 13.2, 2.8, 16.4), 'snow'),
      part(box(5.5, 0.3, 25, 10.5, 3, 28), 'snow'),
      part(capsule([7, 1.6, 27], [7, 1.6, 30.5], 0.5), (p) => (Math.floor(p[2] * 1.4) % 2 ? 'red' : 'snow')),
      part(capsule([7, 1.6, 30.5], [8.4, 1.6, 31.3], 0.5), 'red'),
      part(sphere(8, 0.8, 29.5, 0.5), 'metal'),
    ]),
  };
}

export const EXTRA2_OUTSIDE = (): ObjectRecipe[] => [
  marketStall(), campfire(), well(), snowyRocks(), birdhouse(), penguin(), giantGift(), snowAngel(),
  lanternPost(), iceSculpture(), bakery(), polarBear(), lightTree(),
];
export const EXTRA2_INTERIOR = (): ObjectRecipe[] => [
  bigTree(), gingerbreadHouse(), rockingHorse(), armchair(), toyTrain(), coatRack(), writingDesk(), logBasket(), snowGlobe(), cookieStool(),
];
export const EXTRA2_WALL = (): ObjectRecipe[] => [wreath(), lightGarland(), painting(), cuckooClock(), wallStocking()];
