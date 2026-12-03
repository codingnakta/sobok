import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { santaReply, type SantaBook } from '../src/game/world/santa.ts';

const book: SantaBook = JSON.parse(readFileSync('src/config/santa.json', 'utf8'));

test('Santa answers the topic of the wish', () => {
  assert.equal(santaReply(book, { id: 'a', content: '내년에 시험 꼭 합격하게 해 주세요' }).topic, 'study');
  assert.equal(santaReply(book, { id: 'b', content: '엄마 아빠가 건강하셨으면' }).topic, 'health');
  assert.equal(santaReply(book, { id: 'c', content: '눈이 많이 왔으면 좋겠어요' }).topic, 'general');
});

test('the same wish always gets the same reply', () => {
  const w = { id: '0b5c-uuid', content: '가족 여행 가고 싶어요' };
  assert.equal(santaReply(book, w).text, santaReply(book, w).text);
});

test('every topic has replies', () => {
  for (const t of book.topics) assert.ok(t.replies.length > 0 && t.keywords.length > 0, t.key);
  assert.ok(book.general.length > 0);
});
