// The demo's bakery, kept in this browser. Bread put in demo letters arrives back in the demo village.
import bakery from '@/config/bakery.json';
import { now } from '@/game/env/clock';
import type { BakeryAccess, BakeryStatus } from '@/game/world/types';

const KEY = 'sobok.demo.bakery.v1';
interface Saved { oven: Record<string, number>; day: string; baked: number }

const today = () => now().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
function read(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (s) return s.day === today() ? s : { ...s, day: today(), baked: 0 };
  } catch { /* no storage */ }
  return { oven: {}, day: today(), baked: 0 };
}
const write = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* no storage */ } };

export function demoBakery(breadNow: () => number): BakeryAccess & { take(kind: string): boolean; freshStart(): BakeryStatus } {
  const status = (s: Saved): BakeryStatus => ({ oven: s.oven, bread: breadNow(), bakedToday: s.baked, dailyBakes: bakery.dailyBakes });
  return {
    async status() { return status(read()); },
    async bake(kind) {
      const s = read();
      if (s.baked >= bakery.dailyBakes) return { ok: false, message: '오늘은 빵을 다 구웠어요. 내일 또 구워요!' };
      const next = { ...s, baked: s.baked + 1, oven: { ...s.oven, [kind]: (s.oven[kind] ?? 0) + 1 } };
      write(next);
      return { ok: true, status: status(next) };
    },
    /** A coffee: today's baking starts over. */
    freshStart() {
      const next = { ...read(), baked: 0 };
      write(next);
      return status(next);
    },
    /** Use one bread from the oven (for a letter). */
    take(kind) {
      const s = read();
      if (!s.oven[kind]) return false;
      write({ ...s, oven: { ...s.oven, [kind]: s.oven[kind] - 1 } });
      return true;
    },
  };
}
