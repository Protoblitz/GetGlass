import test from 'node:test';
import assert from 'node:assert/strict';
import { withLibrary, loadLibrary } from '../public/js/library.js';

const base = {
  id: 'q_shared', fp: 'shared', choices: [{ key: 'A', text: 'Blue' }, { key: 'B', text: 'Green' }],
  occurrences: [{ sourceId: 'exam1', number: 8 }], answer: 'B', answerStatus: 'source',
  explanation: 'The second choice.', explanationProvenance: 'source',
};

test('a saved copy keeps personal work while gaining a missing key in its own choice order', () => {
  const mine = structuredClone(base);
  mine.choices.reverse();
  mine.choices.forEach((x, i) => x.key = 'AB'[i]);
  Object.assign(mine, { answer: null, answerStatus: 'missing', explanation: '', flagged: true,
    notes: 'Keep me', occurrences: [{ sourceId: 'mine', number: 1 }] });
  withLibrary(mine, base);
  withLibrary(mine, base);
  assert.equal(mine.answer, 'A');
  assert.equal(mine.explanation, base.explanation);
  assert.deepEqual(mine.occurrences[1].order, ['B', 'A']);
  assert.equal(mine.occurrences.length, 2);
  assert.equal(mine.notes, 'Keep me');
  assert.ok(mine.flagged);
  assert.equal(base.occurrences.length, 1);
});

test('personal keys and disputes take precedence over the built-in key', () => {
  for (const answerStatus of ['verified', 'user', 'conflict']) {
    const mine = { ...base, answerStatus, answer: 'A', explanation: 'My reasoning' };
    assert.deepEqual(withLibrary(structuredClone(mine), base), mine);
  }
});

test('use the account cache on repeat visits without writing the library to study documents', async () => {
  const cache = new Map();
  const store = { kvGet: k => cache.get(k), kvSet: (k, v) => cache.set(k, v) };
  await assert.rejects(loadLibrary(store, async () => { throw Error('signed out'); }), /signed out/);
  assert.equal(cache.size, 0);
  const bank = { questions: [base], sources: [{ id: 'exam1' }] };
  await loadLibrary(store, async () => bank);
  assert.deepEqual(await loadLibrary(store, () => assert.fail('offline')), bank);
});
