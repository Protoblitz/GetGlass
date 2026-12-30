// Parsers that turn extracted text, spreadsheet rows or JSON into question records:
//   {number, part, stem, choices:[{key,text}], answer, explanation, pi, ia}
// They never invent an answer: a record with no key keeps answer = null.
import { PI_RE, normText, IAS } from './model.js';

const Q_RE = /^\s*(\d{1,3})\s*[.)]\s*(\S.*)?$/;
const LONE_NUM_RE = /^\s*(\d{1,3})\s*[.)]?\s*$/;
const CHOICE_RE = /^\s*\(?([A-Da-d])\s*[.):]\s*(\S.*)$/;
const INLINE_ANS_RE = /^\s*(?:correct\s+)?(?:answer|ans)\s*(?:key)?\s*[:\-\u2013]\s*\(?([A-Da-d])\)?(?:[.):\s]|$)\s*(.*)$/i;
const EXPL_RE = /^\s*(?:explanation|rationale)\s*[:\-\u2013]\s*(.*)$/i;
const IA_RE = /^\s*(?:instructional\s+area|ia)\s*[:\-\u2013]\s*(.*)$/i;
const KEY_HEADER_RE = /^\s*(?:answer\s+key|key|answers|key\s+and\s+rationales?)\s*:?\s*$/i;
const KEY_ENTRY_RE = /^\s*(\d{1,3})\s*[.)]?\s*\(?([A-D])\)?(?=[.):\s]|$)[.):]?\s*(.*)$/;
const COVER_RE = /^\s*(Marketing Cluster Exam|CAUTION:|Copyright\s*\u00a9|Competency-Based|Competitive Events|\*?Written Exam\*?|for State\/Province Use|Booklet Number|INSTRUCTIONS:|[A-Z]{2,5}\s*[\u2013\u2014-]\s+.*\b(Series|Event|Campaign)\b)/i;
const SOURCE_RE = /^\s*SOURCE\s*:\s*(.*)$/i;
const TEST_NO_RE = /\bTest(?:\s+Number)?\s+(\d{4})\b/;
const PART_LABEL_RE = /\b(20\d\d)\s+HS\s+(ICDC|District|Association|State|SBLC|CDC)\b|\bSAMPLE\b.*EXAM|\bTest(?:\s+Number)?\s+\d{4}\b/i;

// "Question 7: ..." and "Q7. ..." are read as "7. ...".
const Q_PREFIX_RE = /^\s*(?:question|q)\s*[.#]?\s*(\d{1,3})\s*[.:)]\s*/i;
// A line that is nothing but an instructional area, e.g. "PRICING" or "Section 3: Pricing".
// Lower-case lines and lines ending in a full stop are wrapped text, not headings.
const AREA_BY_NAME = new Map(IAS.map(a => [normText(a.name), a.name]));
function areaHeading(line) {
  if (!/^\s*[A-Z]/.test(line) || /\.\s*$/.test(line)) return null;
  return AREA_BY_NAME.get(normText(line.replace(/^\s*(?:section|part|unit)\s+\w+\s*[:.\-\u2013]\s*/i, ''))) || null;
}

// pdf.js text items → lines. Shared by the browser import and the Node test
// harness so both read PDFs the same way.
export function itemsToText(items) {
  let out = '', lastY = null, lastEnd = null, line = '';
  for (const it of items) {
    const tr = it.transform || [1, 0, 0, 1, 0, lastY ?? 0];
    const x = tr[4], y = Math.round(tr[5]);
    const size = Math.hypot(tr[0], tr[1]) || 10;
    if (lastY !== null && Math.abs(y - lastY) > 2) { out += line.trimEnd() + '\n'; line = ''; lastEnd = null; }
    // Insert a space only where there is a real horizontal gap; PDFs that
    // position characters one by one would otherwise come out as "5 9. D".
    const gap = lastEnd === null ? 0 : x - lastEnd;
    if (line && it.str && !line.endsWith(' ') && !it.str.startsWith(' ') && (gap > size * 0.18 || gap < -size)) line += ' ';
    line += it.str;
    lastEnd = x + (it.width || 0);
    if (it.hasEOL) { out += line.trimEnd() + '\n'; line = ''; lastY = null; lastEnd = null; continue; }
    lastY = y;
  }
  return out + line.trimEnd() + '\n';
}

// Lines that carry data must survive header/footer removal however often they
// repeat: "Answer: B" appears over a hundred times in a 500-question bank. Lines that
// start in lower case are wrapped question text, unless they look like a web footer.
const keepAlways = l => INLINE_ANS_RE.test(l) || EXPL_RE.test(l) || IA_RE.test(l) || (/^\s*[a-z]/.test(l) && !/www\.|https?:|copyright|@/i.test(l)) || CHOICE_RE.test(l) || Q_RE.test(l) || SOURCE_RE.test(l) || KEY_ENTRY_RE.test(l) || /^\s*KEY\s*$/i.test(l);

export function cleanLines(text) {
  const raw = String(text ?? '')
    .replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\ufb01/g, 'fi').replace(/\ufb02/g, 'fl')
    .split('\n').map(l => l.replace(/\s+$/, '').replace(Q_PREFIX_RE, '$1. '));
  // Running headers/footers: short lines repeated 3+ times that are not
  // questions, choices, key entries or sources (e.g. "MARKETING CLUSTER EXAM", "Test 1290", page numbers).
  const keyOf = l => normText(l).replace(/\d+/g, '#');
  const counts = new Map();
  for (const l of raw) { const k = keyOf(l); if (k && l.length < 100 && !keepAlways(l)) counts.set(k, (counts.get(k) || 0) + 1); }
  const removed = [];
  const lines = [];
  raw.forEach((l, i) => {
    const k = keyOf(l);
    if (k && l.length < 100 && !keepAlways(l) && counts.get(k) >= 3) { removed.push(l); return; }
    lines.push({ t: l, i });
  });
  return { raw, lines, removedRepeated: [...new Set(removed)].slice(0, 10) };
}

// Split "A. text  C. text" (two-column layouts) into separate choice segments.
function splitChoices(line) {
  if (!CHOICE_RE.test(line)) return [line];
  return line.split(/\s+(?=\(?[A-D]\s*[.)]\s+\S)/);
}

// "1. Which one? A. first B. second C. third D. fourth" on one line becomes a question line and a line for each choice.
// Counts only when A, B and C follow each other on the line, or the next line goes on with the letter after the last one here.
const MARKS = { A: /\s\(?(?:A\s*[.)]|a\))\s+(?=\S)/, B: /\s\(?(?:B\s*[.)]|b\))\s+(?=\S)/, C: /\s\(?(?:C\s*[.)]|c\))\s+(?=\S)/, D: /\s\(?(?:D\s*[.)]|d\))\s+(?=\S)/ };
function splitInline(line, next) {
  if (CHOICE_RE.test(line) || INLINE_ANS_RE.test(line) || EXPL_RE.test(line) || SOURCE_RE.test(line)) return null;
  const out = []; let rest = line, found = 0;
  for (const L of 'ABCD') {
    const m = rest.match(MARKS[L]); if (!m) break;
    out.push((found ? `${'ABCD'[found - 1]}. ` : '') + rest.slice(0, m.index).trim()); rest = rest.slice(m.index + m[0].length); found++;
  }
  if (!found || /^\s*(\d{1,3}\s*[.)]?)?\s*$/.test(out[0])) return null;
  const follows = (next.match(CHOICE_RE) || [])[1]?.toUpperCase() === 'ABCD'[found];
  return found >= 3 || follows ? [...out, `${'ABCD'[found - 1]}. ${rest.trim()}`] : null;
}

function partLabel(raw, idx) {
  for (let j = idx - 1; j >= Math.max(0, idx - 40); j--) {
    const m = raw[j].match(PART_LABEL_RE);
    if (m) return /sample/i.test(m[0]) ? 'Sample exam' : m[0].trim();
  }
  return null;
}

const keyRow = (answer, explanation = '') => ({ answer, explanation, pi: null, piText: '', refs: [] });

// Reads an answer key that is only numbers and letters, in any layout: "1. B", "1) b",
// "1 - B", several per line, a row of numbers above a row of letters, or one cell per line.
// Returns null when the text holds anything else (so question files never match).
export function parseKeyOnly(text) {
  const tokens = String(text ?? '').replace(/\b(answers?|ans|key|questions?|page|test|exam|marketing|cluster|bank|number|no|q|of|the)\b/gi, ' ')
    .match(/[A-Za-z0-9']+/g) || [];
  const isNum = t => /^\d{1,3}$/.test(t), isLet = t => /^[A-Da-d]$/.test(t);
  if (tokens.filter(t => isNum(t) || isLet(t)).length < tokens.length * 0.85) return null;
  const pairs = [];
  let nums = [], lets = [];
  const flush = () => {
    // Extra numbers in front of the last ones are page numbers.
    if (lets.length && nums.length >= lets.length && (lets.length === 1 || nums.length <= lets.length + 1)) nums.slice(-lets.length).forEach((n, i) => pairs.push([n, lets[i]]));
    nums = []; lets = [];
  };
  for (const t of tokens) {
    if (isNum(t)) { if (lets.length) flush(); nums.push(+t); }
    else if (isLet(t)) lets.push(t.toUpperCase());
  }
  flush();
  if (pairs.length < 5) return null;
  const keys = {}, clash = new Set();
  let part = 1;
  for (const [n, l] of pairs) {
    if (n === 1 && keys[`${part}:1`]) part++;
    const k = `${part}:${n}`;
    if (keys[k] && keys[k].answer !== l) clash.add(k);
    keys[k] = keyRow(l);
  }
  clash.forEach(k => delete keys[k]); // two different answers for one number: use neither
  return { keys, clash: clash.size };
}

// Which exam does a separate key file belong to? The test number decides when both have
// one. Otherwise it must fit exactly one unkeyed file: same question numbers (95%+), same
// number of sections. Returns [{exam, part}], or [] when unsure, so the user chooses.
export function matchKey(exams, key) {
  const byNo = key.testNumber && exams.find(e => e.testNumber === key.testNumber);
  if (byNo) return [{ exam: byNo, part: 1 }];
  const parts = new Map();
  for (const k of Object.keys(key.keys || {})) { const [p, n] = k.split(':').map(Number); if (!parts.has(p)) parts.set(p, new Set()); parts.get(p).add(n); }
  const groups = new Map();
  for (const e of exams) { const g = e.fromMulti || e.pid; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e); }
  const fits = [...groups.values()].filter(g => g.length === parts.size && g.every((e, i) => {
    if (e.testNumber && key.testNumber) return false;
    if (e.records.some(r => r.answer)) return false;
    const have = new Set(e.records.map(r => r.number)), want = parts.get(i + 1);
    if (!want || !have.size) return false;
    const both = [...have].filter(n => want.has(n)).length;
    return both >= have.size * 0.95 && both >= want.size * 0.95;
  }));
  return fits.length === 1 ? fits[0].map((exam, i) => ({ exam, part: i + 1 })) : [];
}

export function parseExamText(text) {
  let r = parseExam(text);
  // The key was dropped because the file seemed to hold more exams than keys. If reading it as one exam gives exactly one
  // question per answer, and more than any of the pieces, it was one exam cut in two.
  if (r.lostKey) {
    const one = parseExam(text, true), size = new Map(); for (const q of r.records) size.set(q.part, (size.get(q.part) || 0) + 1);
    if (one.records.length === one.keyEntries && one.records.length > Math.max(...size.values())) r = one;
  }
  // Real questions have choices. If almost none do, this may be a separate answer key.
  if (r.records.filter(q => q.choices.length >= 3 && !/^[B-D]\b/i.test(q.stem)).length > r.records.length * 0.5) return r;
  const only = parseKeyOnly(text);
  if (only && Object.keys(only.keys).length >= r.keyEntries) {
    return { records: [], warnings: only.clash ? [`${only.clash} numbers were listed with two different answers and were left out.`] : [], keyEntries: Object.keys(only.keys).length, keys: only.keys, parts: r.parts, testNumber: r.testNumber };
  }
  // A key with rationales but no "KEY" title: entries start with their letter.
  const asKey = r.records.filter(q => /^\(?[A-Da-d]\)?(?=[.):\s]|$)/.test(q.stem));
  if (!r.keyEntries && r.records.length >= 5 && asKey.length >= r.records.length * 0.8 && asKey.some(q => /^\(?[B-D]/i.test(q.stem))) return parseExam('KEY\n' + text);
  return r;
}

function parseExam(text, single = false) {
  const { raw, lines: read, removedRepeated } = cleanLines(text);
  const after = k => { for (let j = k + 1; j < read.length; j++) if (read[j].t.trim()) return read[j].t; return ''; };
  const lines = read.flatMap((l, k) => (splitInline(l.t, after(k)) || [l.t]).map(t => ({ t, i: l.i })));
  const warnings = [];
  const testNo = (String(text).match(TEST_NO_RE) || [])[1] || null;
  const qs = [];
  const keys = new Map();
  const parts = [{ part: 1, label: null, testNumber: testNo }];
  let cur = null, field = 'stem', expected = 1, part = 1, mode = 'q', keyPart = 1, curKey = null, inSource = false, skipping = false, dupBlocks = 0;
  let interleaved = false; // a key was followed by more questions, so keys belong to the exam just before them
  let sectionIA = null, lostKey = false;
  const gaps = [];
  // Area headings: "Instructional Area: X" before the first question, or bare area names
  // sitting directly above a question (at least two, so one stray line can't count).
  const firstQ = lines.findIndex(l => Q_RE.test(l.t));
  const iaAsHeading = lines.findIndex(l => IA_RE.test(l.t)) >= 0 && lines.findIndex(l => IA_RE.test(l.t)) < firstQ;
  const nextText = k => { for (let j = k + 1; j < lines.length; j++) if (lines[j].t.trim()) return lines[j].t; return ''; };
  const headings = new Map();
  lines.forEach((l, k) => { const a = areaHeading(l.t); if (a && Q_RE.test(nextText(k))) headings.set(k, a); });
  if (new Set(headings.values()).size < 2) headings.clear();

  const lookaheadHasChoices = k => {
    let a = false;
    for (let j = k + 1; j < Math.min(lines.length, k + 14); j++) {
      for (const seg of splitChoices(lines[j].t)) {
        const m = seg.match(CHOICE_RE);
        if (m && m[1].toUpperCase() === 'A') a = true;
        else if (a && m && /[BCD]/.test(m[1].toUpperCase())) return true;
      }
    }
    return false;
  };
  // Stricter: choices A then B–D appear before the next numbered line.
  const hasOwnChoices = k => {
    let a = false;
    for (let j = k + 1; j < Math.min(lines.length, k + 20); j++) {
      if (Q_RE.test(lines[j].t) || KEY_HEADER_RE.test(lines[j].t)) return false;
      for (const seg of splitChoices(lines[j].t)) {
        const m = seg.match(CHOICE_RE); if (!m) continue;
        if (/a/i.test(m[1])) a = true; else if (a) return true;
      }
    }
    return false;
  };
  // A numbered line inside a question ("Put these in order: 1. Plan 2. Act") comes before that question's choices. Only a
  // question 1 with its own choices, followed by a question 2 with its own, starts another exam there.
  const startsExam = k => {
    if (!hasOwnChoices(k)) return false;
    for (let j = k + 1; j < Math.min(lines.length, k + 40); j++) { const m = lines[j].t.match(Q_RE); if (m) return +m[1] === 2 && hasOwnChoices(j); }
    return false;
  };
  const inList = (n, k) => {
    if (!cur || cur.choices.length || field !== 'stem') return false;
    if (n === (cur.list || 0) + 1 && (n > 1 || !startsExam(k) && (lookaheadHasChoices(k) || !KEY_ENTRY_RE.test(lines[k].t)))) { cur.list = n; return true; }
    return false;
  };
  const complete = () => cur && cur.choices.length >= 4;
  const newPart = k => { part++; parts.push({ part, label: partLabel(raw, lines[k].i), testNumber: null }); };
  const startQ = (n, rest) => {
    cur = { number: n, part, stem: rest || '', choices: [], answer: null, explanation: '', pi: null, ia: sectionIA };
    qs.push(cur); field = 'stem'; expected = n + 1;
  };
  const append = s => {
    if (!cur || !s.trim() || field === 'none') return;
    if (field === 'stem') cur.stem += (cur.stem ? ' ' : '') + s.trim();
    else if (field === 'choice') { const c = cur.choices[cur.choices.length - 1]; c.text += ' ' + s.trim(); }
    else if (field === 'expl') cur.explanation += (cur.explanation ? ' ' : '') + s.trim();
  };
  const newKey = (n, letter, rest) => {
    if (n === 1 && keys.has(`${keyPart}:1`)) keyPart++;
    curKey = { answer: letter, explanation: (rest || '').trim(), pi: null, piText: '', refs: [] };
    keys.set(`${keyPart}:${n}`, curKey); inSource = false;
  };

  for (let k = 0; k < lines.length; k++) {
    const line = lines[k].t;
    if (!line.trim()) continue;

    if (mode === 'key') {
      if (LONE_NUM_RE.test(line)) continue;
      if (headings.has(k)) { sectionIA = headings.get(k); curKey = null; continue; }
      if (iaAsHeading && IA_RE.test(line)) { sectionIA = line.match(IA_RE)[1].trim(); curKey = null; continue; }
      // More questions after a key: the file has sections, each with its own key.
      const back = qs.length && line.match(Q_RE);
      if (back && back[2] && !/^\(?([B-D]\)?(?=[.):\s]|$)|A\)?\s*([.):]|$))/.test(back[2]) && (+back[1] === 1 || +back[1] === expected) && hasOwnChoices(k)) {
        mode = 'q'; interleaved = true; curKey = null;
        if (+back[1] === 1) newPart(k);
        startQ(+back[1], back[2]); continue;
      }
      const table = [...line.matchAll(/(\d{1,3})\s*[.)]?\s*([A-D])\b/g)];
      if (table.length >= 2 && line.replace(/(\d{1,3})\s*[.)]?\s*([A-D])\b/g, '').trim().length < 4) {
        for (const m of table) keys.set(`${keyPart}:${+m[1]}`, { answer: m[2], explanation: '', pi: null, piText: '', refs: [] });
        curKey = null; continue;
      }
      const km = line.match(KEY_ENTRY_RE);
      if (km) { newKey(+km[1], km[2], km[3]); continue; }
      if (!curKey) continue;
      const sm = line.match(SOURCE_RE);
      if (sm) {
        const pm = sm[1].match(/^([A-Z]{2,3}):(\d{3})\b\s*(.*)$/);
        if (pm && !curKey.pi) { curKey.pi = `${pm[1]}:${pm[2]}`; curKey.piText = pm[3].trim(); }
        else curKey.refs.push(sm[1].trim());
        inSource = true; continue;
      }
      if (inSource) {
        if (curKey.refs.length) curKey.refs[curKey.refs.length - 1] += ' ' + line.trim();
        else curKey.piText += (curKey.piText ? ' ' : '') + line.trim();
        continue;
      }
      curKey.explanation += (curKey.explanation ? ' ' : '') + line.trim();
      continue;
    }

    if (KEY_HEADER_RE.test(line) && (qs.length || /^\s*KEY\s*$/i.test(line))) { mode = 'key'; if (interleaved) keyPart = part; continue; }
    if (COVER_RE.test(line)) { field = 'none'; continue; }
    if (skipping) {
      const qn = line.match(Q_RE);
      if (!(qn && +qn[1] === expected && !qs.some(q => q.part === part && q.number === expected))) continue;
      skipping = false;
    }

    if (headings.has(k)) { sectionIA = headings.get(k); field = 'none'; continue; }
    const ans = line.match(INLINE_ANS_RE);
    if (ans && cur) { cur.answer = ans[1].toUpperCase(); if (ans[2]) cur.explanation += ans[2].trim(); field = 'expl'; continue; }
    const ex = line.match(EXPL_RE);
    if (ex && cur) { cur.explanation += (cur.explanation ? ' ' : '') + ex[1]; field = 'expl'; continue; }
    const ia = line.match(IA_RE);
    if (ia && iaAsHeading) { sectionIA = ia[1].trim(); field = 'none'; continue; }
    if (ia && cur) { cur.ia = ia[1].trim(); continue; }

    const qm = line.match(Q_RE) || line.match(LONE_NUM_RE);
    if (qm && !CHOICE_RE.test(line)) {
      const n = +qm[1];
      if (qm[2] && inList(n, k)) { append(line); continue; }
      if (n === expected) {
        // A lone number only starts a question if the next line isn't "n. text"
        const nxt = lines[k + 1] && lines[k + 1].t.match(Q_RE);
        if (!qm[2] && nxt && +nxt[1] === n) continue;
        startQ(n, qm[2]); continue;
      }
      if (n === 1 && qs.length >= 5 && !(single && lookaheadHasChoices(k))) {
        if (lookaheadHasChoices(k)) {
          newPart(k);
          startQ(1, qm[2]); continue;
        }
        mode = 'key';
        const km = line.match(KEY_ENTRY_RE);
        if (km) newKey(1, km[2], km[3]);
        continue;
      }
      // Numbering that starts above 1 or skips a few: without this, every later
      // question would be glued onto the last one before the gap.
      if (qm[2] && ((!cur && n > 1) || (complete() && n > expected && n <= expected + 10)) && hasOwnChoices(k)) {
        if (cur) for (let g = expected; g < n; g++) gaps.push(g);
        startQ(n, qm[2]); continue;
      }
      // The same question printed twice (some PDFs repeat a page's text): skip
      // the repeated block until the next new question number.
      const prev = qm[2] && qs.find(q => q.part === part && q.number === n);
      if (prev && normText(prev.stem).startsWith(normText(qm[2]).slice(0, 40))) { skipping = true; dupBlocks++; field = 'none'; continue; }
      if (!qm[2]) continue; // stray page number
    }

    let used = false;
    for (const seg of splitChoices(line)) {
      const cm = seg.match(CHOICE_RE);
      if (cm && cur && field !== 'expl' && cur.stem) {
        const key = cm[1].toUpperCase();
        if (!cur.choices.some(c => c.key === key)) { cur.choices.push({ key, text: cm[2].trim() }); field = 'choice'; used = true; continue; }
      }
      append(seg); used = true;
    }
    if (!used) append(line);
  }
  if (parts.length > 1) {
    parts[0].label = partLabel(raw, (lines.find(l => Q_RE.test(l.t)) || { i: 0 }).i) || parts[0].label;
    warnings.push(`This file holds ${parts.length} separate exams. Each one is imported as its own source.`);
  }

  // Several exams but fewer keys: there is no safe way to tell which exam a key is for.
  if (parts.length > 1 && !interleaved && keys.size && keyPart < parts.length) {
    warnings.push(`This file has ${parts.length} exams but only ${keyPart} answer key${keyPart > 1 ? 's' : ''}, so it isn't clear which exam each key is for. No key was applied.`);
    keys.clear(); lostKey = true;
  }
  if (gaps.length) warnings.push(`Question number${gaps.length > 1 ? 's' : ''} ${gaps.slice(0, 15).join(', ')}${gaps.length > 15 ? ' and more' : ''} not found in the file.`);

  // Attach answer keys
  let keyed = 0, keyConflicts = 0;
  for (const q of qs) {
    q.choices.sort((a, b) => a.key.localeCompare(b.key)); delete q.list;
    const k = keys.get(`${q.part}:${q.number}`);
    if (k) {
      keyed++;
      if (q.answer && q.answer !== k.answer) { keyConflicts++; q.keyConflict = [q.answer, k.answer]; }
      q.answer = k.answer;
      if (k.explanation) q.explanation = (q.explanation ? q.explanation + ' ' : '') + k.explanation;
      if (k.pi) { q.pi = k.pi; q.piText = k.piText || ''; }
      if (k.refs && k.refs.length) q.refs = k.refs;
    }
    if (!q.pi) { const pm = (q.explanation || '').match(PI_RE); if (pm) q.pi = `${pm[1]}:${pm[2]}`; }
    q.stem = q.stem.trim(); q.explanation = q.explanation.trim();
  }
  if (dupBlocks) warnings.push(`Skipped ${dupBlocks} block${dupBlocks > 1 ? 's' : ''} of questions printed twice in the file.`);
  if (removedRepeated.length) warnings.push(`Removed repeated header/footer lines such as "${removedRepeated[0].trim().slice(0, 60)}".`);
  if (qs.length && keys.size && keyed < qs.length) warnings.push(`${qs.length - keyed} questions had no matching answer-key entry.`);
  if (qs.length && !keys.size && !qs.some(q => q.answer)) warnings.push('No answer key found in this file. These questions are kept but never scored until a key is added.');
  const short = qs.filter(q => q.choices.length !== 4);
  if (short.length) warnings.push(`${short.length} question${short.length > 1 ? 's' : ''} came in without all four choices, such as number ${short[0].number}: "${short[0].stem.slice(0, 80)}". ${short.length > 1 ? 'They wait' : 'It waits'} under Needs review. Choices are read best when each one starts with its letter, like "A. Price".`);
  if (keyConflicts) warnings.push(`${keyConflicts} questions had an inline answer that differs from the answer key; the key was used.`);
  return { records: qs, warnings, keyEntries: keys.size, keys: Object.fromEntries(keys), parts, testNumber: testNo, lostKey };
}

// Apply a separate answer-key file to parsed records of the same exam.
export function applyKeys(records, keys, part = null) {
  let applied = 0;
  for (const q of records) {
    const k = keys[`${part || q.part || 1}:${q.number}`];
    if (!k) continue;
    applied++;
    q.answer = k.answer;
    if (k.explanation && !q.explanation) q.explanation = k.explanation;
    if (k.pi && !q.pi) { q.pi = k.pi; q.piText = k.piText || ''; }
    if (k.refs && k.refs.length && !q.refs) q.refs = k.refs;
  }
  return applied;
}

// ---------------------------------------------------------------------------
// Spreadsheet / CSV rows
// ---------------------------------------------------------------------------
export function parseCSV(text) {
  const rows = []; let row = [], field = '', q = false;
  const s = String(text ?? '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}

function colFinder(header) {
  const h = header.map(x => normText(x));
  const find = (...names) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
  const choice = L => find(L.toLowerCase(), `choice ${L.toLowerCase()}`, `option ${L.toLowerCase()}`, `answer ${L.toLowerCase()}`, `choice${L.toLowerCase()}`, `option${L.toLowerCase()}`, `${L.toLowerCase()} choice`);
  return {
    stem: find('question', 'stem', 'question text', 'prompt'),
    number: (i => i >= 0 ? i : header.findIndex(x => String(x).trim() === '#'))(find('number', 'no', 'question number', 'question no', 'q', 'num')),
    A: choice('A'), B: choice('B'), C: choice('C'), D: choice('D'),
    answer: find('answer', 'correct', 'correct answer', 'key', 'answer key'),
    explanation: find('explanation', 'rationale', 'reason'),
    ia: find('instructional area', 'ia', 'area', 'category'),
    pi: find('pi', 'performance indicator', 'pi code'),
    exam: find('exam', 'source', 'test'), year: find('year'), level: find('level', 'competition level'),
  };
}

// A sheet with question numbers and letters but no choices is an answer key.
function keyFromRows(rows, c) {
  const only = parseKeyOnly(rows.map(r => r.join(' ')).join('\n'));
  let keys = only && only.keys;
  const num = c.number >= 0 ? c.number : c.stem;
  if (!keys && num >= 0 && c.answer >= 0) {
    keys = {};
    for (const r of rows.slice(1)) {
      const n = Number(r[num]), a = String(r[c.answer] ?? '').trim().toUpperCase();
      if (n && /^[A-D]$/.test(a)) keys[`1:${n}`] = keyRow(a, c.explanation >= 0 ? String(r[c.explanation] ?? '').trim() : '');
    }
  }
  const n = keys ? Object.keys(keys).length : 0;
  return n ? { records: [], warnings: [], keys, keyEntries: n, testNumber: null } : null;
}

export function parseRows(rows) {
  const warnings = [];
  if (!rows.length) return { records: [], warnings: ['The sheet is empty.'] };
  const c = colFinder(rows[0].map(String));
  if (c.A < 0 && c.B < 0) { const k = keyFromRows(rows, c); if (k) return k; }
  if (c.stem < 0) return { records: [], warnings: ['No "question" column found. Expected headers like: question, A, B, C, D, answer, explanation, instructional area, pi.'] };
  const get = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
  const records = rows.slice(1).map((r, idx) => {
    const choices = ['A', 'B', 'C', 'D'].filter(L => get(r, c[L])).map(L => ({ key: L, text: get(r, c[L]) }));
    let answer = get(r, c.answer);
    if (answer && !/^[A-Da-d]$/.test(answer)) {
      const m = choices.find(ch => normText(ch.text) === normText(answer));
      answer = m ? m.key : (answer.match(/^\(?([A-Da-d])[.)]/) || [])[1] || '';
    }
    const expl = get(r, c.explanation);
    const pi = get(r, c.pi) || ((expl.match(PI_RE) || [])[0] || '');
    return {
      number: Number(get(r, c.number)) || idx + 1, part: 1, stem: get(r, c.stem), choices,
      answer: answer ? answer.toUpperCase() : null, explanation: expl, ia: get(r, c.ia) || null, pi: pi || null,
      exam: get(r, c.exam) || null, year: get(r, c.year) || null, level: get(r, c.level) || null,
    };
  });
  return { records, warnings };
}

export function parseJSONQuestions(obj) {
  const list = Array.isArray(obj) ? obj : (obj && (obj.questions || obj.items)) || null;
  if (!Array.isArray(list)) return { records: [], warnings: ['JSON must be an array of questions or {"questions": [...]}.'] };
  const header = ['question', 'number', 'A', 'B', 'C', 'D', 'answer', 'explanation', 'instructional area', 'pi', 'exam', 'year', 'level'];
  const rows = [header, ...list.map(o => {
    const ch = Array.isArray(o.choices) ? o.choices.map(x => typeof x === 'string' ? x : x.text) : [o.A ?? o.a, o.B ?? o.b, o.C ?? o.c, o.D ?? o.d];
    return [o.question ?? o.stem ?? '', o.number ?? '', ch[0] ?? '', ch[1] ?? '', ch[2] ?? '', ch[3] ?? '', o.answer ?? o.correct ?? '', o.explanation ?? '', o.ia ?? o.instructionalArea ?? '', o.pi ?? '', o.exam ?? '', o.year ?? '', o.level ?? ''];
  })];
  return parseRows(rows);
}

// Guess exam metadata from a file name, e.g. "2023 State Marketing Cluster Exam.pdf"
export function guessMeta(name) {
  const n = String(name || '').replace(/_/g, ' ');
  const year = (n.match(/\b(20\d{2})\b/) || [])[1] || '';
  const level = /icdc|international/i.test(n) ? 'ICDC' : /state|association|sbldc|cdc/i.test(n) ? 'State' : /district/i.test(n) ? 'District' : '';
  return { exam: n.replace(/\.[a-z0-9]+$/i, ''), year, level };
}
