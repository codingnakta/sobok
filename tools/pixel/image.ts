// Small RGBA image helper used by the art tools.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { encodePNG } from './png.ts';

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export class Img {
  w: number;
  h: number;
  data: Uint8ClampedArray;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  set(x: number, y: number, rgb: RGB, a = 255): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = rgb[0];
    this.data[i + 1] = rgb[1];
    this.data[i + 2] = rgb[2];
    this.data[i + 3] = a;
  }

  alpha(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w + x) * 4 + 3];
  }

  save(path: string): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, encodePNG(this.w, this.h, this.data));
  }
}

export type BlendMode = 'normal' | 'add';

/** Draw src onto dst at integer offset. */
export function blit(dst: Img, src: Img, dx: number, dy: number, mode: BlendMode = 'normal', opacity = 1): void {
  for (let y = 0; y < src.h; y++) {
    const ty = y + dy;
    if (ty < 0 || ty >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const tx = x + dx;
      if (tx < 0 || tx >= dst.w) continue;
      const si = (y * src.w + x) * 4;
      const a = (src.data[si + 3] / 255) * opacity;
      if (a <= 0) continue;
      const di = (ty * dst.w + tx) * 4;
      if (mode === 'add') {
        dst.data[di] += src.data[si] * a;
        dst.data[di + 1] += src.data[si + 1] * a;
        dst.data[di + 2] += src.data[si + 2] * a;
      } else {
        const da = dst.data[di + 3] / 255;
        const oa = a + da * (1 - a);
        for (let c = 0; c < 3; c++) {
          dst.data[di + c] = oa > 0 ? (src.data[si + c] * a + dst.data[di + c] * da * (1 - a)) / oa : 0;
        }
        dst.data[di + 3] = oa * 255;
      }
    }
  }
}

/** Multiply every pixel's colour by a tint (0..1 per channel). */
export function multiply(img: Img, tint: [number, number, number]): void {
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] *= tint[0];
    img.data[i + 1] *= tint[1];
    img.data[i + 2] *= tint[2];
  }
}

export function scaleNearest(img: Img, k: number): Img {
  const out = new Img(img.w * k, img.h * k);
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const si = (Math.floor(y / k) * img.w + Math.floor(x / k)) * 4;
      const di = (y * out.w + x) * 4;
      out.data[di] = img.data[si];
      out.data[di + 1] = img.data[si + 1];
      out.data[di + 2] = img.data[si + 2];
      out.data[di + 3] = img.data[si + 3];
    }
  }
  return out;
}

export function flipX(img: Img): Img {
  const out = new Img(img.w, img.h);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const si = (y * img.w + x) * 4;
      const di = (y * img.w + (img.w - 1 - x)) * 4;
      for (let c = 0; c < 4; c++) out.data[di + c] = img.data[si + c];
    }
  }
  return out;
}

export function crop(img: Img, x0: number, y0: number, w: number, h: number): Img {
  const out = new Img(w, h);
  blit(out, img, -x0, -y0);
  return out;
}

// ---- deterministic noise helpers ----
export function hash2(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
export function bayer(x: number, y: number): number {
  return (BAYER4[y & 3][x & 3] + 0.5) / 16;
}
