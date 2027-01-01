// What someone's own answers say: a predicted score, this week against last, a set that fits the time they have,
// and every performance indicator they have met. Pure, so it can be tested.
const WEEK = 7 * 864e5;

// rows: iaStats().rows. A guess at the score out of 100, weighted by how much of the exam each topic is. null until there is enough to go on.
export function predicted(rows, least = 30) {
  const on = rows.filter(r => r.items), total = on.reduce((n, r) => n + r.items, 0), tried = on.reduce((n, r) => n + r.firstN, 0);
  if (!total || tried < least) return null;
  let score = 0, spread = 0;
  for (const r of on) { const p = (r.firstK + 1) / (r.firstN + 2), w = r.items / total; score += w * p; spread += w * w * p * (1 - p) / (r.firstN + 2); }
  const by = 1.64 * Math.sqrt(spread) * 100, at = score * 100;
  return { score: Math.round(at), low: Math.max(0, Math.round(at - by)), high: Math.min(100, Math.round(at + by)) };
}
const items = sessions => sessions.flatMap(s => s.items || []).filter(i => i.choice && i.at);
// This week against the one before.
export function recap(sessions, now = Date.now()) {
  const all = items(sessions), part = (from, to) => { const l = all.filter(i => i.at > from && i.at <= to); return { n: l.length, right: l.length ? Math.round(l.filter(i => i.correct).length / l.length * 100) : null }; };
  return { now: part(now - WEEK, now), before: part(now - 2 * WEEK, now - WEEK) };
}
export const WHY = { know: "Didn't know it", read: 'Misread it', guess: 'Guessed wrong' };
export function whyCounts(sessions) {
  const n = {}; for (const i of items(sessions)) if (!i.correct && WHY[i.why]) n[i.why] = (n[i.why] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1]);
}
// How many questions fit in some minutes, going by this person's own usual time (40 seconds until it can be told).
export function quickSize(sessions, minutes = 5) {
  const ms = items(sessions).map(i => i.ms).filter(x => x > 0).slice(-400).sort((a, b) => a - b);
  const each = ms.length < 20 ? 40 : Math.max(15, Math.min(90, ms[ms.length >> 1] / 1000));
  return Math.max(3, Math.round(minutes * 60 / each));
}
// Every performance indicator with an answer, weakest first.
export function piRows(questions, sessions, label) {
  const by = new Map(questions.map(q => [q.id, q])), rows = new Map(), seen = new Set();
  for (const i of items(sessions).sort((a, b) => a.at - b.at)) {
    const q = by.get(i.qid); if (!q?.pi || seen.has(q.familyId)) continue; seen.add(q.familyId);
    const r = rows.get(q.pi) || { pi: q.pi, name: label(q.piText) || q.pi, right: 0, n: 0 };
    r.n++; if (i.correct) r.right++; rows.set(q.pi, r);
  }
  return [...rows.values()].sort((a, b) => a.right / a.n - b.right / b.n || b.n - a.n);
}
