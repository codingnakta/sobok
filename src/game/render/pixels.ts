// Helpers for building small pixel textures at runtime.
import { Texture } from 'pixi.js';

export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
export const bayer = (x: number, y: number): number => (BAYER4[y & 3][x & 3] + 0.5) / 16;

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PixelCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  img: ImageData;
  set(x: number, y: number, r: number, g: number, b: number, a?: number): void;
  commit(): void;
}

export function pixelCanvas(w: number, h: number): PixelCanvas {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(canvas.width, canvas.height);
  return {
    canvas,
    ctx,
    img,
    set(x, y, r, g, b, a = 255) {
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;
      const i = (y * canvas.width + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = a;
    },
    commit() {
      ctx.putImageData(img, 0, 0);
    },
  };
}

export function toTexture(pc: PixelCanvas): Texture {
  pc.commit();
  const t = Texture.from(pc.canvas);
  t.source.scaleMode = 'nearest';
  return t;
}

/** Same tile partition rule as the sprite generator: no gaps, no overlaps. */
export function inTile(px: number, py: number, w: number, d: number): boolean {
  // px, py are pixel coordinates relative to the top corner of tile (0,0)
  const sx = px + 0.5, sy = py + 0.5;
  const i = (sx / 16 + sy / 8) / 2;
  const j = (sy / 8 - sx / 16) / 2;
  return i > 0 && j > 0 && i < w && j < d;
}

export function tileIndexAt(px: number, py: number): [number, number] {
  const sx = px + 0.5, sy = py + 0.5;
  return [Math.floor((sx / 16 + sy / 8) / 2), Math.floor((sy / 8 - sx / 16) / 2)];
}

/** Diamond covering a w x d footprint: filled body + 1px rim. Origin = top corner. */
export function footprintTexture(w: number, d: number): { texture: Texture; ox: number } {
  const W = (w + d) * 16, H = (w + d) * 8;
  const ox = d * 16; // pixel x of the footprint's top corner inside the texture
  const pc = pixelCanvas(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inTile(x - ox, y, w, d)) continue;
      const edge = !inTile(x - ox + 1, y, w, d) || !inTile(x - ox - 1, y, w, d) || !inTile(x - ox, y + 1, w, d) || !inTile(x - ox, y - 1, w, d);
      pc.set(x, y, 255, 255, 255, edge ? 230 : 90);
    }
  return { texture: toTexture(pc), ox };
}

/** Thin tile grid over a w x d island. Origin = top corner. */
export function gridTexture(w: number, d: number): { texture: Texture; ox: number } {
  const W = (w + d) * 16, H = (w + d) * 8;
  const ox = d * 16;
  const pc = pixelCanvas(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [i, j] = tileIndexAt(x - ox, y);
      if (i < 0 || j < 0 || i >= w || j >= d) continue;
      const [ri, rj] = tileIndexAt(x - ox + 1, y);
      const [bi, bj] = tileIndexAt(x - ox, y + 1);
      if (ri !== i || rj !== j || bi !== i || bj !== j) pc.set(x, y, 120, 140, 200, 110);
    }
  return { texture: toTexture(pc), ox };
}

export function ellipseTexture(rx: number, ry: number): Texture {
  const pc = pixelCanvas(rx * 2 + 1, ry * 2 + 1);
  for (let y = -ry; y <= ry; y++)
    for (let x = -rx; x <= rx; x++)
      if ((x / (rx + 0.5)) ** 2 + (y / (ry + 0.5)) ** 2 < 1) pc.set(x + rx, y + ry, 255, 255, 255);
  return toTexture(pc);
}

export function solidTexture(w: number, h: number): Texture {
  const pc = pixelCanvas(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pc.set(x, y, 255, 255, 255);
  return toTexture(pc);
}
