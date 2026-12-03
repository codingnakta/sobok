// Isometric pixel renderer.
//
// Objects are described as simple solids (boxes, cones, spheres, roofs) in
// world units. Every pixel of the sprite casts a ray along the isometric view
// direction, finds the first solid it hits, and is coloured from a fixed
// palette ramp using one shared light direction. Because every sprite goes
// through the same projection, light and palette, they all match.
//
// World:  X goes to the screen lower-right, Y to the lower-left, Z up.
//         One tile = 16 x 16 world units.
// Screen: sx = X - Y, sy = (X + Y) / 2 - Z     (2:1 isometric, 1 unit = 1px)

import { Img, bayer, type RGB } from './image.ts';
import { MATERIALS, rampColor, type MaterialKey } from './palette.ts';

export const TILE = 16;
export type V3 = [number, number, number];
export type Fn = (x: number, y: number, z: number) => number;

export interface Shape {
  /** Implicit function: negative inside the solid. */
  f: Fn;
  bbox: [V3, V3];
}

export interface MatOut {
  m: MaterialKey;
  shift?: number;
}
export type MatFn = (p: V3, n: V3) => MaterialKey | MatOut;

export interface Part extends Shape {
  mat: MaterialKey | MatFn;
  /** Upward-facing surfaces turn to snow. */
  snowCap?: boolean;
  /** Ordered dithering between shade bands (for curved surfaces). */
  dither?: boolean;
  castShadow?: boolean;
}

function normalize(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Light comes from the upper-left of the screen. */
export const LIGHT: V3 = normalize([-0.3, 0.45, 0.84]);

export function toScreen(x: number, y: number, z: number): [number, number] {
  return [x - y, (x + y) / 2 - z];
}

// ------------------------------------------------------------------ shapes

export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Shape {
  return {
    f: (x, y, z) => Math.max(x0 - x, x - x1, y0 - y, y - y1, z0 - z, z - z1),
    bbox: [[x0, y0, z0], [x1, y1, z1]],
  };
}

export function sphere(cx: number, cy: number, cz: number, r: number): Shape {
  return {
    f: (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r,
    bbox: [[cx - r, cy - r, cz - r], [cx + r, cy + r, cz + r]],
  };
}

export function cylinder(cx: number, cy: number, r: number, z0: number, z1: number): Shape {
  return {
    f: (x, y, z) => Math.max(Math.hypot(x - cx, y - cy) - r, z0 - z, z - z1),
    bbox: [[cx - r, cy - r, z0], [cx + r, cy + r, z1]],
  };
}

/** Upright cone; `jag` adds branch tips around the lower rim. */
export function cone(cx: number, cy: number, zb: number, r: number, h: number, jag = 0, teeth = 9, phase = 0): Shape {
  const k = h / Math.hypot(r, h);
  return {
    f: (x, y, z) => {
      const dx = x - cx;
      const dy = y - cy;
      const frac = (z - zb) / h;
      let rr = r * (1 - frac);
      if (jag) {
        const a = (Math.atan2(dy, dx) / (Math.PI * 2)) * teeth + phase;
        const tri = 1 - 2 * Math.abs(a - Math.floor(a) - 0.5);
        rr *= 1 + jag * (tri - 0.5) * Math.max(0, 1 - frac * 1.6);
      }
      return Math.max((Math.hypot(dx, dy) - rr) * k, zb - z, z - (zb + h));
    },
    bbox: [[cx - r * (1 + jag), cy - r * (1 + jag), zb], [cx + r * (1 + jag), cy + r * (1 + jag), zb + h]],
  };
}

export function capsule(a: V3, b: V3, r: number): Shape {
  const ab: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ll = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  return {
    f: (x, y, z) => {
      const ax = x - a[0];
      const ay = y - a[1];
      const az = z - a[2];
      const t = Math.max(0, Math.min(1, (ax * ab[0] + ay * ab[1] + az * ab[2]) / ll));
      return Math.hypot(ax - ab[0] * t, ay - ab[1] * t, az - ab[2] * t) - r;
    },
    bbox: [
      [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r],
      [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r],
    ],
  };
}

/** Gable slope surface with the ridge running along X (unbounded half-space, inside = below). */
export function gableX(yc: number, halfW: number, zb: number, h: number): Fn {
  const k = 1 / Math.hypot(1 / halfW, 1 / h);
  return (_x, y, z) => (Math.abs(y - yc) / halfW + (z - zb) / h - 1) * k;
}

/** Gable roof prism along X. */
export function roofX(x0: number, x1: number, yc: number, halfW: number, zb: number, h: number): Shape {
  const g = gableX(yc, halfW, zb, h);
  return {
    f: (x, y, z) => Math.max(x0 - x, x - x1, zb - z, g(x, y, z)),
    bbox: [[x0, yc - halfW, zb], [x1, yc + halfW, zb + h]],
  };
}

/** Square pyramid. */
export function pyramid(cx: number, cy: number, zb: number, half: number, h: number): Shape {
  const k = 1 / Math.hypot(1 / half, 1 / h);
  return {
    f: (x, y, z) =>
      Math.max(zb - z, (Math.max(Math.abs(x - cx), Math.abs(y - cy)) / half + (z - zb) / h - 1) * k),
    bbox: [[cx - half, cy - half, zb], [cx + half, cy + half, zb + h]],
  };
}

export function intersect(a: Shape, b: Shape | Fn): Shape {
  if (typeof b === 'function') return { f: (x, y, z) => Math.max(a.f(x, y, z), b(x, y, z)), bbox: a.bbox };
  return {
    f: (x, y, z) => Math.max(a.f(x, y, z), b.f(x, y, z)),
    bbox: [
      [Math.max(a.bbox[0][0], b.bbox[0][0]), Math.max(a.bbox[0][1], b.bbox[0][1]), Math.max(a.bbox[0][2], b.bbox[0][2])],
      [Math.min(a.bbox[1][0], b.bbox[1][0]), Math.min(a.bbox[1][1], b.bbox[1][1]), Math.min(a.bbox[1][2], b.bbox[1][2])],
    ],
  };
}

export function subtract(a: Shape, b: Shape | Fn): Shape {
  const bf = typeof b === 'function' ? b : b.f;
  return { f: (x, y, z) => Math.max(a.f(x, y, z), -bf(x, y, z)), bbox: a.bbox };
}

/** Keep only the part above the ground plane. */
export function aboveGround(s: Shape): Shape {
  return {
    f: (x, y, z) => Math.max(s.f(x, y, z), -z),
    bbox: [[s.bbox[0][0], s.bbox[0][1], Math.max(0, s.bbox[0][2])], s.bbox[1]],
  };
}

export function part(shape: Shape, mat: MaterialKey | MatFn, opts: Omit<Part, 'f' | 'bbox' | 'mat'> = {}): Part {
  return { ...shape, mat, ...opts };
}

// ------------------------------------------------------------------ render

export interface Glow {
  /** Halo radius in pixels around emissive pixels. */
  radius: number;
  color?: string;
  strength?: number;
}

export interface GroundLight {
  x: number;
  y: number;
  r: number;
  strength?: number;
}

export interface RenderOpts {
  glow?: Glow;
  groundLights?: GroundLight[];
  groundShadow?: boolean;
  /** Draw dark lines where a near surface overlaps a far one. */
  innerLines?: boolean;
}

export interface Layer {
  img: Img;
  /** Pixel inside the image that sits on the object's world origin. */
  anchor: [number, number];
}

export interface Rendered {
  base: Layer;
  light?: Layer;
  shadow?: Layer;
  /** Window glass, grey; the game tints it with the sky colour of the moment. */
  sky?: Layer;
  /** Pixels whose surface faces up (used as a mask for ground shadows). */
  topMask?: Uint8Array;
  depth: Float32Array;
  bounds: { x0: number; y0: number; w: number; h: number; minZ: number; maxZ: number };
}

const STEP = 0.25;

function insideIndex(parts: Part[], x: number, y: number, z: number, onlyCasters = false): number {
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (onlyCasters && p.castShadow === false) continue;
    const b = p.bbox;
    if (x < b[0][0] - 0.5 || y < b[0][1] - 0.5 || z < b[0][2] - 0.5) continue;
    if (x > b[1][0] + 0.5 || y > b[1][1] + 0.5 || z > b[1][2] + 0.5) continue;
    if (p.f(x, y, z) < 0) return i;
  }
  return -1;
}

function gradient(f: Fn, x: number, y: number, z: number): V3 {
  const e = 0.02;
  return normalize([
    f(x + e, y, z) - f(x - e, y, z),
    f(x, y + e, z) - f(x, y - e, z),
    f(x, y, z + e) - f(x, y, z - e),
  ]);
}

function occluded(parts: Part[], p: V3, maxZ: number): boolean {
  const maxS = (maxZ - p[2]) / LIGHT[2] + 1;
  for (let s = 0.75; s < maxS; s += 0.5) {
    if (insideIndex(parts, p[0] + LIGHT[0] * s, p[1] + LIGHT[1] * s, p[2] + LIGHT[2] * s, true) >= 0) return true;
  }
  return false;
}

function shadeIndex(intensity: number): number {
  if (intensity < 0.36) return 1;
  if (intensity < 0.55) return 2;
  if (intensity < 0.8) return 3;
  return 4;
}

export function render(parts: Part[], opts: RenderOpts = {}): Rendered {
  let minSX = Infinity, maxSX = -Infinity, minSY = Infinity, maxSY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const p of parts) {
    const [a, b] = p.bbox;
    minZ = Math.min(minZ, a[2]);
    maxZ = Math.max(maxZ, b[2]);
    for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) {
      const [sx, sy] = toScreen(x, y, z);
      minSX = Math.min(minSX, sx); maxSX = Math.max(maxSX, sx);
      minSY = Math.min(minSY, sy); maxSY = Math.max(maxSY, sy);
    }
  }
  const x0 = Math.floor(minSX) - 1;
  const y0 = Math.floor(minSY) - 1;
  const W = Math.ceil(maxSX) + 1 - x0;
  const H = Math.ceil(maxSY) + 1 - y0;
  const N = W * H;

  const mat: (MaterialKey | null)[] = new Array(N).fill(null);
  const idx = new Int8Array(N);
  const depth = new Float32Array(N).fill(-Infinity);
  const topMask = new Uint8Array(N);

  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const sx = x0 + px + 0.5;
      const sy = y0 + py + 0.5;
      const X0 = sy + sx / 2;
      const Y0 = sy - sx / 2;
      let hit = NaN;
      for (let t = maxZ + STEP; t >= minZ - STEP; t -= STEP) {
        if (insideIndex(parts, X0 + t, Y0 + t, t) >= 0) { hit = t; break; }
      }
      if (Number.isNaN(hit)) continue;
      let lo = hit, hi = hit + STEP;
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        if (insideIndex(parts, X0 + mid, Y0 + mid, mid) >= 0) lo = mid; else hi = mid;
      }
      const p: V3 = [X0 + lo, Y0 + lo, lo];
      // The surface we hit belongs to the part we are least deep inside.
      let best = -1, bestF = -Infinity;
      for (let i = 0; i < parts.length; i++) {
        const v = parts[i].f(p[0], p[1], p[2]);
        if (v < 0 && v > bestF) { bestF = v; best = i; }
      }
      if (best < 0) continue;
      const prt = parts[best];
      const n = gradient(prt.f, p[0], p[1], p[2]);
      let out = typeof prt.mat === 'function' ? prt.mat(p, n) : prt.mat;
      if (typeof out === 'string') out = { m: out };
      let m = out.m;
      if (prt.snowCap && n[2] > 0.8 && !('light' in MATERIALS[m])) m = 'snow';

      const lambert = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const lit = lambert > 0 && !occluded(parts, [p[0] + n[0] * 0.3, p[1] + n[1] * 0.3, p[2] + n[2] * 0.3], maxZ);
      let intensity = 0.3 + 0.7 * lambert * (lit ? 1 : 0.35);
      if (prt.dither) intensity += (bayer(px, py) - 0.5) * 0.12;
      const k = py * W + px;
      mat[k] = m;
      const unlit = 'sky' in MATERIALS[m];
      idx[k] = Math.max(0, Math.min(4, (unlit ? 2 : shadeIndex(intensity)) + (out.shift ?? 0)));
      depth[k] = lo;
      if (n[2] > 0.5) topMask[k] = 1;
    }
  }

  // Outlines: silhouette edge, and optional lines where a near surface sits over a far one.
  const finalIdx = Int8Array.from(idx);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const k = py * W + px;
      if (!mat[k]) continue;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const qx = px + dx, qy = py + dy;
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) { edge = true; break; }
        const q = qy * W + qx;
        if (!mat[q]) { edge = true; break; }
        if (opts.innerLines && depth[q] < depth[k] - 5) { edge = true; break; }
      }
      if (edge) finalIdx[k] = 0;
    }
  }

  const base = new Img(W, H);
  let sky: Img | null = null;
  for (let k = 0; k < N; k++) {
    const m = mat[k];
    if (!m) continue;
    if ('sky' in MATERIALS[m]) {
      sky ??= new Img(W, H);
      sky.set(k % W, Math.floor(k / W), rampColor(MATERIALS[m].ramp, idx[k]));
      continue;
    }
    base.set(k % W, Math.floor(k / W), rampColor(MATERIALS[m].ramp, finalIdx[k]));
  }

  const result: Rendered = {
    base: { img: base, anchor: [-x0, -y0] },
    topMask,
    depth,
    bounds: { x0, y0, w: W, h: H, minZ, maxZ },
  };
  if (sky) result.sky = { img: sky, anchor: [-x0, -y0] };

  // ---- night light layer (drawn additively)
  const emissive: number[] = [];
  for (let k = 0; k < N; k++) {
    const m = mat[k];
    if (m && 'light' in MATERIALS[m]) emissive.push(k);
  }
  if (emissive.length || opts.groundLights?.length) {
    const R = opts.glow?.radius ?? 0;
    let lx0 = x0 - R, ly0 = y0 - R, lx1 = x0 + W + R, ly1 = y0 + H + R;
    for (const g of opts.groundLights ?? []) {
      lx0 = Math.min(lx0, Math.floor(g.x - g.y - 2 * g.r) - 1);
      lx1 = Math.max(lx1, Math.ceil(g.x - g.y + 2 * g.r) + 1);
      ly0 = Math.min(ly0, Math.floor((g.x + g.y) / 2 - g.r) - 1);
      ly1 = Math.max(ly1, Math.ceil((g.x + g.y) / 2 + g.r) + 1);
    }
    const LW = lx1 - lx0, LH = ly1 - ly0;
    const light = new Img(LW, LH);
    const glowRgb: RGB = rampColor('warm', 2);
    const strength = opts.glow?.strength ?? 1;
    const acc = new Float32Array(LW * LH);

    if (R > 0) {
      for (let ly = 0; ly < LH; ly++) {
        for (let lx = 0; lx < LW; lx++) {
          const sx = lx + lx0, sy = ly + ly0;
          let best = Infinity;
          for (const k of emissive) {
            const ex = (k % W) + x0, ey = Math.floor(k / W) + y0;
            const d = Math.hypot(ex - sx, ey - sy);
            if (d < best) best = d;
          }
          if (best > R) continue;
          const f = 1 - best / R;
          // quantised halo bands, softened with dithering at the band edges
          const v = f + (bayer(lx, ly) - 0.5) * 0.15;
          acc[ly * LW + lx] = v > 0.66 ? 0.32 : v > 0.33 ? 0.18 : v > 0.05 ? 0.08 : 0;
        }
      }
    }
    for (const g of opts.groundLights ?? []) {
      for (let ly = 0; ly < LH; ly++) {
        for (let lx = 0; lx < LW; lx++) {
          const sx = lx + lx0 + 0.5, sy = ly + ly0 + 0.5;
          const X = sy + sx / 2, Y = sy - sx / 2;
          const d = Math.hypot(X - g.x, Y - g.y) / g.r;
          if (d >= 1) continue;
          const v = 1 - d + (bayer(lx, ly) - 0.5) * 0.2;
          const a = (v > 0.6 ? 0.22 : v > 0.3 ? 0.12 : v > 0 ? 0.05 : 0) * (g.strength ?? 1);
          acc[ly * LW + lx] = Math.max(acc[ly * LW + lx], a);
        }
      }
    }
    for (let k = 0; k < LW * LH; k++) {
      if (acc[k] > 0) light.set(k % LW, Math.floor(k / LW), glowRgb, Math.round(acc[k] * strength * 255));
    }
    for (const k of emissive) {
      const m = mat[k]!;
      const lr = (MATERIALS[m] as { light: 'warm' }).light;
      const lx = (k % W) + x0 - lx0, ly = Math.floor(k / W) + y0 - ly0;
      light.set(lx, ly, rampColor(lr, Math.max(2, Math.min(4, idx[k] + 1))));
    }
    result.light = { img: light, anchor: [-lx0, -ly0] };
  }

  // ---- cast shadow on the ground plane (z = 0)
  const casters = parts.filter((p) => p.castShadow !== false);
  if (opts.groundShadow && casters.length) {
    let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity, top = 0;
    for (const p of casters) {
      gx0 = Math.min(gx0, p.bbox[0][0]); gy0 = Math.min(gy0, p.bbox[0][1]);
      gx1 = Math.max(gx1, p.bbox[1][0]); gy1 = Math.max(gy1, p.bbox[1][1]);
      top = Math.max(top, p.bbox[1][2]);
    }
    const reach = top / LIGHT[2];
    gx0 = Math.min(gx0, gx0 - LIGHT[0] * reach); gx1 = Math.max(gx1, gx1 - LIGHT[0] * reach);
    gy0 = Math.min(gy0, gy0 - LIGHT[1] * reach); gy1 = Math.max(gy1, gy1 - LIGHT[1] * reach);
    let sx0 = Infinity, sx1 = -Infinity, sy0 = Infinity, sy1 = -Infinity;
    for (const x of [gx0, gx1]) for (const y of [gy0, gy1]) {
      const [a, b] = toScreen(x, y, 0);
      sx0 = Math.min(sx0, a); sx1 = Math.max(sx1, a); sy0 = Math.min(sy0, b); sy1 = Math.max(sy1, b);
    }
    const ox = Math.floor(sx0) - 1, oy = Math.floor(sy0) - 1;
    const SW = Math.ceil(sx1) + 1 - ox, SH = Math.ceil(sy1) + 1 - oy;
    const shadow = new Img(SW, SH);
    for (let py = 0; py < SH; py++) {
      for (let px = 0; px < SW; px++) {
        const sx = ox + px + 0.5, sy = oy + py + 0.5;
        const X = sy + sx / 2, Y = sy - sx / 2;
        if (X < gx0 || X > gx1 || Y < gy0 || Y > gy1) continue;
        for (let s = 0.25; s < reach + 1; s += 0.5) {
          if (insideIndex(casters, X + LIGHT[0] * s, Y + LIGHT[1] * s, LIGHT[2] * s) >= 0) {
            shadow.set(px, py, [255, 255, 255]);
            break;
          }
        }
      }
    }
    result.shadow = { img: shadow, anchor: [-ox, -oy] };
  }

  return result;
}

// ------------------------------------------------------------------ rotation

/**
 * Rotate an object's parts by r quarter turns inside its footprint (W x D world units, before
 * rotation). The light stays where it is, so a rotated sprite is shaded like every other one.
 * Footprint becomes D x W for odd r.
 */
export function rotateParts(parts: Part[], r: 0 | 1 | 2 | 3, W: number, D: number): Part[] {
  if (r === 0) return parts;
  const inv = (x: number, y: number): [number, number] =>
    r === 1 ? [y, D - x] : r === 2 ? [W - x, D - y] : [W - y, x];
  const fwd = (x: number, y: number): [number, number] =>
    r === 1 ? [D - y, x] : r === 2 ? [W - x, D - y] : [y, W - x];
  const invN = (x: number, y: number): [number, number] => (r === 1 ? [y, -x] : r === 2 ? [-x, -y] : [-y, x]);
  return parts.map((pt) => {
    const [a, b] = pt.bbox;
    const corners = [fwd(a[0], a[1]), fwd(b[0], a[1]), fwd(a[0], b[1]), fwd(b[0], b[1])];
    const bbox: [V3, V3] = [
      [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1])), a[2]],
      [Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1])), b[2]],
    ];
    const mat = pt.mat;
    return {
      ...pt,
      bbox,
      f: (x: number, y: number, z: number) => {
        const [ox, oy] = inv(x, y);
        return pt.f(ox, oy, z);
      },
      mat: typeof mat === 'function'
        ? (p: V3, n: V3) => {
            const [ox, oy] = inv(p[0], p[1]);
            const [nx, ny] = invN(n[0], n[1]);
            return mat([ox, oy, p[2]], [nx, ny, n[2]]);
          }
        : mat,
    };
  });
}

/** Where a point in the original footprint ends up after r quarter turns. */
export function rotatePoint(x: number, y: number, r: 0 | 1 | 2 | 3, W: number, D: number): [number, number] {
  return r === 0 ? [x, y] : r === 1 ? [D - y, x] : r === 2 ? [W - x, D - y] : [y, W - x];
}
