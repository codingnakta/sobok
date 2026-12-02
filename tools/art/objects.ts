// Object recipes. Each recipe builds an object out of simple solids;
// the renderer turns it into a pixel sprite with the shared palette and light.
import { hash2 } from '../pixel/image.ts';
import {
  TILE, aboveGround, box, capsule, cone, cylinder, gableX, intersect, part, pyramid, roofX, sphere, subtract,
  type GroundLight, type Glow, type MatFn, type Part, type V3,
} from '../pixel/iso.ts';
import type { MaterialKey } from '../pixel/palette.ts';

export interface ObjectRecipe {
  key: string;
  /** Footprint in tiles [along X, along Y]. */
  footprint: [number, number];
  parts: Part[];
  glow?: Glow;
  groundLights?: GroundLight[];
  /** Extra data written to the manifest. */
  meta?: Record<string, unknown>;
}

const inRect = (a: number, b: number, a0: number, a1: number, b0: number, b1: number) =>
  a > a0 && a < a1 && b > b0 && b < b1;

/** Window decal: frame border + cross mullion, glass inside. */
function windowAt(u: number, v: number, u0: number, u1: number, v0: number, v1: number): MaterialKey | null {
  if (!inRect(u, v, u0, u1, v0, v1)) return null;
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  if (u < u0 + 1 || u > u1 - 1 || v < v0 + 1 || v > v1 - 1) return 'frame';
  if (Math.abs(u - um) < 0.5 || Math.abs(v - vm) < 0.5) return 'frame';
  return 'window';
}

// ----------------------------------------------------------------- pine

interface Tier { zb: number; r: number; h: number }

function pineParts(cx: number, cy: number, tiers: Tier[], trunk: { r: number; h: number }, snowLine = 0.45, seed = 1): Part[] {
  const parts: Part[] = [part(cylinder(cx, cy, trunk.r, 0, trunk.h), 'wood', { dither: true })];
  tiers.forEach((t, i) => {
    const phase = hash2(i, seed) * 3;
    const mat: MatFn = (p) => {
      const frac = (p[2] - t.zb) / t.h;
      const a = Math.atan2(p[1] - cy, p[0] - cx);
      const line = snowLine + 0.16 * Math.sin(a * 5 + phase * 2) + 0.07 * Math.sin(a * 13 + phase);
      if (frac > line) return 'snow';
      return { m: 'pine', shift: frac < 0.16 ? -1 : 0 };
    };
    parts.push(part(cone(cx, cy, t.zb, t.r, t.h, 0.28, 10, phase), mat));
  });
  return parts;
}

export function pineSmall(): ObjectRecipe {
  return {
    key: 'pine_small',
    footprint: [1, 1],
    parts: pineParts(8, 8, [
      { zb: 3, r: 7, h: 9 },
      { zb: 8, r: 5.5, h: 8 },
      { zb: 13, r: 4, h: 7 },
    ], { r: 1.6, h: 5 }, 0.26, 3),
  };
}

export function pineLarge(): ObjectRecipe {
  return {
    key: 'pine_large',
    footprint: [1, 1],
    parts: pineParts(8, 8, [
      { zb: 4, r: 7.6, h: 12 },
      { zb: 12, r: 6.3, h: 11 },
      { zb: 20, r: 4.9, h: 10 },
      { zb: 27, r: 3.4, h: 9 },
    ], { r: 1.8, h: 6 }, 0.26, 7),
  };
}

// ----------------------------------------------------------------- cabin

export function cabin(): ObjectRecipe {
  const X0 = 8, X1 = 40, Y0 = 10, Y1 = 38;
  const roofYc = 24, roofHalf = 18, roofZb = 19, roofH = 16, roofT = 2.5;
  const innerRoof = gableX(roofYc, roofHalf, roofZb - roofT, roofH);

  const wallMat: MatFn = (p, n) => {
    const [x, y, z] = p;
    if (n[1] > 0.7 && y > Y1 - 0.5) {
      // front (+Y) wall: door, wreath and two windows
      if (inRect(x, z, 21, 28, -1, 13)) {
        if (x < 21.9 || x > 27.1 || z > 12.1) return 'frame';
        const r = Math.hypot(x - 24.5, z - 9);
        if (r < 2.3 && r > 1.1) return 'pine';
        if (Math.abs(x - 24.5) < 0.9 && z < 7.6 && z > 6.2) return 'red';
        return { m: 'door', shift: Math.floor(x - 21) % 2 === 0 ? 0 : -1 };
      }
      const w = windowAt(x, z, 11, 17.5, 7, 14) ?? windowAt(x, z, 31, 37.5, 7, 14);
      if (w) return w;
    }
    if (n[0] > 0.7 && x > X1 - 0.5) {
      const w = windowAt(y, z, 19.5, 28.5, 7, 14) ?? windowAt(y, z, 21.5, 26.5, 23, 28.5);
      if (w) return w;
    }
    return { m: 'wood', shift: z % 4 < 1 ? -1 : 0 };
  };

  const roofMat: MatFn = (p, n) => {
    if (Math.abs(n[0]) > 0.7) return 'roof';
    if (n[2] > 0.3 && p[2] > roofZb + 1.4) return 'snow';
    return 'roof';
  };

  const parts: Part[] = [
    part(intersect(box(X0, Y0, 0, X1, Y1, 40), innerRoof), wallMat),
    part(box(X0 - 0.5, Y0 - 0.5, 0, X1 + 0.5, Y1 + 0.5, 3), 'stone', { snowCap: true }),
    part(subtract(roofX(X0 - 3, X1 + 3, roofYc, roofHalf, roofZb, roofH), innerRoof), roofMat),
    part(box(30, 13, 18, 35, 18, 39), (p) => ({ m: 'stone', shift: p[2] % 3 < 0.7 ? -1 : 0 }), { snowCap: true }),
    // window sills and door step
    part(box(10.5, Y1, 6.2, 18, Y1 + 1.3, 7.2), 'woodLight', { snowCap: true }),
    part(box(30.5, Y1, 6.2, 38, Y1 + 1.3, 7.2), 'woodLight', { snowCap: true }),
    part(box(X1, 19, 6.2, X1 + 1.3, 29, 7.2), 'woodLight', { snowCap: true }),
    part(box(20.5, Y1, 0, 28.5, Y1 + 3.5, 1.6), 'woodLight', { snowCap: true }),
    // snow drifts against the walls
    part(aboveGround(sphere(40.5, 39.5, -2.5, 5)), 'snow', { dither: true }),
    part(aboveGround(sphere(9, 40, -3, 4.5)), 'snow', { dither: true }),
    part(aboveGround(sphere(42, 12, -3, 4.2)), 'snow', { dither: true }),
  ];
  // icicles under the front eave
  for (const [x, len] of [[9, 3], [12.5, 2], [16, 3.5], [19.5, 2], [30, 3], [33.5, 2.5], [37, 3.5], [40.5, 2]] as const) {
    parts.push(part(capsule([x, Y1 + 3.6, roofZb + 0.4], [x, Y1 + 3.6, roofZb + 0.4 - len], 0.55), 'ice', { castShadow: false }));
  }
  return {
    key: 'cabin',
    footprint: [3, 3],
    parts,
    glow: { radius: 5 },
    meta: { emitters: [{ type: 'smoke', at: [32.5, 15.5, 39.5] }] },
    groundLights: [
      { x: 14, y: Y1 + 6, r: 7 },
      { x: 34, y: Y1 + 6, r: 7 },
      { x: X1 + 6, y: 24, r: 7 },
    ],
  };
}

// ----------------------------------------------------------------- lamp

export function lamp(): ObjectRecipe {
  const c = 8;
  const headMat: MatFn = (p, n) => {
    const u = Math.abs(n[0]) > 0.7 ? p[1] : p[0];
    const z = p[2];
    if (Math.abs(u - c) > 1.7 || z < 26.8 || z > 31.2) return 'metal';
    return 'lampGlass';
  };
  return {
    key: 'lamp',
    footprint: [1, 1],
    parts: [
      part(box(c - 1.8, c - 1.8, 0, c + 1.8, c + 1.8, 2.2), 'metal', { snowCap: true }),
      part(cylinder(c, c, 0.95, 2, 26), 'metal'),
      part(box(c - 2.6, c - 2.6, 26, c + 2.6, c + 2.6, 32), headMat),
      part(pyramid(c, c, 32, 3.6, 3.4), 'metal', { snowCap: true }),
      part(sphere(c, c, 35.8, 0.9), 'metal'),
    ],
    glow: { radius: 13 },
    groundLights: [{ x: c, y: c, r: 16 }],
    meta: { flicker: true },
  };
}

// ----------------------------------------------------------------- snowman

export function snowman(): ObjectRecipe {
  const c = 8;
  const head: V3 = [c, c, 19.5];
  const face: V3 = [Math.SQRT1_2, Math.SQRT1_2, 0];
  const dirAt = (yawDeg: number, pitchDeg: number): V3 => {
    const yaw = Math.PI / 4 + (yawDeg * Math.PI) / 180;
    const pitch = (pitchDeg * Math.PI) / 180;
    return [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
  };
  const eyes = [dirAt(-28, 18), dirAt(28, 18)];
  const buttons = [dirAt(0, 25), dirAt(0, -5)];
  const near = (d: V3, e: V3, tol: number) => Math.hypot(d[0] - e[0], d[1] - e[1], d[2] - e[2]) < tol;

  const headMat: MatFn = (p) => {
    const d: V3 = [(p[0] - head[0]) / 3.1, (p[1] - head[1]) / 3.1, (p[2] - head[2]) / 3.1];
    return eyes.some((e) => near(d, e, 0.28)) ? 'coal' : 'snow';
  };
  const midC: V3 = [c, c, 13];
  const midMat: MatFn = (p) => {
    const d: V3 = [(p[0] - midC[0]) / 4.2, (p[1] - midC[1]) / 4.2, (p[2] - midC[2]) / 4.2];
    return buttons.some((e) => near(d, e, 0.22)) ? 'coal' : 'snow';
  };
  const side: V3 = [-Math.SQRT1_2, Math.SQRT1_2, 0];
  return {
    key: 'snowman',
    footprint: [1, 1],
    parts: [
      part(aboveGround(sphere(c, c, 5, 5.8)), 'snow', { dither: true }),
      part(sphere(midC[0], midC[1], midC[2], 4.2), midMat, { dither: true }),
      part(sphere(head[0], head[1], head[2], 3.1), headMat, { dither: true }),
      part(cylinder(c, c, 3.5, 15.8, 17.3), 'red', { dither: true }),
      part(capsule([c + face[0] * 2.4, c + face[1] * 2.4, 19.2], [c + face[0] * 5.3, c + face[1] * 5.3, 18.8], 0.7), 'carrot'),
      part(cylinder(c, c, 3.5, 22, 22.7), 'coal', { snowCap: true }),
      part(cylinder(c, c, 2.4, 22.5, 26), 'coal', { snowCap: true }),
      part(capsule([c + side[0] * 3.6, c + side[1] * 3.6, 13.5], [c + side[0] * 7.5, c + side[1] * 7.5, 17], 0.6), 'wood'),
      part(capsule([c - side[0] * 3.6, c - side[1] * 3.6, 13.5], [c - side[0] * 7.2, c - side[1] * 7.2, 16], 0.6), 'wood'),
    ],
  };
}

// ----------------------------------------------------------------- gift

export function gift(color: 'red' | 'green'): ObjectRecipe {
  const c = 8;
  const ribbon: MaterialKey = color === 'red' ? 'gold' : 'red';
  const mat: MatFn = (p) => (Math.abs(p[0] - c) < 1 || Math.abs(p[1] - c) < 1 ? ribbon : color);
  return {
    key: `gift_${color}`,
    footprint: [1, 1],
    parts: [
      part(box(c - 4, c - 4, 0, c + 4, c + 4, 6.5), mat),
      part(sphere(c - 1.3, c + 1.3, 7.4, 1.4), ribbon, { dither: true }),
      part(sphere(c + 1.3, c - 1.3, 7.4, 1.4), ribbon, { dither: true }),
    ],
  };
}

// ----------------------------------------------------------------- wish tree

export function wishTree(): ObjectRecipe {
  const c = 16;
  const tiers: Tier[] = [
    { zb: 6, r: 14, h: 15 },
    { zb: 16, r: 11.5, h: 13 },
    { zb: 25, r: 9, h: 12 },
    { zb: 33, r: 6.5, h: 11 },
  ];
  const parts = pineParts(c, c, tiers, { r: 2.6, h: 8 }, 0.36, 11);
  // a snowy mound around the trunk
  parts.push(part(aboveGround(sphere(c, c, -4, 7.5)), 'snow', { dither: true }));
  const top = tiers[tiers.length - 1];
  return {
    key: 'wish_tree',
    footprint: [2, 2],
    parts,
    meta: {
      center: [c, c],
      tiers,
      top: [c, c, top.zb + top.h + 1.5],
    },
  };
}

// ----------------------------------------------------------------- island

export function island(w: number, d: number, thickness = 26): ObjectRecipe {
  const mat: MatFn = (p, n) => {
    const [x, y, z] = p;
    if (n[2] > 0.5) {
      // a few soft blue specks so the snow does not look like flat paper
      return hash2(Math.floor(x * 1.5), Math.floor(y * 1.5), 5) < 0.012 ? { m: 'snow', shift: -1 } : 'snow';
    }
    const along = n[1] > 0.5 ? x : y;
    const depth = -z;
    const band = 3.2 + 1.3 * Math.sin(along * 0.33) + 1.0 * Math.sin(along * 0.91 + 1.3);
    const col = Math.floor(along / 2);
    const drip = hash2(col, n[1] > 0.5 ? 1 : 2, 9) < 0.28 ? 1.5 + hash2(col, 3, 9) * 4 : 0;
    if (depth < band) return 'snow';
    if (depth < band + drip) return 'ice';
    const strata = Math.floor((depth + 1.6 * Math.sin(along * 0.13)) / 4.5);
    const rock = hash2(Math.floor(along / 5), Math.floor(depth / 4), 13) < 0.1;
    if (rock) return { m: 'stone', shift: 0 };
    return { m: 'earth', shift: (strata % 2 === 0 ? 0 : -1) + (depth > thickness - 3 ? -1 : 0) };
  };
  return {
    key: `island_${w}x${d}`,
    footprint: [w, d],
    parts: [part(box(0, 0, -thickness, w * TILE, d * TILE, 0), mat)],
  };
}

export const ALL_OBJECTS = (): ObjectRecipe[] => [
  cabin(), pineSmall(), pineLarge(), lamp(), snowman(), gift('red'), gift('green'), wishTree(),
];
