// Custom tests: the study logic behind the test maker. Pure, like model.js, so it can be unit-tested.
//
// A recipe is what someone asked for:
//   n         how many questions
//   mix       where the topic split comes from: a blueprint level, 'weak', 'even', 'any' or 'custom'
//   topics    { topic: how many }, used when mix is 'custom'
//   split     { easy, medium, hard } counts, or null for any difficulty
//   mode, exam, source   which questions may be used (see MODES in app.js, exam levels, one imported exam)
//   picked    question ids that must be in the test; without: ids that must not
//   minutes   time limit, 0 for none; each: true shows the answer after every question
import { ACTIVE_BLUEPRINT, BLUEPRINTS, COMPETITION, DIFFICULTIES, NO_TOPIC, difficulty, iaStats, poolFor, recommend, rng, scorable, shuffle, unsureKey } from './model.js';

// Shares n out by weight in whole questions that add up to exactly n.
export function shareOut(weights, n) {
  const rows = Object.entries(weights).filter(([, w]) => w > 0), sum = rows.reduce((s, [, w]) => s + w, 0);
  if (!sum) return {};
  const parts = rows.map(([k, w]) => ({ k, w, c: Math.floor(w * n / sum), rest: w * n / sum % 1 }));
  let left = n - parts.reduce((s, p) => s + p.c, 0);
  for (const p of [...parts].sort((a, b) => b.rest - a.rest || b.w - a.w)) if (left-- > 0) p.c++;
  return Object.fromEntries(parts.filter(p => p.c).map(p => [p.k, p.c]));
}
// Sets one difficulty to v and shares the rest of n between the others, keeping their proportions.
export function resplit(split, key, v, n) {
  const at = Math.max(0, Math.min(n, v)), others = DIFFICULTIES.filter(d => d !== key);
  const w = Object.fromEntries(others.map(d => [d, split[d] || 0]));
  const rest = shareOut(others.some(d => w[d]) ? w : Object.fromEntries(others.map(d => [d, 1])), n - at);
  return Object.fromEntries(DIFFICULTIES.map(d => [d, d === key ? at : rest[d] || 0]));
}
// Minutes for n questions at the real exam's pace.
export const paceFor = n => Math.max(1, Math.round(n * COMPETITION.examMinutes / COMPETITION.examItems));
// How many questions each topic gets, or null when the topic doesn't matter.
export function topicPlan(questions, sessions, r) {
  if (r.mix === 'custom') return r.topics || {};
  if (r.mix === 'any') return null;
  const level = BLUEPRINTS[ACTIVE_BLUEPRINT].levels[r.mix];
  if (level) return shareOut(level, r.n);
  const ranked = recommend(iaStats(questions, sessions)).ranked;
  return shareOut(Object.fromEntries(r.mix === 'weak' ? ranked.slice(0, 6).map(x => [x.ia, x.priority]) : ranked.map(x => [x.ia, 1])), r.n);
}

export const poolOf = (questions, sessions, r, ratings, rand = null) => {
  const out = new Set(r.without || []);
  return poolFor(questions, sessions, { mode: r.mode || 'mixed', exam: r.exam, ratings }, rand)
    .filter(q => !out.has(q.id) && !unsureKey(q) && // a question whose answer nobody is sure of can't be marked fairly
       (!r.source || (q.occurrences || []).some(o => o.sourceId === r.source)));
};

// Draws the test. Topic and difficulty counts are both met whenever the questions allow it: when a topic's only
// hard questions are wanted elsewhere, earlier picks move over to make room. Nothing is swapped in from outside
// the choices, so a recipe that asks for too much comes back shorter. short lists the topics that fell short.
export function buildTest(questions, sessions, r, { ratings = null, seed = Date.now() } = {}) {
  const rand = rng(seed), byId = new Map(questions.map(q => [q.id, q]));
  const picked = [...new Set(r.picked || [])].map(id => byId.get(id)).filter(Boolean).slice(0, r.n);
  const taken = new Set(picked.map(q => q.familyId));
  const plan = topicPlan(questions, sessions, r), ANY = '*';
  const topicOf = q => plan ? q.ia || NO_TOPIC : ANY, diffOf = q => r.split ? difficulty(q, ratings) || 'none' : ANY;
  const need = new Map(plan ? Object.entries(plan) : [[ANY, r.n]]), room = new Map(r.split ? Object.entries(r.split) : [[ANY, Infinity]]);
  // Hand-picked questions come first and use up their topic's and difficulty's places.
  for (const q of picked) {
    if (need.get(topicOf(q))) need.set(topicOf(q), need.get(topicOf(q)) - 1);
    if (room.get(diffOf(q))) room.set(diffOf(q), room.get(diffOf(q)) - 1);
  }
  const cells = new Map(), cell = (t, d) => cells.get(t + '|' + d) || [];
  const seen = new Set(taken); // one of each linked group, whatever the mode
  for (const q of poolOf(questions, sessions, r, ratings, rand)) {
    if (seen.has(q.familyId)) continue; seen.add(q.familyId);
    const k = topicOf(q) + '|' + diffOf(q); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q);
  }
  const use = new Map(), used = (t, d) => use.get(t + '|' + d) || 0, add = (t, d, by) => use.set(t + '|' + d, used(t, d) + by);
  const full = new Map([...room.keys()].map(d => [d, 0]));
  const place = topic => {
    // Shortest chain of moves that frees a place, looking first at the difficulty with most room left.
    const from = new Map(), queue = [[topic, null]], tried = new Set([topic]);
    const order = () => [...room.keys()].sort((a, b) => (room.get(b) - full.get(b)) / (room.get(b) || 1) - (room.get(a) - full.get(a)) / (room.get(a) || 1) || 0);
    while (queue.length) {
      const [t] = queue.shift();
      for (const d of order()) {
        if (from.has(d) || used(t, d) >= cell(t, d).length) continue;
        from.set(d, t);
        if (full.get(d) < room.get(d)) {
          full.set(d, full.get(d) + 1);
          for (let at = d; ;) { const who = from.get(at); add(who, at, 1); if (who === topic) return true; at = back.get(who); add(who, at, -1); }
        }
        for (const [k, v] of use) { const i = k.lastIndexOf('|'), o = k.slice(0, i); if (v && k.slice(i + 1) === d && !tried.has(o)) { tried.add(o); back.set(o, d); queue.push([o]); } }
      }
    }
    return false;
  };
  const back = new Map();
  const limit = r.n - picked.length; let total = 0;
  const wants = shuffle([...need].flatMap(([t, c]) => Array(Math.max(0, c)).fill(t)), rand), missing = new Map();
  for (const t of wants) {
    if (total >= limit) break;
    back.clear();
    if (missing.has(t) || !place(t)) missing.set(t, (missing.get(t) || 0) + 1); else total++;
  }
  const chosen = [...picked];
  for (const [k, c] of use) chosen.push(...(cells.get(k) || []).slice(0, c));
  return { queue: shuffle(chosen, rand).map(q => q.id), short: [...missing].map(([ia, by]) => ({ ia: ia === ANY ? null : ia, by })) };
}

// Another question to take the place of one: same topic and difficulty if there is one, then same topic, then any.
export function swapFor(questions, sessions, r, queue, id, { ratings = null, seed = Date.now(), not = [] } = {}) {
  const old = questions.find(q => q.id === id), inTest = new Set(questions.filter(q => queue.includes(q.id)).map(q => q.familyId)), no = new Set(not);
  const list = poolOf(questions, sessions, r, ratings, rng(seed)).filter(q => !inTest.has(q.familyId) && !no.has(q.id));
  const d = q => difficulty(q, ratings);
  return list.find(q => q.ia === old.ia && d(q) === d(old)) || list.find(q => q.ia === old.ia) || list[0] || null;
}

// ---------------------------------------------------------------------------
// A test being taken: a session whose answers wait in marks { question id: { choice, at, ms } } until it is
// handed in. Until then items is empty, so a half-done test never shows up in scores, reviews or progress.
// ---------------------------------------------------------------------------
export const isTest = s => !!s && !!s.marks && !s.endedAt;
export function gradeTest(s, questions, now = Date.now()) {
  const byId = new Map(questions.map(q => [q.id, q])), had = new Map((s.items || []).map(i => [i.qid, i]));
  // The results page shows the answers to blanks too, so they can't count as new again: blanks says to work them out (see
  // allAttempts() in model.js). Tests handed in before this rule don't have it and stay as they were.
  if (!s.endedAt) s.blanks = true;
  s.items = s.queue.map(id => {
    const q = byId.get(id), m = s.marks[id];
    return !q || !m?.choice ? had.get(id) : { qid: id, familyId: q.familyId, choice: m.choice, correct: m.choice === q.answer, confidence: null, ms: m.ms || 0, at: m.at };
  }).filter(Boolean);
  s.endedAt = now; s.idx = s.queue.length;
  return s;
}
// Changes an answer in a test, and remembers the first one picked in case it helped or hurt to switch. One put right within two
// seconds was a slip of the finger. '' takes the answer back.
export function markAnswer(m = {}, choice, now = Date.now()) {
  const first = m.first ?? (m.choice && now - (m.at || 0) > 2000 ? m.choice : undefined);
  return { ...m, choice, at: now, ...(first && { first }) };
}
// Answers that were changed: helped (wrong to right), hurt (right to wrong) and same (wrong either way).
export function switches(s, byId) {
  const r = { helped: 0, hurt: 0, same: 0 };
  for (const [id, m] of Object.entries(s.marks || {})) {
    const q = byId.get(id); if (!q || !m.first || !m.choice || m.first === m.choice) continue;
    r[m.choice === q.answer ? 'helped' : m.first === q.answer ? 'hurt' : 'same']++;
  }
  return r;
}
// Time per question, in ms: what is usual, the slow ones (over twice that and over 45 seconds, slowest first), and the last quarter
// answered if it went at under 60% of the usual speed before it. Null under ten answers with a time.
export function pacing(s) {
  const got = (s.items || []).filter(i => i.choice && i.ms > 0 && !i.retry).sort((a, b) => a.at - b.at); if (got.length < 10) return null;
  const mid = l => { const t = l.map(i => i.ms).sort((a, b) => a - b); return t[t.length >> 1]; };
  const cut = got.length - Math.max(4, Math.round(got.length / 4)), end = got.slice(cut), usual = mid(got);
  return {
    usual, slow: got.filter(i => i.ms > Math.max(45000, usual * 2)).sort((a, b) => b.ms - a.ms).slice(0, 5),
    rush: mid(end) < mid(got.slice(0, cut)) * .6 ? { ms: mid(end), n: end.length, right: end.filter(i => i.correct).length } : null,
  };
}
// How long a handed-in test was off the screen, when its clock stands still. Worked out from what is saved anyway.
export const timeAway = s => Math.max(0, (s.endedAt || 0) - s.startedAt - (s.used || 0));
// Two copies of one test, from two devices. Every answer is kept, the newest where both answered, and once either
// is handed in the test is handed in: one result, never two. news: mine had something theirs lacks, so save it.
export function mergeTests(mine, theirs) {
  const marks = { ...theirs.marks }; let news = false;
  for (const [id, m] of Object.entries(mine.marks)) { const t = marks[id]; if (!t || m.at > t.at || m.at === t.at && m.choice > t.choice) { marks[id] = m; news = true; } }
  const base = mine.endedAt && !theirs.endedAt ? mine : theirs, more = (mine.items || []).length > (theirs.items || []).length ? mine : theirs;
  if (base === mine) news = true;
  return { news, doc: { ...base, marks, items: more.items || [], used: Math.max(mine.used || 0, theirs.used || 0) } };
}
// Marks a handed-in test again if answers from another device joined it. True if it changed.
export function regrade(s, questions) {
  if (!s.marks || !s.endedAt) return false;
  const known = new Set(questions.map(q => q.id)), at = new Map((s.items || []).map(i => [i.qid, i.at]));
  if (!s.queue.some(id => s.marks[id]?.choice && known.has(id) && at.get(id) !== s.marks[id].at)) return false;
  gradeTest(s, questions, s.endedAt); return true;
}

// The real exams at a level, newest first: [{ id, name, year, n, fresh, best }]. n: questions that can be practiced. fresh: ones this person
// hasn't seen anywhere yet. best: their best score on the whole exam, or null. Only exams that say their level and use official answers.
export function examsAt(sources, questions, sessions, level) {
  const at = l => l === level || level === 'Association' && l === 'State', seen = new Set(), by = new Map(), fam = new Map(questions.map(q => [q.id, q.familyId]));
  for (const s of sessions) for (const i of s.items || []) if (i.choice && fam.has(i.qid)) seen.add(fam.get(i.qid));
  for (const q of questions) if (scorable(q)) for (const id of new Set((q.occurrences || []).map(o => o.sourceId))) { if (!by.has(id)) by.set(id, []); by.get(id).push(q); }
  return sources.filter(s => at(s.level) && (by.get(s.id) || []).length >= 50).map(s => {
    const qs = by.get(s.id), full = sessions.filter(x => x.endedAt && x.recipe?.source === s.id && x.queue.length >= qs.length * .9 && x.items?.length);
    return { id: s.id, name: s.name, year: +s.year || 0, n: qs.length, fresh: qs.filter(q => !seen.has(q.familyId)).length, best: full.length ? Math.max(...full.map(x => Math.round(x.items.filter(i => i.correct).length / x.queue.length * 100))) : null };
  }).sort((a, b) => b.year - a.year || b.fresh - a.fresh || a.name.localeCompare(b.name));
}
// Which ones to take next: the newest not taken yet that still have mostly new questions, then the newest left.
export const pickExams = (list, n = 3) => { const open = list.filter(e => e.best === null), good = open.filter(e => e.fresh >= e.n / 2); return [...good, ...open.filter(e => !good.includes(e)), ...list.filter(e => e.best !== null).sort((a, b) => a.best - b.best)].slice(0, n); };
