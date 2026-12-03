// Wishes in the demo village: kept in this browser only.
import santa from '@/config/santa.json';
import { CHRISTMAS, now } from '@/game/env/clock';
import type { Wish, WishActions } from './WishSheet';

const KEY = 'sobok.demo.wishes.v1';
const read = (): Wish[] => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Wish[]; } catch { return []; }
};
const write = (w: Wish[]) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* no storage */ } };

export const DEMO_WISHES: WishActions = {
  nickname: '체험 손님',
  async load() {
    return { wishes: read(), serverTime: now().toISOString(), unlockAt: CHRISTMAS.toISOString() };
  },
  async make(content) {
    const list = read();
    if (list.length >= santa.maxWishes) return { ok: false, message: `소원은 ${santa.maxWishes}개까지 빌 수 있어요.` };
    write([...list, { id: `w${Date.now()}`, content: content.slice(0, santa.maxLength), createdAt: now().toISOString() }]);
    return { ok: true };
  },
  async remove(id) {
    if (now() >= CHRISTMAS) return { ok: false, message: '크리스마스가 지나서 거둘 수 없어요.' };
    write(read().filter((w) => w.id !== id));
    return { ok: true };
  },
};
