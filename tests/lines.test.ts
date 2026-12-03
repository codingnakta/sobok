import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fill, hasLines, linesFor, pickLine, type LineBook, type LineContext } from '../src/game/world/lines.ts';

const items = JSON.parse(readFileSync('src/config/items.json', 'utf8'));
const BOOK: LineBook = JSON.parse(readFileSync('src/config/lines.json', 'utf8'));

const ctx: LineContext = { night: false, visitor: false, christmas: false, owner: '다연', village: '따니마을', count: 5, days: 21 };

test('every shop item that can be tapped has its own lines', () => {
  const floor = new Set(items.items.filter((i: { layer?: string }) => i.layer === 'floor').map((i: { key: string }) => i.key));
  const missing = items.items.map((i: { key: string }) => i.key).filter((k: string) => !floor.has(k) && !hasLines(BOOK, k));
  assert.deepEqual(missing, []);
});

test('lines change with time of day and who is looking', () => {
  assert.ok(linesFor(BOOK, 'lamp', { ...ctx, night: true }).some((l) => l.includes('밤')));
  assert.ok(!linesFor(BOOK, 'lamp', ctx).some((l) => l.includes('어두운 밤')));
  assert.ok(linesFor(BOOK, 'wish_tree', { ...ctx, visitor: true }).some((l) => l.includes('{owner}')));
});

test('fill-ins are replaced and the same line never comes twice in a row', () => {
  assert.equal(fill('{owner}님 {village} {count} {days}', ctx), '다연님 따니마을 5 21');
  let prev = '';
  for (let k = 0; k < 30; k++) {
    const l = pickLine(BOOK, 'snowman', ctx);
    assert.notEqual(l, prev);
    assert.ok(!l.includes('{'));
    prev = l;
  }
});
