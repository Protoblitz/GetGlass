import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLUEPRINTS, applyKeyToSource, mergeRecords, scorable, iaStats, homeStats, resumeAt, soundSession, recommend, pickQuestions, annotateAttempts, allAttempts, linkFamily, fingerprints, iaFromPI, matchIA, daysBetween, phases, estAccuracy, difficulty, fits, predictAreas, applyClaudeAnswers, readAnswersFile, rescore, adjustRatings, applyTopicHints, poolFor, NO_TOPIC, standings, repeated, DUPLICATES } from '../public/js/model.js';
import { parseExamText, parseCSV, parseRows, parseJSONQuestions, guessMeta } from '../public/js/parse.js';
import { DEMO_QUESTIONS, DEMO_SOURCE } from './fixtures/demo-original.js';
import { SAMPLE_IMPORT_TEXT } from './fixtures/sample.js';

const rec = (n, stem, ch, answer, extra = {}) => ({ number: n, stem, choices: ch.map((t, i) => ({ key: 'ABCD'[i], text: t })), answer, ...extra });
const src = id => ({ id, name: id, exam: id });
const bankOf = (...results) => { const m = new Map(); for (const r of results) for (const [k, v] of r.changed) m.set(k, v); return [...m.values()]; };

test('blueprint levels each sum to 100', () => {
  for (const [lvl, m] of Object.entries(BLUEPRINTS['mkt-2026-27'].levels)) assert.equal(Object.values(m).reduce((a, b) => a + b, 0), 100, lvl);
});

test('demo set: 24 original questions, all scorable, all with an area', () => {
  const { changed, report } = mergeRecords([], DEMO_QUESTIONS.map((q, i) => ({ ...q, number: i + 1 })), DEMO_SOURCE, 1);
  const qs = [...changed.values()];
  assert.equal(qs.length, 24); assert.equal(report.newQuestions, 24);
  assert.ok(qs.every(scorable)); assert.ok(qs.every(q => q.ia && q.answerStatus === 'original-demo' && q.origin === 'demo'));
});

test('parser: numbered questions, removes repeated headers, reads key with PI codes', () => {
  const p = parseExamText(SAMPLE_IMPORT_TEXT);
  assert.equal(p.records.length, 5);
  assert.deepEqual(p.records.map(r => r.answer), ['A', 'D', 'A', null, 'A']);
  assert.equal(p.records[0].pi, 'PR:003');
  assert.equal(p.records[4].choices.length, 2);
  assert.ok(!p.records.some(r => /ORIGINAL SAMPLE/.test(r.stem + r.choices.map(c => c.text).join(''))));
});

test('parser: inline answers, explanations, multi-line stems and one-line choices', () => {
  const t = `1. Which is a
long question?
A. One B. Two C. Three D. Four
Answer: C
Explanation: Because three.
2) Second?
a) w
b) x
c) y
d) z
Correct answer - b`;
  const p = parseExamText(t);
  assert.equal(p.records.length, 2);
  assert.equal(p.records[0].stem, 'Which is a long question?');
  assert.deepEqual(p.records[0].choices.map(c => c.text), ['One', 'Two', 'Three', 'Four']);
  assert.equal(p.records[0].answer, 'C');
  assert.match(p.records[0].explanation, /Because three/);
  assert.equal(p.records[1].answer, 'B');
});

test('parser: answer key restarting at 1 without a KEY header, and a key table', () => {
  const qs = Array.from({ length: 6 }, (_, i) => `${i + 1}. Q${i + 1} text\nA. a${i}\nB. b${i}\nC. c${i}\nD. d${i}`).join('\n');
  const p = parseExamText(qs + '\n1. B\nRationale one.\n2. C\n3. A 4. D 5. B 6. C');
  assert.deepEqual(p.records.map(r => r.answer), ['B', 'C', 'A', 'D', 'B', 'C']);
  assert.match(p.records[0].explanation, /Rationale one/);
});

test('parser never invents a key', () => {
  const p = parseExamText('1. Q?\nA. a\nB. b\nC. c\nD. d');
  assert.equal(p.records[0].answer, null);
});

test('CSV/JSON rows: header mapping and answer given as choice text', () => {
  const rows = parseCSV('Question,A,B,C,D,Correct Answer,Instructional Area\n"Price, with comma?",x,y,z,w,y,Pricing\n');
  const r = parseRows(rows).records[0];
  assert.equal(r.stem, 'Price, with comma?'); assert.equal(r.answer, 'B'); assert.equal(r.ia, 'Pricing');
  const j = parseJSONQuestions({ questions: [{ question: 'Q', choices: ['a', 'b', 'c', 'd'], answer: 'd' }] }).records[0];
  assert.equal(j.answer, 'D');
  assert.equal(parseRows([['foo', 'bar']]).records.length, 0);
});

test('dedupe: exact, reordered (answer remapped), re-import is idempotent', () => {
  const a = mergeRecords([], [rec(1, 'What is X?', ['p', 'q', 'r', 's'], 'B')], src('s1'), 1);
  let bank = bankOf(a);
  const b = mergeRecords(bank, [rec(7, 'What is  x?', ['p', 'q', 'r', 's'], 'B'), rec(8, 'What is X?', ['s', 'q', 'p', 'r'], 'B')], src('s2'), 2);
  assert.equal(b.report.exactDuplicates, 1); assert.equal(b.report.reordered, 1); assert.equal(b.report.newQuestions, 0);
  bank = bankOf(a, b);
  assert.equal(bank.length, 1); assert.equal(bank[0].occurrences.length, 3);
  assert.equal(bank[0].answer, 'B'); assert.equal(bank[0].answerStatus, 'source'); // 'q' in both orders
  const c = mergeRecords(bank, [rec(7, 'What is x?', ['p', 'q', 'r', 's'], 'B')], src('s2'), 3);
  assert.equal(c.report.alreadyImported, 1); assert.equal(bank[0].occurrences.length, 3);
});

test('dedupe: conflicting keys are flagged and not scorable', () => {
  const a = mergeRecords([], [rec(1, 'Q?', ['p', 'q', 'r', 's'], 'A')], src('s1'), 1);
  const b = mergeRecords(bankOf(a), [rec(1, 'Q?', ['p', 'q', 'r', 's'], 'C')], src('s2'), 2);
  const q = bankOf(a, b)[0];
  assert.equal(q.answerStatus, 'conflict'); assert.equal(b.report.conflicts, 1); assert.equal(scorable(q), false);
});

test('missing key and malformed records are kept, reported, and never scorable', () => {
  const r = mergeRecords([], [rec(1, 'No key?', ['a', 'b', 'c', 'd'], null), rec(2, 'Three?', ['a', 'b', 'c'], 'A')], src('s1'), 1);
  const qs = [...r.changed.values()];
  assert.equal(qs.length, 2); assert.equal(r.report.missingKey, 1); assert.equal(r.report.needsReview, 1); assert.equal(r.report.issues.length, 1);
  assert.ok(qs.every(q => !scorable(q)));
});

test('similar questions are suggested, never merged', () => {
  const a = mergeRecords([], [rec(1, 'A bookstore gives a free tote bag to shoppers who spend $40. This is', ['Sales promotion', 'Advertising', 'Public relations', 'Personal selling'], 'A')], src('s1'), 1);
  const b = mergeRecords(bankOf(a), [rec(1, 'A bookstore gives a free tote bag to shoppers spending $40. Which element is this?', ['Sales promotion', 'Advertising', 'Publicity', 'Personal selling'], 'A')], src('s2'), 2);
  const bank = bankOf(a, b);
  assert.equal(bank.length, 2); assert.notEqual(bank[0].familyId, bank[1].familyId);
  assert.equal(b.report.similar.length, 1); assert.equal(b.report.similar[0].kind, 'reworded');
});

test('area classification: from text, else inferred from PI code', () => {
  assert.equal(matchIA('marketing information management'), 'Marketing-Information Management');
  assert.equal(iaFromPI('PR:001'), 'Promotion'); assert.equal(iaFromPI('XX:1'), null);
  const r = mergeRecords([], [rec(1, 'Q?', ['a', 'b', 'c', 'd'], 'A', { pi: 'SE:017' })], src('s'), 1);
  const q = [...r.changed.values()][0];
  assert.equal(q.ia, 'Selling'); assert.equal(q.iaProvenance, 'pi-code');
});

function demoBank() { return [...mergeRecords([], DEMO_QUESTIONS.map((q, i) => ({ ...q, number: i + 1 })), DEMO_SOURCE, 1).changed.values()]; }

test('first attempt per FAMILY is the only unfamiliar evidence', () => {
  const qs = demoBank(); const [x, y] = qs;
  linkFamily(qs, x.id, y.id); // y becomes a variant of x
  const sessions = [{ id: 's', items: [
    { qid: x.id, choice: 'A', correct: true, at: 1 },
    { qid: x.id, choice: 'A', correct: true, at: 2 },
    { qid: y.id, choice: 'A', correct: true, at: 3 },
  ] }];
  const att = annotateAttempts(allAttempts(sessions), new Map(qs.map(q => [q.id, q])));
  assert.deepEqual(att.map(a => a.firstForFamily), [true, false, false]);
  const st = iaStats(qs, sessions);
  const row = st.rows.find(r => r.ia === x.ia);
  assert.equal(row.firstN, 1); assert.equal(row.attempted, x.ia === y.ia ? 3 : 2);
});

test('practice: "new" mode excludes every family already attempted; "missed" returns last-wrong only', () => {
  const qs = demoBank();
  const sessions = [{ id: 's', items: [{ qid: qs[0].id, choice: 'B', correct: false, at: 1 }, { qid: qs[1].id, choice: 'A', correct: true, at: 2 }] }];
  const fresh = pickQuestions(qs, sessions, { mode: 'new', n: 50, seed: 7 });
  assert.equal(fresh.length, 22); assert.ok(!fresh.some(q => q.id === qs[0].id || q.id === qs[1].id));
  const missed = pickQuestions(qs, sessions, { mode: 'missed', n: 50, seed: 7 });
  assert.deepEqual(missed.map(q => q.id), [qs[0].id]);
  const ad = pickQuestions(qs, sessions, { mode: 'adaptive', n: 10, seed: 3 });
  assert.equal(ad.length, 10); assert.equal(new Set(ad.map(q => q.id)).size, 10);
  const one = pickQuestions(qs, [], { mode: 'new', ia: 'Pricing', n: 10, seed: 1 });
  assert.ok(one.length === 2 && one.every(q => q.ia === 'Pricing'));
});

test('practice never serves unscorable questions', () => {
  const r = mergeRecords([], [rec(1, 'No key?', ['a', 'b', 'c', 'd'], null)], src('s'), 1);
  assert.equal(pickQuestions([...r.changed.values()], [], { mode: 'mixed', n: 10 }).length, 0);
});

test('recommendation: no data ranks by blueprint weight; areas with no questions are listed as blocked', () => {
  const qs = demoBank();
  const rec0 = recommend(iaStats(qs, []));
  assert.equal(rec0.ranked[0].ia, 'Marketing-Information Management'); // 14 items, largest
  assert.ok(rec0.blocked.some(r => r.ia === 'Business Law'));
  assert.equal(estAccuracy(0, 0), 0.5);
});

test('recommendation responds to performance', () => {
  const qs = demoBank();
  const mim = qs.filter(q => q.ia === 'Marketing-Information Management');
  const items = mim.map((q, i) => ({ qid: q.id, choice: q.answer, correct: true, at: i + 1 }));
  // five more correct first tries in MIM via fake extra questions is impossible with demo; just check MIM drops
  const r = recommend(iaStats(qs, [{ id: 's', items }]));
  const before = recommend(iaStats(qs, [])).ranked.find(x => x.ia === 'Marketing-Information Management').priority;
  const after = r.ranked.find(x => x.ia === 'Marketing-Information Management').priority;
  assert.ok(after < before);
});

test('dates and phases', () => {
  assert.equal(daysBetween('2026-12-24', '2027-02-25'), 63);
  const p = phases('2026-12-24');
  assert.equal(p.length, 5); assert.equal(p[0].startDay, 0); assert.equal(p[4].endDay, 63);
});

test('guessMeta reads year and level from file names', () => {
  assert.deepEqual(guessMeta('2023 ICDC Marketing Exam.pdf'), { exam: '2023 ICDC Marketing Exam', year: '2023', level: 'ICDC' });
  assert.equal(guessMeta('district 2021.pdf').level, 'District');
});

test('fingerprints ignore case, spacing, punctuation and choice order', () => {
  const a = fingerprints(rec(1, 'What is X?', ['a', 'b', 'c', 'd'])), b = fingerprints(rec(1, 'what is  x', ['d', 'c', 'B', 'a']));
  assert.equal(a.fp, b.fp); assert.notEqual(a.orderSig, b.orderSig);
});

test('two-column choices (A C B D order), cover pages and repeated blocks are handled', () => {
  const t = `Test 1234
MARKETING CLUSTER EXAM
1
1. First question about pricing
A. alpha. C. gamma.
B. beta. D. delta.
2. Second question
A. one
C. three
B. two
D. four
3. Third question
A. a3
B. b3
C. c3
D. d3
4. Fourth
A. a4
B. b4
C. c4
D. d4
2. Second question
A. one
C. three
B. two
D. four
5. Fifth
A. a5
B. b5
C. c5
D. d5
6. Sixth
A. a6
B. b6
C. c6
D. last choice
Marketing Cluster Exam
RMS – Retail Merchandising Series Event
CAUTION: Posting these materials on a website is a copyright violation.
KEY
Test 1234
MARKETING CLUSTER EXAM
1. C
Gamma. Rationale text.
SOURCE: PI:002 Explain factors affecting pricing decisions
SOURCE: Some textbook,
continued reference.
2
2. B
Two. Rationale.
SOURCE: CM:001`;
  const p = parseExamText(t);
  assert.equal(p.records.length, 6);
  assert.deepEqual(p.records[0].choices.map(c => c.key + c.text), ['Aalpha.', 'Bbeta.', 'Cgamma.', 'Ddelta.']);
  assert.deepEqual(p.records[1].choices.map(c => c.text), ['one', 'two', 'three', 'four']);
  assert.equal(p.records[3].choices[3].text, 'd4'); // repeated block skipped, not glued on
  assert.equal(p.records[5].choices[3].text, 'last choice'); // cover text not glued on
  assert.equal(p.records[0].answer, 'C'); assert.equal(p.records[0].pi, 'PI:002');
  assert.equal(p.records[0].piText, 'Explain factors affecting pricing decisions');
  assert.equal(p.records[0].explanation, 'Gamma. Rationale text.');
  assert.deepEqual(p.records[0].refs, ['Some textbook, continued reference.']);
  assert.equal(p.records[1].pi, 'CM:001'); assert.equal(p.testNumber, '1234');
});

test('key-only file parses to keys, and applies to a separately imported exam (with reordered occurrence)', () => {
  const keyFile = parseExamText('KEY\nTest Number 1062\n1. D\nRegulated. Because.\nSOURCE: BL:071\n2. A\nAlpha.');
  assert.equal(keyFile.records.length, 0); assert.equal(keyFile.keyEntries, 2); assert.equal(keyFile.testNumber, '1062');
  // existing bank: question 1 came first from another source in a different order
  const other = mergeRecords([], [rec(9, 'Debtor creditor?', ['Regulated', 'Monitor', 'Compete', 'Standards'], 'A')], src('s0'), 1);
  const exam = mergeRecords(bankOf(other), [rec(1, 'Debtor creditor?', ['Monitor', 'Standards', 'Compete', 'Regulated'], null), rec(2, 'Q2?', ['a', 'b', 'c', 'd'], null)], src('s1'), 2);
  const bank = bankOf(other, exam);
  const { report } = applyKeyToSource(bank, 's1', keyFile.keys);
  assert.equal(report.applied, 2); assert.equal(report.conflicts, 0);
  const q1 = bank.find(q => q.stem === 'Debtor creditor?'); assert.equal(q1.answer, 'A'); // D in s1 order = "Regulated" = canonical A
  const q2 = bank.find(q => q.stem === 'Q2?'); assert.equal(q2.answer, 'A'); assert.equal(q2.answerStatus, 'source'); assert.ok(scorable(q2));
  assert.equal(q1.ia, 'Business Law');
});

test('multi-exam file: parts get labels', () => {
  const one = n => Array.from({ length: 6 }, (_, i) => `${i + 1}. ${n} q${i}\nA. a\nB. b\nC. c\nD. d`).join('\n');
  const p = parseExamText(`Test 1028\nMARKETING CLUSTER EXAM\n${one('x')}\n2010 HS ICDC\nMARKETING CLUSTER EXAM\n${one('y')}`);
  assert.equal(p.records.length, 12);
  assert.deepEqual(p.parts.map(x => x.label), ['Test 1028', '2010 HS ICDC']);
});

test('home page numbers: learned means solid, and weeks, topics and pace add up', () => {
  const day = (d, h = 12) => new Date(2026, 11, d, h).getTime(), now = day(25);
  const qs = Array.from({ length: 20 }, (_, i) => ({ id: 'q' + i, familyId: 'q' + i, ia: i < 10 ? 'Selling' : 'Promotion', answer: 'A', answerStatus: 'original-demo', choices: 'ABCD'.split('').map(key => ({ key, text: key })) }));
  assert.ok(qs.every(scorable));
  const it = (i, correct, at) => ({ qid: 'q' + i, familyId: 'q' + i, choice: correct ? 'A' : 'B', correct, at });
  const empty = homeStats(qs, [], now);
  assert.deepEqual([empty.total, empty.learned, empty.projected, empty.days.length, empty.topics.length], [20, 0, null, 0, 0]);
  const one = [{ id: 'a', items: [0, 1, 2, 3, 4].map(i => it(i, i < 2, day(16))) }];             // 2 of 5, week of Dec 14
  const h1 = homeStats(qs, one, day(16, 20));
  assert.equal(h1.learned, 2); assert.equal(h1.projected, null);                                 // one day is no pace
  const two = [...one, { id: 'b', items: [...[10, 11, 12, 13, 14].map(i => it(i, i < 14, day(22))), it(2, true, day(23)), it(0, false, day(24))] }];
  const h = homeStats(qs, two, now);
  assert.equal(h.learned, 5);                                                                    // 2 + 4 - 1 forgotten; q2, right just after a miss, is still shaky
  assert.deepEqual(h.days.map(d => d.learned), [2, 6, 6, 5]);
  assert.deepEqual(h.weeks.map(w => [w.k, w.n]), [[2, 5], [4, 5]]);
  assert.deepEqual(h.topics.map(t => [t.ia, t.first, t.latest, t.n, t.again]), [['Selling', 2, 2, 5, 2], ['Promotion', 4, 4, 5, 0]]);
  assert.equal(h.daysLeft, 62); assert.equal(h.pace, 5 / 10); assert.equal(h.projected, 20);     // capped at the total
  const gone = homeStats(qs.map(q => q.id === 'q10' ? { ...q, answerStatus: 'conflict' } : q), two, now);
  assert.equal(gone.total, 19); assert.equal(gone.learned, 4);                                   // unscored questions leave both numbers
});

test('an unfinished set resumes after the last answered question, and flagged questions can be practiced', () => {
  assert.equal(resumeAt({ queue: ['a', 'b', 'c'], idx: 1, items: [{ qid: 'a' }, { qid: 'b' }] }), 2); // answered b, closed the tab before Next
  assert.equal(resumeAt({ queue: ['a', 'b'], idx: 1, items: [{ qid: 'a' }] }), 1);
  assert.equal(resumeAt({ queue: ['a'], idx: 0, items: [{ qid: 'a' }] }), 1);
  const qs = ['a', 'b', 'c'].map(id => ({ id, familyId: id, answer: 'A', answerStatus: 'original-demo', flagged: id !== 'b', choices: 'ABCD'.split('').map(key => ({ key, text: key })) }));
  assert.deepEqual(pickQuestions(qs, [], { mode: 'flagged', n: 10 }).map(q => q.id).sort(), ['a', 'c']);
});

test('linking two questions later keeps what you learned, and damaged sets are ignored', () => {
  const qs = ['a', 'b'].map(id => ({ id, familyId: id, ia: 'Selling', answer: 'A', answerStatus: 'source', choices: 'ABCD'.split('').map(key => ({ key, text: key })) }));
  const s = [{ id: 's', queue: ['b'], items: [{ qid: 'b', familyId: 'b', choice: 'A', correct: true, at: 1e12 }] }];
  assert.equal(homeStats(qs, s, 1e12).learned, 1);
  linkFamily(qs, 'a', 'b');
  const h = homeStats(qs, s, 1e12); assert.equal(h.total, 1); assert.equal(h.learned, 1);
  assert.ok(soundSession(s[0]) && soundSession({ queue: [] }));
  for (const bad of [null, {}, { queue: 'x' }, { queue: [], items: 5 }, { queue: [], items: [null] }]) assert.ok(!soundSession(bad));
});

test('answers to questions that were removed stop counting, and imports keep their own', () => {
  const q = id => ({ id, familyId: id, ia: 'Selling', answer: 'A', answerStatus: 'source', choices: 'ABCD'.split('').map(key => ({ key, text: key })) });
  const it = (qid, correct, at) => ({ qid, familyId: qid, choice: correct ? 'A' : 'B', correct, at });
  const s = [{ id: 's', queue: ['gone', 'mine'], items: [it('gone', false, 1e12), it('mine', true, 1e12 + 1)] }];
  const h = homeStats([q('mine')], s, 1e12 + 2), st = iaStats([q('mine')], s);
  assert.deepEqual([h.total, h.learned, h.answeredToday], [1, 1, 1]); assert.equal(st.attempts.length, 1); assert.equal(st.unclassified.attempted, 0);
  const none = homeStats([], s, 1e12 + 2); assert.deepEqual([none.total, none.learned, none.days.length, none.projected], [0, 0, 0, null]);
});

test('difficulty: by fingerprint in any choice order, own choice wins, never from exam level', () => {
  const ch = ['Red', 'Blue', 'Green', 'Gold'];
  const a = bankOf(mergeRecords([], [rec(1, 'Made-up colour question?', ch, 'A')], { ...src('x'), level: 'District' }))[0];
  const ratings = new Map([[fingerprints(rec(1, 'Made-up colour question?', [...ch].reverse(), 'D')).fp, 'hard']]);
  assert.equal(difficulty(a, ratings), 'hard');
  assert.equal(difficulty({ ...a, difficulty: 'easy' }, ratings), 'easy');
  assert.equal(difficulty({ ...a, difficulty: 'nonsense' }, ratings), 'hard');
  assert.equal(difficulty(a, new Map()), null);
  assert.ok(fits(a, { diff: 'hard', exam: 'District' }, ratings)); assert.ok(!fits(a, { exam: 'ICDC' }, ratings));
  assert.ok(fits(a, { diff: 'none' }, new Map())); assert.ok(fits(a, {}, ratings));
});

test('practice sets respect difficulty and exam level in every mode', () => {
  const recs = lvl => Array.from({ length: 12 }, (_, i) => rec(i + 1, `${lvl} made-up item ${i} zebra${i}`, ['p' + i, 'q' + i, 'r' + i, 's' + i], 'A', { ia: 'Pricing' }));
  const b1 = mergeRecords([], recs('District'), { ...src('d'), level: 'District' }), qs = bankOf(b1, mergeRecords([...b1.changed.values()], recs('ICDC'), { ...src('i'), level: 'ICDC' }));
  const ratings = new Map(qs.map((q, i) => [q.fp, ['easy', 'hard'][i % 2]]));
  const sessions = [{ id: 's', mode: 'new', items: qs.map((q, i) => ({ qid: q.id, familyId: q.familyId, choice: 'B', correct: false, confidence: 'guess', at: i + 1 })) }];
  for (const q of qs) q.flagged = true;
  for (const mode of ['new', 'missed', 'unsure', 'flagged', 'mixed', 'due', 'adaptive']) {
    const got = pickQuestions(qs, mode === 'new' ? [] : sessions, { mode, diff: 'hard', exam: 'ICDC', ratings, n: 50, seed: 5 });
    assert.equal(got.length, 6, mode); assert.ok(got.every(q => fits(q, { diff: 'hard', exam: 'ICDC' }, ratings)), mode);
  }
});

test('Duplicates is an exam level: more than one exam, linked copies count, State ones match both', () => {
  const q = (id, familyId, ...on) => ({ id, fp: id, familyId, stem: id, choices: 'ABCD'.split('').map(key => ({ key, text: key })), answer: 'A', answerStatus: 'source', issues: [], occurrences: on.map(([sourceId, level]) => ({ sourceId, level })) });
  const qs = [q('state', 'state', ['s1', 'State']), q('stateTwice', 'stateTwice', ['s1', 'State'], ['s2', 'State']), q('stateAndIcdc', 'stateAndIcdc', ['s1', 'State'], ['i1', 'ICDC']),
    q('distAndIcdc', 'distAndIcdc', ['d1', 'District'], ['i1', 'ICDC']), q('sameExam', 'sameExam', ['d1', 'District'], ['d1', 'District']), q('copy1', 'linked', ['d1', 'District']), q('copy2', 'linked', ['i1', 'ICDC'])];
  assert.deepEqual([...repeated(qs)].sort(), ['distAndIcdc', 'linked', 'stateAndIcdc', 'stateTwice']);
  const ids = (exam, sessions = [], mode = 'new') => poolFor(qs, sessions, { mode, exam }).map(x => x.familyId).sort();
  assert.deepEqual(ids([DUPLICATES]), ['distAndIcdc', 'linked', 'stateAndIcdc', 'stateTwice']);
  assert.deepEqual(ids(['State']), ['state', 'stateAndIcdc', 'stateTwice']);
  assert.deepEqual(ids(['State', DUPLICATES]), ['distAndIcdc', 'linked', 'state', 'stateAndIcdc', 'stateTwice']);
  // Once every State question is tried, New to me leaves only the duplicates from other exams.
  const done = [{ id: 's', items: ['state', 'stateTwice', 'stateAndIcdc'].map((id, i) => ({ qid: id, familyId: id, choice: 'A', correct: true, confidence: 'sure', at: i + 1 })) }];
  assert.deepEqual(ids([DUPLICATES], done), ['distAndIcdc', 'linked']);
  assert.ok(pickQuestions(qs, [], { mode: 'adaptive', exam: [DUPLICATES], n: 20, seed: 1 }).every(x => repeated(qs).has(x.familyId)));
});

test('topic hints fill empty or guessed topics, stay labelled as estimates and give way to a file', () => {
  const q = bankOf(mergeRecords([], [rec(1, 'Made-up topicless item?', ['a1', 'b1', 'c1', 'd1'], 'A')], src('t')))[0], topics = new Map([[q.fp, 'PI']]);
  const kept = { ...q, ia: 'Selling', iaProvenance: 'source' };
  applyTopicHints([q, kept], topics);
  assert.deepEqual([q.ia, q.iaProvenance, kept.ia], ['Pricing', 'predicted', 'Selling']);
  assert.equal(predictAreas([q], 1, { topics }).changed.length, 0); assert.equal(q.ia, 'Pricing');
  const guess = { ...q, ia: 'Selling', iaProvenance: 'predicted' }, own = { ...guess, iaProvenance: 'user' };
  applyTopicHints([guess, own], topics); assert.deepEqual([guess.ia, own.ia], ['Pricing', 'Selling'], 'beats a guess, not the person');
  const again = mergeRecords([q], [rec(1, 'Made-up topicless item?', ['a1', 'b1', 'c1', 'd1'], 'A', { pi: 'SE:001' })], src('u'));
  assert.equal([...again.changed.values()][0].ia, 'Selling');
});

test('ratings file: known values, one rating each, fingerprints only', async () => {
  const { RATINGS, TOPICS } = await import('../public/js/ratings.js');
  const text = (await import('node:fs')).readFileSync(new URL('../public/js/ratings.js', import.meta.url), 'utf8');
  const listed = [...text.matchAll(/^const [EMH] = '([^']*)';$/gm)].flatMap(m => m[1].split(' '));
  assert.equal(listed.length, 3072); assert.equal(new Set(listed).size, 3072); assert.equal(RATINGS.size, 3072);
  assert.ok(listed.every(f => /^[0-9a-z]{6,12}$/.test(f)));
  assert.ok([...TOPICS.values()].every(c => iaFromPI(c + ':001')));
});

test('first tries move ratings only with enough clear evidence, never a rating someone set', () => {
  const mk = (i, x = {}) => ({ id: 'q' + i, fp: 'f' + i, familyId: 'q' + i, ia: 'Selling', answer: 'A', ...x });
  const qs = [...Array.from({ length: 30 }, (_, i) => mk(i)), mk(30, { difficulty: 'easy' }), mk(31, { ia: 'Pricing' }), mk(32, { ia: null })];
  const base = r => new Map(qs.map(q => [q.fp, r]));
  const sess = (n, right, again = 0) => [{ id: 's', items: [...Array.from({ length: n }, (_, i) => ({ qid: 'q' + i, choice: 'A', correct: i < right, at: i })), ...Array.from({ length: again }, (_, i) => ({ qid: 'q0', choice: 'B', correct: false, at: 100 + i }))] }];
  const run = (r, ...a) => adjustRatings(qs, sess(...a), base(r));
  assert.equal(run('easy', 11, 0).moved.size, 0, 'too few');
  assert.equal(run('easy', 11, 5, 20).moved.size, 0, 'repeat answers do not count');
  assert.equal(run('easy', 12, 9).moved.size, 0, 'fits the rating');
  const up = run('easy', 12, 3);
  assert.equal(up.ratings.get('f20'), 'medium'); assert.equal(up.ratings.get('f5'), 'medium');
  assert.equal(up.ratings.get('f0'), 'easy', 'got it right first try');
  for (const f of ['f30', 'f31', 'f32']) assert.equal(up.ratings.get(f), 'easy', f);
  assert.deepEqual(up.moved.get('f20'), { from: 'easy', to: 'medium', k: 3, n: 12 });
  assert.equal(run('hard', 12, 12).ratings.get('f20'), 'medium');
  assert.equal(run('hard', 12, 0).moved.size, 0); assert.equal(run('easy', 12, 12).moved.size, 0);
  assert.equal(run('medium', 12, 1).ratings.get('f20'), 'hard');
});

test("Claude's answers fill only unkeyed questions, and an official key replaces them", () => {
  const ch = ['a1', 'b1', 'c1', 'd1'], made = (i, ans, c = ch) => rec(i, 'Made-up unkeyed item?', c, ans);
  const q = bankOf(mergeRecords([], [made(1, null)], src('t')))[0], keyed = { ...q, id: 'k', answer: 'A', answerStatus: 'source' };
  assert.ok(!scorable(q));
  assert.deepEqual(applyClaudeAnswers([q, keyed], { [q.fp]: { answer: 'C1', unsure: true } }), [q]);
  assert.deepEqual([q.answer, q.answerStatus, q.answerUnsure, scorable(q), keyed.answer], ['C', 'claude', true, true, 'A']);
  assert.equal(applyClaudeAnswers([q], { [q.fp]: { answer: 'C1', unsure: true } }).length, 0);
  assert.equal(applyClaudeAnswers([q], { [q.fp]: { answer: 'c1', yours: true } }).length, 1); assert.deepEqual([q.answerYours, q.answerUnsure], [true, false]);
  const s = [{ id: 's', items: [{ qid: q.id, choice: 'B', correct: false }, { qid: q.id, choice: 'C', correct: true }] }];
  const m = mergeRecords([q], [made(1, 'C', [...ch].reverse())], src('u')), after = [...m.changed.values()][0]; // C is b1 here
  assert.deepEqual([after.answer, after.answerStatus, m.report.conflicts], ['B', 'source', 0]);
  assert.equal(rescore(s, [after]).length, 1); assert.deepEqual(s[0].items.map(i => i.correct), [true, false]);
  assert.equal(applyClaudeAnswers([after], { [q.fp]: { answer: 'c1' } }).length, 0, 'official key stays');
});

test('the private answers file is recognised by its contents, and its reading copy is never an answer key', () => {
  const ok = JSON.stringify({ app: 'glass-bound-answers', answers: { x: { answer: 'A' } } });
  assert.deepEqual(readAnswersFile('\uFEFF' + ok), { answers: { x: { answer: 'A' } } });
  assert.ok(readAnswersFile(ok.slice(0, -5)).problem);
  assert.ok(readAnswersFile("# Claude's answers to the 246 questions\n\n1. A").problem);
  assert.ok(readAnswersFile('# 246 questions without an answer key\n').problem);
  for (const t of ['1. A\n2. B', '{"questions":[]}', '{"app":"deca-rms-prep","data":{}}', '']) assert.equal(readAnswersFile(t), null);
});

test('a mix can name several topics and difficulties, stays inside a list, and never repeats what the set already had', () => {
  const ias = ['Pricing', 'Selling', 'Promotion', null], ratings = new Map();
  const qs = Array.from({ length: 40 }, (_, i) => { ratings.set('f' + i, ['easy', 'medium', 'hard'][i % 3]);
    return { id: 'q' + i, fp: 'f' + i, familyId: 'q' + i, ia: ias[i % 4], answer: 'A', answerStatus: 'source', occurrences: [], choices: 'ABCD'.split('').map(key => ({ key, text: key })) }; });
  const two = pickQuestions(qs, [], { mode: 'mixed', ia: ['Pricing', 'Selling'], diff: ['easy', 'hard'], ratings, n: 50, seed: 4 });
  assert.ok(two.length && two.every(q => ['Pricing', 'Selling'].includes(q.ia) && ratings.get(q.fp) !== 'medium'));
  assert.equal(two.length, poolFor(qs, [], { mode: 'mixed', ia: ['Pricing', 'Selling'], diff: ['easy', 'hard'], ratings }).length);
  assert.equal(poolFor(qs, [], { mode: 'mixed', ia: [NO_TOPIC] }).length, 10); assert.equal(poolFor(qs, [], { mode: 'mixed', ia: [] }).length, 40);
  assert.deepEqual(pickQuestions(qs, [], { mode: 'mixed', only: new Set(['q3', 'q9']), n: 20 }).map(q => q.id).sort(), ['q3', 'q9']);
  // No limit: each batch leaves out the ones before it until everything has come up once.
  for (const mode of ['mixed', 'adaptive', 'new']) {
    const seen = []; for (;;) { const b = pickQuestions(qs, [], { mode, except: seen, n: 15 }); if (!b.length) break; seen.push(...b.map(q => q.id)); }
    assert.equal(seen.length, 40, mode); assert.equal(new Set(seen).size, 40, mode);
  }
  linkFamily(qs, 'q0', 'q1');
  assert.ok(!pickQuestions(qs, [], { mode: 'mixed', except: ['q0'], n: 50 }).some(q => q.id === 'q1'), 'a linked copy counts as already asked');
  assert.notDeepEqual(pickQuestions(qs, [], { mode: 'mixed', n: 20, seed: 1 }).map(q => q.id), pickQuestions(qs, [], { mode: 'mixed', n: 20, seed: 2 }).map(q => q.id));
});

test('answers from two devices that both carried on the same set are all kept, once', async () => {
  const { leftOver } = await import('../public/js/store.js');
  const it = n => ({ qid: 'q' + n, at: 1000 + n, choice: 'A', correct: true });
  const set = (...n) => ({ id: 's1', mode: 'mixed', queue: ['q1', 'q2', 'q3', 'q4', 'q5'], items: n.map(it) });
  assert.equal(leftOver(set(1, 2), set(1, 2, 3)), null); // the other copy just has more
  assert.equal(leftOver(undefined, set(1)), null); assert.equal(leftOver(set(1), null), null);
  const rest = leftOver(set(1, 2, 3), set(1, 4, 5));
  assert.equal(rest.id, 's1~1002'); assert.deepEqual(rest.queue, ['q2', 'q3']); assert.deepEqual(rest.items, [it(2), it(3)]); assert.ok(rest.endedAt);
  assert.equal(leftOver(set(1, 2, 3), set(1, 5, 4)).id, rest.id); // same id wherever it is noticed
});

test('where a question stands follows its latest tries, and a linked copy shares them', () => {
  const qs = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id, familyId: id, ia: 'Selling', answer: 'A', answerStatus: 'source', choices: 'ABCD'.split('').map(key => ({ key, text: key })) }));
  const t = (qid, correct, at, confidence = null) => ({ qid, familyId: qid, choice: correct ? 'A' : 'B', correct, at, confidence });
  const s = [{ id: 's', queue: [], items: [t('a', true, 1), t('b', false, 2), t('c', false, 3), t('c', true, 4), t('d', true, 5, 'guess'), t('gone', true, 6)] }];
  linkFamily(qs, 'a', 'f');
  const m = standings(qs, s);
  assert.deepEqual(qs.map(q => m.get(q.id).s), ['solid', 'missed', 'shaky', 'shaky', 'new', 'solid']);
  assert.deepEqual(m.get('c').tries, [false, true]);
  s[0].items.push(t('c', true, 7)); assert.equal(standings(qs, s).get('c').s, 'solid');
});

test('mistakes: only what is still wrong, once per question, with the pick; a later right answer fixes it', async () => {
  const { mistakes, warmup, WARM } = await import('../public/js/mistakes.js');
  const mk = (id, ia, extra = {}) => ({ id, fp: id, familyId: id, stem: id, ia, choices: 'ABCD'.split('').map(key => ({ key, text: key + id })), answer: 'A', answerStatus: 'source', occurrences: [], issues: [], ...extra });
  const qs = [mk('p1', 'Pricing'), mk('p2', 'Pricing', { familyId: 'p1' }), mk('p3', 'Pricing'), mk('s1', 'Selling'), mk('n1', null), mk('x', 'Selling', { answerStatus: 'missing', answer: null })];
  const it = (qid, choice, at, extra = {}) => ({ qid, familyId: qid, choice, correct: choice === 'A', confidence: 'unsure', at, ...extra }), set = (...items) => ({ id: 's' + items[0].at, items });
  const s = [set(it('p1', 'B', 1), it('p3', 'C', 2, { confidence: 'sure' }), it('p3', 'A', 3, { retry: true }), it('s1', 'B', 4), it('n1', 'D', 5), it('x', 'B', 6), it('gone', 'B', 7)), set(it('p2', 'D', 10), it('s1', 'A', 11))];
  const m = mistakes(qs, s);
  assert.deepEqual([m.open, m.fixed, m.topics.map(t => t.ia)], [3, 1, ['Pricing', null]]);
  assert.deepEqual(m.topics[0].list.map(x => [x.q.id, x.choice, x.wrong, x.sure]), [['p3', 'C', 1, true], ['p2', 'D', 2, false]]);
  assert.deepEqual(mistakes(qs, []), { topics: [], open: 0, fixed: 0 });

  const bank = ['Pricing', 'Selling', 'Promotion', 'Branding'].flatMap(ia => Array.from({ length: 8 }, (_, i) => mk(ia + i, ia))), now = 1e12;
  const past = [set(it('Pricing0', 'B', 1), it('Pricing1', 'A', 2, { confidence: 'sure' }), it('Selling0', 'B', now - 1))];
  const ids = warmup(bank, past, ['Pricing', 'Selling', 'Promotion', 'Branding'], now), count = ia => ids.filter(id => id.startsWith(ia)).length;
  assert.equal(new Set(ids).size, WARM.n); assert.deepEqual(['Pricing', 'Selling', 'Promotion', 'Branding'].map(count), [4, 3, 3, 0]);
  assert.equal(ids[0], 'Pricing0'); assert.ok(!ids.includes('Pricing1') && !ids.includes('Selling0')); // the missed one first; one known, one done today
  assert.deepEqual(warmup(bank, past, [], now), []); assert.equal(warmup(qs, [], ['Selling'], now).length, 1);
});

test('new questions come from State exams first, then repeats, then ICDC, then District, and topics still mix', () => {
  const occ = (...l) => l.map(([sourceId, level]) => ({ sourceId, level })), T = ['Pricing', 'Promotion', 'Selling'];
  const kinds = { state: occ(['s1', 'State']), both: occ(['i1', 'ICDC'], ['d1', 'District']), icdc: occ(['i1', 'ICDC']), dist: occ(['d1', 'District']), none: occ(['x', '']) };
  const qs = Object.entries(kinds).reverse().flatMap(([k, occurrences]) => Array.from({ length: 6 }, (_, i) => ({ id: k + i, fp: k + i, familyId: k + i, stem: k + i, ia: T[i % 3], choices: 'ABCD'.split('').map(key => ({ key, text: key })), answer: 'A', answerStatus: 'source', occurrences, issues: [] })));
  const kindOf = q => q.id.slice(0, -1), counts = l => Object.keys(kinds).map(k => l.filter(q => kindOf(q) === k).length);
  for (const mode of ['adaptive', 'new', 'mixed']) {
    assert.deepEqual(counts(pickQuestions(qs, [], { mode, n: 6, seed: 3 })), [6, 0, 0, 0, 0], mode);
    assert.deepEqual(counts(pickQuestions(qs, [], { mode, n: 20, seed: 4 })), [6, 6, 6, 2, 0], mode);
    const l = pickQuestions(qs, [], { mode, n: 6, seed: 5 }); assert.ok(l.every((q, i) => !i || q.ia !== l[i - 1].ia), mode);
  }
  // A review that is due still comes in, whatever exam it is from.
  const old = [{ id: 's', items: [{ qid: 'dist0', familyId: 'dist0', choice: 'B', correct: false, confidence: 'sure', at: Date.now() - 5 * 864e5 }] }];
  assert.ok(pickQuestions(qs, old, { n: 6, seed: 6 }).some(q => q.id === 'dist0'));
});
