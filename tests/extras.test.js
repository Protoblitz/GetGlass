// Key terms, weak skills, pacing, changed answers and unofficial explanations. Every question here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyClaudeAnswers, applyKeyToSource, weakSkills } from '../public/js/model.js';
import { after, cardKey, deck, isDue, termsIn } from '../public/js/cards.js';
import { TERMS } from '../public/js/terms.js';
import { gradeTest, markAnswer, mergeTests, pacing, switches } from '../public/js/tests-model.js';

const q = (id, more) => ({ id, fp: id, familyId: id, stem: `Stem of ${id}`, choices: [...'ABCD'].map(key => ({ key, text: `${key} of ${id}` })), answer: 'A', answerStatus: 'source', issues: [], ia: 'Pricing', occurrences: [], ...more });
const set = (list, at = 1e12) => [{ id: 's' + at, queue: list.map(l => l[0].id), startedAt: at, endedAt: at + 1, items: list.map(([x, choice], i) => ({ qid: x.id, familyId: x.id, choice, correct: choice === x.answer, confidence: 'sure', ms: 5, at: at + i })) }];
const names = text => [...termsIn(text)].map(t => t.name).sort();

test('terms are found in any form, the longest one wins, and ordinary words are left alone', () => {
  assert.deepEqual(names('Two channels of distribution? No: a distribution channel.'), ['channel of distribution']);
  assert.deepEqual(names('Price-skimming isn\'t; skimming pricing is. Inventories, tariffs and SKUs'), ['inventory', 'price skimming', 'stock keeping unit', 'tariff']);
  assert.deepEqual(names('market segmentation'), ['market segmentation']); assert.deepEqual(names('intangible'), ['intangible']);
  assert.deepEqual(names('What is the best way for a business to sell more products to its customers at a good price?'), []);
  const all = TERMS.flatMap(t => [t.name, ...t.other]); assert.equal(new Set(all).size, all.length); assert.ok(TERMS.every(t => t.means.length > 15));
  for (const t of TERMS) assert.ok(termsIn(t.name).has(t), t.name);
});
test('the deck comes from missed questions only, with terms in the answers first', () => {
  const a = q('a', { stem: 'A store sees a tariff. What is this?', choices: [{ key: 'A', text: 'Penetration pricing' }, { key: 'B', text: 'Price skimming' }, { key: 'C', text: 'A press release' }, { key: 'D', text: 'x' }] }), b = q('b', { stem: 'About a boycott' });
  const d = deck([a, b], set([[a, 'B'], [b, 'A']])); assert.deepEqual(d.map(c => c.term.name).sort(), ['penetration pricing', 'price skimming', 'tariff']); assert.equal(d[2].term.name, 'tariff');
  assert.equal(deck([{ ...a, answerStatus: 'claude', answerUnsure: true }], set([[a, 'B']])).length, 0);
});
test('a known card waits longer each time, and one not known is back the same day', () => {
  const now = Date.now(), k = cardKey('tariff'); let s = after(null, true, now); assert.ok(!isDue({ [k]: s }, 'tariff', now)); assert.ok(isDue({ [k]: s }, 'tariff', now + 864e5 * 1.1));
  s = after(s, true, now); assert.equal(s.b, 2); assert.ok(!isDue({ [k]: s }, 'tariff', now + 864e5 * 1.5)); s = after(s, false, now); assert.ok(isDue({ [k]: s }, 'tariff', now)); assert.ok(isDue(null, 'tariff'));
});
test('weak skills go by the latest answer and need two misses', () => {
  const pr = [1, 2, 3].map(i => q('p' + i, { pi: 'PR:001', piText: 'Explain pricing (SP)' })), se = [1, 2].map(i => q('s' + i, { pi: 'SE:001', piText: 'Sell well.' })), all = [...pr, ...se];
  const first = set([[pr[0], 'B'], [pr[1], 'B'], [pr[2], 'A'], [se[0], 'B'], [se[1], 'A']]);
  const w = weakSkills(all, first); assert.deepEqual(w.map(x => [x.name, x.right, x.n, x.ids.length]), [['Explain pricing', 1, 3, 3]]);
  assert.equal(weakSkills(all, [...first, ...set([[pr[0], 'A']], 2e12)]).length, 0);
});
test('changed answers: the first real pick is remembered, slips and going back are not changes', () => {
  let m = markAnswer(undefined, 'B', 1000); assert.equal(m.first, undefined);
  assert.equal(markAnswer(m, 'A', 1500).first, undefined); // a slip
  m = markAnswer(m, '', 9000); assert.deepEqual([m.choice, m.first], ['', 'B']); m = markAnswer(m, 'A', 20000); assert.equal(m.first, 'B');
  const qs = ['a', 'b', 'c', 'd'].map(x => q(x)), byId = new Map(qs.map(x => [x.id, x]));
  const marks = { a: m, b: { choice: 'B', first: 'A', at: 1 }, c: { choice: 'B', first: 'C', at: 1 }, d: { choice: 'A', first: 'A', at: 1 } };
  assert.deepEqual(switches({ marks }, byId), { helped: 1, hurt: 1, same: 1 });
  assert.equal(mergeTests({ marks, items: [] }, { marks: {}, items: [] }).doc.marks.a.first, 'B');
});
test('pacing finds slow questions and a rushed end, and says nothing about a short test', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ qid: 'q' + i, choice: 'A', correct: i % 2 === 0, ms: i === 3 ? 120000 : i > 14 ? 8000 : 30000, at: i }));
  const p = pacing({ items }); assert.equal(p.usual, 30000); assert.deepEqual(p.slow.map(i => i.qid), ['q3']); assert.deepEqual(p.rush, { ms: 8000, n: 5, right: 2 });
  assert.equal(pacing({ items: items.slice(0, 9) }), null); assert.equal(pacing({ items: items.map(i => ({ ...i, ms: 30000 })) }).rush, null);
});
test('an unofficial explanation goes with its own answer and gives way to an official one', () => {
  const open = q('o', { answer: null, answerStatus: 'missing', explanation: '', explanationProvenance: null, answerCandidates: [], occurrences: [{ sourceId: 'x', number: 1 }] }), keyed = q('k', { explanation: '' }), has = q('h', { explanation: 'From the file', explanationProvenance: 'source' });
  const f = { o: { answer: 'B of o', why: 'Because B.' }, k: { answer: 'A of k', keyed: true, why: 'Because A.' }, h: { answer: 'A of h', why: 'Mine' } };
  assert.deepEqual(applyClaudeAnswers([open, keyed, has], f).map(x => x.id), ['o', 'k']); assert.equal(applyClaudeAnswers([open, keyed, has], f).length, 0);
  assert.deepEqual([open.answer, open.explanationProvenance, keyed.answerStatus, keyed.explanation, has.explanation], ['B', 'unofficial', 'source', 'Because A.', 'From the file']);
  assert.equal(applyClaudeAnswers([q('k', { explanation: '' })], { k: { answer: 'C of k', why: 'No' } }).length, 0); // explains another answer
  applyKeyToSource([open], 'x', { '1:1': { answer: 'C', explanation: '' } }); assert.deepEqual([open.answer, open.explanation], ['C', '']);
});
test('a Smart pick says what is in it and why, and topics no question covers are named', async () => {
  const { pickReason, recommend, iaStats } = await import('../public/js/model.js');
  const a = [1, 2, 3].map(i => q('a' + i, { ia: 'Promotion' })), b = q('b', { ia: 'Pricing' }), all = [...a, b], ss = set([[b, 'B']]);
  assert.match(pickReason(all, ss, all.map(x => x.id), 'Association', 'State'), /^1 to review, 3 new\. Most new ones are Promotion: \d+ of 100 State questions, none tried yet\.$/);
  assert.equal(pickReason(all, ss, ['b'], 'Association', 'State'), '1 to review');
  const gaps = recommend(iaStats(all, ss, 'Association')).blocked.map(r => r.ia); assert.ok(gaps.includes('Selling') && !gaps.includes('Pricing'));
});
test('the site\'s own questions are whole, and none of them repeats', async () => {
  const { OWN } = await import('../public/js/samples.js'), { matchIA } = await import('../public/js/model.js');
  assert.equal(new Set(OWN.map(x => x.stem)).size, OWN.length); assert.equal(OWN.length >= 60, true);
  for (const x of OWN) { assert.ok(matchIA(x.ia), x.ia); assert.equal(new Set(x.choices.map(c => c.text)).size, 4); assert.ok(x.explanation.length > 30 && x.choices.some(c => c.key === x.answer)); }
});
