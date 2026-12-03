// Coffee shop: dark wood front, a big warm window, a striped awning and a giant cup on the roof.
import { box, cylinder, part, roofX, type MatFn, type Part, type Shape } from '../pixel/iso.ts';
import type { ObjectRecipe } from './objects.ts';

/** Ring lying in the x = cx plane (a cup handle seen from the side). */
function ringX(cx: number, cy: number, cz: number, R: number, r: number): Shape {
  return {
    f: (x, y, z) => Math.hypot(Math.hypot(y - cy, z - cz) - R, x - cx) - r,
    bbox: [[cx - r, cy - R - r, cz - R - r], [cx + r, cy + R + r, cz + R + r]],
  };
}

export function coffeeShop(): ObjectRecipe {
  const X0 = 4, X1 = 28, Y0 = 6, Y1 = 26;
  const walls: MatFn = (p, n) => {
    const [x, y, z] = p;
    if (n[1] > 0.7 && y > Y1 - 0.5) {
      if (x > 20 && x < 25.5 && z < 11) return x < 20.7 || x > 24.8 || z > 10.3 ? 'frame' : { m: 'door', shift: Math.floor(x) % 2 ? -1 : 0 };
      if (x > 6 && x < 18 && z > 3.5 && z < 11) {
        if (x < 6.8 || x > 17.2 || z < 4.3 || z > 10.2 || Math.abs(x - 12) < 0.4) return 'frame';
        return 'window';
      }
      if (x > 7 && x < 25 && z > 13 && z < 15.6) return x < 7.6 || x > 24.4 || z < 13.6 || z > 15 ? 'woodLight' : 'cream';
    }
    if (n[0] > 0.7 && x > X1 - 0.5 && y > 11 && y < 21 && z > 4 && z < 10.5) {
      return y < 11.8 || y > 20.2 || z < 4.8 || z > 9.7 ? 'frame' : 'window';
    }
    return { m: 'wood', shift: z % 3 < 0.6 ? -1 : 0 };
  };
  const awning: MatFn = (p) => (Math.floor(p[0] / 2.4) % 2 ? 'cream' : 'earth');
  const parts: Part[] = [
    part(box(X0, Y0, 0, X1, Y1, 17), walls),
    part(roofX(X0 - 1.5, X1 + 1.5, (Y0 + Y1) / 2, 11.5, 17, 6), 'roof', { snowCap: true }),
    // striped awning over the window and door
    ...[0, 1, 2].map((k) => part(box(5, Y1 + k * 1.2, 11.6 - k * 0.7, 27, Y1 + 1.4 + k * 1.2, 12.4 - k * 0.7), awning)),
    // a little table outside
    part(cylinder(X1 + 1.5, Y1 + 3.5, 2, 4.5, 5.2), 'woodLight'),
    part(cylinder(X1 + 1.5, Y1 + 3.5, 0.5, 0, 4.5), 'metal'),
    // the giant cup on the roof
    part(cylinder(16, 16, 1.2, 21, 25), 'metal'),
    part(cylinder(16, 16, 5.4, 24.6, 25.4), 'cream'),
    part(cylinder(16, 16, 4, 25.4, 32), (p) => (p[2] > 29.6 && p[2] < 30.4 ? 'red' : 'cream')),
    part(cylinder(16, 16, 3.6, 32, 32.4), 'earth'),
    part(ringX(16, 21, 28.6, 2.2, 0.7), 'cream'),
  ];
  return {
    key: 'coffee_shop', footprint: [2, 2], parts,
    glow: { radius: 5 },
    groundLights: [{ x: 12, y: Y1 + 5, r: 8 }],
    meta: { emitters: [{ type: 'smoke', at: [16, 16, 33] }] },
  };
}


export const CAFE_OUTSIDE = (): ObjectRecipe[] => [coffeeShop()];
