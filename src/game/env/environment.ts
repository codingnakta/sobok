// Turns the sun's position into colours and light levels for the village.
// All colours live in src/config/environment.json.
import config from '@/config/environment.json';
import { sunState, type SunState } from './sun';

export type RGB = [number, number, number];

export interface EnvParams {
  sky: RGB[];
  mountainFar: [RGB, RGB];
  mountainNear: [RGB, RGB];
  mist: RGB;
  cloud: [RGB, RGB];
  tint: RGB;
  lights: number;
  stars: number;
  flake: RGB;
}

export type PhaseName = '새벽' | '일출' | '아침' | '낮' | '일몰' | '밤';

export interface Environment extends EnvParams {
  sun: SunState;
  phase: PhaseName;
}

type PresetJson = (typeof config.presets)[keyof typeof config.presets];
type PresetKey = keyof typeof config.presets;

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function parse(p: PresetJson): EnvParams {
  return {
    sky: p.sky.map(hex),
    mountainFar: [hex(p.mountainFar[0]), hex(p.mountainFar[1])],
    mountainNear: [hex(p.mountainNear[0]), hex(p.mountainNear[1])],
    mist: hex(p.mist),
    cloud: [hex(p.cloud[0]), hex(p.cloud[1])],
    tint: hex(p.tint),
    lights: p.lights,
    stars: p.stars,
    flake: hex(p.flake),
  };
}

const PRESETS = Object.fromEntries(
  Object.entries(config.presets).map(([k, v]) => [k, parse(v)]),
) as Record<PresetKey, EnvParams>;

const mixN = (a: number, b: number, t: number) => a + (b - a) * t;
const mixC = (a: RGB, b: RGB, t: number): RGB => [mixN(a[0], b[0], t), mixN(a[1], b[1], t), mixN(a[2], b[2], t)];

function mix(a: EnvParams, b: EnvParams, t: number): EnvParams {
  return {
    sky: a.sky.map((c, i) => mixC(c, b.sky[i], t)),
    mountainFar: [mixC(a.mountainFar[0], b.mountainFar[0], t), mixC(a.mountainFar[1], b.mountainFar[1], t)],
    mountainNear: [mixC(a.mountainNear[0], b.mountainNear[0], t), mixC(a.mountainNear[1], b.mountainNear[1], t)],
    mist: mixC(a.mist, b.mist, t),
    cloud: [mixC(a.cloud[0], b.cloud[0], t), mixC(a.cloud[1], b.cloud[1], t)],
    tint: mixC(a.tint, b.tint, t),
    lights: mixN(a.lights, b.lights, t),
    stars: mixN(a.stars, b.stars, t),
    flake: mixC(a.flake, b.flake, t),
  };
}

function interpolate(frames: { elev: number; preset: string }[], elev: number): EnvParams {
  const sorted = [...frames].sort((a, b) => a.elev - b.elev);
  if (elev <= sorted[0].elev) return PRESETS[sorted[0].preset as PresetKey];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (elev <= b.elev) {
      const t = (elev - a.elev) / (b.elev - a.elev);
      const s = t * t * (3 - 2 * t); // smoothstep
      return mix(PRESETS[a.preset as PresetKey], PRESETS[b.preset as PresetKey], s);
    }
  }
  return PRESETS[sorted[sorted.length - 1].preset as PresetKey];
}

export function phaseOf(sun: SunState): PhaseName {
  const e = sun.elevation;
  if (sun.rising) {
    if (e < -18) return '밤';
    if (e < -4) return '새벽';
    if (e < 4) return '일출';
    if (e < 12) return '아침';
    return '낮';
  }
  if (e >= 5) return '낮';
  if (e >= -6) return '일몰';
  return '밤';
}

export function environmentAt(date: Date): Environment {
  const sun = sunState(date, config.location.lat, config.location.lng);
  const frames = sun.rising ? config.keyframes.rising : config.keyframes.setting;
  return { ...interpolate(frames, sun.elevation), sun, phase: phaseOf(sun) };
}

export const toHexNumber = (c: RGB): number =>
  (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);
