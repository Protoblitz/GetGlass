import test from 'node:test';
import assert from 'node:assert/strict';
import { beginsOn, choose, dayState, joinGlasses, progress, shareOf, startOn, toSave } from '../public/js/plan-model.js';

const D = 864e5, now = new Date(2026, 11, 28, 15).getTime(); // a Monday afternoon
const q = i => ({ id: 'q' + i, familyId: 'q' + i, stem: 'Q' + i, choices: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], answer: 'A', answerStatus: 'source', ia: 'Pricing', origin: 'imported' });
const Q = Array.from({ length: 120 }, (_, i) => q(i));
const set = (id, at, from, n) => ({ id, mode: 'new', queue: [], startedAt: at, endedAt: at + 1e5, items: Array.from({ length: n }, (_, i) => ({ qid: 'q' + (from + i), familyId: 'q' + (from + i), choice: 'A', correct: true, confidence: 'sure', ms: 9e3, at: at + i })) });
const plan = choose(null, { target: 'full' }, now - 3 * D);

test('a day counts once its number is reached, and there is no XP', () => {
  const p = progress(Q, [set('a', now - D, 0, 30), set('b', now - 1e6, 30, 1)], plan, null, now);
  assert.equal(p.daysDone, 1);
  assert.equal(p.today.done, 1);
  assert.ok(p.today.left > 0);
  assert.ok(!JSON.stringify(p).includes('xp'));
});
test('finished days never go down, and old saved XP is kept but ignored', () => {
  const saved = { id: 'glasses', log: { '2026-12-20': { xp: 120, done: true }, '2026-12-21': { xp: 15 } }, got: { test: '2026-12-20' } };
  const p = progress(Q, [set('a', now - D, 0, 30)], plan, saved, now);
  assert.equal(p.daysDone, 2);
  assert.deepEqual(p.log['2026-12-20'], { xp: 120, done: true });
  assert.deepEqual(p.log['2026-12-21'], { xp: 15 });
  const doc = toSave(saved, p);
  assert.equal(doc.got.test, '2026-12-20'); // milestones are gone, but what was saved stays
  assert.equal(toSave(doc, { ...p, log: doc.log }), null);
});
test('two devices: a day finished on either one counts', () => {
  const j = joinGlasses({ log: { a: { done: true }, b: { xp: 5 } }, got: { x: '1' } }, { log: { a: { xp: 5 }, b: { done: true } }, got: { y: '2' } });
  assert.deepEqual(Object.values(j.log).map(d => d.done), [true, true]);
  assert.deepEqual(j.got, { x: '1', y: '2' });
});
test('a day off asks for nothing and a weekend day carries more', () => {
  const at = (y, m, d) => new Date(y, m, d).getTime(), opt = { total: 600, tried: 0, due: 0, exam: at(2027, 0, 25) };
  const mon = shareOf({ target: 'full', days: [0, 1, 2, 3, 4, 5, 6] }, { ...opt, day: at(2026, 11, 28) }), sat = shareOf({ target: 'full', days: [0, 1, 2, 3, 4, 5, 6] }, { ...opt, day: at(2027, 0, 2) });
  assert.ok(sat.goal > mon.goal);
  assert.equal(shareOf({ target: 'full', days: [2] }, { ...opt, day: at(2026, 11, 28) }).goal, 0);
});

test('missed days: the number recalculates by itself and says what it was', () => {
  const total = 600, many = Array.from({ length: total }, (_, i) => q(i)), at = (m, d, h = 15) => new Date(2026, m, d, h).getTime();
  const from = choose(null, { target: 'full' }, at(11, 7)); // a Monday
  const run = (days, now) => { let n = 0; const s = days.map(d => { const g = progress(many, [...done], from, null, at(11, d)).today.freshLeft; const x = set('d' + d, at(11, d), n, g); n += g; done.push(x); return x; }); return progress(many, s, from, null, now); };
  let done = [];
  const kept = run([7, 8, 9], at(11, 10)); // nothing missed
  assert.equal(kept.missed, null);
  done = []; const one = run([7, 8], at(11, 10)); // missed Wednesday
  assert.equal(one.missed.n, 1);
  assert.equal(one.missed.to, one.today.goal);
  assert.ok(one.today.goal >= kept.today.goal);
  done = []; const three = run([7], at(11, 11)); // missed Tuesday to Thursday
  assert.equal(three.missed.n, 3);
  assert.ok(three.missed.to > three.missed.from);
  assert.ok(three.today.goal > one.today.goal);
  // Doing the new number every day from here still covers everything by State.
  let tried = three.tried; for (let d = new Date(2026, 11, 11).getTime(); ; d = new Date(new Date(d).setDate(new Date(d).getDate() + 1)).getTime()) { const s = shareOf({ target: 'full', days: [0, 1, 2, 3, 4, 5, 6] }, { total, tried, due: 0, day: d }); if (s.off) break; tried += s.fresh; }
  assert.equal(tried, total);
});
test('the calendar: before the plan, its first day, days off and today are never missed', () => {
  const at = d => new Date(2026, 11, d, 15).getTime(), plan2 = choose(null, { target: 'full', days: [1, 2, 3, 4, 5] }, at(16)); // a Wednesday
  const p = progress(Q, [set('a', at(14), 0, 3), set('b', at(18), 3, 1), set('c', at(21), 10, 30)], plan2, null, at(23));
  const st = d => dayState(p, `2026-12-${d}`, '2026-12-23');
  assert.deepEqual([14, 15, 16, 17, 18, 19, 20, 21, 22, 23].map(st), [null, null, null, 'missed', 'part', 'off', 'off', 'full', 'missed', null]);
  assert.equal(p.missed.n, 1);
  assert.equal(progress(Q, [], plan2, null, at(21)).missed.n, 2); // Thursday and Friday; the weekend is off
});

test('a plan can start on a later day: nothing before it is asked for or missed, and the number is worked out from there', () => {
  const at = (d, h = 15) => new Date(2026, 11, d, h).getTime(), was = choose(null, { target: 'full', days: [1, 2, 3, 4, 5, 6, 0] }, at(21));
  const moved = startOn(was, '2026-12-26', at(25)), answers = [set('a', at(21), 0, 10)];
  let p = progress(Q, answers, moved, null, at(25));
  assert.deepEqual([p.today, p.choice, p.missed, beginsOn(moved)], [null, null, null, '2026-12-26']);
  assert.ok(p.coming.goal > 0 && p.coming.target === 'full');
  assert.equal(p.coming.fresh, shareOf(was.history[0], { total: 120, tried: 10, due: 0, day: new Date(2026, 11, 26).getTime() }).fresh);
  // Changing the amount or days before it starts keeps the start day.
  const light = choose(moved, { target: 'light' }, at(25)); assert.deepEqual(light.history, [{ target: 'light', days: was.history[0].days, from: '2026-12-26' }]);
  // On the day, it asks for what it said it would.
  const on = progress(Q, answers, moved, null, at(26)); assert.deepEqual([on.today.goal, on.missed, on.coming], [p.coming.goal, null, null]);
  p = progress(Q, answers, moved, null, at(28));
  assert.deepEqual([22, 23, 24, 25, 26, 27, 28].map(d => dayState(p, `2026-12-${d}`, '2026-12-28')), [null, null, null, null, null, 'missed', null]);
  assert.equal(startOn(null, '2026-12-26', at(25)), null);
});
