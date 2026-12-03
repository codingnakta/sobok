// The single source of colour for every generated sprite.
// Each ramp goes dark -> light. Index 0 is reserved for outlines.
import { hexToRgb, type RGB } from './image.ts';

export const RAMPS = {
  snow: ['#3d4778', '#6e80b5', '#a3b5dc', '#d6e2f3', '#f6f9ff'],
  ice: ['#2e4a78', '#4f7cb0', '#86b4dc', '#bfe0f2', '#effaff'],
  wood: ['#3a1e1c', '#683326', '#975030', '#c2743f', '#e09b5a'],
  woodLight: ['#4a2a20', '#7c4a30', '#ad7046', '#d49a62', '#efc28a'],
  door: ['#2a1418', '#4e2224', '#74342e', '#9a4a38', '#bb6748'],
  roof: ['#341226', '#661f34', '#99303c', '#c64f48', '#e58066'],
  pine: ['#0f2528', '#1a4036', '#275c44', '#3a7b50', '#5a9c5c'],
  stone: ['#2a283b', '#4a4862', '#6d6d89', '#9798b2', '#c3c5d8'],
  metal: ['#1a1828', '#2c2a42', '#433f63', '#635f8a', '#8f8cb4'],
  earth: ['#28141e', '#472228', '#6b3631', '#8f533e', '#b2744e'],
  red: ['#3b0f22', '#76192c', '#b22b35', '#dd5149', '#f08a72'],
  green: ['#0f2a26', '#1c4a3a', '#2c7048', '#4c9654', '#84be6a'],
  gold: ['#4a2a14', '#8a5a1c', '#c8902a', '#f0c84c', '#fff0a0'],
  glass: ['#1a1d38', '#29345e', '#3d538c', '#6884bc', '#a2bee4'],
  lampDay: ['#3a3550', '#6b6a86', '#b9b6c4', '#e8e2cc', '#fbf6e4'],
  warm: ['#7a3a1a', '#c8612e', '#f59f3f', '#ffd36b', '#fff3b0'],
  carrot: ['#5a1f10', '#9a3a14', '#d8641e', '#f4943a', '#ffc070'],
  coal: ['#141220', '#1f1c2e', '#2d2a40', '#3d3a54', '#55526e'],
  wallpaper: ['#16261f', '#203a30', '#2b4d3f', '#386350', '#4e7d64'],
  cream: ['#4e4034', '#7d6a52', '#b39b77', '#dcc69c', '#f4e6c4'],
  floor: ['#3a2218', '#5e3624', '#874f31', '#a96a40', '#c98b55'],
  fabric: ['#3b0f22', '#6e1a2e', '#a32b37', '#cc4a45', '#e8776a'],
  night: ['#0c1230', '#152052', '#22307a', '#3a4c9e', '#6c80c4'],
  /** Grey; tinted at runtime with the current sky colour. */
  skyMask: ['#a8a8a8', '#d4d4d4', '#e8e8e8', '#f8f8f8', '#ffffff'],
} as const satisfies Record<string, readonly string[]>;

export type RampKey = keyof typeof RAMPS;

export interface Material {
  ramp: RampKey;
  /** Ramp used in the night light layer. Present = emissive. */
  light?: RampKey;
  /** Drawn into the separate sky layer (window glass) instead of the base image. */
  sky?: boolean;
}

export const MATERIALS = {
  snow: { ramp: 'snow' },
  ice: { ramp: 'ice' },
  wood: { ramp: 'wood' },
  woodLight: { ramp: 'woodLight' },
  frame: { ramp: 'woodLight' },
  door: { ramp: 'door' },
  roof: { ramp: 'roof' },
  pine: { ramp: 'pine' },
  stone: { ramp: 'stone' },
  metal: { ramp: 'metal' },
  earth: { ramp: 'earth' },
  red: { ramp: 'red' },
  green: { ramp: 'green' },
  gold: { ramp: 'gold' },
  coal: { ramp: 'coal' },
  carrot: { ramp: 'carrot' },
  window: { ramp: 'glass', light: 'warm' },
  lampGlass: { ramp: 'lampDay', light: 'warm' },
  starGold: { ramp: 'gold', light: 'warm' },
  wallpaper: { ramp: 'wallpaper' },
  cream: { ramp: 'cream' },
  floor: { ramp: 'floor' },
  fabric: { ramp: 'fabric' },
  nightGlass: { ramp: 'night' },
  windowSky: { ramp: 'skyMask', sky: true },
  /** Dark opening that glows at night. */
  doorway: { ramp: 'coal', light: 'warm' },
  fire: { ramp: 'warm', light: 'warm' },
  bulb: { ramp: 'gold', light: 'warm' },
  bulbRed: { ramp: 'red', light: 'warm' },
  bulbBlue: { ramp: 'ice', light: 'ice' },
  bulbGreen: { ramp: 'green', light: 'green' },
  shade: { ramp: 'cream', light: 'warm' },
} as const satisfies Record<string, Material>;

export type MaterialKey = keyof typeof MATERIALS;

const cache = new Map<string, RGB>();
export function rgb(hex: string): RGB {
  let c = cache.get(hex);
  if (!c) {
    c = hexToRgb(hex);
    cache.set(hex, c);
  }
  return c;
}

export function rampColor(ramp: RampKey, idx: number): RGB {
  const r = RAMPS[ramp];
  return rgb(r[Math.max(0, Math.min(r.length - 1, idx))]);
}

export function paletteSize(): number {
  return new Set(Object.values(RAMPS).flat()).size;
}
