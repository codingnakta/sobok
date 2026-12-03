// Villages this browser visited, for people without a village of their own (kept on the device only).
export interface VillageLink {
  slug: string;
  name: string;
  ownerNickname?: string;
  messageCount?: number;
  isFriend: boolean;
  lastVisitAt?: string;
}

const KEY = 'sobok.recent.v1';
const MAX = 30;

export function localRecent(): VillageLink[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as VillageLink[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function rememberVisit(v: Omit<VillageLink, 'isFriend' | 'lastVisitAt'>): void {
  try {
    const rest = localRecent().filter((x) => x.slug !== v.slug);
    const next = [{ ...v, isFriend: false, lastVisitAt: new Date().toISOString() }, ...rest].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage unavailable; nothing to remember
  }
}
