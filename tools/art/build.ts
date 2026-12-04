// Generates every sprite into public/assets/sprites and writes manifest.json.
//   node tools/art/build.ts
import { INTERIOR3, PATHS } from './interior2.ts';
import { MORE_INTERIOR, MORE_OUTSIDE, MORE_RUGS } from './more.ts';
import { CAFE_OUTSIDE } from './cafe.ts';
import { GNOMES_INTERIOR, GNOMES_OUTSIDE } from './gnomes.ts';
import { BAKERY_INTERIOR, BAKERY_OUTSIDE } from './bakery.ts';
import { EXTRA2_INTERIOR, EXTRA2_OUTSIDE, EXTRA2_WALL } from './extras2.ts';
import { EXTRA_INTERIOR, EXTRA_OUTSIDE } from './extras.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Img, blit, flipX, rng } from '../pixel/image.ts';
import { TILE, render, rotateParts, rotatePoint, toScreen, type Rendered, type V3 } from '../pixel/iso.ts';
import { readFileSync } from 'node:fs';
import { paletteSize } from '../pixel/palette.ts';
import { ALL_OBJECTS, island, type ObjectRecipe } from './objects.ts';
import { CABIN_PARTS, INTERIOR_OBJECTS, room } from './interior.ts';
import { CHARACTER_FRAME_NAMES, ORNAMENT_COLORS, ornament, star } from './pixelmaps.ts';
import { avatarLayers } from './avatar.ts';
import { rgb } from '../pixel/palette.ts';

const cosmetics = JSON.parse(readFileSync('src/config/cosmetics.json', 'utf8'));

/** Multiply every pixel by a colour (how the game tints the grey hair). */
function multiplyColor(src: Img, c: [number, number, number]): Img {
  const out = new Img(src.w, src.h);
  for (let k = 0; k < src.w * src.h; k++) {
    if (src.data[k * 4 + 3] === 0) continue;
    out.set(k % src.w, Math.floor(k / src.w), [
      Math.round((src.data[k * 4] * c[0]) / 255),
      Math.round((src.data[k * 4 + 1] * c[1]) / 255),
      Math.round((src.data[k * 4 + 2] * c[2]) / 255),
    ]);
  }
  return out;
}

const OUT = 'public/assets/sprites';

interface LayerEntry { file: string; anchor: [number, number]; size: [number, number] }
interface ObjectEntry {
  footprint: [number, number];
  base: LayerEntry;
  light?: LayerEntry;
  shadow?: LayerEntry;
  sky?: LayerEntry;
  [k: string]: unknown;
}

function save(img: Img, name: string, anchor: [number, number]): LayerEntry {
  img.save(`${OUT}/${name}`);
  return { file: name, anchor, size: [img.w, img.h] };
}

export function renderRecipe(r: ObjectRecipe): Rendered {
  return render(r.parts, {
    glow: r.glow,
    groundLights: r.groundLights,
    groundShadow: !r.key.startsWith('island') && !r.key.startsWith('room') && !r.key.startsWith('cabin_'),
    innerLines: true,
  });
}

/** Ornament slots on the wish tree, ordered so that any prefix is evenly spread. */
function wishTreeSlots(r: ObjectRecipe, out: Rendered): [number, number][] {
  const meta = r.meta as { center: [number, number]; tiers: { zb: number; r: number; h: number }[] };
  const { x0, y0, w } = out.bounds;
  const cands: [number, number][] = [];
  for (const t of meta.tiers) {
    for (const frac of [0.12, 0.3, 0.48]) {
      for (let deg = -50; deg <= 140; deg += 12) {
        const a = (deg * Math.PI) / 180;
        const rr = t.r * (1 - frac) * 0.96;
        const p: V3 = [meta.center[0] + Math.cos(a) * rr, meta.center[1] + Math.sin(a) * rr, t.zb + frac * t.h];
        const [sx, sy] = toScreen(p[0], p[1], p[2]);
        const px = Math.floor(sx - x0), py = Math.floor(sy - y0);
        const d = out.depth[py * w + px];
        if (!(Math.abs(d - p[2]) < 1.2)) continue;
        if (cands.some(([cx, cy]) => Math.abs(cx - px) < 4 && Math.abs(cy - py) < 4)) continue;
        cands.push([px, py]);
      }
    }
  }
  // farthest-point ordering, starting near the bottom centre
  const rand = rng(42);
  const ordered: [number, number][] = [];
  let start = 0;
  cands.forEach((c, i) => { if (c[1] - Math.abs(c[0] - w / 2) > cands[start][1] - Math.abs(cands[start][0] - w / 2)) start = i; });
  ordered.push(cands.splice(start, 1)[0]);
  while (cands.length) {
    let bi = 0, bd = -1;
    cands.forEach((c, i) => {
      const md = Math.min(...ordered.map((o) => Math.hypot(o[0] - c[0], o[1] - c[1])));
      const score = md + rand() * 0.5;
      if (score > bd) { bd = score; bi = i; }
    });
    ordered.push(cands.splice(bi, 1)[0]);
  }
  const [ax, ay] = out.base.anchor;
  return ordered.map(([px, py]) => [px - ax, py - ay]);
}

export function buildAll(): Record<string, unknown> {
  mkdirSync(OUT, { recursive: true });
  const objects: Record<string, ObjectEntry> = {};
  const base = [...ALL_OBJECTS(), ...INTERIOR_OBJECTS(), ...EXTRA_OUTSIDE(), ...EXTRA_INTERIOR(), ...EXTRA2_OUTSIDE(), ...EXTRA2_INTERIOR(), ...EXTRA2_WALL(), ...BAKERY_OUTSIDE(), ...BAKERY_INTERIOR(), ...GNOMES_OUTSIDE(), ...GNOMES_INTERIOR(), ...CAFE_OUTSIDE(), ...PATHS(), ...INTERIOR3(), ...MORE_RUGS(), ...MORE_INTERIOR(), ...MORE_OUTSIDE()];
  // rotatable items also get 3 rotated variants, named key@1..3
  const rotatable = new Set(
    (JSON.parse(readFileSync('src/config/items.json', 'utf8')).items as { sprite: string; rotatable?: boolean }[])
      .filter((i) => i.rotatable).map((i) => i.sprite),
  );
  const rotated: ObjectRecipe[] = [];
  for (const r of base.filter((x) => rotatable.has(x.key))) {
    const W = r.footprint[0] * TILE, D = r.footprint[1] * TILE;
    for (const q of [1, 2, 3] as const) {
      const meta = { ...(r.meta ?? {}) } as { emitters?: { type: string; at: V3 }[] };
      if (meta.emitters) meta.emitters = meta.emitters.map((e) => { const [x, y] = rotatePoint(e.at[0], e.at[1], q, W, D); return { ...e, at: [x, y, e.at[2]] as V3 }; });
      rotated.push({
        ...r,
        key: `${r.key}@${q}`,
        footprint: q % 2 ? [r.footprint[1], r.footprint[0]] : r.footprint,
        parts: rotateParts(r.parts, q, W, D),
        groundLights: r.groundLights?.map((g) => { const [x, y] = rotatePoint(g.x, g.y, q, W, D); return { ...g, x, y }; }),
        meta,
      });
    }
  }
  // every island size a village can grow to (8x8 up to the limit, one tile at a time)
  const economy = JSON.parse(readFileSync('src/config/economy.json', 'utf8'));
  const islands = Array.from({ length: economy.maxIslandSize - 7 }, (_, k) => island(8 + k, 8 + k));
  const rooms = Array.from({ length: economy.maxCabinSize - 5 }, (_, k) => room(6 + k, 6 + k));
  const recipes = [...base, ...rotated, ...islands, ...rooms, ...CABIN_PARTS()];
  for (const r of recipes) {
    const t0 = Date.now();
    const out = renderRecipe(r);
    const entry: ObjectEntry = {
      footprint: r.footprint,
      base: save(out.base.img, `${r.key}.png`, out.base.anchor),
    };
    if (out.light) entry.light = save(out.light.img, `${r.key}.light.png`, out.light.anchor);
    if (out.sky) entry.sky = save(out.sky.img, `${r.key}.sky.png`, out.sky.anchor);
    if (out.shadow) entry.shadow = save(out.shadow.img, `${r.key}.shadow.png`, out.shadow.anchor);
    if (r.key === 'wish_tree') {
      entry.ornamentSlots = wishTreeSlots(r, out);
      const top = (r.meta as { top: V3 }).top;
      const [sx, sy] = toScreen(top[0], top[1], top[2]);
      entry.starAt = [Math.round(sx), Math.round(sy)];
    }
    const meta = (r.meta ?? {}) as { emitters?: { type: string; at: V3 }[]; flicker?: boolean };
    if (meta.emitters) {
      entry.emitters = meta.emitters.map((e) => {
        const [sx, sy] = toScreen(e.at[0], e.at[1], e.at[2]);
        return { type: e.type, at: [Math.round(sx), Math.round(sy)] };
      });
    }
    if (meta.flicker) entry.flicker = true;
    if (r.key.startsWith('island') || r.key.startsWith('room')) {
      // mask of the walkable top surface, same frame as the base image
      const mask = new Img(out.bounds.w, out.bounds.h);
      out.topMask!.forEach((v, k) => { if (v) mask.set(k % out.bounds.w, Math.floor(k / out.bounds.w), [255, 255, 255]); });
      entry.topMask = save(mask, `${r.key}.top.png`, out.base.anchor);
    }
    objects[r.key] = entry;
    console.log(`${r.key.padEnd(14)} ${out.bounds.w}x${out.bounds.h}  ${Date.now() - t0}ms`);
  }

  // character sheets, one per layer: rows = down-left, down-right, up-left, up-right
  const sheetOf = (front: Img[], back: Img[]): Img => {
    const rows = [front, front.map(flipX), back.map(flipX), back];
    const sheet = new Img(16 * front.length, 24 * rows.length);
    rows.forEach((row, ry) => row.forEach((f, fx) => blit(sheet, f, fx * 16, ry * 24)));
    return sheet;
  };
  const layers: Record<string, string> = {};
  const layerSheets: Record<string, Img> = {};
  for (const l of avatarLayers()) {
    const sheet = sheetOf(l.front, l.back);
    layerSheets[l.name] = sheet;
    layers[l.name] = `avatar_${l.name}.png`;
    sheet.save(`${OUT}/${layers[l.name]}`);
  }
  // the default look as one sheet (link previews and anything that wants a single image)
  const look = cosmetics.default;
  const hairColor = rgb(cosmetics.hairColors.find((c: { key: string }) => c.key === look.hairColor)!.color);
  const composite = new Img(layerSheets.body.w, layerSheets.body.h);
  for (const name of ['body', `top_${look.top}`, `hair_${look.hair}`, `hat_${look.hat}`]) {
    const src = layerSheets[name];
    const tinted = name.startsWith('hair_') ? multiplyColor(src, hairColor) : src;
    blit(composite, tinted, 0, 0);
  }
  composite.save(`${OUT}/character.png`);

  const orn: Record<string, LayerEntry> = {};
  for (const c of Object.keys(ORNAMENT_COLORS) as (keyof typeof ORNAMENT_COLORS)[]) {
    orn[c] = save(ornament(c), `ornament_${c}.png`, [1, 1]);
  }

  const manifest = {
    version: 1,
    tile: { w: TILE * 2, h: TILE, worldUnits: TILE },
    paletteColors: paletteSize(),
    objects,
    character: {
      file: 'character.png',
      frame: [16, 24],
      anchor: [8, 23],
      frames: CHARACTER_FRAME_NAMES,
      rows: ['down_left', 'down_right', 'up_left', 'up_right'],
      layers,
    },
    ornaments: orn,
    star: save(star(), 'star.png', [3, 3]),
  };
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`palette colours: ${manifest.paletteColors}`);
  return manifest;
}

if (import.meta.url === `file://${process.argv[1]}`) buildAll();
