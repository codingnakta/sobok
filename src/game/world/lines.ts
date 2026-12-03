// What things say when tapped: a random line from the thing's pool, never the same one twice in a row.
// The pools come from config/lines.json; pass them in (see lineBook.ts) so this file has no imports.

type Group = 'any' | 'day' | 'night' | 'owner' | 'visitor' | 'christmas';
type Pool = Partial<Record<Group, string[]>>;
export type LineBook = Record<string, Pool>;

export interface LineContext {
  night: boolean;
  visitor: boolean;
  christmas: boolean;
  owner: string;
  village: string;
  count: number;
  days: number;
}

const last = new Map<string, string>();

/** Every line this thing could say right now. */
export function linesFor(LINES: LineBook, itemKey: string, c: LineContext): string[] {
  const pool = LINES[itemKey] ?? LINES._default;
  const groups: Group[] = ['any', c.night ? 'night' : 'day', c.visitor ? 'visitor' : 'owner'];
  if (c.christmas) groups.push('christmas');
  const out = groups.flatMap((g) => pool[g] ?? []);
  return out.length ? out : (LINES._default.any ?? []);
}

export function fill(line: string, c: LineContext): string {
  return line
    .replaceAll('{owner}', c.owner || '마을 주인')
    .replaceAll('{village}', c.village)
    .replaceAll('{count}', String(c.count))
    .replaceAll('{days}', String(c.days));
}

export function pickLine(LINES: LineBook, itemKey: string, c: LineContext, random = Math.random): string {
  const pool = linesFor(LINES, itemKey, c);
  const options = pool.length > 1 ? pool.filter((l) => l !== last.get(itemKey)) : pool;
  const line = options[Math.floor(random() * options.length)];
  last.set(itemKey, line);
  return fill(line, c);
}

export const hasLines = (LINES: LineBook, itemKey: string): boolean => itemKey in LINES;
