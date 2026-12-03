// Bread-only decorations for the bakery event.
import { aboveGround, box, capsule, cone, cylinder, part, pyramid, roofX, sphere, type MatFn, type Part, type V3 } from '../pixel/iso.ts';
import type { ObjectRecipe } from './objects.ts';

/** A gingerbread man standing in the y = cy plane, facing +Y. Height ~ s * 16. */
function gingerbreadMan(cx: number, cy: number, z0: number, s: number, icing = true): Part[] {
  const P = (x: number, z: number): V3 => [cx + x * s, cy, z0 + z * s];
  const r = (v: number) => v * s;
  const cookie: MatFn = (p, n) => {
    if (icing && n[1] > 0.6) {
      const x = (p[0] - cx) / s, z = (p[2] - z0) / s;
      // eyes, buttons, smile and wavy icing on the hands and feet
      if (Math.abs(z - 14.6) < 0.5 && Math.abs(Math.abs(x) - 0.9) < 0.45) return 'coal';
      if (Math.abs(z - 12.9) < 0.35 && Math.abs(x) < 1.1) return 'snow';
      if (Math.abs(x) < 0.5 && [10, 8.2, 6.4].some((b) => Math.abs(z - b) < 0.5)) return 'red';
      if (Math.abs(Math.abs(x) - 3.4) < 0.4 && z > 8 && z < 10) return 'snow';
    }
    return { m: 'earth', shift: 1 };
  };
  return [
    part(capsule(P(0, 6.5), P(0, 11), r(2.8)), cookie),
    part(sphere(...P(0, 14.2), r(2.6)), cookie),
    part(capsule(P(0, 10.6), P(-3.6, 9.2), r(1.2)), cookie),
    part(capsule(P(0, 10.6), P(3.6, 9.2), r(1.2)), cookie),
    part(capsule(P(-0.8, 6.5), P(-2.4, 1.3), r(1.3)), cookie),
    part(capsule(P(0.8, 6.5), P(2.4, 1.3), r(1.3)), cookie),
  ];
}

export function gingerbreadStatue(): ObjectRecipe {
  return {
    key: 'gingerbread_statue', footprint: [1, 1],
    parts: [part(box(3, 4, 0, 13, 12, 3), 'snow'), ...gingerbreadMan(8, 8, 2, 1)],
  };
}

/** Street cart grilling 붕어빵. Faces +Y; 2x1. */
export function bungeoppangStall(): ObjectRecipe {
  const stripes: MatFn = (p) => (Math.floor(p[0] / 3.2) % 2 ? 'snow' : 'red');
  const parts: Part[] = [
    part(box(3, 4, 2, 29, 12, 10), (p, n) => (n[1] > 0.7 && p[2] > 4 && p[2] < 8 && p[0] > 8 && p[0] < 24 ? 'gold' : { m: 'red', shift: p[2] < 3 ? -1 : 0 })),
    part(box(4, 5, 10, 22, 11, 11), 'metal'),
    ...[[3.5, 4], [28.5, 4], [3.5, 12], [28.5, 12]].map(([x, y]) => part(cylinder(x, y, 1.2, 0, 2.2), 'coal')),
    part(box(3, 3.4, 10, 3.8, 4.2, 22), 'woodLight'),
    part(box(28.2, 3.4, 10, 29, 4.2, 22), 'woodLight'),
    part(box(2, 2, 21, 30, 13, 22.4), stripes),
    part(box(22.5, 6, 10, 28, 10.5, 13), 'woodLight'),
  ];
  // fish-shaped breads on the grill
  for (const [x, y] of [[7, 7], [11, 9], [15, 7], [19, 9]] as const) {
    parts.push(part(capsule([x - 1.6, y, 11.6], [x + 1.6, y, 11.6], 1), 'carrot'));
    parts.push(part(pyramid(x + 2.6, y, 11, 1, 1.4), 'carrot'));
  }
  return {
    key: 'bungeoppang_stall', footprint: [2, 1], parts,
    groundLights: [{ x: 16, y: 16, r: 10, strength: 0.7 }],
    meta: { emitters: [{ type: 'smoke', at: [13, 8, 13] }] },
  };
}

/** A house made of cake, with cream on the roof and strawberries. Faces +Y; 2x2. */
export function cakeHouse(): ObjectRecipe {
  const X0 = 5, X1 = 27, Y0 = 6, Y1 = 26;
  const walls: MatFn = (p, n) => {
    const [x, y, z] = p;
    if (n[1] > 0.7 && y > Y1 - 0.5) {
      if (x > 13.5 && x < 18.5 && z < 10) return x < 14.2 || x > 17.8 || z > 9.3 ? 'snow' : 'coal';
      if ((x > 7 && x < 11.5) || (x > 20.5 && x < 25)) if (z > 5 && z < 10) return z < 5.7 || z > 9.3 ? 'snow' : 'window';
    }
    if (n[0] > 0.7 && x > X1 - 0.5 && y > 12 && y < 20 && z > 5 && z < 10) return z < 5.7 || z > 9.3 ? 'snow' : 'window';
    if (z > 11 && z < 12.6) return 'red';
    if (z > 4 && z < 4.8) return 'red';
    return { m: 'cream', shift: z < 4 ? -1 : 1 };
  };
  const cream: MatFn = (p) => (Math.abs(Math.sin(p[0] * 1.3)) > 0.92 ? { m: 'snow', shift: -1 } : 'snow');
  const parts: Part[] = [
    part(box(X0, Y0, 0, X1, Y1, 15), walls),
    part(roofX(X0 - 2, X1 + 2, (Y0 + Y1) / 2, 12, 15, 8), cream),
    part(cylinder(22, 12, 1, 18, 24), 'cream'),
    part(cone(22, 12, 24, 0.8, 2.4), 'fire'),
  ];
  for (let x = X0; x <= X1; x += 4) parts.push(part(sphere(x, (Y0 + Y1) / 2, 23.2, 1.5), 'red'));
  return { key: 'cake_house', footprint: [2, 2], parts, glow: { radius: 5 }, groundLights: [{ x: 16, y: Y1 + 4, r: 8 }] };
}

/** Wicker basket of bread. */
export function breadBasket(): ObjectRecipe {
  const c = 8;
  return {
    key: 'bread_basket', footprint: [1, 1],
    parts: [
      part(cylinder(c, c, 5.4, 0, 4.4), (p) => ({ m: 'woodLight', shift: (Math.floor(p[2] / 1.1) + Math.floor(Math.atan2(p[1] - c, p[0] - c) * 4)) % 2 ? -1 : 0 })),
      part(capsule([c - 4, c - 1.5, 5], [c + 4.5, c + 1, 7.5], 1.3), (p) => ({ m: 'woodLight', shift: Math.floor(p[0] * 0.8) % 2 ? 1 : 0 })),
      part(sphere(c - 1.5, c + 1.8, 5, 2.2), 'carrot'),
      part(capsule([c + 0.5, c - 2.5, 5], [c + 3.5, c - 1, 5.4], 1.4), (p) => ({ m: 'carrot', shift: Math.floor(p[0] * 1.5) % 2 ? 1 : 0 })),
    ],
  };
}

/** Christmas cake with strawberries and a candle, on a little round table. */
export function christmasCake(): ObjectRecipe {
  const c = 8;
  const parts: Part[] = [
    part(cylinder(c, c, 5.6, 6, 7), 'woodLight'),
    part(cylinder(c, c, 1, 0, 6), 'wood'),
    part(cylinder(c, c, 3, 0, 0.8), 'wood'),
    part(cylinder(c, c, 4.4, 7, 10), (p) => (Math.abs(p[2] - 8.5) < 0.5 ? 'red' : 'cream')),
    part(cylinder(c, c, 4.6, 10, 10.8), 'snow'),
    part(cylinder(c, c, 0.5, 10.8, 13.5), 'gold'),
    part(cone(c, c, 13.5, 0.6, 1.8), 'fire'),
  ];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    parts.push(part(sphere(c + Math.cos(a) * 3.2, c + Math.sin(a) * 3.2, 11.4, 0.9), 'red'));
  }
  return { key: 'christmas_cake', footprint: [1, 1], parts, glow: { radius: 5, strength: 0.7 } };
}

/** String of gingerbread men for the wall. */
export function gingerbreadGarland(): ObjectRecipe {
  const parts: Part[] = [];
  const zAt = (x: number) => 36 - 2 * Math.sin((Math.PI * x) / 16);
  for (let x = 0; x < 16; x += 2) parts.push(part(capsule([x, 1, zAt(x)], [x + 2, 1, zAt(x + 2)], 0.5), 'red'));
  for (const x of [4, 12]) parts.push(...gingerbreadMan(x, 1.8, zAt(x) - 10.4, 0.66, false));
  return { key: 'gingerbread_garland', footprint: [1, 1], parts: parts.map((p) => ({ ...p, castShadow: false })) };
}

export const BAKERY_OUTSIDE = (): ObjectRecipe[] => [gingerbreadStatue(), bungeoppangStall(), cakeHouse()];
export const BAKERY_INTERIOR = (): ObjectRecipe[] => [breadBasket(), christmasCake(), gingerbreadGarland()];
