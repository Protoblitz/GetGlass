// Levels, recommended exams, skill flashcards, roleplay scoring and chapter totals. Every question here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPETITION, examOrder, setGoal } from '../public/js/model.js';
import { examsAt, pickExams } from '../public/js/tests-model.js';
import { examStart } from '../public/js/plan-model.js';
import { WAIT, dueAt, examCounts, roundOf, skillDeck, stepAfter } from '../public/js/skills.js';
import { RANKS, cleanGrade, cleanQuestions, cleanScenario, nextUp, pointsFor, rankOf, rowsFor, totalOf } from '../public/js/roleplay-model.js';
import { ROLEPLAYS } from '../public/js/roleplays.js';
import { weakest } from '../public/js/chapter.js';

const q = (id, occ = [], more) => ({ id, fp: id, familyId: id, stem: id, answer: 'A', answerStatus: 'source', ia: 'Pricing', issues: [], choices: ['A', 'B', 'C', 'D'].map(key => ({ key, text: key })), occurrences: occ.map(([sourceId, level, year]) => ({ sourceId, level, year })), ...more });

test('the goal sets the date, and a District date has to be added', () => {
  setGoal({ level: 'ICDC' }); assert.deepEqual([COMPETITION.level, COMPETITION.startDate, COMPETITION.noDate], ['ICDC', '2027-04-17', false]); assert.equal(new Date(examStart()).getMonth(), 3);
  setGoal({ level: 'District' }); assert.equal(COMPETITION.noDate, true);
  setGoal({ level: 'District', dates: { District: '2027-01-30' } }); assert.deepEqual([COMPETITION.startDate, COMPETITION.noDate], ['2027-01-30', false]);
  setGoal({ level: 'nope', dates: { Association: 'soon' } }); assert.deepEqual([COMPETITION.level, COMPETITION.startDate], ['Association', '2027-02-25']);
  setGoal(); assert.equal(COMPETITION.level, 'Association');
});
test('new questions come from the goal level first', () => {
  const qs = [q('d', [['1', 'District']]), q('s', [['2', 'State']]), q('i', [['3', 'ICDC']]), q('r', [['1', 'District'], ['3', 'ICDC']]), q('n')];
  const order = l => { const p = examOrder(qs, l); return [...qs].sort((a, b) => p(a) - p(b)).map(x => x.id).join(''); };
  assert.deepEqual(['District', 'Association', 'ICDC'].map(order), ['drisn', 'sridn', 'irsdn']);
});
test('exams are listed by level, and taken ones step aside', () => {
  const src = [['a', 'State', '2026'], ['b', 'State', '2024'], ['c', 'District', '2026'], ['d', null, null], ['e', 'State', '2023']].map(([id, level, year]) => ({ id, name: id, level, year }));
  const qs = src.flatMap(s => Array.from({ length: s.id === 'e' ? 20 : 60 }, (_, i) => q(s.id + i, [[s.id, s.level, s.year]])));
  const took = { id: 'x', endedAt: 9, recipe: { source: 'a' }, queue: Array.from({ length: 60 }, (_, i) => 'a' + i), items: Array.from({ length: 60 }, (_, i) => ({ qid: 'a' + i, choice: 'A', correct: i < 45 })) };
  assert.deepEqual(examsAt(src, qs, [], 'Association').map(e => [e.id, e.n, e.fresh, e.best]), [['a', 60, 60, null], ['b', 60, 60, null]]);
  const after = examsAt(src, qs, [took], 'Association'); assert.deepEqual([after[0].best, after[0].fresh], [75, 0]); assert.deepEqual(pickExams(after).map(e => e.id), ['b', 'a']);
  assert.deepEqual(examsAt(src, qs, [], 'ICDC'), []);
});
test('skill cards follow how often exams used them, at the goal level first', () => {
  const s = (id, pi, ...occ) => q(id, occ, { pi, piText: `Explain ${pi} (CS).` });
  const qs = [s('1', 'A:1', ['x', 'State', '2020']), s('2', 'A:1', ['y', 'State', '2024']), s('3', 'B:1', ['d1', 'District'], ['d2', 'District']), s('4', 'B:1', ['x', 'State']), s('5', 'C:1', ['i', 'ICDC']), q('6', [['x', 'State']], { pi: 'D:1' })];
  const deck = skillDeck(qs, 'Association'); assert.deepEqual(deck.map(c => [c.pi, c.here, c.all, c.name]), [['A:1', 2, 2, 'Explain A:1'], ['B:1', 1, 3, 'Explain B:1'], ['C:1', 0, 1, 'Explain C:1']]);
  assert.equal(deck[0].qs[0].id, '2'); assert.equal(skillDeck(qs, 'District')[0].pi, 'B:1'); assert.deepEqual(examCounts(qs, 'Association'), { all: 5, here: 2 });
  const now = Date.now(), r = roundOf(deck, { 'C:1': { b: 1, at: now - 3 * 864e5 }, 'A:1': { b: 2, at: now } }, 20, now); assert.deepEqual(r.list.map(c => c.pi), ['C:1', 'B:1']);
  assert.deepEqual(['again', 'hard', 'good', 'easy'].map(g => stepAfter({ b: 3 }, g)), [0, 2, 4, 5]); assert.equal(stepAfter({ b: 6 }, 'easy'), WAIT.length - 1); assert.ok(dueAt({ b: 0, at: now }) <= now);
});
test('the judge form adds up to 100, and AI scores stay inside it', () => {
  const sc = ROLEPLAYS[0], rows = rowsFor(sc), full = Object.fromEntries(rows.map(r => [r.key, r.max])); assert.equal(totalOf(sc, full), 100);
  for (const max of [6, 8, 10]) { assert.equal(pointsFor(3, max), max); RANKS.forEach((_, i) => assert.equal(rankOf(pointsFor(i, max), max), i)); }
  const g = cleanGrade({ rows: rows.map(r => ({ key: r.key, points: 99, why: 'x'.repeat(999) })), good: ['a', '', 'b', 'c', 'd'], fix: 'no', better: null }, sc);
  assert.equal(g.total, 100); assert.deepEqual([g.good.length, g.fix.length, g.notes.unique.length], [3, 0, 400]);
  assert.equal(cleanGrade({ rows: rows.slice(1).map(r => ({ key: r.key, points: 1 })) }, sc), null); assert.equal(cleanGrade(null, sc), null);
});
test('scenarios and questions are checked before use', () => {
  assert.equal(new Set(ROLEPLAYS.map(r => r.id)).size, ROLEPLAYS.length); for (const l of ['District', 'Association', 'ICDC']) assert.equal(ROLEPLAYS.filter(r => r.level === l).length, 4);
  for (const r of ROLEPLAYS) { assert.equal(r.skills.length, 5, r.id); assert.equal(r.questions.length, 2, r.id); assert.ok(cleanScenario(r), r.id); }
  assert.equal(cleanScenario({ title: 'a', situation: 'b', task: 'c', skills: ['one'] }), null); assert.equal(cleanScenario('x'), null);
  const good = i => ({ stem: 'Q' + i, right: 'yes', wrong: ['a', 'b', 'c'], why: 'because' }), out = cleanQuestions([good(1), good(2), { ...good(3), wrong: ['yes', 'b', 'c'] }, good(4)]);
  assert.equal(out.length, 3); assert.ok(out.every(x => x.choices[x.answer] === 'yes' && x.choices.length === 4)); assert.equal(cleanQuestions([good(1)]), null);
  const t = (id, total) => ({ scenario: { id }, total }); assert.equal(nextUp(ROLEPLAYS, [t('d1', 50)], 'District').id, 'd2'); assert.equal(nextUp(ROLEPLAYS, [t('d1', 50), t('d2', 40), t('d3', 90), t('d4', 80)], 'District').id, 'd2');
});
test('a chapter’s weakest topics add everyone up', () => {
  const p = topics => ({ stats: { topics } }); assert.deepEqual(weakest([p([['Pricing', 2, 8], ['Selling', 9, 10]]), p([['Pricing', 4, 4], ['Promotion', 0, 3]]), { stats: null }]).map(t => [t.ia, t.right, t.n, t.people]), [['Pricing', 6, 12, 2], ['Selling', 9, 10, 1]]);
});
