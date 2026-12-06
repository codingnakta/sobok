import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seatSpot, type SeatDef } from '../src/game/world/seatMath.ts';

const items = JSON.parse(readFileSync('src/config/items.json', 'utf8')).items as { key: string; layer?: string }[];
const seats = JSON.parse(readFileSync('src/config/seats.json', 'utf8')) as Record<string, SeatDef | string>;

test('every seat names real furniture with spots inside it', () => {
  const manifest = JSON.parse(readFileSync('public/assets/sprites/manifest.json', 'utf8'));
  for (const [key, def] of Object.entries(seats)) {
    if (key.startsWith('_')) continue;
    const it = items.find((i) => i.key === key);
    assert.ok(it, `${key} is an item`);
    assert.equal(it!.layer ?? 'object', 'object', `${key} is furniture`);
    const fp = manifest.objects[key].footprint as [number, number];
    for (const [x, y] of (def as SeatDef).spots) {
      assert.ok(x > 0 && x < fp[0] * 16 && y > 0 && y < fp[1] * 16, `${key} spot inside`);
    }
  }
});

test('turning furniture turns where you sit and which way you look', () => {
  const sofa = seats.sofa as SeatDef;
  // unturned: faces +Y (towards the bottom-left of the screen)
  const a = seatSpot(sofa, [2, 3], 0, [2, 1], [2, 4]);
  assert.equal(a.facing, 'downLeft');
  assert.deepEqual([a.i, a.j], [2 + 11 / 16, 3 + 8.5 / 16]);
  // a quarter turn: footprint 1x2, looks -X
  const b = seatSpot(sofa, [2, 3], 1, [2, 1], [1, 3]);
  assert.equal(b.facing, 'upLeft');
  assert.ok(b.i >= 2 && b.i <= 3 && b.j >= 3 && b.j <= 5);
  // the spot nearest the character is chosen
  const left = seatSpot(sofa, [0, 0], 0, [2, 1], [0, 1]);
  const right = seatSpot(sofa, [0, 0], 0, [2, 1], [1, 1]);
  assert.ok(left.i < right.i);
});

test('beds lay the head towards the headboard', () => {
  const bed = seats.bed as SeatDef;
  assert.equal(seatSpot(bed, [0, 0], 0, [1, 2], [1, 0]).headRight, true); // headboard at -Y: up-right
  assert.equal(seatSpot(bed, [0, 0], 2, [1, 2], [1, 0]).headRight, false);
  assert.equal(seatSpot(bed, [0, 0], 0, [1, 2], [1, 0]).pose, 'lie');
});
