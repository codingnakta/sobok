import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFilter, MASK } from '../src/game/rules/filter.ts';

const check = createFilter(JSON.parse(readFileSync('src/config/filter.json', 'utf8')));

test('clean letters pass untouched', () => {
  for (const t of ['메리 크리스마스! 올해도 고마웠어', '새끼 고양이처럼 귀여운 너', '껌을 씹다가 생각났어', '미친 듯이 보고 싶다', '보지 말고 들어줘']) {
    assert.deepEqual(check(t), { verdict: 'ok', text: t });
  }
});

test('mild swears are masked, including spacing/number variants', () => {
  for (const t of ['시발 진짜 보고싶다', '시1발', '시 발', 'ㅅㅂ', '씨.발', '존나 좋아', 'FUCK yeah']) {
    const r = check(t);
    assert.equal(r.verdict, 'masked', t);
    assert.ok(r.text.includes(MASK), t);
  }
  assert.equal(check('너 진짜 병신같이 웃겨').text, `너 진짜 ${MASK}같이 웃겨`);
});

test('severe words reject the whole letter', () => {
  for (const t of ['느금마', '죽어라 진짜', '죽 여 버린다', '한남충']) assert.equal(check(t).verdict, 'reject', t);
});

test('contact details are blocked only for letters to strangers', () => {
  for (const t of ['카톡 아이디 알려줘', 'https://example.com', '010-1234-5678', '내 인스타 @sobok_123', 'abc@test.com']) {
    assert.equal(check(t, { blockContact: true }).verdict, 'contact', t);
    assert.notEqual(check(t).verdict, 'contact', t);
  }
});
