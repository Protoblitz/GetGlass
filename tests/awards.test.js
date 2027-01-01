import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, award } from '../public/js/awards.js';
import { streak } from '../public/js/streak.js';

const at = (d, h = 12, s = 0) => new Date(2026, 2, d, h, 0, s).getTime();
const q = (i, level = 'District') => ({ id: 'q' + i, familyId: 'f' + i, answer: 'A', answerStatus: 'verified', choices: [{ key: 'A' }, { key: 'B' }], ia: 'Pricing', occurrences: [{ level }] });
const questions = Array.from({ length: 20 }, (_, i) => q(i));
const say = (n, right, d = 1) => ({ endedAt: at(d, 13), items: Array.from({ length: n }, (_, i) => ({ qid: 'q' + i, familyId: 'f' + i, choice: 'A', correct: i < right, at: at(d, 12, i), ms: 5000 })) });
const of = (sessions, more = {}) => measure({ sessions, questions, met: () => true, ...more });

test('a level is mastered at 90% right over at least 85% of its questions', () => {
  assert.equal(of([say(10, 10)]).district, false, 'half the level is not enough, however well');
  assert.equal(of([say(17, 15)]).district, false, '88% right is short');
  assert.equal(of([say(17, 16)]).district, true);
});
test('secrets: ten days away, double the goal, and the day before competition', () => {
  const s = of([say(1, 1, 1), say(1, 1, 11)], { days: { x: { goal: 5, done: 10 } }, examDay: '2026-03-12', accents: ['', 'red'] });
  assert.equal(s.comeback, true); assert.equal(s.overflow, true); assert.equal(s.night, true); assert.equal(s.chameleon, false);
  assert.equal(of([say(1, 1, 1), say(1, 1, 10)]).comeback, false);
});
test('a tier once earned stays', () => {
  const got = award(of([say(20, 20)]));
  assert.equal(got.roll.tier, 2); assert.ok(got.quick); assert.ok(got.perfect);
  assert.equal(award(of([]), got).roll.tier, 2);
});
test('the streak follows what each day asked, and days off neither count nor break it', () => {
  const goal = d => ({ '2026-03-09': 0, '2026-03-10': 5 }[d] ?? 2);
  assert.equal(streak([say(5, 5, 10), say(2, 2, 8)], goal, new Date(2026, 2, 10, 15)).days, 2);
});
