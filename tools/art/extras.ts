// More decorations: a second batch for the island and the cabin.
import { hash2 } from '../pixel/image.ts';
import {
  aboveGround, box, capsule, cone, cylinder, intersect, part, pyramid, sphere, subtract,
  type MatFn, type Part, type V3,
} from '../pixel/iso.ts';
import type { MaterialKey } from '../pixel/palette.ts';
import type { ObjectRecipe } from './objects.ts';

// ================================================================= outside

/** Red sleigh with a sack of presents. Runs along X; 2x1. */
export function sleigh(): ObjectRecipe {
  const body: MatFn = (p) => (p[2] > 9.6 && p[2] < 10.6 ? 'gold' : 'red');
  const parts: Part[] = [
    // runners with curled fronts
    ...[4, 12].flatMap((y) => [
      part(capsule([3, y, 1], [27, y, 1], 0.8), 'gold'),
      part(capsule([27, y, 1], [30.5, y, 4], 0.8), 'gold'),
      part(capsule([30.5, y, 4], [29.5, y, 7], 0.8), 'gold'),
      part(box(7, y - 0.6, 1, 8.2, y + 0.6, 4.5), 'gold'),
      part(box(22, y - 0.6, 1, 23.2, y + 0.6, 4.5), 'gold'),
    ]),
    // tub, hollow on top, with a raised back
    part(subtract(box(4, 2.5, 4, 27, 13.5, 11), box(6, 4.5, 7, 25, 11.5, 12)), body, { snowCap: true }),
    part(box(4, 2.5, 11, 8, 13.5, 16), 'red', { snowCap: true }),
    part(capsule([27, 2.5, 8], [29.5, 2.5, 12], 1), 'red'),
    part(capsule([27, 13.5, 8], [29.5, 13.5, 12], 1), 'red'),
    // seat cushion and a sack of presents
    part(box(8, 4.5, 7, 13, 11.5, 9), 'green'),
    part(sphere(18, 8, 10.5, 4.2), 'earth', { dither: true }),
    part(box(15, 5, 12, 19, 9, 16), (p) => (Math.abs(p[0] - 17) < 0.6 ? 'gold' : 'green')),
    part(box(19, 7, 12.5, 22.5, 10.5, 15.5), (p) => (Math.abs(p[1] - 8.75) < 0.6 ? 'gold' : 'red')),
  ];
  return { key: 'sleigh', footprint: [2, 1], parts };
}

/** Reindeer with a glowing red nose. Faces +X. */
export function reindeer(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [
    part(capsule([3, c, 9.5], [10, c, 9.5], 3.1), 'earth', { dither: true }),
    ...[[3.5, 6.2], [3.5, 9.8], [9.5, 6.2], [9.5, 9.8]].map(([x, y]) => part(capsule([x, y, 9], [x, y, 0.8], 0.8), 'earth')),
    ...[[3.5, 6.2], [3.5, 9.8], [9.5, 6.2], [9.5, 9.8]].map(([x, y]) => part(cylinder(x, y, 0.95, 0, 1.2), 'coal')),
    part(sphere(c - 6.5, c, 11, 1), 'cream'),
    part(capsule([10.5, c, 11], [12, c, 15.5], 1.6), 'earth'),
    part(sphere(12.5, c, 17, 2.2), (p) => {
      // eyes on both sides of the head
      if (p[2] > 17.3 && p[2] < 18.3 && p[0] > 12.8 && p[0] < 13.8 && Math.abs(Math.abs(p[1] - c) - 1.6) < 0.6) return 'coal';
      return 'earth';
    }),
    part(capsule([13.5, c, 16.4], [15, c, 16], 1.2), 'cream'),
    part(sphere(15.6, c, 16.1, 0.95), 'bulbRed'),
    // collar with a bell
    part(capsule([10.4, c - 1.6, 12], [10.4, c + 1.6, 12], 0.7), 'red'),
    part(sphere(11.4, c, 11.2, 0.8), 'gold'),
  ];
  // antlers
  for (const s of [-1, 1]) {
    const y = c + s * 1.2;
    parts.push(part(capsule([12, y, 18.8], [11, y + s * 2.4, 22.5], 0.5), 'woodLight'));
    parts.push(part(capsule([11.4, y + s * 1.4, 21], [13, y + s * 2.4, 22.4], 0.45), 'woodLight'));
    parts.push(part(capsule([11, y + s * 2.4, 22.5], [10, y + s * 3, 23.8], 0.45), 'woodLight'));
  }
  return { key: 'reindeer', footprint: [1, 1], parts, glow: { radius: 4, strength: 0.8 } };
}

/** Park bench with snow on it. Faces +Y; 2x1. */
export function bench(): ObjectRecipe {
  const slats: MatFn = (p, n) => (n[2] > 0.5 ? { m: 'woodLight', shift: p[1] % 2 < 0.4 ? -1 : 0 } : 'woodLight');
  const back: MatFn = (p) => ({ m: 'wood', shift: p[2] % 2.5 < 0.5 ? -1 : 0 });
  const parts: Part[] = [
    part(box(3, 5, 6, 29, 12, 7.6), slats, { snowCap: true }),
    part(box(3, 3, 7.6, 29, 4.6, 15), back, { snowCap: true }),
  ];
  for (const x of [4.5, 27.5]) {
    parts.push(part(box(x - 0.8, 10, 0, x + 0.8, 11.4, 6), 'metal'));
    parts.push(part(box(x - 0.8, 3.4, 0, x + 0.8, 4.8, 15.5), 'metal'));
    parts.push(part(box(x - 0.8, 4, 9.5, x + 0.8, 11.6, 10.5), 'metal', { snowCap: true }));
  }
  return { key: 'bench', footprint: [2, 1], parts };
}

/** Candy cane stuck in the snow. */
export function candyCane(): ObjectRecipe {
  const c = 8;
  const stripes: MatFn = (p) => ((Math.floor((p[2] - (p[0] + p[1]) * 0.5) / 1.6) % 2 + 2) % 2 ? 'red' : 'snow');
  const parts: Part[] = [
    part(aboveGround(sphere(c, c, -1.5, 3.5)), 'snow', { dither: true }),
    part(capsule([c, c, 0], [c, c, 17], 1.3), stripes),
  ];
  // the hook: an arc over to +X
  const R = 2.8, cx = c + R, cz = 17;
  let prev: V3 = [c, c, cz];
  for (let k = 1; k <= 8; k++) {
    const a = Math.PI - (k / 8) * Math.PI * 1.1;
    const pt: V3 = [cx + Math.cos(a) * R, c, cz + Math.sin(a) * R];
    parts.push(part(capsule(prev, pt, 1.3), stripes));
    prev = pt;
  }
  return { key: 'candy_cane', footprint: [1, 1], parts };
}

/** Frozen pond to skate on (lies flat on the ground; 2x2). */
export function icePond(): ObjectRecipe {
  const c = 16;
  const mat: MatFn = (p) => {
    const r = Math.hypot(p[0] - c, p[1] - c);
    if (r > 13.4) return { m: 'snow', shift: hash2(Math.floor(p[0]), Math.floor(p[1]), 3) < 0.3 ? -1 : 0 };
    if (r > 12.4) return { m: 'ice', shift: -1 };
    // streaks of shine across the ice
    const d = (p[0] - p[1] + 40) % 9;
    return { m: 'ice', shift: d < 1.2 ? 1 : d < 2 ? 0 : -1 };
  };
  return { key: 'ice_pond', footprint: [2, 2], parts: [part(cylinder(c, c, 15, 0, 0.7), mat, { castShadow: false })] };
}

/** Igloo with a warm light inside. Entrance faces +Y; 2x2. */
export function igloo(): ObjectRecipe {
  const c = 15;
  const blocks: MatFn = (p, n) => {
    if (n[2] > 0.93) return 'snow';
    const row = Math.floor(p[2] / 3.4);
    const a = Math.atan2(p[1] - c, p[0] - c) * 4 + row * 0.9;
    const seam = p[2] % 3.4 < 0.5 || ((a % 1) + 1) % 1 < 0.08;
    return { m: 'snow', shift: seam ? -1 : 0 };
  };
  // tunnel towards +Y; its round end gets a glowing doorway painted on
  const tunnel: MatFn = (p, n) => {
    if (n[1] > 0.45 && Math.abs(p[0] - c) < 2.6 && p[2] < 5.2 - Math.abs(p[0] - c) * 0.5) return 'doorway';
    return blocks(p, n);
  };
  return {
    key: 'igloo',
    footprint: [2, 2],
    parts: [
      part(aboveGround(sphere(c, c - 3, -1, 11)), blocks),
      part(aboveGround(capsule([c, 18, 0.5], [c, 25, 0.5], 5.4)), tunnel),
    ],
    glow: { radius: 6 },
    groundLights: [{ x: c, y: 33, r: 8, strength: 0.9 }],
  };
}

/** Round red post box, for letters to Santa. */
export function postbox(): ObjectRecipe {
  const c = 8;
  const bodyMat: MatFn = (p) => {
    const facing = Math.abs(Math.atan2(p[1] - c, p[0] - c) - Math.PI / 4) < 0.55;
    if (facing && p[2] > 10 && p[2] < 10.9) return 'coal';
    if (facing && p[2] > 6 && p[2] < 8.2 && Math.abs(p[0] - p[1]) < 1.8) return 'gold';
    if (p[2] > 12.2 && p[2] < 12.8) return 'gold';
    return 'red';
  };
  return {
    key: 'postbox',
    footprint: [1, 1],
    parts: [
      part(cylinder(c, c, 4.4, 0, 1.4), 'coal'),
      part(cylinder(c, c, 3.8, 1.4, 14), bodyMat, { dither: true }),
      part(intersect(sphere(c, c, 14, 4.2), box(0, 0, 14, 16, 16, 19)), 'red', { snowCap: true }),
      part(box(c + 2.2, c + 2.2, 10, c + 4.4, c + 4.4, 13.2), 'cream'),
    ],
  };
}

/** Snowy wooden fence. Runs along X so neighbours join up. */
export function fence(): ObjectRecipe {
  const parts: Part[] = [];
  for (const x of [3, 13]) {
    parts.push(part(box(x - 1.2, 7, 0, x + 1.2, 9, 10), 'woodLight'));
    parts.push(part(pyramid(x, 8, 10, 1.2, 2), 'woodLight', { snowCap: true }));
  }
  parts.push(part(box(0, 7.3, 3.5, 16, 8.7, 5), 'wood', { snowCap: true }));
  parts.push(part(box(0, 7.3, 7.5, 16, 8.7, 9), 'wood', { snowCap: true }));
  parts.push(part(aboveGround(sphere(8, 8, -1.5, 3)), 'snow', { dither: true }));
  return { key: 'fence', footprint: [1, 1], parts };
}

// ================================================================= cabin

/** Rocking chair with a knitted blanket. Faces +Y. */
export function rockingChair(): ObjectRecipe {
  const parts: Part[] = [];
  for (const x of [4, 12]) {
    parts.push(part(capsule([x, 3, 1.4], [x, 13, 1.4], 0.7), 'wood'));
    parts.push(part(capsule([x, 13, 1.4], [x, 15, 2.8], 0.7), 'wood'));
    parts.push(part(capsule([x, 3, 1.4], [x, 1.5, 3], 0.7), 'wood'));
    parts.push(part(box(x - 0.6, 10.5, 1.4, x + 0.6, 11.7, 6), 'wood'));
    parts.push(part(box(x - 0.6, 3.6, 1.4, x + 0.6, 4.8, 18), 'wood'));
    parts.push(part(box(x - 0.6, 4.8, 9.5, x + 0.6, 12, 10.5), 'wood'));
  }
  parts.push(part(box(3.4, 4, 5.5, 12.6, 12, 6.8), 'woodLight'));
  parts.push(part(box(4.4, 4.6, 6.8, 11.6, 11.4, 8), 'fabric'));
  parts.push(part(box(3.4, 3.4, 6.8, 12.6, 4.6, 17.5), (p) => ({ m: 'woodLight', shift: p[0] % 2.3 < 0.5 ? -1 : 0 })));
  // blanket over the back
  parts.push(part(box(4.6, 4.6, 9, 11.4, 5.6, 17.8), (p) => ({ m: 'green', shift: Math.floor(p[2] / 1.5) % 2 ? -1 : 0 })));
  return { key: 'rocking_chair', footprint: [1, 1], parts };
}

/** Upright piano with a candle and sheet music. Faces +Y; 2x1. */
export function piano(): ObjectRecipe {
  const keys: MatFn = (p, n) => {
    if (n[2] < 0.5 || p[1] < 9.8) return 'coal';
    const k = (p[0] - 4) / 1.5;
    const black = p[1] < 11.2 && [1, 2, 4, 5, 6].includes(((Math.floor(k) % 7) + 7) % 7) && k % 1 < 0.45;
    if (black) return 'coal';
    return { m: 'snow', shift: k % 1 < 0.15 ? -1 : 0 };
  };
  return {
    key: 'piano',
    footprint: [2, 1],
    parts: [
      part(box(3, 2, 0, 29, 9, 21), (p) => ({ m: 'coal', shift: p[2] > 20 || p[2] < 1 ? 1 : 0 })),
      part(box(3.5, 9, 9, 28.5, 12.5, 10.6), keys),
      part(box(4, 9, 0, 5.5, 12.5, 9), 'coal'),
      part(box(26.5, 9, 0, 28, 12.5, 9), 'coal'),
      part(box(12, 8.6, 12, 20, 9.2, 17.5), (p) => ({ m: 'cream', shift: p[2] % 1.4 < 0.4 ? -1 : 0 })),
      part(cylinder(25, 5, 1.6, 21, 21.8), 'gold'),
      part(cylinder(25, 5, 0.8, 21.8, 26), 'cream'),
      part(cone(25, 5, 26, 0.7, 2.2), 'fire'),
      part(sphere(7, 5, 22.4, 1.6), 'red'),
      part(sphere(9, 5.5, 22.1, 1.2), 'green'),
    ],
    glow: { radius: 6, strength: 0.8 },
  };
}

/** Poinsettia in a gold pot. */
export function poinsettia(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [
    part(cylinder(c, c, 3.6, 0, 5.5), (p) => (p[2] > 4.4 ? 'gold' : { m: 'gold', shift: -1 })),
    part(cylinder(c, c, 3.2, 5.5, 6), 'earth'),
  ];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    parts.push(part(sphere(c + Math.cos(a) * 3.4, c + Math.sin(a) * 3.4, 7.4, 1.6), 'green'));
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.4;
    const leaf: MatFn = (p) => ({ m: 'red', shift: hash2(Math.floor(p[0] * 2), Math.floor(p[1] * 2), k) < 0.25 ? -1 : 0 });
    parts.push(part(capsule([c, c, 9.5], [c + Math.cos(a) * 3.6, c + Math.sin(a) * 3.6, 9 + (k % 2)], 1.5), leaf));
  }
  parts.push(part(sphere(c, c, 10.4, 1.1), 'starGold'));
  return { key: 'poinsettia', footprint: [1, 1], parts };
}

/** Teddy bear with a red bow. Faces +Y. */
export function teddy(): ObjectRecipe {
  const c = 8;
  const head: V3 = [c, 8.8, 11];
  const headMat: MatFn = (p) => {
    const dx = p[0] - head[0], dz = p[2] - head[2];
    if (p[1] > head[1] + 2.2 && dz > 0.4 && dz < 1.4 && Math.abs(Math.abs(dx) - 1.2) < 0.5) return 'coal';
    return 'woodLight';
  };
  return {
    key: 'teddy',
    footprint: [1, 1],
    parts: [
      part(sphere(c, 8, 5, 3.8), 'woodLight', { dither: true }),
      part(sphere(c, 9.6, 5.2, 2.4), 'cream'),
      part(sphere(head[0], head[1], head[2], 3.1), headMat, { dither: true }),
      part(sphere(c - 2.4, 8.6, 13.6, 1.2), 'woodLight'),
      part(sphere(c + 2.4, 8.6, 13.6, 1.2), 'woodLight'),
      part(sphere(c, 11.6, 10.4, 1.2), 'cream'),
      part(sphere(c, 12.6, 10.7, 0.45), 'coal'),
      part(sphere(c - 3.6, 9, 6.5, 1.4), 'woodLight'),
      part(sphere(c + 3.6, 9, 6.5, 1.4), 'woodLight'),
      part(sphere(c - 2, 11.4, 2, 1.8), 'woodLight'),
      part(sphere(c + 2, 11.4, 2, 1.8), 'woodLight'),
      part(sphere(c - 1.1, 11.4, 8.4, 0.9), 'red'),
      part(sphere(c + 1.1, 11.4, 8.4, 0.9), 'red'),
    ],
  };
}

/** Round braided rug (flat; 2x2). */
export function roundRug(): ObjectRecipe {
  const c = 16;
  const ring: MaterialKey[] = ['red', 'cream', 'green', 'cream', 'red', 'gold', 'cream', 'green'];
  const mat: MatFn = (p) => {
    const r = Math.hypot(p[0] - c, p[1] - c);
    const band = Math.floor(r / 1.8);
    return { m: ring[band % ring.length], shift: r % 1.8 < 0.35 ? -1 : 0 };
  };
  return { key: 'round_rug', footprint: [2, 2], parts: [part(cylinder(c, c, 14.5, 0, 0.7), mat, { castShadow: false })] };
}

/** Three candles on a tray with holly. */
export function candles(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [part(cylinder(c, c, 4.6, 0, 1), 'gold')];
  for (const [x, y, h] of [[c - 2, c - 1.5, 9], [c + 1.8, c - 1, 6.5], [c, c + 2, 4.5]] as const) {
    parts.push(part(cylinder(x, y, 1.2, 1, 1 + h), 'cream'));
    parts.push(part(cone(x, y, 1 + h, 0.8, 2.4), 'fire'));
  }
  for (const [x, y] of [[c + 3, c + 2.6], [c - 3.2, c + 2]] as const) {
    parts.push(part(sphere(x, y, 1.6, 1.3), 'green'));
    parts.push(part(sphere(x + 0.6, y + 0.6, 2.4, 0.6), 'red'));
  }
  return { key: 'candles', footprint: [1, 1], parts, glow: { radius: 9 }, groundLights: [{ x: c, y: c, r: 12 }], meta: { flicker: true } };
}

/** Basket with a sleeping cat. Faces +Y. */
export function catBed(): ObjectRecipe {
  const c = 8;
  const fur: MatFn = (p) => ({ m: 'carrot', shift: Math.floor((p[0] + p[2]) / 1.6) % 2 ? -1 : 0 });
  return {
    key: 'cat_bed',
    footprint: [1, 1],
    parts: [
      part(subtract(cylinder(c, c, 6.2, 0, 2.8), cylinder(c, c, 5, 1.2, 6)), (p) => ({ m: 'woodLight', shift: p[2] % 1.3 < 0.4 ? -1 : 0 })),
      part(cylinder(c, c, 5, 1.2, 2), 'fabric'),
      part(sphere(c - 0.8, c - 0.8, 3.8, 3.1), fur, { dither: true }),
      part(sphere(c + 1.6, c + 1.6, 4, 2.3), (p) => {
        // closed eyes: two short dark lines on the face
        if (p[2] > 4 && p[2] < 4.6 && p[0] + p[1] > 2 * c + 5.6 && Math.abs(Math.abs(p[0] - p[1]) - 1.3) < 0.5) return 'coal';
        return { m: 'carrot', shift: 1 };
      }),
      part(sphere(c + 2.6, c + 2.6, 3.4, 1.1), 'cream'),
      part(pyramid(c + 0.6, c + 2.2, 5.6, 0.9, 2), 'carrot'),
      part(pyramid(c + 2.2, c + 0.6, 5.6, 0.9, 2), 'carrot'),
      part(capsule([c - 3.4, c + 1.2, 3.2], [c - 0.4, c + 3.8, 3.2], 0.9), fur),
      part(sphere(c - 0.2, c + 4, 3.2, 1), 'cream'),
    ],
  };
}

export const EXTRA_OUTSIDE = (): ObjectRecipe[] => [sleigh(), reindeer(), bench(), candyCane(), icePond(), igloo(), postbox(), fence()];
export const EXTRA_INTERIOR = (): ObjectRecipe[] => [rockingChair(), piano(), poinsettia(), teddy(), roundRug(), candles(), catBed()];
