import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLUEPRINTS, IAS, allAttempts, difficulty } from '../public/js/model.js';
import { buildTest, gradeTest, isTest, mergeTests, regrade, resplit, shareOut, swapFor, topicPlan } from '../public/js/tests-model.js';

const D = ['easy', 'medium', 'hard'], sum = o => Object.values(o).reduce((a, b) => a + b, 0);
const q = (id, ia, d, extra = {}) => ({ id, fp: id, familyId: id, stem: 'S ' + id, choices: 'ABCD'.split('').map(k => ({ key: k, text: k + id })), answer: 'A', answerStatus: 'source', ia, difficulty: d, occurrences: [{ sourceId: 'x' + id.length % 2, level: 'ICDC' }], ...extra });
const bank = IAS.flatMap(a => D.flatMap(d => Array.from({ length: 12 }, (_, i) => q(`${a.code}-${d}-${i}`, a.name, d))));
const R = o => ({ n: 100, mix: 'Association', mode: 'mixed', ...o });
const get = (qs, ids) => ids.map(id => qs.find(x => x.id === id));
const tally = (list, f) => list.reduce((m, x) => ({ ...m, [f(x)]: (m[f(x)] || 0) + 1 }), {});

test('shareOut and resplit always add up', () => {
  for (let n = 1; n < 130; n++) { assert.equal(sum(shareOut({ a: 1, b: 1, c: 5, d: 0 }, n)), n); for (const v of [0, 1, n, n + 9]) assert.equal(sum(resplit({ easy: 3, medium: 0, hard: 2 }, 'easy', v, n)), n); }
  assert.deepEqual(resplit({ easy: 10, medium: 0, hard: 0 }, 'easy', 4, 10), { easy: 4, medium: 3, hard: 3 });
});
test('a test follows the exam topics and the difficulty split exactly, with no repeats', () => {
  const split = { easy: 20, medium: 30, hard: 50 }, { queue, short } = buildTest(bank, [], R({ split }), { seed: 5 }), got = get(bank, queue);
  assert.equal(new Set(queue).size, 100); assert.deepEqual(short, []);
  assert.deepEqual(tally(got, x => difficulty(x)), split);
  const want = Object.fromEntries(Object.entries(BLUEPRINTS['mkt-2026-27'].levels.Association).filter(([, n]) => n));
  assert.deepEqual(Object.entries(tally(got, x => x.ia)).sort(), Object.entries(want).sort());
});
test('scarce questions are kept for the topic that needs them', () => {
  // Pricing only has hard ones and Selling has both, so Selling must leave the hard places to Pricing.
  const few = [...[1, 2, 3].map(i => q('p' + i, 'Pricing', 'hard')), ...[1, 2, 3].map(i => q('s' + i, 'Selling', 'hard')), ...[1, 2, 3].map(i => q('e' + i, 'Selling', 'easy'))];
  for (let seed = 1; seed < 40; seed++) { const t = buildTest(few, [], { n: 6, mix: 'custom', topics: { Pricing: 3, Selling: 3 }, split: { easy: 3, medium: 0, hard: 3 } }, { seed }); assert.equal(t.queue.length, 6); assert.deepEqual(tally(get(few, t.queue), x => x.ia + x.difficulty), { Pricinghard: 3, Sellingeasy: 3 }); }
});
test('asking for more than there is comes back shorter and says where', () => {
  const t = buildTest(bank, [], { n: 50, mix: 'custom', topics: { Pricing: 45, Selling: 5 } }, { seed: 2 });
  assert.equal(t.queue.length, 41); assert.deepEqual(t.short, [{ ia: 'Pricing', by: 9 }]);
});
test('hand-picked questions are always in, take their topic\'s place, and removed ones stay out', () => {
  const pick = bank.filter(x => x.ia === 'Pricing' && x.difficulty === 'easy').slice(0, 2).map(x => x.id), no = bank.filter(x => x.ia === 'Selling').slice(0, 20).map(x => x.id);
  const t = buildTest(bank, [], R({ picked: pick, without: no }), { seed: 9 });
  assert.equal(t.queue.length, 100); assert.ok(pick.every(id => t.queue.includes(id))); assert.ok(!no.some(id => t.queue.includes(id)));
  assert.equal(get(bank, t.queue).filter(x => x.ia === 'Pricing').length, 4);
  const other = swapFor(bank, [], R({}), t.queue, pick[0], { seed: 1 });
  assert.ok(!t.queue.includes(other.id)); assert.equal(other.ia, 'Pricing'); assert.equal(other.difficulty, 'easy');
});
test('one exam, linked questions once, unanswerable ones never', () => {
  const few = [q('a', 'Pricing', 'easy', { occurrences: [{ sourceId: 'one' }] }), q('b', 'Pricing', 'easy', { familyId: 'a', occurrences: [{ sourceId: 'one' }] }), q('c', null, 'easy', { occurrences: [{ sourceId: 'one' }] }), q('d', 'Selling', 'easy'), q('e', 'Selling', 'easy', { answer: null, answerStatus: 'missing', occurrences: [{ sourceId: 'one' }] })];
  const t = buildTest(few, [], { n: 9, mix: 'any', source: 'one' }, { seed: 3 });
  assert.equal(t.queue.length, 2); assert.ok(t.queue.includes('c'));
});
test('weak topics lean on what was missed', () => {
  const s = [{ id: 's', items: bank.filter(x => x.ia === 'Promotion').slice(0, 20).map((x, i) => ({ qid: x.id, familyId: x.id, choice: 'B', correct: false, at: i + 1 })) }];
  const plan = topicPlan(bank, s, { n: 30, mix: 'weak' }); assert.equal(sum(plan), 30); assert.equal(Object.entries(plan).sort((a, b) => b[1] - a[1])[0][0], 'Promotion');
});
test('answers count only once a test is handed in, and two devices merge', () => {
  const s = { id: 't', queue: ['a', 'b', 'c'], idx: 1, items: [], marks: { a: { choice: 'A', at: 5, ms: 9 }, b: { choice: 'B', at: 6 } }, used: 10, endedAt: null };
  const qs = ['a', 'b', 'c'].map(id => q(id, 'Pricing', 'easy'));
  assert.ok(isTest(s)); assert.equal(allAttempts([s]).length, 0);
  const { doc: m, news } = mergeTests(s, { ...s, used: 20, marks: { b: { choice: 'C', at: 8 }, c: { choice: 'A', at: 7 } } });
  assert.ok(news); assert.ok(!mergeTests(s, m).news);
  assert.deepEqual([m.marks.a.choice, m.marks.b.choice, m.marks.c.choice, m.used], ['A', 'C', 'A', 20]);
  gradeTest(s, qs, 100); assert.ok(!isTest(s));
  assert.deepEqual(s.items.map(i => [i.qid, i.correct, i.at]), [['a', true, 5], ['b', false, 6]]); assert.ok(s.blanks);
});
test('a test handed in on both devices becomes one result with every answer once', () => {
  const qs = ['a', 'b', 'c'].map(id => q(id, 'Pricing', 'easy')), base = { id: 't', queue: ['a', 'b', 'c'], idx: 0, items: [], endedAt: null };
  const one = gradeTest({ ...base, marks: { a: { choice: 'A', at: 1 }, b: { choice: 'B', at: 2 } } }, qs, 50), two = gradeTest({ ...base, marks: { b: { choice: 'A', at: 3 }, c: { choice: 'A', at: 4 } } }, qs, 60);
  for (const [x, y] of [[one, two], [two, one]]) { const { doc } = mergeTests(x, y); regrade(doc, qs); assert.deepEqual(doc.items.map(i => [i.qid, i.correct, i.at]), [['a', true, 1], ['b', true, 3], ['c', true, 4]]); assert.ok(!regrade(doc, qs)); assert.ok(!regrade(doc, qs.slice(1))); }
  const open = { ...base, marks: { c: { choice: 'A', at: 9 } } }, { doc, news } = mergeTests(one, open);
  assert.ok(news); assert.equal(doc.endedAt, 50); regrade(doc, qs); assert.equal(doc.items.length, 3);
});
