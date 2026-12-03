'use client';
// Little red dots on new features. A dot goes away once that feature is opened, and stays gone
// on this device. Add a key here when something new ships; rename a key to show its dot again.
import { useCallback, useSyncExternalStore } from 'react';

export const NEW_FEATURES = ['edit', 'look', 'land', 'friends', 'blizzard', 'music', 'send', 'gift', 'talk', 'wish', 'bakery', 'room'] as const;
export type Feature = (typeof NEW_FEATURES)[number];

const KEY = 'sobok.seen.v1';
const listeners = new Set<() => void>();
let seen: Set<string> | null = null;

function load(): Set<string> {
  if (seen) return seen;
  try {
    seen = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
  } catch {
    seen = new Set();
  }
  return seen;
}

export function markSeen(f: Feature): void {
  const s = load();
  if (s.has(f)) return;
  seen = new Set(s).add(f);
  try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch { /* storage unavailable */ }
  listeners.forEach((l) => l());
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** [is it new for this person?, call when they open it] */
export function useNew(f: Feature): [boolean, () => void] {
  const isNew = useSyncExternalStore(subscribe, () => !load().has(f), () => false);
  const seenIt = useCallback(() => markSeen(f), [f]);
  return [isNew, seenIt];
}
