import test from 'node:test';
import assert from 'node:assert/strict';
import { ENOUGH, standOf, topicMap } from '../public/js/topics.js';

const q = (id, ia, pi, over = {}) => ({ id, fp: id, familyId: over.familyId || id, stem: id, ia, pi, piText: pi && `Skill ${pi} (PQ, CS).`, answer: 'A', answerStatus: 'source', choices: ['A', 'B', 'C', 'D'].map(k => ({ key: k, text: k })), occurrences: [], issues: [], ...over });
const set = (at, ...items) => ({ id: 's' + at, queue: items.map(i => i[0]), idx: items.length, startedAt: at, endedAt: at + 99, items: items.map(([qid, correct], i) => ({ qid, choice: correct ? 'A' : 'B', correct, confidence: 'sure', ms: 1, at: at + i })) });
const topic = (map, ia) => map.find(t => t.ia === ia), skill = (map, ia, pi) => topic(map, ia).skills.find(k => k.pi === pi);

test('a skill is judged only after enough answers', () => {
  assert.equal(ENOUGH, 3);
  assert.deepEqual([[0, 0], [2, 2], [0, 2], [3, 3], [4, 5], [2, 3], [3, 5], [1, 3], [0, 3]].map(x => standOf(...x)), ['new', 'early', 'early', 'strong', 'strong', 'close', 'close', 'weak', 'weak']);
});

test('counts go by the latest answer, linked copies count once, and uncertain answers stay out', () => {
  const qs = [q('a', 'Pricing', 'PI:001'), q('b', 'Pricing', 'PI:001'), q('c', 'Pricing', 'PI:001'), q('d', 'Pricing', 'PI:001', { familyId: 'c' }), q('e', 'Pricing', 'PI:002'),
    q('f', 'Pricing', null), q('g', 'Pricing', 'PI:001', { answerStatus: 'claude', answerUnsure: true }), q('h', null, null)];
  const map = topicMap(qs, [set(1000, ['a', false], ['b', true], ['c', false]), set(900000000, ['a', true], ['d', true])]);
  const k = skill(map, 'Pricing', 'PI:001');
  assert.deepEqual([k.right, k.n, k.total, k.s, k.name], [3, 3, 3, 'strong', 'Skill PI:001']); assert.ok(!k.ids.includes('g'));
  assert.deepEqual([topic(map, 'Pricing').n, topic(map, 'Pricing').total], [3, 5]); assert.equal(map.length, 1);
  assert.equal(topic(map, 'Pricing').skills.at(-1).name, 'Questions without a skill');
});

test('topics with the most to gain come first, and ones not on the exam come last', () => {
  const qs = [q('a', 'Pricing', 'PI:001'), q('b', 'Marketing-Information Management', 'IM:001'), q('c', 'Strategic Management', 'SM:001'), q('d', 'Promotion', 'PR:001')];
  assert.deepEqual(topicMap(qs, []).map(t => t.ia), ['Marketing-Information Management', 'Promotion', 'Pricing', 'Strategic Management']);
  assert.equal(topic(topicMap(qs, [], 'District'), 'Strategic Management').items, 1);
  const many = Array.from({ length: 9 }, (_, i) => q('m' + i, 'Marketing-Information Management', 'IM:001'));
  assert.equal(topicMap([...qs, ...many], [set(1000, ...many.map(x => [x.id, true]))])[0].ia, 'Promotion');
});

test('inside a topic, weak skills come before strong ones', () => {
  const qs = ['PI:001', 'PI:002', 'PI:003', 'PI:004'].flatMap(pi => [1, 2, 3].map(i => q(pi + i, 'Pricing', pi)));
  const s = set(1000, ...[1, 2, 3].map(i => ['PI:001' + i, true]), ...[1, 2, 3].map(i => ['PI:002' + i, false]), ['PI:0031', true]);
  assert.deepEqual(topic(topicMap(qs, [s]), 'Pricing').skills.map(k => [k.pi, k.s]), [['PI:002', 'weak'], ['PI:003', 'early'], ['PI:004', 'new'], ['PI:001', 'strong']]);
});
