// Single source of "now" for the whole app, so the dev panel can override it.
import env from '@/config/environment.json';

const OFFSET_MS = env.location.utcOffsetHours * 3600_000;
const DAY_MS = 86400_000;

let override: number | null = null;
/** Server clock minus device clock, so countdowns do not trust a wrong phone clock. */
let serverOffset = 0;
const listeners = new Set<() => void>();

export function now(): Date {
  return new Date(override ?? Date.now() + serverOffset);
}

export function setServerOffset(ms: number): void {
  serverOffset = Number.isFinite(ms) ? ms : 0;
  listeners.forEach((l) => l());
}

export function isOverridden(): boolean {
  return override !== null;
}

export function setOverride(ms: number | null): void {
  override = ms;
  listeners.forEach((l) => l());
}

export function onClockChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Minutes since local (Seoul) midnight. */
export function localMinutes(d: Date = now()): number {
  return Math.floor((((d.getTime() + OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / 60000);
}

/** A Date on the same local (Seoul) day as `base`, at the given local minute. */
export function atLocalMinutes(minutes: number, base: Date = new Date()): Date {
  const local = base.getTime() + OFFSET_MS;
  const midnight = Math.floor(local / DAY_MS) * DAY_MS - OFFSET_MS;
  return new Date(midnight + minutes * 60000);
}

export const CHRISTMAS = new Date(env.christmas);
