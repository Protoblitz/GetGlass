// Run locally with the complete question backup. Only shared study material belongs in the server bundle.
import { sealBank } from '../server/bank.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { scorable } from '../public/js/model.js';

const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const { questions, sources } = input.data ?? input;
if (!Array.isArray(questions) || !Array.isArray(sources)) throw new Error('Expected a bank or a study backup.');

const ids = new Set(sources.map(s => s.id));
if (ids.size !== sources.length || !sources.every(s => s.id && s.exam)) throw new Error('Check the exam list.');
const pick = (record, fields) => Object.fromEntries(fields.split(' ').map(k => [k, record[k]]));
const exams = sources.map(s => ({ ...pick(s, 'id exam year level testNumber'), name: s.exam, origin: 'included' }));
const bank = questions.map(q => {
  if (!q.id || !q.fp || !q.stem?.trim() || q.choices?.length !== 4 || q.choices.some((c, i) => c.key !== 'ABCD'[i] || !c.text?.trim()) ||
      !scorable(q) || !q.explanation?.trim() || !q.occurrences.length || q.occurrences.some(o => !ids.has(o.sourceId))) {
    throw new Error('Check question ' + q.id);
  }
  const item = pick(q, 'id fp stemFp stem choices answer answerStatus answerUnsure explanation explanationProvenance ia iaProvenance pi piText refs occurrences');
  return { ...item, origin: 'included', familyId: q.id, familyLinks: [], notes: '', issues: [], answerCandidates: [] };
});
if (bank.length !== 3200 || new Set(bank.map(q => q.id)).size !== bank.length || new Set(bank.map(q => q.fp)).size !== bank.length)
  throw new Error('Expected 3,200 distinct questions.');
const compressed = gzipSync(JSON.stringify({ questions: bank, sources: exams }), { level: 9 });
writeFileSync(new URL('../server/bank.enc', import.meta.url), sealBank(compressed));
console.log(bank.length, 'questions in', exams.length, 'exams.', compressed.length, 'bytes.');
