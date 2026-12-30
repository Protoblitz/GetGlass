// Exam layouts that used to break an import (audit G-10 and G-11). Every question here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExamText } from '../public/js/parse.js';

const L = 'ABCD', KEY = n => 'KEY\n' + Array.from({ length: n }, (_, i) => `${i + 1}. ${L[i % 4]}`).join('\n');
const q = (i, stem = `Which is item ${i}?`) => `${i}. ${stem}\nA. a${i}\nB. b${i}\nC. c${i}\nD. d${i}`;
const exam = (n, own = {}) => Array.from({ length: n }, (_, i) => own[i + 1] ?? q(i + 1)).join('\n');
const inline = i => `${i}. Which is item ${i}? A. a${i} B. b${i} C. c${i} D. d${i}`;
// Every question found once, with its four choices and its own answer.
const whole = (text, n, parts = 1) => {
  const r = parseExamText(text); assert.equal(r.parts.length, parts); assert.equal(r.records.length, n * parts);
  for (const x of r.records) { assert.deepEqual(x.choices.map(c => c.text), [...'abcd'].map(c => c + x.number)); assert.equal(x.answer, L[(x.number - 1) % 4]); }
  return r;
};

test('a numbered list inside a question stays in it, wherever it is and however long', () => {
  const steps = n => 'Put these in order:\n' + Array.from({ length: n }, (_, i) => `${i + 1}. Step ${i + 1}`).join('\n');
  for (const at of [1, 2, 5, 12]) for (const n of [2, 4, 6, 15]) {
    const r = whole(exam(12, { [at]: q(at, steps(n)) }) + '\n' + KEY(12), 12);
    assert.match(r.records[at - 1].stem, new RegExp(`Step ${n}$`));
  }
  const r = whole(exam(12, { 5: q(5, 'Put these in order:\n1. Plan 2. Act\nWhich is first?') }) + '\n' + KEY(12), 12);
  assert.equal(r.records[4].stem, 'Put these in order: 1. Plan 2. Act Which is first?');
});
test('a file that really holds two exams is still two, and one key for both is still not guessed at', () => {
  whole(`${exam(12)}\n${exam(12)}\n${KEY(12)}\n${KEY(12)}`, 12, 2);
  whole(`${exam(12, { 12: q(12, 'In order:\n1. One\n2. Two') })}\n${exam(12)}\n${KEY(12)}\n${KEY(12)}`, 12, 2);
  const r = parseExamText(`${exam(12)}\n${exam(12)}\n${KEY(12)}`);
  assert.equal(r.parts.length, 2); assert.ok(r.records.every(x => !x.answer)); assert.ok(r.warnings.some(w => /No key was applied/.test(w)));
});
test('choices on the same line as the question are read', () => {
  const all = Array.from({ length: 12 }, (_, i) => inline(i + 1)).join('\n');
  whole(`${all}\n${KEY(12)}`, 12); whole(`${all}\n${all}\n${KEY(12)}\n${KEY(12)}`, 12, 2);
  whole(exam(12, { 4: inline(4) }) + '\n' + KEY(12), 12);
  whole(exam(12, { 4: '4. Which is\nitem 4? A. a4 B. b4\nC. c4 D. d4', 6: '6. Which? a) a6 b) b6 c) c6 d) d6' }) + '\n' + KEY(12), 12);
  assert.equal(parseExamText(inline(1)).records[0].stem, 'Which is item 1?');
});
test('letters in ordinary sentences are not choices', () => {
  const r = whole(exam(12, { 2: q(2, 'Is vitamin A. or B. best, asks J. A. Smith?') }) + '\n' + KEY(12), 12);
  assert.equal(r.records[1].stem, 'Is vitamin A. or B. best, asks J. A. Smith?');
});
test('a question without four choices is named in a warning', () => {
  const r = parseExamText(exam(12, { 3: '3. What now?\nA. one' }) + '\n' + KEY(12));
  assert.ok(r.warnings.some(w => /1 question came in without all four choices, such as number 3: "What now\?"/.test(w)));
  assert.ok(!whole(exam(12) + '\n' + KEY(12), 12).warnings.some(w => /four choices/.test(w)));
});
