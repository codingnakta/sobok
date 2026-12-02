// Letter text filter. The same word list (src/config/filter.json) is copied into the
// database (tools/db/generate.ts), where the authoritative check runs; this copy lets
// the letter form warn before sending.

export interface FilterConfig {
  mask: string[];
  reject: string[];
  contactRegex: string[];
}

export type FilterVerdict = 'ok' | 'masked' | 'reject' | 'contact';

export const MASK = '♡♡';

/** Up to two spaces, digits or symbols may sit between the letters of a banned word. */
export const SEPARATOR = '[\\s.,!?~*+=/_^:;0-9-]{0,2}';

/** Same regex source is used by JavaScript and by PostgreSQL (~* / regexp_replace). */
export function wordPattern(word: string): string {
  return [...word].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(SEPARATOR);
}

export function createFilter(cfg: FilterConfig) {
  const mask = cfg.mask.map((w) => new RegExp(wordPattern(w), 'giu'));
  const reject = cfg.reject.map((w) => new RegExp(wordPattern(w), 'iu'));
  const contact = cfg.contactRegex.map((r) => new RegExp(r, 'iu'));

  return function check(text: string, opts: { blockContact?: boolean } = {}): { verdict: FilterVerdict; text: string } {
    if (reject.some((r) => r.test(text))) return { verdict: 'reject', text };
    if (opts.blockContact && contact.some((r) => r.test(text))) return { verdict: 'contact', text };
    let out = text;
    for (const r of mask) out = out.replace(r, MASK);
    return { verdict: out === text ? 'ok' : 'masked', text: out };
  };
}

export const FILTER_MESSAGES: Record<Exclude<FilterVerdict, 'ok'>, string> = {
  masked: '거친 말은 ♡♡로 바꿔서 보낼게요.',
  reject: '상처가 될 수 있는 말이 있어요. 따뜻한 말로 다시 써 주세요.',
  contact: '모르는 사람에게 보내는 편지에는 연락처나 링크를 적을 수 없어요.',
};
