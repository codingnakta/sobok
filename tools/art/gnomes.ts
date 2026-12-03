// Christmas gnomes: tall hat pulled over the eyes, a big round nose and a fluffy white beard.
import { aboveGround, box, capsule, cone, cylinder, intersect, part, sphere, type MatFn, type Part, type V3 } from '../pixel/iso.ts';
import type { MaterialKey } from '../pixel/palette.ts';
import type { ObjectRecipe } from './objects.ts';

interface GnomeStyle {
  hat: MaterialKey;
  robe: MaterialKey;
  /** Hat height in units (before scaling). */
  hatH?: number;
  /** Bend the hat tip forward (sleepy). */
  droop?: boolean;
}

/**
 * One gnome standing at (cx, cy, z0), facing +Y, scaled by s (1 = about 22 units tall).
 * Returns its parts and where its hands are, so it can hold things.
 */
function gnome(cx: number, cy: number, z0: number, s: number, st: GnomeStyle): { parts: Part[]; hands: [V3, V3] } {
  // local axes: y is "forward", turned to face the camera (towards +X+Y); x is to the gnome's left
  const f: [number, number] = [Math.SQRT1_2, Math.SQRT1_2];
  const side: [number, number] = [Math.SQRT1_2, -Math.SQRT1_2];
  const P = (x: number, y: number, z: number): V3 => [cx + (x * side[0] + y * f[0]) * s, cy + (x * side[1] + y * f[1]) * s, z0 + z * s];
  const hatH = st.hatH ?? 12;
  const beard: MatFn = (p) => ({ m: 'snow', shift: Math.floor((p[2] - z0) / s) % 2 ? 0 : -1 });
  const hatTop = P(0, 0, 9 + hatH);
  const parts: Part[] = [
    part(aboveGround(sphere(...P(-1.6, 1.2, 0.6), 1.4 * s)), 'coal'),
    part(aboveGround(sphere(...P(1.6, 1.2, 0.6), 1.4 * s)), 'coal'),
    part(cone(cx, cy, z0 + 0.6 * s, 4.2 * s, 9.5 * s), st.robe, { dither: true }),
    // the beard only grows on the front half
    part(intersect(sphere(...P(0, 1.4, 7.2), 4.1 * s), (x, y) => 0.4 * s - ((x - cx) * f[0] + (y - cy) * f[1])), beard, { dither: true }),
    part(sphere(...P(0, 4.2, 9.4), 1.5 * s), () => ({ m: 'cream', shift: 1 })),
    part(cone(cx, cy, z0 + 9 * s, 4.4 * s, hatH * s, 0), st.hat, { dither: true }),
  ];
  if (st.droop) {
    // the tip flops forward
    parts.push(part(capsule(P(0, 0, 9 + hatH * 0.75), P(0, 3, 9 + hatH * 0.55), 0.9 * s), st.hat));
  } else {
    parts.push(part(sphere(...hatTop, 0.5 * s), st.hat));
  }
  const hands: [V3, V3] = [P(-2.6, 3, 5.5), P(2.6, 3, 5.5)];
  parts.push(part(capsule(P(-3.2, 0.5, 7), hands[0], 0.9 * s), st.robe));
  parts.push(part(capsule(P(3.2, 0.5, 7), hands[1], 0.9 * s), st.robe));
  return { parts, hands };
}

export function gnomeRed(): ObjectRecipe {
  const g = gnome(8, 8, 0, 1, { hat: 'red', robe: 'stone' });
  return { key: 'gnome_red', footprint: [1, 1], parts: g.parts };
}

/** Holding a little lantern. */
export function gnomeLantern(): ObjectRecipe {
  const g = gnome(7.5, 7.5, 0, 1, { hat: 'green', robe: 'red' });
  const [, r] = g.hands;
  const parts = [
    ...g.parts,
    part(capsule(r, [r[0] + 1.2, r[1] + 1.2, r[2] + 3], 0.3), 'wood'),
    part(capsule([r[0] + 1.2, r[1] + 1.2, r[2] + 3], [r[0] + 2.2, r[1] + 1.6, r[2] + 1.2], 0.25), 'metal'),
    part(box(r[0] + 1.3, r[1] + 0.9, r[2] - 1.6, r[0] + 3.1, r[1] + 2.7, r[2] + 1), 'lampGlass'),
  ];
  return { key: 'gnome_lantern', footprint: [1, 1], parts, glow: { radius: 7 }, groundLights: [{ x: 11, y: 11, r: 9, strength: 0.8 }], meta: { flicker: true } };
}

/** Carrying a present. */
export function gnomeGift(): ObjectRecipe {
  const g = gnome(7, 7, 0, 1, { hat: 'nightGlass', robe: 'green' });
  const mid: V3 = [(g.hands[0][0] + g.hands[1][0]) / 2 + 0.8, (g.hands[0][1] + g.hands[1][1]) / 2 + 0.8, 5.6];
  const parts = [
    ...g.parts,
    part(box(mid[0] - 2.6, mid[1] - 1.4, mid[2] - 2.2, mid[0] + 2.6, mid[1] + 1.8, mid[2] + 2), (p) => (Math.abs(p[0] - mid[0]) < 0.6 || Math.abs(p[2] - mid[2]) < 0.5 ? 'gold' : 'red')),
    part(sphere(mid[0], mid[1], mid[2] + 2.6, 0.9), 'gold'),
  ];
  return { key: 'gnome_gift', footprint: [1, 1], parts };
}

/** Three little gnomes in a row. */
export function gnomeTrio(): ObjectRecipe {
  const a = gnome(4.2, 9, 0, 0.55, { hat: 'red', robe: 'stone' });
  const b = gnome(8, 6.5, 0, 0.66, { hat: 'green', robe: 'earth' });
  const c = gnome(11.8, 9.5, 0, 0.5, { hat: 'snow', robe: 'red' });
  return { key: 'gnome_trio', footprint: [1, 1], parts: [...a.parts, ...b.parts, ...c.parts] };
}

/** Dozing on a red toadstool. */
export function gnomeMushroom(): ObjectRecipe {
  const spots: MatFn = (p, n) => {
    if (n[2] < -0.3) return 'cream';
    const h = Math.hypot(((p[0] * 0.9) % 3.2) - 1.6, ((p[1] * 0.9) % 3.2) - 1.6);
    return h < 0.7 ? 'snow' : 'red';
  };
  const g = gnome(8, 8, 7.6, 0.62, { hat: 'gold', robe: 'nightGlass', droop: true });
  return {
    key: 'gnome_mushroom', footprint: [1, 1],
    parts: [
      part(cylinder(8, 8, 1.8, 0, 6), 'cream'),
      part(intersect(sphere(8, 8, 4.8, 6), box(0, 0, 5.4, 16, 16, 12)), spots, { snowCap: false }),
      ...g.parts,
    ],
  };
}

/** The chief gnome: taller, with a star on the hat. */
export function gnomeChief(): ObjectRecipe {
  const g = gnome(8, 8, 0, 1.25, { hat: 'red', robe: 'green', hatH: 13 });
  return {
    key: 'gnome_chief', footprint: [1, 1],
    parts: [...g.parts, part(sphere(8, 8, 1.25 * 22.4, 1.4), 'starGold')],
    glow: { radius: 5, strength: 0.8 },
  };
}

/** Reading by the fire (cabin). */
export function gnomeBook(): ObjectRecipe {
  const g = gnome(7, 7, 0, 0.8, { hat: 'green', robe: 'earth' });
  const mx = (g.hands[0][0] + g.hands[1][0]) / 2 + 0.6, my = (g.hands[0][1] + g.hands[1][1]) / 2 + 0.6;
  const parts = [
    ...g.parts,
    part(box(mx - 2.2, my - 2.2, 3.8, mx + 2.2, my + 2.2, 4.6), (p, n) => (n[2] > 0.6 ? (Math.abs(p[0] - p[1] - (mx - my)) < 0.4 ? 'wood' : { m: 'cream', shift: 1 }) : 'red')),
  ];
  return { key: 'gnome_book', footprint: [1, 1], parts };
}

/** With a tray of cookies (cabin). */
export function gnomeCookies(): ObjectRecipe {
  const g = gnome(7, 7, 0, 0.8, { hat: 'red', robe: 'snow' });
  const mx = (g.hands[0][0] + g.hands[1][0]) / 2 + 0.8, my = (g.hands[0][1] + g.hands[1][1]) / 2 + 0.8;
  const parts = [...g.parts, part(cylinder(mx, my, 3, 4.6, 5.2), 'metal')];
  for (const [x, y] of [[mx - 1, my], [mx + 1, my + 0.6], [mx, my + 1.4]] as const) parts.push(part(cylinder(x, y, 0.9, 5.2, 5.7), 'carrot'));
  return { key: 'gnome_cookies', footprint: [1, 1], parts };
}

export const GNOMES_OUTSIDE = (): ObjectRecipe[] => [gnomeRed(), gnomeLantern(), gnomeGift(), gnomeTrio(), gnomeMushroom(), gnomeChief()];
export const GNOMES_INTERIOR = (): ObjectRecipe[] => [gnomeBook(), gnomeCookies()];
