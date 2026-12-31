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

test('old device copies refresh once and leave sync data alone', async () => {
  const old = { questions: [{ id: 'old' }], sources: [{ id: 'exam1' }] };
  const next = { questions: [base], sources: [{ id: 'exam1' }] };
  const cache = new Map([['library-v1', old], ['seq', '41']]);
  const store = { kvGet: k => cache.get(k), kvSet: (k, v) => cache.set(k, v) };
  const unavailable = status => async () => { throw Object.assign(Error('unavailable'), { status }); };
  assert.deepEqual(await loadLibrary(store, unavailable(0)), old);
  await assert.rejects(loadLibrary(store, unavailable(401)), /unavailable/);
  await assert.rejects(loadLibrary(store, async () => ({ questions: [] })));
  assert.deepEqual(cache.get('library-v1'), old);
  assert.deepEqual(await loadLibrary(store, async () => next), next);
  assert.deepEqual(await loadLibrary(store, () => assert.fail('already up to date')), next);
  assert.equal(cache.get('seq'), '41');
  assert.equal(cache.size, 2);
});

test('a flag on an old unofficial key keeps its notes and gets the verified correction', () => {
  const saved = { ...structuredClone(base), answer: 'A', answerStatus: 'claude', answerUnsure: true,
    explanation: 'Old explanation', explanationProvenance: 'unofficial', notes: 'My notes', flagged: true };
  const updated = withLibrary(saved, base);
  assert.equal(updated.answer, 'B');
  assert.equal(updated.answerStatus, 'source');
  assert.equal(updated.answerUnsure, false);
  assert.equal(updated.explanation, base.explanation);
  assert.equal(updated.notes, 'My notes');
  assert.equal(updated.flagged, true);
  const personal = { ...saved, answer: 'A', answerStatus: 'claude', answerYours: true, explanation: 'My own key' };
  assert.deepEqual(withLibrary(structuredClone(personal), base), personal);
});
