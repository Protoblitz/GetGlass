// Rules that came out of the December 26, 2026 audit (G-03, G-04, G-06, G-08, G-17, G-18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeStats, iaStats, levels, pickQuestions, poolFor, reviewPlan, allAttempts, shownChoices, showing, standings, annotateAttempts, evidence } from '../public/js/model.js';
import { gradeTest, mergeTests, paceFor, regrade, timeAway } from '../public/js/tests-model.js';
import { mistakes } from '../public/js/mistakes.js';
import { progress } from '../public/js/plan-model.js';

const at = (day, h = 12) => new Date(2027, 0, 1 + day, h).getTime();
const Q = (id, more) => ({ id, fp: 'f' + id, familyId: id, ia: 'Selling', stem: 'Which one?', answer: 'A', answerStatus: 'source', occurrences: [], choices: 'ABCD'.split('').map(key => ({ key, text: 'text ' + key })), ...more });
const T = (qid, choice, when, confidence = null) => ({ qid, familyId: qid, choice, correct: choice === 'A', at: when, confidence });

test('someone guessing at random has learned nothing, and Home and Questions agree', () => {
  const qs = Array.from({ length: 800 }, (_, i) => Q('q' + i)), s = [{ id: 's', items: qs.map((q, i) => T(q.id, 'ABCD'[i % 4], at(0, 9) + i, 'guess')) }];
  assert.equal(homeStats(qs, s, at(0, 20)).learned, 0);
  // Any mix of answers: Home's number is always the solid and mastered ones on Questions.
  const mixed = [0, 1, 4, 9, 20].map(d => ({ id: 'd' + d, items: qs.slice(0, 200).map((q, i) => T(q.id, (i * 7 + d) % 5 ? 'A' : 'B', at(d) + i, ['sure', 'unsure', 'guess', null][(i + d) % 4])) }));
  const st = [...standings(qs, mixed).values()].filter(x => ['solid', 'mastered'].includes(x.s)).length;
  assert.ok(st > 20); assert.equal(homeStats(qs, mixed, at(21)).learned, st);
});
test('choices are mixed the same way every time for one showing, and differently for another', () => {
  const q = Q('a'), order = (s, n) => shownChoices(q, s, n).map(c => c.key).join('');
  assert.equal(order('s1', 0), order('s1', 0)); assert.equal(q.choices.map(c => c.key).join(''), 'ABCD');
  const seen = {}, first = {}; let same = 0;
  for (let i = 0; i < 4800; i++) { const o = order('s' + i, 0); seen[o] = (seen[o] || 0) + 1; first[o[0]] = (first[o[0]] || 0) + 1; if (o === order('s' + i, 1)) same++; }
  assert.equal(Object.keys(seen).length, 24); for (const n of Object.values(first)) assert.ok(n > 1050 && n < 1350, JSON.stringify(first));
  assert.ok(same < 4800 / 24 * 1.5); assert.deepEqual([0, 3].map(i => showing(['a', 'b', 'c', 'a'], i)), [0, 1]);
});
test('choices that point at each other, and explanations that name a letter, keep their order', () => {
  const fixed = more => { const q = Q('a', more); return Array.from({ length: 30 }, (_, i) => shownChoices(q, 's' + i).map(c => c.key).join('')).every(o => o === q.choices.map(c => c.key).join('')); };
  const last = t => ({ choices: [...Q('a').choices.slice(0, 3), { key: 'D', text: t }] });
  for (const t of ['All of the above', 'None of these.', 'Both A and B', 'A and C', 'all the choices above', 'Neither', 'All of these answers', 'A, B, and C']) assert.ok(fixed(last(t)), t);
  for (const t of ['make all of the decisions.', 'Read all of the steps', 'Plan A budget', 'A business and a customer']) assert.ok(!fixed(last(t)), t);
  for (const explanation of ['Choice C is wrong because it costs more.', 'A is correct. The rest are not.', 'Options B and D are too narrow.']) assert.ok(fixed({ explanation }), explanation);
  for (const explanation of ['A price is what a customer pays. A business sets it.', 'Buyers have a choice of stores.']) assert.ok(!fixed({ explanation }), explanation);
  assert.ok(fixed({ choices: [{ key: 'A', text: 'True' }, { key: 'B', text: 'False' }] }));
});
test('a blank on a test is no longer new and comes back as missed, but is not an answer', () => {
  const qs = Array.from({ length: 10 }, (_, i) => Q('q' + i)), old = { id: 'old', items: [T('q9', 'A', at(0), 'sure')] };
  const t = gradeTest({ id: 't', queue: qs.map(q => q.id), items: [], marks: { q0: { choice: 'A', at: at(3) }, q1: { choice: '', at: at(3) } } }, qs, at(3, 13)), s = [old, t];
  assert.equal(t.items.length, 1); assert.equal(allAttempts(s).length, 2); assert.equal(allAttempts(s, true).filter(a => a.blank).length, 9);
  assert.equal(poolFor(qs, s, { mode: 'new' }).length, 0); assert.equal(poolFor(qs, s, { mode: 'missed' }).length, 8);
  assert.equal(standings(qs, s).get('q1').s, 'missed'); assert.equal(standings(qs, s).get('q9').s, 'solid'); // known before, so running out of time takes nothing away
  assert.equal(reviewPlan(qs, s).get('q1').due, at(4, 0)); assert.equal(mistakes(qs, s).open, 8);
  const row = iaStats(qs, s).rows.find(r => r.ia === 'Selling'); assert.deepEqual([row.firstN, row.firstK, row.attempted], [2, 2, 2]);
  assert.equal(homeStats(qs, s, at(3, 20)).answeredToday, 1); assert.equal(homeStats(qs, s, at(3, 20)).learned, 2);
  assert.equal(levels(qs, s).skill('Selling'), levels(qs, [old, { ...t, blanks: false }]).skill('Selling'));
  const p = progress(qs, s, { history: [{ from: '2027-01-04', target: 'full', days: [0, 1, 2, 3, 4, 5, 6] }] }, null, at(3, 20)); assert.equal(p.today.done, 1); assert.equal(p.tried, 10);
  // The next real answer is a second try.
  const after = [...s, { id: 'n', items: [T('q1', 'A', at(4), 'sure')] }], w = iaStats(qs, after).rows.find(r => r.ia === 'Selling'); assert.deepEqual([w.firstN, w.attempted], [2, 3]);
  assert.equal(standings(qs, after).get('q1').s, 'shaky');
});
test('a blank gives way to an answer from another device, never the other way round', () => {
  const qs = ['a', 'b', 'c'].map(id => Q(id)), base = { id: 't', queue: ['a', 'b', 'c'], items: [], startedAt: 1 };
  const one = gradeTest({ ...base, marks: { a: { choice: 'A', at: 5 } } }, qs, 50), two = { ...base, marks: { b: { choice: 'A', at: 6 }, a: { choice: '', at: 9 } } };
  const { doc } = mergeTests(one, two); assert.ok(regrade(doc, qs));
  assert.deepEqual(doc.items.map(i => [i.qid, i.correct, !!i.blank]), [['a', true, false], ['b', true, false]]); assert.ok(!regrade(doc, qs));
  assert.deepEqual(allAttempts([doc], true).filter(a => a.blank).map(a => [a.qid, a.at]), [['c', 50]]);
  // Handed in before blanks counted, then joined by another device: still not counted.
  const past = { ...one }; delete past.blanks; const late = mergeTests(past, two).doc; assert.ok(regrade(late, qs)); assert.equal(allAttempts([late], true).filter(a => a.blank).length, 0);
});
test('Smart pick brings back what is due, and a test knows its pace and the time away', () => {
  const qs = Array.from({ length: 60 }, (_, i) => Q('q' + i)), s = [{ id: 's', items: qs.slice(0, 15).map((q, i) => T(q.id, 'B', at(0) + i)) }], due = new Set(qs.slice(0, 15).map(q => q.id));
  assert.ok(pickQuestions(qs, s, { mode: 'adaptive', n: 20, now: at(5) }).filter(q => due.has(q.id)).length >= 10);
  assert.deepEqual([100, 50, 25, 1].map(paceFor), [60, 30, 15, 1]);
  assert.equal(timeAway({ startedAt: 1000, endedAt: 61000, used: 20000 }), 40000); assert.equal(timeAway({ startedAt: 9000, endedAt: 8000 }), 0);
});
