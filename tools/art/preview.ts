// Composes a sample village from the generated sprites (day / dusk / night)
// so the art style can be judged before the real renderer exists.
//   node tools/art/preview.ts
import { readFileSync } from 'node:fs';
import { Img, blit, bayer, crop, hexToRgb, multiply, rng, scaleNearest, type RGB } from '../pixel/image.ts';
import { buildAll } from './build.ts';

const SPR = 'public/assets/sprites';
const OUT = 'docs/style-test';
const W = 270, H = 480; // portrait phone: 1 art px = 4 device px on a 1080x1920 screen

type Manifest = {
  character: { file: string };
  ornaments: Record<string, { file: string }>;
  star: { file: string };
  objects: Record<string, {
    footprint: [number, number];
    base: { file: string; anchor: [number, number] };
    light?: { file: string; anchor: [number, number] };
    shadow?: { file: string; anchor: [number, number] };
    topMask?: { file: string; anchor: [number, number] };
    ornamentSlots?: [number, number][];
    starAt?: [number, number];
  }>;
};

function load(file: string): Img {
  // tiny PNG decoder via the encoder's inverse is overkill; use zlib directly
  return decodePNG(readFileSync(`${SPR}/${file}`));
}

import { inflateSync } from 'node:zlib';
function decodePNG(buf: Buffer): Img {
  let p = 8;
  let w = 0, h = 0;
  const idat: Buffer[] = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const img = new Img(w, h);
  const stride = w * 4;
  const prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = new Uint8Array(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0, b = prev[x], c = x >= 4 ? prev[x - 4] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c; const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
    img.data.set(cur, y * stride);
    prev.set(cur);
  }
  return img;
}

// ------------------------------------------------------------ sample layout
const ORIGIN: [number, number] = [135, 196]; // screen position of the island's top corner
const tileToScreen = (i: number, j: number): [number, number] => [Math.round(ORIGIN[0] + (i - j) * 16), Math.round(ORIGIN[1] + (i + j) * 8)];

const PLACED: { key: string; at: [number, number] }[] = [
  { key: 'pine_large', at: [0, 0] },
  { key: 'pine_small', at: [1, 0] },
  { key: 'pine_large', at: [3, 0] },
  { key: 'pine_large', at: [0, 3] },
  { key: 'pine_small', at: [0, 5] },
  { key: 'cabin', at: [5, 0] },
  { key: 'wish_tree', at: [2, 3] },
  { key: 'lamp', at: [4, 3] },
  { key: 'lamp', at: [1, 6] },
  { key: 'snowman', at: [6, 5] },
  { key: 'gift_red', at: [1, 5] },
  { key: 'gift_green', at: [4, 4] },
  { key: 'pine_small', at: [7, 6] },
  { key: 'pine_large', at: [5, 7] },
];
const CHARACTER = { at: [4.6, 5.6] as [number, number], row: 0, frame: 0 };
const ORNAMENTS = 14;

// ------------------------------------------------------------ environment
interface Env {
  name: string;
  sky: string[]; // top -> horizon
  mountainsFar: [string, string];
  mountainsNear: [string, string];
  mist: string;
  cloud: [string, string];
  tint: [number, number, number];
  lights: number; // 0..1
  stars: boolean;
  flake: string;
}

const ENVS: Env[] = [
  {
    name: 'day',
    sky: ['#7ea6d4', '#94b7de', '#aac6e6', '#c0d5ec', '#d6e3f2', '#e8eff8'],
    mountainsFar: ['#b2c6e0', '#e6eef8'],
    mountainsNear: ['#93abcf', '#d8e4f2'],
    mist: '#e9f0f8',
    cloud: ['#ffffff', '#dbe5f2'],
    tint: [1, 1, 1],
    lights: 0,
    stars: false,
    flake: '#ffffff',
  },
  {
    name: 'dusk',
    sky: ['#3a3f7a', '#5d4d8c', '#8a5a92', '#c06a84', '#e8896e', '#f6b77a'],
    mountainsFar: ['#7a5f8e', '#c79aa8'],
    mountainsNear: ['#5c4a7a', '#a8849e'],
    mist: '#c89aa0',
    cloud: ['#f2c2b4', '#c896a6'],
    tint: [0.86, 0.7, 0.8],
    lights: 0.6,
    stars: false,
    flake: '#ffe8e0',
  },
  {
    name: 'night',
    sky: ['#0a0f2c', '#101839', '#16214a', '#1d2a58', '#253466', '#2e3e72'],
    mountainsFar: ['#232c5a', '#3d4b80'],
    mountainsNear: ['#1a2149', '#334173'],
    mist: '#1e2752',
    cloud: ['#38457c', '#28335f'],
    tint: [0.34, 0.38, 0.64],
    lights: 1,
    stars: true,
    flake: '#dfe8ff',
  },
];

function drawSky(img: Img, env: Env): void {
  const bands = env.sky.map(hexToRgb);
  const horizon = 200;
  for (let y = 0; y < H; y++) {
    const t = Math.min(0.999, y / horizon) * (bands.length - 1);
    const i = Math.floor(t);
    const f = t - i;
    for (let x = 0; x < W; x++) {
      const c = f > bayer(x, y) && i + 1 < bands.length ? bands[i + 1] : bands[i];
      img.set(x, y, c);
    }
  }
  if (env.stars) {
    const r = rng(7);
    for (let k = 0; k < 90; k++) {
      const x = Math.floor(r() * W), y = Math.floor(r() * 170);
      const big = r() < 0.12;
      const c = hexToRgb(r() < 0.3 ? '#fff3b0' : '#e6ecff');
      img.set(x, y, c);
      if (big) { img.set(x - 1, y, hexToRgb('#7d8cc4')); img.set(x + 1, y, hexToRgb('#7d8cc4')); img.set(x, y - 1, hexToRgb('#7d8cc4')); img.set(x, y + 1, hexToRgb('#7d8cc4')); }
    }
    // moon
    const [mx, my, mr] = [214, 46, 10];
    for (let y = -mr - 4; y <= mr + 4; y++) for (let x = -mr - 4; x <= mr + 4; x++) {
      const d = Math.hypot(x, y);
      if (d <= mr) {
        const crater = Math.hypot(x + 3, y + 2) < 2.5 || Math.hypot(x - 4, y + 4) < 1.6 || Math.hypot(x - 1, y - 5) < 1.8;
        img.set(mx + x, my + y, hexToRgb(crater ? '#d9dcc8' : d > mr - 1.2 ? '#e8e6cf' : '#fbf8e4'));
      } else if (d <= mr + 4 && bayer(x, y) < 0.35 * (1 - (d - mr) / 4)) {
        img.set(mx + x, my + y, hexToRgb('#3c4a80'));
      }
    }
  }
}

function drawMountains(img: Img, env: Env): void {
  const ridge = (base: number, amp: number, seed: number, cols: [string, string]) => {
    const [body, cap] = cols.map(hexToRgb) as [RGB, RGB];
    const r = rng(seed);
    const peaks = Array.from({ length: 6 }, (_, k) => ({ x: k * 56 + r() * 40 - 20, h: amp * (0.5 + r() * 0.5) }));
    for (let x = 0; x < W; x++) {
      let top = 0;
      for (const p of peaks) top = Math.max(top, p.h - Math.abs(x - p.x) * 0.55);
      top += Math.sin(x * 0.3 + seed) * 1.2;
      const yTop = Math.round(base - Math.max(0, top));
      for (let y = yTop; y < H; y++) {
        const snow = y < yTop + Math.max(2, top * 0.35) - (x % 3 === 0 ? 1 : 0);
        img.set(x, y, snow ? cap : body);
      }
    }
  };
  ridge(236, 60, 3, env.mountainsFar);
  ridge(254, 44, 11, env.mountainsNear);
  const mist = hexToRgb(env.mist);
  for (let y = 248; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = Math.min(1, (y - 248) / 36);
      if (t > bayer(x, y)) img.set(x, y, mist);
    }
  }
  // a sea of clouds below the floating island
  const [cloudHi, cloudLo] = env.cloud.map(hexToRgb) as [RGB, RGB];
  const r = rng(21);
  for (let k = 0; k < 26; k++) {
    const cx = r() * (W + 40) - 20, cy = 330 + r() * 130, rad = 10 + r() * 16;
    for (let y = -rad; y <= 0; y++) for (let x = -rad * 1.8; x <= rad * 1.8; x++) {
      if ((x / 1.8) ** 2 + y * y > rad * rad) continue;
      const px = Math.round(cx + x), py = Math.round(cy + y);
      img.set(px, py, y > -rad * 0.35 ? cloudLo : cloudHi);
    }
  }
}

function snowfall(img: Img, env: Env, seed: number): void {
  const r = rng(seed);
  const c = hexToRgb(env.flake);
  const dim = hexToRgb(env.name === 'night' ? '#8b98c8' : '#cfdcee');
  for (let k = 0; k < 110; k++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * H);
    const size = r();
    if (size < 0.55) img.set(x, y, dim);
    else if (size < 0.88) { img.set(x, y, c); img.set(x + 1, y, c); img.set(x, y + 1, c); img.set(x + 1, y + 1, c); }
    else { img.set(x, y, c); img.set(x - 1, y, c); img.set(x + 1, y, c); img.set(x, y - 1, c); img.set(x, y + 1, c); }
  }
}

function compose(m: Manifest, env: Env): Img {
  const canvas = new Img(W, H);
  drawSky(canvas, env);
  drawMountains(canvas, env);

  const world = new Img(W, H);
  const isl = m.objects.island_8x8;
  const islImg = load(isl.base.file);
  const ix = ORIGIN[0] - isl.base.anchor[0], iy = ORIGIN[1] - isl.base.anchor[1];
  blit(world, islImg, ix, iy);
  const top = load(isl.topMask!.file);

  // ground shadows, clipped to the island's top surface
  const shadow = new Img(W, H);
  const draw = PLACED.map((p) => ({ ...p, o: m.objects[p.key] }));
  for (const d of draw) {
    if (!d.o.shadow) continue;
    const [sx, sy] = tileToScreen(d.at[0], d.at[1]);
    blit(shadow, load(d.o.shadow.file), sx - d.o.shadow.anchor[0], sy - d.o.shadow.anchor[1]);
  }
  const [cx, cy] = tileToScreen(CHARACTER.at[0], CHARACTER.at[1]);
  for (let dx = -4; dx <= 4; dx++) for (let dy = -1; dy <= 1; dy++) if (Math.abs(dx) / 4.5 + Math.abs(dy) / 1.6 < 1) shadow.set(cx + dx, cy + dy, [0, 0, 0]);
  const shade = hexToRgb('#8ea2d2'); // shadow masks are white; only their alpha is used here
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!shadow.alpha(x, y) || !top.alpha(x - ix, y - iy)) continue;
    const i = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) world.data[i + c] = world.data[i + c] * 0.35 + shade[c] * 0.65;
  }

  // objects back-to-front
  type Item = { depth: number; draw: () => void };
  const items: Item[] = draw.map((d) => {
    const [sx, sy] = tileToScreen(d.at[0], d.at[1]);
    return {
      depth: d.at[0] + d.o.footprint[0] / 2 + d.at[1] + d.o.footprint[1] / 2,
      draw: () => blit(world, load(d.o.base.file), sx - d.o.base.anchor[0], sy - d.o.base.anchor[1]),
    };
  });
  const sheet = load(m.character.file);
  const frame = crop(sheet, CHARACTER.frame * 16, CHARACTER.row * 24, 16, 24);
  items.push({ depth: CHARACTER.at[0] + CHARACTER.at[1], draw: () => blit(world, frame, cx - 8, cy - 23) });
  items.sort((a, b) => a.depth - b.depth);
  for (const it of items) it.draw();

  // wish tree decorations
  const tree = PLACED.find((p) => p.key === 'wish_tree')!;
  const [tx, ty] = tileToScreen(tree.at[0], tree.at[1]);
  const treeO = m.objects.wish_tree;
  const colors = ['red', 'gold', 'blue', 'silver'] as const;
  const ornImgs = colors.map((c) => load(m.ornaments[c].file));
  const ornAt = treeO.ornamentSlots!.slice(0, ORNAMENTS).map(([ox, oy], k) => ({ x: tx + ox - 1, y: ty + oy - 1, img: ornImgs[k % 4] }));
  for (const o of ornAt) blit(world, o.img, o.x, o.y);
  const starImg = load(m.star.file);
  const sAt = [tx + treeO.starAt![0] - 3, ty + treeO.starAt![1] - 4];
  blit(world, starImg, sAt[0], sAt[1]);

  multiply(world, env.tint);
  blit(canvas, world, 0, 0);

  if (env.lights > 0) {
    const light = new Img(W, H);
    for (const d of draw) {
      if (!d.o.light) continue;
      const [sx, sy] = tileToScreen(d.at[0], d.at[1]);
      blit(light, load(d.o.light.file), sx - d.o.light.anchor[0], sy - d.o.light.anchor[1]);
    }
    // ornaments and star glow at night
    for (const o of ornAt) blit(light, o.img, o.x, o.y, 'normal', 0.9);
    blit(light, starImg, sAt[0], sAt[1]);
    const halo = hexToRgb('#f59f3f');
    for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
      const d = Math.hypot(x, y) / 9 + (bayer(x, y) - 0.5) * 0.15;
      if (d < 1 && !starImg.alpha(x + 3, y + 3)) light.set(sAt[0] + 3 + x, sAt[1] + 3 + y, halo, d < 0.5 ? 70 : 30);
    }
    blit(canvas, light, 0, 0, 'add', env.lights);
  }
  snowfall(canvas, env, 99);
  return canvas;
}

const m = buildAll() as Manifest;
for (const env of ENVS) {
  const img = compose(m, env);
  scaleNearest(img, 4).save(`${OUT}/${env.name}.png`);
  // close-up of the village centre
  scaleNearest(crop(img, 25, 120, 220, 220), 5).save(`${OUT}/${env.name}-closeup.png`);
}
console.log('preview written to', OUT);
