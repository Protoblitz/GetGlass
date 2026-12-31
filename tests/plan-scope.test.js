import test from 'node:test';
import assert from 'node:assert/strict';
import { planned, choose, pickOf, progress } from '../public/js/plan-model.js';

const q = (id, difficulty, ...exams) => ({ id, familyId: id, difficulty, answer: 'A', answerStatus: 'verified', choices: [{ key: 'A' }, { key: 'B' }], stem: id, occurrences: exams.map(([level, sourceId]) => ({ level, sourceId })) });
const all = [q('d', 'easy', ['District', 'a']), q('s', 'hard', ['State', 'b']), q('i', 'hard', ['ICDC', 'c']), q('i2', 'easy', ['ICDC', 'c']), q('dup', 'medium', ['District', 'a'], ['ICDC', 'c'])];
const ids = plan => planned(all, plan).map(x => x.id);
const pick = (exams, diff = {}) => choose(null, { pick: { exams, diff } });

test('nothing picked means every question', () => assert.deepEqual(ids(null), ['d', 's', 'i', 'i2', 'dup']));
test('one group, or a mix of groups', () => {
  assert.deepEqual(ids(pick(['District'])), ['d', 'dup']);
  assert.deepEqual(ids(pick(['Duplicates'])), ['dup']);
  assert.deepEqual(ids(pick(['Association', 'ICDC'])), ['s', 'i', 'i2', 'dup']); // State counts as Association
});
test('difficulty can differ by group, or narrow everything', () => {
  assert.deepEqual(ids(pick(['District', 'ICDC'], { ICDC: ['hard'] })), ['d', 'i', 'dup']); // dup is in through District
  assert.deepEqual(ids(pick([], { all: ['hard'] })), ['s', 'i']);
});
test('the pick survives choosing how much, and before a plan runs', () => {
  const plan = choose(pick(['ICDC']), { target: 'full' });
  assert.deepEqual(pickOf(plan).exams, ['ICDC']); assert.equal(progress(all, [], plan, null).total, 3);
});
