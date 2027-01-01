import test from 'node:test';
import assert from 'node:assert/strict';
import { WIDGETS, normalize, move, resize, compact } from '../public/js/layout.js';

const clash = l => l.some((a, i) => l.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
const fits = (l, cols) => l.every(p => p.x >= 0 && p.x + p.w <= cols && p.y >= 0);

test('both starting layouts hold every widget without overlap', () => {
  for (const cols of [2, 4]) { const l = normalize(null, cols); assert.equal(l.length, Object.keys(WIDGETS).length); assert.ok(!clash(l) && fits(l, cols)); }
});
test('a moved widget stays put and the others make room', () => {
  const l = move(normalize(null, 4), 'countdown', 0, 0, 4), at = l.find(p => p.id === 'countdown');
  assert.deepEqual([at.x, at.y], [0, 0]); assert.ok(!clash(l) && fits(l, 4));
});
test('moving or growing past the edge stays on the grid', () => {
  let l = move(normalize(null, 4), 'glass', 99, -5, 4); assert.ok(fits(l, 4));
  l = resize(l, 'glass', 2, 3, 4); assert.ok(!clash(l) && fits(l, 4));
});
test('anything odd that was saved is made safe', () => {
  const l = normalize([{ id: 'nope', x: 0, y: 0, w: 1, h: 1 }, { id: 'today', x: 9, y: 0, w: 9, h: 1 }, { id: 'glass', x: 0, y: 0, w: 1, h: 1 }, { id: 'week', x: 'a' }], 4);
  assert.equal(l.length, Object.keys(WIDGETS).length); assert.ok(!clash(l) && fits(l, 4));
});
test('empty rows close up, gaps beside a widget stay', () => {
  assert.deepEqual(compact([{ id: 'a', x: 2, y: 3, w: 1, h: 1 }, { id: 'b', x: 0, y: 9, w: 1, h: 1 }]).map(p => [p.x, p.y]), [[2, 0], [0, 1]]);
});

test('each corner resizes and leaves the opposite one where it was', async () => {
  const { stretch } = await import('../public/js/layout.js');
  const from = [{ id: 'quick', x: 1, y: 1, w: 2, h: 2 }], box = (c, dw, dh) => { const p = stretch(from, 'quick', c, dw, dh, 4)[0]; return [p.x, p.y, p.w, p.h]; };
  assert.deepEqual(box('se', 1, 1), [1, 1, 3, 3]);
  assert.deepEqual(box('nw', -1, -1), [0, 0, 3, 3]);
  assert.deepEqual(box('ne', 1, -1), [1, 0, 3, 3]);
  assert.deepEqual(box('sw', 1, 1), [2, 1, 1, 3]);
  assert.deepEqual(box('nw', 0, -3), [1, 0, 2, 3]);
});
