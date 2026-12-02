// App icon: a snowy wish tree under a night sky, drawn at 64x64 and scaled up
// with whole-pixel steps so it stays crisp.   node tools/art/icon.ts
import { mkdirSync, readFileSync } from 'node:fs';
import { Img, bayer, blit, crop, hexToRgb, rng, scaleNearest, type RGB } from '../pixel/image.ts';
import { decodePNG } from '../pixel/png.ts';
import { cone, cylinder, part, render, type MatFn, type Part } from '../pixel/iso.ts';
import { hash2 } from '../pixel/image.ts';

/** A taller, fuller pine than the village one, sized to fill the icon. */
function iconTree(): { img: Img; anchor: [number, number] } {
  const c = 8;
  const tiers = [
    { zb: 3, r: 12.5, h: 15 },
    { zb: 12, r: 10.2, h: 14 },
    { zb: 21, r: 7.8, h: 13 },
    { zb: 29, r: 5.4, h: 11 },
  ];
  const parts: Part[] = [part(cylinder(c, c, 2, 0, 5), 'wood')];
  tiers.forEach((t, i) => {
    const phase = hash2(i, 4) * 3;
    const mat: MatFn = (p) => {
      const frac = (p[2] - t.zb) / t.h;
      const a = Math.atan2(p[1] - c, p[0] - c);
      const line = 0.42 + 0.14 * Math.sin(a * 5 + phase * 2) + 0.06 * Math.sin(a * 13 + phase);
      if (frac > line) return 'snow';
      return { m: 'pine', shift: frac < 0.16 ? -1 : 0 };
    };
    parts.push(part(cone(c, c, t.zb, t.r, t.h, 0.3, 10, phase), mat));
  });
  const out = render(parts, { innerLines: true });
  return { img: out.base.img, anchor: out.base.anchor };
}

const SPR = 'public/assets/sprites';
const N = 64;
const load = (f: string) => decodePNG(readFileSync(`${SPR}/${f}`));
const manifest = JSON.parse(readFileSync(`${SPR}/manifest.json`, 'utf8'));

function scene(): Img {
  const img = new Img(N, N);
  // sky: dithered night gradient
  const sky = ['#0a0f2c', '#111a3d', '#18234e', '#202d5e', '#2a3a6e'].map(hexToRgb);
  for (let y = 0; y < N; y++) {
    const t = Math.min(0.999, y / 48) * (sky.length - 1);
    const i = Math.floor(t), f = t - i;
    for (let x = 0; x < N; x++) img.set(x, y, f > bayer(x, y) && i + 1 < sky.length ? sky[i + 1] : sky[i]);
  }
  // stars
  const r = rng(5);
  for (let k = 0; k < 16; k++) {
    const x = Math.floor(r() * N), y = Math.floor(r() * 30);
    img.set(x, y, hexToRgb(r() < 0.3 ? '#fff3b0' : '#cfd8ff'));
  }
  for (const [x, y] of [[9, 9], [52, 14]] as const) {
    img.set(x, y, hexToRgb('#ffffff'));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) img.set(x + dx, y + dy, hexToRgb('#7d8cc4'));
  }

  // snow hill
  const hill: RGB[] = ['#eef3fb', '#c4d2ec', '#6e80b5'].map(hexToRgb);
  for (let y = 44; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const top = 47 + ((x - 32) / 32) ** 2 * 9;
      if (y < Math.round(top)) continue;
      const depth = y - top;
      img.set(x, y, depth < 1 ? hill[0] : depth < 6 ? (bayer(x, y) < 0.35 ? hill[1] : hill[0]) : hill[1]);
    }
  }

  // tree, lit a little for night
  const tree = iconTree();
  const pine = tree.img;
  const tint = [0.86, 0.9, 1.0];
  for (let k = 0; k < pine.data.length; k += 4) {
    pine.data[k] *= tint[0];
    pine.data[k + 1] *= tint[1];
    pine.data[k + 2] *= tint[2];
  }
  const anchor = tree.anchor;
  const baseX = 32, baseY = 57;
  const px = baseX - anchor[0], py = baseY - (anchor[1] + 8);
  blit(img, pine, px, py);

  // ornaments: glowing dots on green needles
  const colors = ['#ff6a5a', '#ffd36b', '#8fc0ff', '#ffffff'].map(hexToRgb);
  const green = (x: number, y: number) => {
    const i = (y * N + x) * 4;
    return img.data[i + 1] > img.data[i] + 10 && img.data[i + 1] > img.data[i + 2] - 30 && pine.alpha(x - px, y - py) > 0;
  };
  const spots: [number, number][] = [];
  const rr = rng(9);
  for (let tries = 0; tries < 4000 && spots.length < 14; tries++) {
    const x = 12 + Math.floor(rr() * 40), y = 14 + Math.floor(rr() * 40);
    if (!green(x, y) || spots.some(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) < 6)) continue;
    spots.push([x, y]);
  }
  spots.forEach(([x, y], k) => {
    const c = colors[k % colors.length];
    img.set(x, y, c);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = ((y + dy) * N + (x + dx)) * 4;
      img.data[i] = Math.min(255, img.data[i] * 0.6 + c[0] * 0.4);
      img.data[i + 1] = Math.min(255, img.data[i + 1] * 0.6 + c[1] * 0.4);
      img.data[i + 2] = Math.min(255, img.data[i + 2] * 0.6 + c[2] * 0.4);
    }
  });

  // star on top with a soft halo
  let topY = N;
  for (let y = 0; y < N && topY === N; y++) if (pine.alpha(baseX - px, y - py) > 0) topY = y;
  const star = load('star.png');
  const sx = baseX - 3, sy = topY - 5;
  const cx = sx + 3, cy = sy + 3;
  // cool halo ring, then gold rays: reads as light without muddy colour mixing
  for (let y = -7; y <= 7; y++)
    for (let x = -7; x <= 7; x++) {
      const d = Math.hypot(x, y);
      if (d > 4 && d < 7 && bayer(x + 7, y + 7) < 0.45 * (1 - (d - 4) / 3)) img.set(cx + x, cy + y, hexToRgb('#3c4a80'));
    }
  const ray = ['#fff0a0', '#f0c84c', '#c8902a'].map(hexToRgb);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]] as const) {
    ray.forEach((col, k) => img.set(cx + dx * (5 + k), cy + dy * (5 + k), col));
  }
  blit(img, star, sx, sy);

  // falling snow
  const rs = rng(12);
  for (let k = 0; k < 14; k++) {
    const x = Math.floor(rs() * N), y = Math.floor(rs() * 46);
    if (pine.alpha(x - px, y - py) > 0) continue;
    img.set(x, y, hexToRgb('#e8eeff'));
  }
  return img;
}

const icon = scene();
mkdirSync('public/icons', { recursive: true });
scaleNearest(icon, 3).save('public/icons/icon-192.png');
scaleNearest(icon, 8).save('public/icons/icon-512.png');
// Maskable (Android may crop to a circle): same art at 6x in the middle, edges extended outward.
{
  const inner = scaleNearest(icon, 6);
  const m = new Img(512, 512);
  const off = 64;
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const sx = Math.min(inner.w - 1, Math.max(0, x - off));
      const sy = Math.min(inner.h - 1, Math.max(0, y - off));
      // outside the art, sample a column 24px in from the edge so stray stars are not smeared
      const outY = y - off < 0 || y - off >= inner.h;
      const ex = x - off < 0 || outY ? 24 : x - off >= inner.w ? inner.w - 25 : sx;
      const ey = y - off < 0 ? 24 : y - off >= inner.h ? inner.h - 25 : sy;
      const i = (ey * inner.w + ex) * 4;
      m.set(x, y, [inner.data[i], inner.data[i + 1], inner.data[i + 2]]);
    }
  m.save('public/icons/icon-maskable-512.png');
}
scaleNearest(crop(icon, 2, 2, 60, 60), 3).save('src/app/apple-icon.png');
scaleNearest(icon, 1).save('src/app/icon.png');
scaleNearest(icon, 8).save('docs/icon.png');
console.log('icons written');
