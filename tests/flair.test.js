import test from 'node:test';
import assert from 'node:assert/strict';
import { tier, bestStreak, activity } from '../public/js/flair.js';

const now = new Date(2026, 2, 10, 15), on = (ago, n) => ({ items: Array.from({ length: n }, () => ({ choice: 'A', at: new Date(2026, 2, 10 - ago, 12).getTime() })) });
test('the flame upgrades at each milestone', () => {
  assert.deepEqual([0, 1, 3, 7, 14, 30, 50, 100, 200, 300].map(d => tier(d).key), ['cold', 'spark', 'kindle', 'fire', 'pink', 'violet', 'blue', 'emerald', 'ice', 'rainbow']);
  assert.equal(tier(6).key, 'kindle'); assert.equal(tier(12).next.days, 14); assert.equal(tier(400).next, null);
});
test('the best streak is remembered after it ends', () => assert.equal(bestStreak([on(20, 5), on(19, 5), on(18, 5), on(1, 5)], 5), 3));
test('the activity calendar ends today and shades by the goal', () => {
  const a = activity([on(0, 25), on(1, 3)], 10, 4, now);
  assert.equal(a.at(-1).day, '2026-03-10'); assert.deepEqual(a.slice(-2).map(d => d.heat), [1, 4]); assert.equal(a.length, 24);
});
