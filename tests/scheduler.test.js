import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STUDY } from '../public/js/study-config.js';
import { next, capDays, recall, chance, priority } from '../public/js/scheduler.js';
import { COMPETITION, reviewPlan, reviewCounts, standings, homeStats, pickQuestions, poolFor, spread, levels, placeRetry, slots, resumeAt, scoreSession, iaStats, linkFamily } from '../public/js/model.js';

const at = (day, h = 12) => new Date(2027, 0, 1 + day, h).getTime(); // day 0 is Jan 1 2027
const gap = s => Math.round((s.due - new Date(new Date(s.at).setHours(0, 0, 0, 0))) / 864e5);
const run = (list, exam = null) => list.reduce((s, [day, correct, confidence = null, h]) => next(s, { correct, confidence, at: at(day, h) }, exam), null);
const Q = (id, ia = 'Selling', more) => ({ id, fp: 'f' + id, familyId: id, ia, answer: 'A', answerStatus: 'source', occurrences: [], choices: 'ABCD'.split('').map(key => ({ key, text: key })), ...more });
const T = (qid, correct, when, confidence = null, more) => ({ qid, familyId: qid, choice: correct ? 'A' : 'B', correct, at: when, confidence, ...more });
const set = (...items) => ({ id: 's' + items[0].at, queue: items.map(i => i.qid), items });

test('first answers: every mix of right or wrong and sure, unsure, guess or not asked', () => {
  for (const [ok, conf, days] of [[true, 'sure', 3], [true, 'unsure', 2], [true, null, 2], [true, 'guess', 1], [false, 'sure', 1], [false, 'unsure', 1], [false, 'guess', 1], [false, null, 1]]) {
    const s = run([[0, ok, conf]]);
    assert.equal(s.stability, days, `${ok} ${conf}`); assert.equal(gap(s), days, `${ok} ${conf}`);
    assert.equal(!!s.check, !ok && conf === 'sure');
  }
});
test('later answers on a new day: sure and unsure grow the gap, a guess or a miss resets it', () => {
  const from = [[0, true, 'sure']];
  assert.equal(run([...from, [3, true, 'sure']]).stability, 7.5); assert.equal(run([...from, [3, true, 'unsure']]).stability, 3 * 1.4); assert.equal(run([...from, [3, true]]).stability, 3 * 1.4);
  for (const [ok, conf] of [[true, 'guess'], [false, 'sure'], [false, 'unsure'], [false, 'guess']]) assert.equal(run([...from, [3, ok, conf]]).stability, 1);
});
test('two right answers on one day grow the gap once, and a right answer after a miss that day changes nothing', () => {
  const once = run([[0, true, 'sure'], [3, true, 'sure', 9]]), twice = run([[0, true, 'sure'], [3, true, 'sure', 9], [3, true, 'sure', 20]]);
  assert.equal(twice.stability, once.stability); assert.equal(twice.days, once.days); assert.equal(twice.due, once.due);
  const s = run([[0, false, null, 9], [0, true, 'sure', 20]]); assert.equal(s.stability, 1); assert.equal(s.days, 0); assert.equal(gap(s), 1);
});
test('a day is the calendar day here, not 24 hours', () => {
  assert.equal(run([[0, true, 'sure', 23], [1, true, 'sure', 1]]).stability, 7.5);
});
test('gaps are capped by how close the exam is, and never go past the day before it', () => {
  assert.equal(capDays(1), 1); assert.equal(capDays(30), 6); assert.equal(capDays(365), 26); assert.equal(capDays(1000), 70); assert.equal(capDays(null), 60);
  assert.equal(capDays(0), 60); assert.equal(capDays(-5), 60); // over
  assert.ok(capDays(62) > 10 && capDays(62) < 13);
  const strong = [[0, true, 'sure'], [3, true, 'sure'], [10, true, 'sure'], [28, true, 'sure'], [60, true, 'sure']];
  assert.equal(gap(run(strong)), 60); assert.equal(gap(run(strong, at(90, 0))), 6); assert.equal(gap(run(strong, at(61, 0))), 1);
  assert.equal(run([[0, true, 'sure']], at(3, 0)).due, at(1, 0)); // 3 days away
  assert.equal(run([[0, false, 'sure'], [1, true, 'sure']], at(5, 0)).due, at(2, 0)); // the week-later check would be past the exam
  assert.equal(gap(run(strong, at(20, 0))), 60); // already passed
});
test('sure but wrong comes back an extra time a week later, however well the days between went', () => {
  const s = run([[0, false, 'sure'], [1, true, 'sure'], [4, true, 'sure']]);
  assert.equal(s.due, at(7, 0)); assert.ok(s.check);
  const done = next(s, { correct: true, confidence: 'sure', at: at(7) }, null); assert.equal(done.check, null); assert.ok(gap(done) > 7);
  assert.equal(run([[0, false, 'unsure'], [1, true, 'sure'], [4, true, 'sure']]).check, null);
});
test('mastered takes right answers on 3 days: not one day, not guesses, and a miss takes it away', () => {
  assert.ok(run([[0, true, 'sure'], [3, true], [9, true, 'unsure']]).mastered);
  assert.ok(!run([[0, true, 'sure', 8], [0, true, 'sure', 12], [0, true, 'sure', 20]]).mastered);
  assert.ok(!run([[0, true, 'guess'], [1, true, 'guess'], [2, true, 'guess'], [3, true, 'guess']]).mastered);
  assert.ok(!run([[0, true, 'sure'], [3, true], [9, true], [12, false]]).mastered);
});
test('recall falls to 90% after one stability, chance of a right answer starts from guessing', () => {
  const s = run([[0, true, 'sure']]);
  assert.equal(recall(s, s.at), 1); assert.ok(Math.abs(recall(s, s.at + 3 * 864e5) - 0.9) < 1e-9);
  assert.equal(chance(0, 0, 4), 0.625); assert.ok(chance(-20, 0, 4) >= 0.25 && chance(20, 0, 4) <= 1);
  assert.ok(Math.abs(priority({ risk: 1, weakness: 1, weight: 1, confidentError: 1 }) - 1) < 1e-9);
});

test('same-set second tries never change where a question stands, its review day or what counts as learned', () => {
  const qs = [Q('a')], s = [set(T('a', false, at(0, 9)), T('a', true, at(0, 10), 'sure', { retry: true }))];
  assert.equal(standings(qs, s).get('a').s, 'missed'); assert.deepEqual(standings(qs, s).get('a').tries, [false]);
  assert.equal(homeStats(qs, s, at(0, 11)).learned, 0); assert.equal(homeStats(qs, s, at(0, 11)).answeredToday, 2);
  assert.equal(iaStats(qs, s).rows.find(r => r.ia === 'Selling').attempted, 1);
  assert.equal(reviewPlan(qs, s).get('a').due, at(1, 0)); assert.equal(poolFor(qs, s, { mode: 'missed' }).length, 1);
});
test('a question right on 3 days shows as mastered', () => {
  const qs = [Q('a'), Q('b')], s = [0, 3, 9].map(d => set(T('a', true, at(d)), ...(d ? [T('b', true, at(d))] : [])));
  assert.deepEqual(['a', 'b'].map(x => standings(qs, s).get(x).s), ['mastered', 'solid']);
});

test('a missed question comes back after 5 others, or tomorrow if fewer are left', () => {
  const s = { queue: 'abcdefghij'.split(''), idx: 1, items: [T('a', true, 1), T('b', false, 2)] };
  assert.ok(placeRetry(s)); assert.equal(s.queue.indexOf('b', 2), 7); assert.equal(s.queue.length, 11);
  assert.ok(!placeRetry({ queue: 'abcdef'.split(''), idx: 1, items: [] }));
  assert.ok(placeRetry({ queue: 'abcdefg'.split(''), idx: 1, items: [] })); // exactly 5 left
});
test('a set with second tries resumes at the right place and scores first tries only', () => {
  const s = { queue: ['a', 'b', 'a', 'c', 'a'], idx: 0, items: [T('a', false, 1), T('b', true, 2)] };
  assert.equal(resumeAt(s), 2); assert.deepEqual(slots(s).map(x => x?.correct ?? null), [false, true, null, null, null]);
  s.items.push(T('a', true, 3, 'sure', { retry: true })); assert.equal(resumeAt(s), 3);
  assert.deepEqual(scoreSession(s), { answered: 2, correct: 1, out: 0, total: 3, pct: 50 });
});

test('no more than 2 in a row from one topic whenever the mix allows it', () => {
  const run3 = l => l.some((q, i) => i > 1 && q.ia === l[i - 1].ia && q.ia === l[i - 2].ia);
  const mix = (a, b, c) => [...Array(a).fill('x'), ...Array(b).fill('y'), ...Array(c).fill('z')].map((ia, i) => Q('q' + i, ia));
  for (const m of [[6, 2, 1], [10, 4, 1], [2, 10, 4], [5, 5, 5], [1, 1, 4]]) { const l = spread(mix(...m)); assert.ok(!run3(l), m.join()); assert.equal(new Set(l).size, m.reduce((a, b) => a + b)); }
  assert.equal(spread(mix(9, 0, 0)).length, 9); assert.deepEqual(spread([]), []);
  const big = Array.from({ length: 300 }, (_, i) => Q('q' + i, ['Pricing', 'Selling', 'Promotion', 'Economics'][i % 4]));
  for (const mode of ['adaptive', 'mixed', 'new']) assert.ok(!run3(pickQuestions(big, [], { mode, n: 20, seed: 5 })), mode);
});

const NOW = at(20);
test('Smart pick leaves room for reviews, holds new questions back while reviews wait, then opens up', () => {
  const qs = Array.from({ length: 400 }, (_, i) => Q('q' + i, ['Pricing', 'Selling', 'Promotion', 'Economics'][i % 4]));
  const old = set(...Array.from({ length: 60 }, (_, i) => T('q' + i, i % 2 === 0, at(1) + i)));
  const fresh = (l, ss) => { const seen = new Set(ss.flatMap(s => s.items.map(i => i.qid))); return l.filter(q => !seen.has(q.id)).length; };
  const pick = ss => pickQuestions(qs, ss, { mode: 'adaptive', n: 20, seed: 1, now: NOW });
  assert.equal(fresh(pick([old]), [old]), 20 * STUDY.newShare);
  const today = set(...Array.from({ length: STUDY.newPerDay }, (_, i) => T('q' + (100 + i), true, NOW - 1e6 + i)));
  assert.equal(fresh(pick([old, today]), [old, today]), 0);
  assert.equal(fresh(pick([today]), [today]), 20); // nothing waiting: keep going
  assert.equal(pick([old, today]).length, 20);
});
test('Smart pick aims new questions at the target chance, so they get harder as you get better', () => {
  const ratings = new Map(), qs = Array.from({ length: 90 }, (_, i) => { ratings.set('fq' + i, ['easy', 'medium', 'hard'][i % 3]); return Q('q' + i); });
  const share = (ss, d) => pickQuestions(qs, ss, { mode: 'adaptive', n: 10, seed: 2, ratings, now: NOW }).filter(q => ratings.get(q.fp) === d).length;
  assert.ok(share([], 'medium') >= 7); // starting out
  const run = ok => [set(...Array.from({ length: 45 }, (_, i) => T('q' + i, ok, NOW - 30 * 864e5 + i)))];
  const l = levels(qs, run(true), ratings); assert.ok(l.skill('Selling') > 0.5); assert.ok(l.chance(qs[62]) < l.chance(qs[61]));
  const fresh = (ss, d) => pickQuestions(qs, ss, { mode: 'adaptive', n: 20, seed: 2, ratings, now: NOW }).filter(q => +q.id.slice(1) >= 45 && ratings.get(q.fp) === d).length;
  assert.ok(fresh(run(true), 'hard') > fresh(run(true), 'easy')); assert.ok(fresh(run(false), 'easy') > fresh(run(false), 'hard'));
});
test('new questions are shared between topics by exam weight and how weak you are, not all from one', () => {
  const qs = Array.from({ length: 400 }, (_, i) => Q('q' + i, ['Marketing-Information Management', 'Business Law', 'Promotion', 'Selling'][i % 4])), n = {};
  for (let seed = 1; seed <= 20; seed++) for (const q of pickQuestions(qs, [], { mode: 'adaptive', n: 20, seed, now: NOW })) n[q.ia] = (n[q.ia] || 0) + 1;
  assert.ok(n['Marketing-Information Management'] > n.Selling && n.Selling > n['Business Law'] && n['Business Law'] > 0, JSON.stringify(n));
});
test('repeat answers and second tries do not raise topic skill, only new questions do', () => {
  const qs = [Q('a')], one = [set(T('a', true, at(0)))], more = [...one, set(T('a', true, at(3))), set(T('a', true, at(4), null, { retry: true }))];
  assert.equal(levels(qs, one).skill('Selling'), levels(qs, more).skill('Selling'));
});
test('sure-but-wrong questions come first among reviews, then the most forgotten', () => {
  const qs = ['a', 'b', 'c'].map(id => Q(id));
  const s = [set(T('a', false, at(10)), T('b', false, at(15), 'sure'), T('c', false, at(2)))];
  assert.deepEqual(poolFor(qs, s, { mode: 'due', now: NOW }).map(q => q.id), ['b', 'c', 'a']);
  assert.equal(reviewCounts(qs, s, NOW).due, 3);
});
test('nothing to pick from gives an empty list, and a small bank is used up without repeats', () => {
  for (const mode of ['adaptive', 'due', 'new', 'mixed', 'missed']) assert.deepEqual(pickQuestions([], [], { mode, n: 10 }), [], mode);
  const qs = ['a', 'b', 'c'].map(id => Q(id)), s = [set(...qs.map(q => T(q.id, true, NOW - 1e6, 'sure')))];
  assert.deepEqual(poolFor(qs, s, { mode: 'due', now: NOW }), []);
  assert.equal(pickQuestions(qs, s, { mode: 'adaptive', n: 10, now: NOW }).length, 3); // nothing due or new: falls back to the least recent
});
test('review days use the State date in COMPETITION', () => {
  const [y, m, d] = COMPETITION.startDate.split('-').map(Number), eve = new Date(y, m - 1, d - 1).getTime();
  const r = reviewPlan([Q('a')], [set(T('a', true, new Date(y, m - 1, d - 2, 12).getTime(), 'sure'))]).get('a');
  assert.equal(r.due, eve);
});
test('linked copies share one review day', () => {
  const qs = [Q('a'), Q('b')]; linkFamily(qs, 'a', 'b');
  const p = reviewPlan(qs, [set(T('a', true, at(0), 'sure')), set(T('b', true, at(3), 'sure'))]);
  assert.equal(p.size, 1); assert.equal([...p.values()][0].stability, 7.5);
});
