// Answers Claude wasn't sure of never count, and scores can be shown for official keys only (audit G-05).
import test from 'node:test';
import assert from 'node:assert/strict';
import { countsIn, homeStats, iaStats, levels, scoreSession, poolFor } from '../public/js/model.js';
import { mistakes } from '../public/js/mistakes.js';
import { buildTest } from '../public/js/tests-model.js';
import { overlay } from '../public/js/store.js';

const q = (id, more) => ({ id, fp: id, familyId: id, stem: id, choices: [...'ABCD'].map(key => ({ key, text: key + id })), answer: 'A', answerStatus: 'source', issues: [], ia: 'Pricing', occurrences: [], ...more });
const qs = [q('key'), q('sure', { answerStatus: 'claude' }), q('unsure', { answerStatus: 'claude', answerUnsure: true }), q('yours', { answerStatus: 'claude', answerUnsure: true, answerYours: true }), q('typed', { answerStatus: 'user' })];
const now = Date.now(), set = choice => [{ id: 's', queue: qs.map(x => x.id), startedAt: now - 9e5, endedAt: now, items: qs.map((x, i) => ({ qid: x.id, familyId: x.id, choice, correct: choice === 'A', confidence: 'sure', at: now - 8e5 + i })) }];

test('answers Claude was unsure of stay out of every number, but can be practiced', () => {
  assert.deepEqual(qs.filter(x => countsIn(x)).map(x => x.id), ['key', 'sure', 'yours', 'typed']);
  assert.deepEqual(qs.filter(x => countsIn(x, true)).map(x => x.id), ['key']);
  const right = homeStats(qs, set('A'), now); assert.equal(right.learned, 4); assert.equal(right.total, 4);
  assert.equal(iaStats(qs, set('A')).attempts.length, 4);
  assert.ok(!mistakes(qs, set('B')).topics.some(t => t.list.some(x => x.q.id === 'unsure'))); assert.equal(mistakes(qs, set('B')).open, 4);
  const only = set('B').map(s => ({ ...s, items: s.items.filter(i => i.qid === 'unsure') })); assert.equal(levels(qs, only).skill('Pricing'), 0);
  assert.ok(poolFor(qs, [], { mode: 'mixed' }).some(x => x.id === 'unsure'));
});
test('a set says how many answers it left out, and new tests do not draw them', () => {
  const counts = id => countsIn(qs.find(x => x.id === id)), sc = scoreSession(set('A')[0], counts);
  assert.deepEqual([sc.correct, sc.answered, sc.total, sc.out], [4, 4, 4, 1]); assert.equal(scoreSession(set('A')[0]).answered, 5);
  assert.deepEqual(buildTest(qs, [], { n: 5, mix: 'any', mode: 'mixed' }, { seed: 1 }).queue.sort(), ['key', 'sure', 'typed', 'yours']);
});
test('two edits to different fields of one question both stay', () => {
  assert.deepEqual(overlay({ id: 'a', notes: 'theirs', difficulty: 'easy', flagged: true }, { id: 'a', notes: '', flagged: false }, ['flagged', 'difficulty']), { id: 'a', notes: 'theirs', flagged: false });
});
