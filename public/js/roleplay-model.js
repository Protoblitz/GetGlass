// Roleplay practice: the scoring form, and checks on scenarios and scores. Pure, and shared with the server.
// The points follow the 2026-27 individual series form: five indicators at 10, solution 24, career competencies 18, overall 8.
export const PREP = 10, TALK = 10, SKILLS = 5, MAX_TEXT = 8000;
export const RANKS = ['Novice', 'Developing', 'Proficient', 'Exemplary'];
export const LEVELS = ['District', 'Association', 'ICDC'];
const REST = [
  ['unique', 'Solution', 'Unique: a fresh idea, not the first one anyone would say', 8], ['practical', 'Solution', 'Practical: the business could really do it', 8], ['effective', 'Solution', 'Effective: it solves the problem in the scenario', 8],
  ['thinking', 'Career competencies', 'Critical thinking', 6], ['communication', 'Career competencies', 'Communication', 6], ['decisions', 'Career competencies', 'Decision making', 6],
  ['overall', 'Overall impression', 'Overall impression, and answers to the judge', 8],
].map(([key, group, name, max]) => ({ key, group, name, max }));
export const rowsFor = sc => [...sc.skills.map((name, i) => ({ key: 'skill' + i, group: 'Performance indicators', name, max: 10 })), ...REST];
// What a level is worth in a row: the top of its band, and full marks only for Exemplary.
export const pointsFor = (rank, max) => max === 10 ? [3, 6, 9, 10][rank] : max === 8 ? [2, 5, 7, 8][rank] : [1, 3, 5, 6][rank];
export const rankOf = (points, max) => { for (let i = 0; i < 3; i++) if (points <= pointsFor(i, max)) return i; return 3; };
export const totalOf = (sc, scores) => rowsFor(sc).reduce((n, r) => n + (scores[r.key] || 0), 0);

const text = (v, max) => String(v ?? '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max).toWellFormed().trim();
const list = (v, n, max) => (Array.isArray(v) ? v : []).map(x => text(x, max)).filter(Boolean).slice(0, n);
// A scenario from anywhere outside this file, tidied, or null if something it needs is missing.
export function cleanScenario(s) {
  if (!s || typeof s !== 'object') return null;
  const out = { title: text(s.title, 90), level: LEVELS.includes(s.level) ? s.level : 'Association', event: text(s.event, 60), you: text(s.you, 200), judge: text(s.judge, 200), situation: text(s.situation, 4000), task: text(s.task, 1200), skills: list(s.skills, SKILLS, 200), questions: list(s.questions, 3, 300) };
  return out.title && out.situation && out.task && out.skills.length >= 3 ? out : null;
}
// Scores from the AI, kept inside the form's limits, or null if a row is missing.
export function cleanGrade(g, sc) {
  const scores = {}, notes = {};
  for (const r of rowsFor(sc)) {
    const x = (Array.isArray(g?.rows) ? g.rows : []).find(y => y?.key === r.key), n = Math.round(Number(x?.points)); if (!x || !Number.isFinite(n)) return null;
    scores[r.key] = Math.max(0, Math.min(r.max, n)); notes[r.key] = text(x.why, 400);
  }
  return { scores, notes, total: totalOf(sc, scores), good: list(g.good, 3, 300), fix: list(g.fix, 3, 300), better: text(g.better, 900) };
}
// Questions the AI wrote from a scenario, in random order of choices, or null if there aren't enough good ones.
export function cleanQuestions(list, rand = Math.random) {
  const out = (Array.isArray(list) ? list : []).map(q => ({ stem: text(q?.stem, 700), right: text(q?.right, 300), wrong: list3(q?.wrong), why: text(q?.why, 700) })).filter(q => q.stem && q.right && q.wrong.length === 3 && q.why && new Set([q.right, ...q.wrong].map(x => x.toLowerCase())).size === 4)
    .map(q => { const c = [q.right, ...q.wrong]; for (let i = 3; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return { stem: q.stem, choices: c, answer: c.indexOf(q.right), why: q.why }; });
  return out.length >= 3 ? out.slice(0, 8) : null;
}
const list3 = v => list(v, 3, 300);
// Which scenario to do next at a level: ones not done yet, in order, then the one with the lowest best score.
export function nextUp(scenarios, tries, level) {
  const best = id => Math.max(-1, ...tries.filter(t => t.scenario.id === id).map(t => t.total)), at = scenarios.filter(s => s.level === level);
  return at.find(s => best(s.id) < 0) || [...at].sort((a, b) => best(a.id) - best(b.id))[0] || null;
}
