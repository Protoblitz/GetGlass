// Core, deterministic study logic. No DOM, no storage: everything here is pure
// so it can be unit-tested with `node --test` (see tests/).

import { STUDY } from './study-config.js';
import { next, recall, chance, stepSize, priority, dayStart } from './scheduler.js';

// ---------------------------------------------------------------------------
// Competition configuration (versioned data, not scattered constants)
// ---------------------------------------------------------------------------

export const COMPETITION = {
  event: 'Marketing Cluster events',
  exam: 'Marketing Cluster Exam',
  conference: 'Texas DECA State CDC',
  startDate: '2027-02-25', // local date, America/Chicago
  endDate: '2027-02-27',
  examItems: 100,
  // Time limit is NOT verified for high school. 60 minutes is what DECA Direct gives for the college finance exam; no national
  // or Texas high school page checked on Dec 26 2026 names one. The test maker starts at this pace and says it isn't confirmed.
  examMinutes: 60,
};

// Marketing career cluster exam blueprint, 2026-2027.
// Transcribed from DECA's "2026-2027 Exam Blueprints" (HS) PDF linked from
// deca.org/advisor-resources/competitive-events-exam-blueprints, retrieved
// Dec 24 2026. DECA notes "actual counts may vary slightly". Each level sums to 100.
export const BLUEPRINTS = {
  'mkt-2026-27': {
    id: 'mkt-2026-27',
    title: 'Marketing Cluster blueprint 2026–27',
    source: 'DECA HS exam blueprints PDF, 2026–2027 (transcribed Dec 24 2026)',
    note: 'DECA says actual counts may vary slightly.',
    levels: {
      District:    { 'Business Law': 2, 'Channel Management': 5, 'Communications': 5, 'Customer Relations': 2, 'Economics': 6, 'Emotional Intelligence': 9, 'Entrepreneurship': 1, 'Financial Analysis': 6, 'Human Resources Management': 1, 'Information Management': 5, 'Market Planning': 4, 'Marketing': 1, 'Marketing-Information Management': 11, 'Operations': 6, 'Pricing': 3, 'Product/Service Management': 11, 'Professional Development': 6, 'Promotion': 9, 'Selling': 6, 'Strategic Management': 1 },
      Association: { 'Business Law': 2, 'Channel Management': 6, 'Communications': 4, 'Customer Relations': 2, 'Economics': 5, 'Emotional Intelligence': 8, 'Entrepreneurship': 0, 'Financial Analysis': 5, 'Human Resources Management': 0, 'Information Management': 4, 'Market Planning': 4, 'Marketing': 1, 'Marketing-Information Management': 14, 'Operations': 5, 'Pricing': 4, 'Product/Service Management': 13, 'Professional Development': 5, 'Promotion': 11, 'Selling': 7, 'Strategic Management': 0 },
      ICDC:        { 'Business Law': 1, 'Channel Management': 7, 'Communications': 3, 'Customer Relations': 1, 'Economics': 4, 'Emotional Intelligence': 6, 'Entrepreneurship': 0, 'Financial Analysis': 4, 'Human Resources Management': 0, 'Information Management': 3, 'Market Planning': 5, 'Marketing': 1, 'Marketing-Information Management': 16, 'Operations': 4, 'Pricing': 4, 'Product/Service Management': 15, 'Professional Development': 5, 'Promotion': 13, 'Selling': 8, 'Strategic Management': 0 },
    },
  },
};
export const ACTIVE_BLUEPRINT = 'mkt-2026-27';

// Instructional areas with the two-letter prefixes used in PI codes (e.g. PR:001).
// The prefix → area mapping is used only to INFER an area when a source gives a
// PI code but no area; such classifications are labelled "inferred".
export const IAS = [
  ['Business Law', 'BL'], ['Channel Management', 'CM'], ['Communications', 'CO'],
  ['Customer Relations', 'CR'], ['Economics', 'EC'], ['Emotional Intelligence', 'EI'],
  ['Entrepreneurship', 'EN'], ['Financial Analysis', 'FI'], ['Human Resources Management', 'HR'],
  ['Information Management', 'NF'], ['Market Planning', 'MP'], ['Marketing', 'MK'],
  ['Marketing-Information Management', 'IM'], ['Operations', 'OP'], ['Pricing', 'PI'],
  ['Product/Service Management', 'PM'], ['Professional Development', 'PD'], ['Promotion', 'PR'],
  ['Selling', 'SE'], ['Strategic Management', 'SM'],
].map(([name, code]) => ({ name, code }));
const CODE_TO_IA = Object.fromEntries(IAS.map(a => [a.code, a.name]));

export function matchIA(text) {
  if (!text) return null;
  const t = normText(text);
  if (!t) return null;
  for (const a of IAS) if (normText(a.name) === t) return a.name;
  const aliases = { 'mim': 'Marketing-Information Management', 'marketing information management': 'Marketing-Information Management', 'product service management': 'Product/Service Management', 'psm': 'Product/Service Management', 'product management': 'Product/Service Management', 'hr': 'Human Resources Management', 'human resources': 'Human Resources Management', 'ei': 'Emotional Intelligence', 'professional development': 'Professional Development' };
  if (aliases[t]) return aliases[t];
  for (const a of IAS) if (t.includes(normText(a.name))) return a.name;
  return null;
}

export const PI_RE = /\b([A-Z]{2}):(\d{3})\b/;
export function iaFromPI(pi) {
  const m = pi && String(pi).match(PI_RE);
  return m ? (CODE_TO_IA[m[1]] || null) : null;
}

// ---------------------------------------------------------------------------
// Text normalisation and fingerprints
// ---------------------------------------------------------------------------

export function normText(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201a\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\ufb01/g, 'fi').replace(/\ufb02/g, 'fl')
    .replace(/[^a-z0-9%$ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// cyrb53: small, fast 53-bit string hash. Used as a fingerprint, not for security.
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// stemFp: same wording of the question stem.
// fp: same stem AND the same set of answer choices, in any order.
// orderSig: the order the choices appeared in (to tell exact from reordered).
export function fingerprints(rec) {
  const stem = normText(rec.stem);
  const ch = (rec.choices || []).map(c => normText(c.text));
  return {
    stemFp: hash(stem),
    fp: hash(stem + '||' + [...ch].sort().join('|')),
    orderSig: hash(ch.join('|')),
  };
}

const STOP = new Set('a an the of to in on for and or is are was were be by with this that these those which what who whom whose it its as at from than then their there they them his her he she you your our we us i me my not no do does did can could would should will shall may might must has have had into over under about after before most best least more less one two all any each such example following called known'.split(' '));
function stemWord(w) { return w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w; }
export function contentWords(s) { return new Set(normText(s).split(' ').filter(w => w.length > 1 && !STOP.has(w)).map(stemWord)); }
export function features(rec) {
  return { stem: contentWords(rec.stem), choices: new Set((rec.choices || []).map(c => normText(c.text)).filter(Boolean)) };
}
export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [s, l] = a.size < b.size ? [a, b] : [b, a];
  for (const x of s) if (l.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
// Similarity of two questions. Never used to merge automatically: it only
// produces suggestions for you to confirm in the question bank.
//   same-stem  – identical question wording, different answer choices
//   reworded   – close wording and choices (likely a minimally reworded variant)
//   related    – mostly the same answer choices with different wording (same concept?)
export function similarity(fa, fb) {
  const st = jaccard(fa.stem, fb.stem), ch = jaccard(fa.choices, fb.choices);
  const score = 0.6 * st + 0.4 * ch;
  const kind = score >= 0.5 ? 'reworded' : (ch >= 0.6 && st >= 0.15) ? 'related' : null;
  return { score: Math.round(score * 100) / 100, stem: st, choices: ch, kind };
}

// Safe to link in bulk: near-identical wording and choices, the same keyed answer,
// and no difference in the small words or numbers that flip a question's meaning.
const FLIP = new Set('not no never except least most best worst first last before after more less increase decrease increases decreases higher lower without'.split(' '));
export function nearIdentical(a, b) {
  const ans = q => scorable(q) ? normText(q.choices.find(c => c.key === q.answer).text) : null;
  if (!ans(a) || ans(a) !== ans(b)) return false;
  const marks = q => normText(q.stem).split(' ').filter(w => FLIP.has(w) || /\d/.test(w)).sort().join(' ');
  if (marks(a) !== marks(b)) return false;
  return similarity(features(a), features(b)).score >= 0.9;
}

// ---------------------------------------------------------------------------
// Area estimates for questions whose file gives no area or PI code
// ---------------------------------------------------------------------------

// Naive Bayes over question words, learned only from your own labelled questions.
// Estimates are used only where a 5-fold check on those labelled questions shows
// they are right at least `target` of the time; the rest stay "not set".
const areaWords = q => {
  const right = (q.choices || []).find(c => c.key === q.answer);
  return [...contentWords(q.stem), ...contentWords((q.choices || []).map(c => c.text).join(' ')), ...(right ? contentWords(right.text) : [])];
};
function trainAreas(docs) {
  const areas = new Map(), vocab = new Set();
  for (const d of docs) {
    if (!areas.has(d.ia)) areas.set(d.ia, { n: 0, total: 0, words: new Map() });
    const a = areas.get(d.ia); a.n++;
    for (const w of d.words) { a.words.set(w, (a.words.get(w) || 0) + 1); a.total++; vocab.add(w); }
  }
  return { areas, vocab, n: docs.length };
}
function classify(m, words) {
  const known = words.filter(w => m.vocab.has(w));
  if (known.length < 2) return { ia: null, margin: 0 };
  const alpha = 0.2;
  const s = [...m.areas].map(([ia, a]) => {
    let v = Math.log(a.n / m.n);
    for (const w of known) v += Math.log(((a.words.get(w) || 0) + alpha) / (a.total + alpha * m.vocab.size));
    return [ia, v];
  }).sort((x, y) => y[1] - x[1]);
  // Margin per word, so long questions don't look more certain just for being long.
  return { ia: s[0][0], margin: s.length > 1 ? (s[0][1] - s[1][1]) / Math.sqrt(known.length) : 0 };
}
// A topic picked for this exact question in ratings.js. It beats a guess from wording, but not the file or the person.
const hintedIA = (q, topics) => (topics && CODE_TO_IA[topics.get(q.fp)]) || null;
export function applyTopicHints(questions, topics) {
  for (const q of questions) if (openIA(q) && !(q.issues && q.issues.length)) { const ia = hintedIA(q, topics); if (ia) { q.ia = ia; q.iaProvenance = 'predicted'; } }
}
export function predictAreas(questions, now = Date.now(), { minLabelled = 200, target = 0.8, topics = null } = {}) {
  const usable = questions.filter(q => !(q.issues && q.issues.length));
  const labelled = usable.filter(q => !openIA(q)).sort((a, b) => a.familyId < b.familyId ? -1 : a.familyId > b.familyId ? 1 : 0)
    .map(q => ({ ia: q.ia, fold: parseInt(hash(q.familyId), 36) % 5, words: areaWords(q) }));
  const open = usable.filter(openIA);
  const report = { labelled: labelled.length, predicted: 0, unsure: open.length, accuracy: null };
  let model = null, cut = Infinity;
  if (labelled.length >= minLabelled && open.length) {
    const tests = [];
    for (let f = 0; f < 5; f++) {
      const m = trainAreas(labelled.filter(d => d.fold !== f));
      for (const d of labelled) if (d.fold === f) { const c = classify(m, d.words); if (c.ia) tests.push({ margin: c.margin, ok: c.ia === d.ia }); }
    }
    // Lowest cut-off at which the estimates above it meet the target.
    tests.sort((a, b) => b.margin - a.margin);
    let ok = 0;
    tests.forEach((t, i) => { if (t.ok) ok++; if (i >= 29 && ok / (i + 1) >= target) { cut = t.margin; report.accuracy = ok / (i + 1); } });
    model = trainAreas(labelled);
  }
  const changed = [];
  for (const q of open) {
    const c = model && classify(model, areaWords(q));
    const ia = hintedIA(q, topics) || (c && c.ia && c.margin >= cut ? c.ia : null);
    if (ia) { report.predicted++; report.unsure--; }
    if (ia === q.ia) continue;
    q.ia = ia; q.iaProvenance = ia ? 'predicted' : null; q.updatedAt = now; changed.push(q);
  }
  return { changed, report };
}

// ---------------------------------------------------------------------------
// Difficulty and exam level
// ---------------------------------------------------------------------------

export const DIFFICULTIES = ['easy', 'medium', 'hard'];
// Your own choice first, then the estimate in ratings.js (by fingerprint), else null: not rated.
// Never worked out from the exam level: easy and hard questions turn up at every level.
export function difficulty(q, ratings) {
  return (DIFFICULTIES.includes(q.difficulty) && q.difficulty) || (ratings && ratings.get(q.fp)) || null;
}
// Moves Claude's estimates using one person's own first tries. A question gives only one first try, so
// questions are judged in groups: same topic, same estimate. A group moves one step when at least MIN
// first tries put the true share right clearly (Wilson interval, z 1.64) outside what that rating means.
// Questions whose own first try disagrees with the move stay put, and so do ones the person rated.
const MIN_FIRST = 12, RIGHT = { easy: [0.7, 1], medium: [0.4, 0.88], hard: [0, 0.65] };
function shareRange(k, n, z = 1.64) {
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - w) / d, (c + w) / d];
}
// Returns { ratings, moved }: ratings by fingerprint, and for each moved one { from, to, k, n }.
export function adjustRatings(questions, sessions, base) {
  const byId = new Map(questions.map(q => [q.id, q])), groups = new Map(), first = new Map();
  const own = q => DIFFICULTIES.includes(q.difficulty);
  const key = q => !own(q) && q.ia && base.has(q.fp) ? q.ia + '|' + base.get(q.fp) : null;
  for (const a of historyHere(sessions, byId)) {
    if (a.blank) continue;
    const k = a.firstForFamily && key(byId.get(a.qid)); if (!k) continue;
    first.set(a.qid, !!a.correct);
    const g = groups.get(k) || { k: 0, n: 0 }; g.n++; if (a.correct) g.k++; groups.set(k, g);
  }
  const moves = new Map();
  for (const [k, g] of groups) {
    if (g.n < MIN_FIRST) continue;
    const from = k.slice(k.lastIndexOf('|') + 1), i = DIFFICULTIES.indexOf(from), [lo, hi] = shareRange(g.k, g.n);
    const to = hi < RIGHT[from][0] ? DIFFICULTIES[i + 1] : lo > RIGHT[from][1] ? DIFFICULTIES[i - 1] : null;
    if (to) moves.set(k, { from, to, ...g });
  }
  const moved = new Map(); if (!moves.size) return { ratings: base, moved };
  const ratings = new Map(base);
  for (const q of questions) {
    const mv = moves.get(key(q)); if (!mv) continue;
    const harder = DIFFICULTIES.indexOf(mv.to) > DIFFICULTIES.indexOf(mv.from);
    if (first.has(q.id) && first.get(q.id) === harder) continue;
    ratings.set(q.fp, mv.to); moved.set(q.fp, mv);
  }
  return { ratings, moved };
}
export const examLevels = q => [...new Set((q.occurrences || []).map(o => o.level).filter(Boolean))];
// ia, diff and exam narrow the list; an empty value means any. diff 'none' means not rated.
// Each of ia, diff and exam can be one value, a list where any may match, or empty for no limit. NO_TOPIC finds questions without one.
export const NO_TOPIC = '__none';
// DUPLICATES is an exam level of its own, next to the ones in the files: questions on more than one exam, counting linked copies.
// One that is on a State exam too matches both. repeats is what repeated() gives for all the questions.
export const DUPLICATES = 'Duplicates';
export function repeated(questions) {
  const on = new Map();
  for (const q of questions) { if (!on.has(q.familyId)) on.set(q.familyId, new Set()); for (const o of q.occurrences || []) if (o.sourceId) on.get(q.familyId).add(o.sourceId); }
  return new Set([...on].filter(([, exams]) => exams.size > 1).map(([id]) => id));
}
export function fits(q, { ia, diff, exam } = {}, ratings, repeats) {
  const ok = (want, have) => { const l = [want ?? []].flat().filter(Boolean); return !l.length || l.some(v => have.includes(v)); };
  return ok(ia, [q.ia || NO_TOPIC]) && ok(diff, [difficulty(q, ratings) || 'none']) && ok(exam, repeats?.has(q.familyId) ? [...examLevels(q), DUPLICATES] : examLevels(q));
}

// Order for the question bank. "area": exam weight of the area, then PI code (questions
// without one after those with), then most repeated.
export function sortQuestions(list, by = 'area', level = 'Association') {
  const w = BLUEPRINTS[ACTIVE_BLUEPRINT].levels[level] || {};
  const occ = q => (q.occurrences || []).length, az = (a, b) => a.stem.localeCompare(b.stem);
  const cmp = by === 'az' ? az : by === 'repeat' ? (a, b) => occ(b) - occ(a) || az(a, b) : (a, b) =>
    (!a.ia - !b.ia) || (w[b.ia] || 0) - (w[a.ia] || 0) || (a.ia || '').localeCompare(b.ia || '') ||
    (!a.pi - !b.pi) || (a.pi || '').localeCompare(b.pi || '') || occ(b) - occ(a) || az(a, b);
  return [...list].sort(cmp);
}

// ---------------------------------------------------------------------------
// Answer reliability
// ---------------------------------------------------------------------------

// answerStatus values:
//   verified       – you confirmed the key yourself against an official source
//   source         – taken from an answer key inside the imported file
//   user           – you typed or changed the answer (not checked against a key)
//   claude         – Claude's best answer, loaded from a private file; any official key replaces it
//   original-demo  – original demo question written for this app
//   missing        – no key found: never scored
//   conflict       – sources disagree: never scored until resolved
export const SCORABLE_STATUSES = new Set(['verified', 'source', 'user', 'claude', 'original-demo']);
export function scorable(q) {
  return !!q && !!q.answer && SCORABLE_STATUSES.has(q.answerStatus) && !(q.issues && q.issues.length) &&
    (q.choices || []).some(c => c.key === q.answer);
}

// Which answers can be held against someone. unsureKey: Claude's answer, and Claude wasn't sure of it. It can be practiced, but it
// never counts in scores, topics, skill or the learned number. officialKey: from an exam's own key, not from Claude or typed in.
export const unsureKey = q => q.answerStatus === 'claude' && !!q.answerUnsure && !q.answerYours;
export const officialKey = q => ['verified', 'source', 'original-demo'].includes(q.answerStatus);
export const countsIn = (q, officialOnly = false) => !unsureKey(q) && (!officialOnly || officialKey(q));

// How well a key fits an imported exam, judged on questions whose answer is already known
// from another exam. open = questions the key would give an answer for the first time.
export function keyFit(questions, sourceId, keys) {
  const r = { known: 0, agree: 0, open: 0 };
  for (const q of questions) for (const o of q.occurrences || []) {
    if (o.sourceId !== sourceId) continue;
    const k = keys[`1:${o.number}`]; if (!k) continue;
    const canon = o.order ? o.order['ABCD'.indexOf(k.answer)] : k.answer;
    if (q.answerStatus === 'missing' || q.answerStatus === 'claude') r.open++;
    else if (scorable(q)) { r.known++; if (q.answer === canon) r.agree++; }
  }
  return r;
}
// Finds which imported exams a key file belongs to, whatever its order. A key can hold
// several exams (numbering restarts) or run straight through (1 to 500 for five exams of
// 100). A wrong key agrees about a quarter of the time, so 8+ known answers at 90% is a
// safe match. Returns [{sourceId, keys, known, agree, open}].
export function matchImported(questions, sourceIds, keys) {
  const blocks = new Map();
  const size = Math.max(0, ...Object.keys(keys).map(k => +k.split(':')[1]));
  for (const [k, v] of Object.entries(keys)) {
    const [p, n] = k.split(':').map(Number);
    const h = size > 100 ? Math.floor((n - 1) / 100) : 0;
    const id = p + '/' + h;
    if (!blocks.has(id)) blocks.set(id, {});
    blocks.get(id)[`1:${n - h * 100}`] = v;
  }
  const out = [];
  for (const block of blocks.values()) {
    const fits = sourceIds.map(sourceId => ({ sourceId, keys: block, ...keyFit(questions, sourceId, block) }))
      .filter(f => f.open && f.known >= 8 && f.agree >= f.known * 0.9);
    if (fits.length === 1 && !out.some(o => o.sourceId === fits[0].sourceId)) out.push(fits[0]);
  }
  return out;
}

// Apply a separate answer-key file to questions already imported from one source.
// keys: {"<part>:<number>": {answer, explanation, pi, piText, refs}}; part is 1 unless the source was part of a multi-exam file.
export function applyKeyToSource(questions, sourceId, keys, part = 1, now = Date.now()) {
  const report = { applied: 0, conflicts: 0, unmatched: 0 };
  const changed = [];
  const seen = new Set();
  for (const q of questions) {
    for (const o of q.occurrences || []) {
      if (o.sourceId !== sourceId) continue;
      const num = typeof o.number === 'string' && o.number.includes('-') ? +o.number.split('-')[1] : +o.number;
      const k = keys[`${part}:${num}`];
      if (!k) continue;
      seen.add(`${part}:${num}`);
      o.answer = k.answer;
      const idx = 'ABCD'.indexOf(k.answer);
      const canon = o.order ? o.order[idx] : k.answer;
      const before = q.answerStatus;
      if (q.answerStatus === 'missing') { q.answer = null; }
      reconcileAnswer(q, canon, report);
      if (q.answerStatus === 'conflict' && before !== 'conflict') { /* counted in reconcile */ }
      if ((!q.explanation || q.explanationProvenance === 'unofficial') && k.explanation) { q.explanation = k.explanation; q.explanationProvenance = 'source'; }
      if (!q.pi && k.pi) { q.pi = k.pi; q.piText = k.piText || ''; }
      if (openIA(q) && q.pi) { const ia = iaFromPI(q.pi); if (ia) { q.ia = ia; q.iaProvenance = 'pi-code'; } }
      if ((!q.refs || !q.refs.length) && k.refs) q.refs = k.refs;
      q.updatedAt = now; report.applied++; changed.push(q);
    }
  }
  report.unmatched = Object.keys(keys).filter(k => k.startsWith(part + ':') && !seen.has(k)).length;
  return { changed, report };
}

export function recordIssues(r) {
  const issues = [];
  if (!r.stem || !r.stem.trim()) issues.push('No question text');
  const n = (r.choices || []).length;
  if (n !== 4) issues.push(`${n} answer choices found (expected 4)`);
  const keys = (r.choices || []).map(c => c.key);
  if (new Set(keys).size !== keys.length) issues.push('Repeated choice letters');
  const texts = (r.choices || []).map(c => String(c.text).trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, ''));
  if (new Set(texts).size !== texts.length) issues.push('Two answer choices are identical');
  if (r.answer && !keys.includes(r.answer)) issues.push(`Answer key "${r.answer}" is not one of the choices`);
  return issues;
}

// ---------------------------------------------------------------------------
// Import merge: turns parsed records into canonical questions + occurrences
// ---------------------------------------------------------------------------

// bank: array of existing canonical questions.
// records: parsed records [{number, stem, choices:[{key,text}], answer, explanation, pi, ia}]
// source: {id, name, exam, year, level}
// Returns {changed: Map id→question (new or updated, to be saved), report}
export function mergeRecords(bank, records, source, now = Date.now()) {
  const byFp = new Map();
  const byId = new Map();
  for (const q of bank) { byFp.set(q.fp, q); byId.set(q.id, q); }
  const changed = new Map();
  const report = {
    sourceId: source.id, records: records.length, newQuestions: 0, exactDuplicates: 0,
    reordered: 0, alreadyImported: 0, missingKey: 0, conflicts: 0, needsReview: 0,
    issues: [], similar: [], at: now,
  };
  const touch = q => { q.updatedAt = now; changed.set(q.id, q); };

  for (const r of records) {
    const problems = recordIssues(r);
    const f = fingerprints(r);
    const occ = {
      sourceId: source.id, exam: source.exam || source.name || '', year: source.year || null,
      level: source.level || null, number: r.number ?? null, orderSig: f.orderSig,
      answer: r.answer || null,
    };
    if (problems.length) report.issues.push({ number: r.number ?? null, problems, preview: (r.stem || '').slice(0, 140) });
    if (!r.answer) report.missingKey++;

    const existing = byFp.get(f.fp);
    if (existing && !problems.length) {
      const dupOcc = existing.occurrences.find(o => o.sourceId === source.id && o.number === occ.number);
      if (dupOcc) { report.alreadyImported++; continue; }
      if (existing.choices.map(c => normText(c.text)).join('|') === r.choices.map(c => normText(c.text)).join('|')) report.exactDuplicates++;
      else report.reordered++;
      const canonTexts = existing.choices.map(c => normText(c.text));
      const order = r.choices.map(c => (existing.choices[canonTexts.indexOf(normText(c.text))] || {}).key || null);
      if (order.join('') !== 'ABCD'.slice(0, order.length)) occ.order = order;
      existing.occurrences = [...existing.occurrences, occ];
      // Map the incoming answer letter → choice text → canonical letter.
      if (r.answer) {
        const txt = normText((r.choices.find(c => c.key === r.answer) || {}).text);
        const canon = (existing.choices.find(c => normText(c.text) === txt) || {}).key || null;
        reconcileAnswer(existing, canon, report);
      }
      if ((!existing.explanation || existing.explanationProvenance === 'unofficial') && r.explanation) { existing.explanation = r.explanation; existing.explanationProvenance = 'source'; }
      if (!existing.pi && r.pi) { existing.pi = r.pi; existing.piText = r.piText || ''; }
      if (openIA(existing)) setIA(existing, r);
      touch(existing);
      continue;
    }

    const id = 'q_' + (problems.length ? hash(source.id + '#' + (r.number ?? '') + '#' + normText(r.stem)) : f.fp);
    if (byId.has(id)) { report.alreadyImported++; continue; }
    const q = {
      id, stem: (r.stem || '').trim(), choices: (r.choices || []).map(c => ({ key: c.key, text: c.text.trim() })),
      answer: r.answer || null,
      answerStatus: r.answer ? (source.origin === 'demo' ? 'original-demo' : 'source') : 'missing',
      answerCandidates: [],
      explanation: r.explanation || '', explanationProvenance: r.explanation ? (source.origin === 'demo' ? 'original-demo' : 'source') : null,
      distractors: r.distractors || null,
      ia: null, iaProvenance: null, pi: r.pi || null, piText: r.piText || '', refs: r.refs || [], concept: r.concept || '',
      fp: f.fp, stemFp: f.stemFp, familyId: id, familyLinks: [],
      issues: problems, origin: source.origin === 'demo' ? 'demo' : 'imported',
      occurrences: [occ], notes: '', createdAt: now, updatedAt: now,
    };
    setIA(q, r);
    if (problems.length) report.needsReview++;
    else report.newQuestions++;
    byFp.set(q.fp, q); byId.set(q.id, q);
    touch(q);
  }

  // Similar-question suggestions (never merged automatically).
  const fresh = [...changed.values()].filter(q => q.createdAt === now && !q.issues.length);
  const all = [...byId.values()].filter(q => !q.issues.length);
  const ft = new Map(all.map(q => [q.id, features(q)]));
  const tokens = f => [...f.stem, ...f.choices];
  const index = new Map();
  for (const q of all) for (const t of tokens(ft.get(q.id))) { if (!index.has(t)) index.set(t, []); index.get(t).push(q.id); }
  const seen = new Set();
  for (const q of fresh) {
    const cand = new Set();
    for (const t of tokens(ft.get(q.id))) { const l = index.get(t) || []; if (l.length > 200) continue; for (const id of l) if (id !== q.id) cand.add(id); }
    for (const id of cand) {
      const other = byId.get(id);
      if (other.familyId === q.familyId) continue;
      const key = [q.id, id].sort().join('~');
      if (seen.has(key)) continue;
      seen.add(key);
      const sameStem = other.stemFp === q.stemFp;
      const sim = similarity(ft.get(q.id), ft.get(id));
      if (sameStem || sim.kind) report.similar.push({ a: q.id, b: id, score: sim.score, kind: sameStem ? 'same-stem' : sim.kind });
    }
  }
  report.similar.sort((x, y) => y.score - x.score);
  // The report is saved in one document (256 KiB limit), so keep the strongest matches only.
  report.similarTotal = report.similar.length;
  report.similar = report.similar.slice(0, 1200);
  report.issuesTotal = report.issues.length;
  report.issues = report.issues.slice(0, 200);
  return { changed, report };
}

// No area yet, or only an estimate: anything a file says takes its place.
export function openIA(q) { return !q.ia || q.iaProvenance === 'predicted'; }
function setIA(q, r) {
  const fromText = matchIA(r.ia);
  if (fromText) { q.ia = fromText; q.iaProvenance = 'source'; return; }
  const fromPi = iaFromPI(r.pi || q.pi);
  if (fromPi) { q.ia = fromPi; q.iaProvenance = 'pi-code'; }
}

function reconcileAnswer(q, canon, report) {
  if (!canon) return;
  if (q.explanationProvenance === 'unofficial' && q.answer !== canon) { q.explanation = ''; q.explanationProvenance = null; } // it argued for another answer
  if (q.answerStatus === 'verified' || q.answerStatus === 'user') {
    if (q.answer !== canon && !q.answerCandidates.includes(canon)) q.answerCandidates = [...q.answerCandidates, canon];
    return;
  }
  if (!q.answer || q.answerStatus === 'claude') { q.answer = canon; q.answerStatus = 'source'; return; }
  if (q.answer !== canon) {
    q.answerCandidates = [...new Set([...(q.answerCandidates || []), q.answer, canon])];
    q.answerStatus = 'conflict';
    report.conflicts++;
  }
}

// Fills questions that have no key with Claude's answers: { fingerprint: { answer: choice text, unsure, yours } }.
// yours marks an answer the person picked over Claude's; an official key still replaces it.
// why is an unofficial explanation. It is added to any question without one whose answer is the one it explains, also with an official key.
// Matched by choice text, because letters depend on which exam was imported first.
export function applyClaudeAnswers(questions, answers, now = Date.now()) {
  const changed = [];
  for (const q of questions) {
    const a = Object.hasOwn(answers, q.fp) && answers[q.fp];
    if (!a || (q.issues && q.issues.length)) continue;
    const c = q.choices.find(c => normText(c.text) === normText(a.answer)); if (!c) continue;
    let hit = false; const open = !a.keyed && ['missing', 'claude'].includes(q.answerStatus);
    if (open && !(q.answer === c.key && q.answerStatus === 'claude' && !!q.answerUnsure === !!a.unsure && !!q.answerYours === !!a.yours)) {
      if (q.explanationProvenance === 'unofficial' && q.answer !== c.key) { q.explanation = ''; q.explanationProvenance = null; }
      q.answer = c.key; q.answerStatus = 'claude'; q.answerUnsure = !!a.unsure; q.answerYours = !!a.yours; hit = true;
    }
    if (a.why && q.answer === c.key && (!q.explanation || q.explanationProvenance === 'unofficial') && q.explanation !== a.why) { q.explanation = a.why; q.explanationProvenance = 'unofficial'; hit = true; }
    if (hit) { q.updatedAt = now; changed.push(q); }
  }
  return changed;
}
// Recognises the private answers file by its contents. Returns { answers }, { problem } with what to do
// instead (its reading copy looks like an exam's answer key and must never be used as one), or null.
export function readAnswersFile(text) {
  const t = String(text).replace(/^\uFEFF/, '').trim();
  if (/^# (Claude's answers to the \d+ questions|\d+ questions without an answer key)/.test(t)) return { problem: 'That is the copy for reading. Pick the .json file that came with it instead.' };
  if (!t.startsWith('{') || !t.slice(0, 2000).includes('glass-bound-answers')) return null;
  try { const d = JSON.parse(t); if (d.app === 'glass-bound-answers' && d.answers && typeof d.answers === 'object') return { answers: d.answers }; if (d.app !== 'glass-bound-answers') return null; } catch (e) { /* cut short or edited */ }
  return { problem: 'That answers file is damaged or incomplete. Download it again and pick the new copy.' };
}
// Marks past answers again for questions whose answer changed. Returns the sessions that changed.
export function rescore(sessions, questions) {
  const byId = new Map(questions.map(q => [q.id, q])), changed = [];
  for (const s of sessions) {
    let hit = false;
    for (const it of s.items || []) {
      const q = byId.get(it.qid); if (!q || !it.choice || !scorable(q)) continue;
      const ok = it.choice === q.answer; if (it.correct !== ok) { it.correct = ok; hit = true; }
    }
    if (hit) changed.push(s);
  }
  return changed;
}

// Link two questions into one family (user-confirmed). Returns changed questions.
export function linkFamily(questions, aId, bId) {
  const a = questions.find(q => q.id === aId), b = questions.find(q => q.id === bId);
  if (!a || !b) return [];
  const target = a.familyId, from = b.familyId;
  const out = [];
  for (const q of questions) if (q.familyId === from) { q.familyId = target; out.push(q); }
  return out;
}
export function unlinkFamily(q) { q.familyId = q.id; return q; }

// ---------------------------------------------------------------------------
// Attempts, evidence and stats
// ---------------------------------------------------------------------------

// Sessions hold items: {qid, familyId, choice, correct, confidence, ms, at, retry}. retry marks a second try at a missed
// question later in the same set, minutes after seeing the answer. It is practice, not evidence, so evidence() leaves it out.
// Questions left empty on a handed-in test aren't answers, so only those who ask for blanks get them, marked blank. They are worked
// out from the test and never saved in items: a device on an older version would drop them there and save the test forever.
const blanksOf = s => { if (!s.blanks || !s.marks || !s.endedAt) return []; const had = new Set((s.items || []).filter(i => i.choice).map(i => i.qid)); return (s.queue || []).filter(id => !had.has(id)).map(qid => ({ qid, choice: '', correct: false, blank: true, confidence: null, ms: 0, at: s.endedAt })); };
export function allAttempts(sessions, blanks = false) {
  const out = [];
  for (const s of sessions) for (const it of blanks ? [...s.items || [], ...blanksOf(s)] : s.items || []) if (it.choice || it.blank) out.push({ ...it, sessionId: s.id, mode: s.mode });
  out.sort((a, b) => a.at - b.at);
  return out;
}

export const evidence = sessions => allAttempts(sessions).filter(a => !a.retry);
// evidence() plus blanks, annotated. The results page shows the answer to a blank, so it uses up the first try: the question is
// no longer new, and it comes back as missed. Scores, skill and daily counts must skip blanks, since nothing was answered.
// A blank on something tried before is left out, so running out of time doesn't undo what was learned.
export const history = (sessions, byId) => annotateAttempts(allAttempts(sessions, true).filter(a => !a.retry), byId).filter(a => !a.blank || a.firstForFamily);
// The same, only for questions that are still here.
export const historyHere = (sessions, byId) => history(sessions.map(s => ({ ...s, items: (s.items || []).filter(i => byId.has(i.qid)), queue: (s.queue || []).filter(id => byId.has(id)) })), byId);

// First exposure to a FAMILY is the only attempt that counts as unfamiliar-question
// (transfer-like) evidence. Later attempts on the same family or the same question
// are recognition/retention evidence, never transfer.
export function annotateAttempts(attempts, questionsById) {
  const famSeen = new Set(), qSeen = new Set();
  return attempts.map(a => {
    const q = questionsById.get(a.qid);
    const fam = (q && q.familyId) || a.familyId || a.qid; // the question's own family first, so linking two later still counts
    const r = { ...a, familyId: fam, firstForFamily: !famSeen.has(fam), firstForQuestion: !qSeen.has(a.qid), ia: q ? q.ia : null };
    famSeen.add(fam); qSeen.add(a.qid);
    return r;
  });
}

export function iaStats(questions, sessions, level = 'Association', blueprintId = ACTIVE_BLUEPRINT) {
  questions = questions.filter(q => countsIn(q));
  const bp = BLUEPRINTS[blueprintId].levels[level];
  const byId = new Map(questions.map(q => [q.id, q]));
  const att = historyHere(sessions, byId).filter(a => !a.blank); // answers to questions that are gone don't count
  const rows = new Map(IAS.map(a => [a.name, {
    ia: a.name, items: bp[a.name] || 0, bankScorable: 0, bankFamilies: new Set(),
    attempted: 0, correct: 0, firstN: 0, firstK: 0, familiesSeen: new Set(), familiesCorrectFirst: new Set(), unseenFamilies: 0,
    confN: 0, confSureWrong: 0,
  }]));
  const unclassified = { bankScorable: 0, attempted: 0 };
  for (const q of questions) {
    if (!scorable(q)) continue;
    const r = q.ia && rows.get(q.ia);
    if (r) { r.bankScorable++; r.bankFamilies.add(q.familyId); } else unclassified.bankScorable++;
  }
  for (const a of att) {
    const r = a.ia && rows.get(a.ia);
    if (!r) { unclassified.attempted++; continue; }
    r.attempted++; if (a.correct) r.correct++;
    r.familiesSeen.add(a.familyId);
    if (a.firstForFamily) { r.firstN++; if (a.correct) { r.firstK++; r.familiesCorrectFirst.add(a.familyId); } }
    if (a.confidence === 'sure') { r.confN++; if (!a.correct) r.confSureWrong++; }
  }
  const list = [...rows.values()].map(r => {
    const unseen = [...r.bankFamilies].filter(f => !r.familiesSeen.has(f)).length;
    return {
      ia: r.ia, items: r.items, bankScorable: r.bankScorable, bankFamilies: r.bankFamilies.size, unseenFamilies: unseen,
      attempted: r.attempted, correct: r.correct, firstN: r.firstN, firstK: r.firstK,
      sureWrong: r.confSureWrong, sureN: r.confN,
      evidence: evidenceLabel(r.firstN),
    };
  });
  return { rows: list, unclassified, attempts: att };
}

export function evidenceLabel(n) {
  if (n === 0) return 'No evidence';
  if (n < 5) return 'Too little evidence';
  if (n < 15) return 'Some evidence';
  return 'Solid evidence';
}

// Laplace-smoothed estimate of first-try accuracy; with no data it is 0.5,
// which keeps untested areas in the queue rather than hiding them.
export function estAccuracy(k, n) { return (k + 1) / (n + 2); }

// ---------------------------------------------------------------------------
// Study recommendation (transparent priority)
//   priority = blueprint weight × estimated error rate × evidence boost
//   evidence boost = 1.3 while fewer than 5 first-try answers (we need data),
//   areas with no practisable questions are listed separately, not ranked.
// ---------------------------------------------------------------------------
export function recommend(stats) {
  const ranked = [], blocked = [];
  for (const r of stats.rows) {
    if (!r.items) continue;
    if (!r.bankScorable) { blocked.push(r); continue; }
    const p = estAccuracy(r.firstK, r.firstN);
    const boost = r.firstN < 5 ? 1.3 : 1;
    const priority = (r.items / 100) * (1 - p) * boost;
    ranked.push({ ...r, p, priority });
  }
  ranked.sort((a, b) => b.priority - a.priority || b.items - a.items);
  blocked.sort((a, b) => b.items - a.items);
  return { ranked, blocked };
}

// Why a Smart pick holds what it does, in one line: how much of it is review, and what the new topic in it most is worth.
export function pickReason(questions, sessions, ids, level, name) {
  const byId = new Map(questions.map(q => [q.id, q])), plan = reviewPlan(questions, sessions), qs = ids.map(id => byId.get(id)).filter(Boolean);
  const fresh = qs.filter(q => !plan.has(q.familyId)), back = qs.length - fresh.length, by = new Map();
  for (const q of fresh) if (q.ia) by.set(q.ia, (by.get(q.ia) || 0) + 1);
  const rows = new Map(recommend(iaStats(questions, sessions, level)).ranked.map(r => [r.ia, r]));
  const top = [...by].filter(([ia]) => rows.has(ia)).sort((a, b) => b[1] - a[1] || rows.get(b[0]).priority - rows.get(a[0]).priority)[0], r = top && rows.get(top[0]);
  const mix = [back && `${back} to review`, fresh.length && `${fresh.length} new`].filter(Boolean).join(', ');
  if (!r) return mix;
  return `${mix}. Most new ones are ${r.ia}: ${r.items} of 100 ${name} questions, ${r.firstN >= 5 ? `${Math.round(r.firstK / r.firstN * 100)}% right so far` : r.firstN ? 'few tried so far' : 'none tried yet'}.`;
}

// ---------------------------------------------------------------------------
// Spaced review: when each question family should come back (rules in scheduler.js, numbers in study-config.js)
// Worked out from saved answers each time, so there is nothing extra to store.
// ---------------------------------------------------------------------------
const examDay = () => { const [y, m, d] = COMPETITION.startDate.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export function reviewPlan(questions, sessions) {
  const byId = new Map(questions.map(q => [q.id, q])), plan = new Map(), exam = examDay();
  for (const a of historyHere(sessions, byId)) {
    const q = byId.get(a.qid);
    plan.set(q.familyId, { familyId: q.familyId, ...next(plan.get(q.familyId) || null, a, exam) });
  }
  return plan;
}
// Skill per topic and difficulty per question, Elo style, worked out from saved answers. Only the first try at a question
// moves skill: getting a repeat right shows memory, not that a new question on the topic would go well. A question's own
// difficulty moves on its first answer each day. ratings are the easy, medium or hard estimates it starts from.
export function levels(questions, sessions, ratings = null) {
  const byId = new Map(questions.map(q => [q.id, q])), skills = new Map(), hard = new Map(), lastDay = new Map();
  const skillOf = ia => skills.get(ia || null) || { v: 0, n: 0 }, hardOf = q => hard.get(q.id) || { v: STUDY.start[difficulty(q, ratings)] || 0, n: 0 };
  const odds = q => chance(skillOf(q.ia).v, hardOf(q).v, Math.max(2, q.choices.length));
  for (const a of historyHere(sessions, byId)) {
    if (a.blank) continue;
    const q = byId.get(a.qid), day = dayStart(a.at); if (unsureKey(q)) continue; if (lastDay.get(q.id) === day) continue; lastDay.set(q.id, day);
    const off = (a.correct ? 1 : 0) - odds(q), s = skillOf(q.ia), h = hardOf(q);
    if (a.firstForFamily) skills.set(q.ia || null, { v: s.v + stepSize(s.n) * off, n: s.n + 1 });
    hard.set(q.id, { v: h.v - stepSize(h.n) * off, n: h.n + 1 });
  }
  return { skill: ia => skillOf(ia).v, chance: odds, weakness: ia => 1 / (1 + Math.exp(skillOf(ia).v)) };
}
// How much good reviewing each question would do right now, from 0 to 1.
function worth(questions, sessions, { ratings = null, level = 'Association', now = Date.now(), plan = reviewPlan(questions, sessions) } = {}) {
  const bp = BLUEPRINTS[ACTIVE_BLUEPRINT].levels[level] || BLUEPRINTS[ACTIVE_BLUEPRINT].levels.Association, most = Math.max(...Object.values(bp)), lv = levels(questions, sessions, ratings);
  const of = q => { const r = plan.get(q.familyId); return priority({ risk: 1 - recall(r, now), weakness: lv.weakness(q.ia), weight: (bp[q.ia] || 0) / most, confidentError: r.check ? 1 : 0 }); };
  return of;
}
// How the last two tries leave a question. Learned means solid (mastered ones are solid too), everywhere on the site.
const standAfter = (last, before) => !last ? 'new' : !last.correct ? 'missed' : ['guess', 'unsure'].includes(last.confidence) || before && !before.correct ? 'shaky' : 'solid';
// Where each question stands for this person, from every try at it or a linked copy: new (not tried), missed (wrong last
// time), shaky (right last time, but guessed or missed the time before), solid, or mastered (see scheduler.js). tries is right or wrong, oldest first.
export function standings(questions, sessions) {
  const byId = new Map(questions.map(q => [q.id, q])), fam = new Map(), out = new Map(), plan = reviewPlan(questions, sessions);
  for (const a of historyHere(sessions, byId)) { if (!fam.has(a.familyId)) fam.set(a.familyId, []); fam.get(a.familyId).push(a); }
  for (const q of questions) {
    const t = fam.get(q.familyId) || [], s = standAfter(t[t.length - 1], t[t.length - 2]);
    out.set(q.id, { s: s === 'solid' && plan.get(q.familyId)?.mastered ? 'mastered' : s, tries: t.map(a => !!a.correct) });
  }
  return out;
}
// The performance indicators someone misses most, worst first: { pi, name, right, n, ids }. Each question counts once, by its latest
// answer, so what has been fixed since drops out. Two wrong are needed before one is named, since one can be bad luck.
export function weakSkills(questions, sessions, most = 6) {
  const byId = new Map(questions.map(q => [q.id, q])), last = new Map(), by = new Map();
  for (const a of historyHere(sessions, byId)) if (!a.blank) last.set(a.familyId, a);
  for (const q of questions) {
    if (!q.pi || !scorable(q)) continue;
    if (!by.has(q.pi)) by.set(q.pi, { pi: q.pi, ia: q.ia, texts: new Map(), right: 0, n: 0, ids: [] });
    const p = by.get(q.pi), t = String(q.piText || '').replace(/\s*\([A-Z]{2}(, ?[A-Z]{2})*\).*$/, '').replace(/[.\s]+$/, '').trim(); p.ids.push(q.id); if (t) p.texts.set(t, (p.texts.get(t) || 0) + 1);
  }
  for (const a of last.values()) { const p = by.get(byId.get(a.qid).pi); if (p) { p.n++; if (a.correct) p.right++; } }
  return [...by.values()].filter(p => p.n - p.right >= 2).sort((a, b) => estAccuracy(a.right, a.n) - estAccuracy(b.right, b.n) || b.n - a.n).slice(0, most)
    .map(({ texts, ...p }) => ({ ...p, name: [...texts].sort((a, b) => b[1] - a[1])[0]?.[0] || `${p.ia || 'Other'} (${p.pi})` }));
}
export function reviewCounts(questions, sessions, now = Date.now()) {
  const fams = new Set(questions.filter(scorable).map(q => q.familyId));
  const open = [...reviewPlan(questions, sessions).values()].filter(r => fams.has(r.familyId));
  const t = dayStart(now, 1);
  return { due: open.filter(r => r.due <= now).length, tomorrow: open.filter(r => r.due === t).length, scheduled: open.length };
}

// ---------------------------------------------------------------------------
// Home page: the filling logo and its graphs
//   A question counts as learned while it is solid or mastered in standings(), so a lucky guess never counts and a miss takes it off.
//   Linked copies of a question count once, as they do in reviews.
// ---------------------------------------------------------------------------
export function homeStats(questions, sessions, now = Date.now()) {
  questions = questions.filter(q => countsIn(q));
  const byId = new Map(questions.map(q => [q.id, q]));
  const live = new Set(questions.filter(scorable).map(q => q.familyId));
  const att = annotateAttempts(allAttempts(sessions, true).filter(a => byId.has(a.qid)), byId).filter(a => !a.blank || a.firstForFamily).filter(a => live.has(a.familyId)).map(a => a.at > now ? { ...a, at: now } : a); // a device with a fast clock
  const monday = t => { const d = new Date(t); return dayStart(t, -((d.getDay() + 6) % 7)); };
  const right = new Set(), before = new Map(), days = [], weeks = new Map(), topics = new Map(), last = new Map(), again = new Set();
  for (const a of att) {
    if (a.retry) { const d = days[days.length - 1]; if (d && d.day === dayStart(a.at)) d.answered++; continue; }
    if (standAfter(a, before.get(a.familyId)) === 'solid') right.add(a.familyId); else right.delete(a.familyId);
    before.set(a.familyId, a); if (a.blank) continue;
    const day = dayStart(a.at);
    if (!days.length || days[days.length - 1].day !== day) days.push({ day, learned: 0, answered: 0 });
    const d = days[days.length - 1]; d.learned = right.size; d.answered++;
    last.set(a.familyId, a.correct);
    if (!a.firstForFamily) { again.add(a.familyId); continue; }
    const w = weeks.get(monday(a.at)) || { week: monday(a.at), k: 0, n: 0 };
    w.n++; if (a.correct) w.k++; weeks.set(w.week, w);
    if (!a.ia) continue;
    const t = topics.get(a.ia) || { ia: a.ia, n: 0, first: 0, fams: [] };
    t.n++; if (a.correct) t.first++; t.fams.push(a.familyId); topics.set(a.ia, t);
  }
  // Pace: questions gained per day over the last three weeks, or since the start if that is sooner.
  const today = dayStart(now), total = live.size, learned = right.size;
  const daysLeft = daysBetween(localISO(new Date(now)), COMPETITION.startDate);
  let pace = null, projected = null;
  if (days.length) {
    const from = Math.max(days[0].day, dayStart(now, -20));
    const span = daysBetween(localISO(new Date(from)), localISO(new Date(today))) + 1;
    const prior = days.filter(d => d.day < from).pop();
    if (span >= 3) { pace = (learned - (prior ? prior.learned : 0)) / span; projected = Math.max(0, Math.min(total, Math.round(learned + pace * Math.max(0, daysLeft)))); }
  }
  return {
    total, learned, daysLeft, pace, projected, days, today, answeredToday: days.length && days[days.length - 1].day === today ? days[days.length - 1].answered : 0, repeats: again.size,
    // Under five new questions, a week's percentage is mostly luck.
    weeks: [...weeks.values()].filter(w => w.n >= 5).slice(-8),
    topics: [...topics.values()].filter(t => t.n >= 3).map(t => ({ ia: t.ia, n: t.n, first: t.first, latest: t.fams.filter(f => last.get(f)).length, again: t.fams.filter(f => again.has(f)).length }))
      .sort((a, b) => a.first / a.n - b.first / b.n || b.n - a.n).slice(0, 5),
  };
}

// ---------------------------------------------------------------------------
// Question selection for practice modes
// ---------------------------------------------------------------------------

export function rng(seed = Date.now()) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export function shuffle(arr, rand = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Keeps the order as far as it can while changing topic every question, and never gives more than maxRun
// in a row from one topic unless there is nothing else left to put between them.
export function spread(qs) {
  const left = new Map(), out = [], topic = q => q.ia || '?'; let run = 0, was = null;
  for (const q of qs) { if (!left.has(topic(q))) left.set(topic(q), []); left.get(topic(q)).push(q); }
  const place = new Map(qs.map((q, i) => [q, i]));
  while (out.length < qs.length) {
    const open = [...left].filter(([, l]) => l.length).sort((a, b) => place.get(a[1][0]) - place.get(b[1][0]));
    const big = open.reduce((a, b) => b[1].length > a[1].length ? b : a), rest = qs.length - out.length - big[1].length;
    const tight = big[1].length > rest; // the biggest topic has to be used now, or it bunches up at the end
    const allowed = open.filter(([t]) => t !== was || run < STUDY.maxRun), pick = (tight && allowed.includes(big) ? big : null) || open.find(([t]) => t !== was) || open[0];
    run = pick[0] === was ? run + 1 : 1; was = pick[0]; out.push(pick[1].shift());
  }
  return out;
}

// modes:
//  new      – only families you have never attempted (measures unfamiliar performance)
//  missed   – questions whose most recent attempt was wrong (corrective)
//  unsure   – questions last answered with "guess"/"unsure" confidence
//  flagged  – questions you flagged to come back to
//  due      – families whose spaced review day has come: sure but wrong first, then by worth()
//  adaptive – due reviews by worth(), and new questions from the topics that matter most at about the target chance
//  mixed    – everything scorable, least-recently-seen first, topics spread out
// The questions a choice allows, in the order they would be served (due and mixed) or as found (the rest).
// Linked questions count once in every mode but missed, unsure and flagged, which are about one exact question.
// except: ids already in the set. only: ids to stay within, for practicing a filtered list.
export function poolFor(questions, sessions, { mode = 'adaptive', ia = null, diff = null, exam = null, ratings = null, except = null, only = null, level = 'Association', now = Date.now() } = {}, rand = null) {
  const byId = new Map(questions.map(q => [q.id, q])), lastByQ = new Map(), famSeen = new Set();
  for (const a of history(sessions, byId)) { lastByQ.set(a.qid, a); famSeen.add(a.familyId); }
  const used = new Set([...except || []].map(id => byId.get(id)?.familyId));
  const repeats = repeated(questions);
  let list = questions.filter(q => scorable(q) && fits(q, { ia, diff, exam }, ratings, repeats) && (!only || only.has(q.id)) && !used.has(q.familyId));
  if (rand) list = shuffle(list, rand);
  const lastAt = q => lastByQ.get(q.id)?.at || 0, last = q => lastByQ.get(q.id);
  const onePerFamily = l => { const seen = new Set(); return l.filter(q => !seen.has(q.familyId) && seen.add(q.familyId)); };
  if (mode === 'missed') return list.filter(q => last(q) && !last(q).correct);
  if (mode === 'flagged') return list.filter(q => q.flagged);
  if (mode === 'unsure') return list.filter(q => ['guess', 'unsure'].includes(last(q)?.confidence));
  const place = examOrder(questions);
  if (mode === 'new') return onePerFamily(list.filter(q => !famSeen.has(q.familyId)).sort((a, b) => place(a) - place(b)));
  // Of linked questions, the one seen least recently.
  list = onePerFamily(list.sort((a, b) => lastAt(a) - lastAt(b) || place(a) - place(b)));
  if (mode !== 'due') return list;
  const plan = reviewPlan(questions, sessions);
  const w = worth(questions, sessions, { ratings, level, now, plan });
  return list.map(q => ({ q, r: plan.get(q.familyId) })).filter(x => x.r && x.r.due <= now).map(x => ({ ...x, w: w(x.q) }))
    .sort((a, b) => !!b.r.check - !!a.r.check || b.w - a.w).map(x => x.q);
}

// fresh: exactly how many new ones to include (the study plan's share); the rest are reviews. perDay: the most new ones in a
// day while reviews wait, when the study plan asks for more than usual.
// Which exams come first, as Jaiden asked: State, then questions seen on more than one exam, then ICDC, then District, then
// the rest. Only for questions not tried yet; reviews keep their own order. Linked copies share the best place of any of them.
export function examOrder(questions) {
  const fam = new Map(), repeats = repeated(questions);
  for (const q of questions) { const l = fam.get(q.familyId) || new Set(); for (const o of q.occurrences || []) l.add(o.level); fam.set(q.familyId, l); }
  const place = new Map([...fam].map(([id, levels]) => [id, levels.has('State') || levels.has('Association') ? 0 : repeats.has(id) ? 1 : levels.has('ICDC') ? 2 : levels.has('District') ? 3 : 4]));
  return q => place.get(q.familyId) ?? 4;
}
export function pickQuestions(questions, sessions, { mode = 'adaptive', n = 20, seed, level = 'Association', fresh = null, perDay = STUDY.newPerDay, ...choice } = {}) {
  const rand = rng(seed ?? Date.now()), now = choice.now ?? Date.now();
  const from = m => poolFor(questions, sessions, { ...choice, level, now, mode: m }, rand);
  if (mode !== 'adaptive') return spread(from(mode).slice(0, n));
  // Reviews get at least their share of the set. Once they are done, new questions fill the rest without a limit.
  const due = from('due'), unseen = from('new');
  const byId = new Map(questions.map(q => [q.id, q])), today = dayStart(now);
  const newToday = history(sessions, byId).filter(a => !a.blank && a.firstForFamily && a.at >= today).length;
  const room = Math.min(fresh ?? Math.min(Math.ceil(n * STUDY.newShare), Math.max(0, perDay - newToday)), unseen.length);
  const out = due.slice(0, n - room);
  // New ones, from the earliest exams in examOrder() first: draw a topic by how much it matters (exam weight times how often you miss it), then take the question in it
  // nearest the target chance.
  const pr = new Map(recommend(iaStats(questions, sessions, level)).ranked.map(r => [r.ia, r.priority]));
  const lv = levels(questions, sessions, choice.ratings), off = q => Math.abs(lv.chance(q) - STUDY.target), topics = new Map();
  const place = examOrder(questions);
  for (const q of unseen) { const k = q.ia || null; if (!topics.has(k)) topics.set(k, { w: pr.get(k) || 0.002, list: [] }); topics.get(k).list.push(q); }
  while (out.length < n) {
    const left = [...topics.values()].filter(t => t.list.length); if (!left.length) break;
    // Lists are in exam order, so the topics whose next question is from the earliest exams are the ones to draw from.
    const at0 = Math.min(...left.map(t => place(t.list[0]))), open = left.filter(t => place(t.list[0]) === at0);
    let x = rand() * open.reduce((s, t) => s + t.w, 0); const t = open.find(t => (x -= t.w) <= 0) || open[open.length - 1];
    const best = t.list.slice(0, STUDY.window).filter(q => place(q) === at0).reduce((a, b) => off(b) < off(a) ? b : a);
    t.list.splice(t.list.indexOf(best), 1); out.push(best);
  }
  if (out.length < n) { const fam = new Set(out.map(q => q.familyId)); out.push(...from('mixed').filter(q => !fam.has(q.familyId)).slice(0, n - out.length)); }
  return spread(out);
}

// A saved set from a damaged backup must not stop the rest of the site from opening.
export const soundSession = s => !!s && Array.isArray(s.queue) && (s.items === undefined || Array.isArray(s.items) && s.items.every(i => i && typeof i.qid === 'string'));

// The answer given at each place in a set, or null. A missed question can be in the queue again later, so its
// first answer belongs to its first place, the second answer to the second, and so on.
export function slots(s) {
  const given = new Map(); for (const i of s.items || []) { if (!given.has(i.qid)) given.set(i.qid, []); given.get(i.qid).push(i); }
  return s.queue.map(id => given.get(id)?.shift() || null);
}
// Where to carry on in an unfinished set: past any question already answered in it.
export function resumeAt(s) {
  const at = slots(s); let i = s.idx || 0;
  while (i < s.queue.length && at[i]) i++;
  return i;
}
// The order to show a question's choices in, mixed so that the right one can't be learned by its place. It is worked out from the
// set, the question and how many times it came up in the set, so a reload, another device or a look back shows the same order.
// Answers are always saved by the choice's own key, never by its place. The order stays as written when the choices or the
// explanation point at each other ("all of the above", "both A and B", "choice C is"), and for true or false.
const POINTS = /\b(all|none|both|neither|either|any|some|two|each|one) of (the|these|those)( (above|below|other|preceding|previous|answers?|choices|options|responses))?\s*[.!]?$|\b(above|below|preceding) (answers?|choices?|options?)\b|\b(answers?|choices?|options?)( are)? (above|below)\b|^(all|none|both|neither)[.!]?$|\b[A-E],? (and|or|nor|&) [A-E]\b|\b(both|neither|only|either) \(?[A-E]\b/i;
const LETTERS = /\b([Cc]hoices?|[Oo]ptions?|[Aa]nswers?|[Aa]lternatives?|[Dd]istractors?|[Ll]etters?) (is |are )?\(?[A-E]\b(?!')|(^|[.;:]\s+)\(?[A-E](\)|\.| is| are)\s|\b[A-E],? (and|or) [A-E]\b/;
export function shownChoices(q, setId, nth = 0) {
  const list = q.choices || [], texts = list.map(c => String(c.text || '').trim());
  if (list.length < 3 || texts.some(t => POINTS.test(t)) || [q.explanation, q.stem, ...Object.values(q.distractors || {})].some(t => t && LETTERS.test(t))) return list;
  return shuffle(list, rng(parseInt(hash(`${setId}|${q.id}|${nth}`).slice(-6), 36)));
}
// Which showing of its question a place in the queue is: 0 the first time, 1 when it comes back.
export const showing = (queue, i) => queue.slice(0, i).filter(id => id === queue[i]).length;

// Puts the question just missed back in the set, after at least retryAfter others. False if too few are left:
// straight away it would only test the last few seconds, and it is due tomorrow anyway.
export function placeRetry(s) {
  const to = s.idx + 1 + STUDY.retryAfter; if (s.queue.length < to) return false;
  s.queue.splice(to, 0, s.queue[s.idx]); return true;
}

// First tries only. A question that came back in the same set counts once.
// counts: whether a question id counts, so ones without a sure answer can be left out. out is how many answers that leaves out.
export function scoreSession(session, counts = () => true) {
  const all = (session.items || []).filter(i => i.choice && !i.retry), items = all.filter(i => counts(i.qid));
  const k = items.filter(i => i.correct).length;
  return { answered: items.length, correct: k, out: all.length - items.length, total: new Set((session.queue || []).filter(counts)).size, pct: items.length ? Math.round(k / items.length * 100) : null };
}

// ---------------------------------------------------------------------------
// Dates (local, never toISOString)
// ---------------------------------------------------------------------------
export function localISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function daysBetween(fromISO, toISO) {
  const [a, b] = [fromISO, toISO].map(s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); });
  return Math.round((b - a) / 86400000);
}

// Broad preparation phases (spec §18), placed by share of the remaining time.
export function phases(todayISO, startISO = COMPETITION.startDate) {
  const total = daysBetween(todayISO, startISO);
  const names = [
    ['Diagnose', 'Find weak areas, vocabulary gaps and finance gaps', 0.12],
    ['Build concepts', 'Strengthen core knowledge and daily recall', 0.28],
    ['Apply and transfer', 'Unfamiliar questions, PI synthesis, strategy', 0.28],
    ['Compete', 'Full exams, timed roleplays, judge questions', 0.22],
    ['Final review', 'Retention and last weak spots', 0.10],
  ];
  let acc = 0;
  return names.map(([name, what, share]) => {
    const startDay = Math.round(acc * total); acc += share;
    return { name, what, startDay, endDay: Math.round(acc * total) };
  });
}
