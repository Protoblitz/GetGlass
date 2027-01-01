// Achievements: ones that upgrade from I to III, ones earned once, and secret ones. The numbers are pure, so they can be tested.
import { localISO, scorable, examLevels } from './model.js';

// [id, name, picture, light, dark, what it counts, what I, II and III take, how the number reads]
export const TIERED = [
  ['grinder', 'Grinder', 'bolt', '#3b82f6', '#1e3a8a', 'answered', [100, 500, 1500], 'answered'],
  ['filler', 'Glass Filler', 'glass', '#22b8cf', '#0b5566', 'learned', [250, 750, 1500], 'learned'],
  ['sharp', 'Sharpshooter', 'target', '#f0524b', '#8a1414', 'accuracy', [70, 80, 85], '% right over 200 answers'],
  ['roll', 'On a Roll', 'checks', '#34c77b', '#0f5c38', 'run', [5, 15, 25], 'right in a row'],
  ['tests', 'Test Taker', 'paper', '#6a7fc1', '#2f3c70', 'tests', [1, 3, 10], 'mock tests'],
  ['top', 'Top Score', 'cup', '#6366f1', '#312e81', 'top', [65, 75, 85], '% on a mock test'],
  ['redeem', 'Redemption', 'loop', '#f97316', '#8a2f06', 'fixed', [10, 50, 150], 'misses fixed'],
  ['topics', 'Topic Master', 'book', '#a66bf0', '#4a1d8f', 'topics', [1, 3, 8], 'topics over 80%'],
  ['challenger', 'Challenger', 'swords', '#ec4899', '#831843', 'sent', [1, 3, 10], 'challenges sent'],
];
// [id, name, picture, light, dark, how to earn it]
export const ONCE = [
  ['early', 'Early Riser', 'sunrise', '#fbbf24', '#b45309', 'Study before 8am'],
  ['weekend', 'Weekend Warrior', 'shield', '#14b8a6', '#115e59', 'Meet your goal on Saturday and Sunday'],
  ['quick', 'Quick Draw', 'timer', '#f43f5e', '#881337', '10 right in a row, each under 10 seconds'],
  ['perfect', 'Perfect Set', 'star', '#eab308', '#854d0e', 'A set of 20 with no misses'],
  ['explorer', 'Explorer', 'compass', '#0ea5e9', '#075985', 'Try every topic'],
  ['marathon', 'Marathon', 'flag', '#22c55e', '#166534', '100 questions in one day'],
  ['district', 'District Ready', 'd', '#60a5fa', '#1e40af', 'Master District'],
  ['state', 'State Ready', 's', '#a78bfa', '#5b21b6', 'Master State'],
  ['icdc', 'ICDC Ready', 'i', '#f59e0b', '#92400e', 'Master ICDC'],
];
export const SECRET = [
  ['comeback', 'Comeback Kid', 'loop', '#10b981', '#064e3b', 'Came back after 10 days away'],
  ['overflow', 'Overflow', 'drop', '#38bdf8', '#0c4a6e', 'Doubled your daily goal'],
  ['bottoms', 'Bottoms Up', 'glass', '#f59e0b', '#7c2d12', 'Filled your glass to 100%'],
  ['night', 'Night Before', 'moon', '#6366f1', '#1e1b4b', 'Studied the day before competition'],
  ['chameleon', 'Chameleon', 'palette', '#ec4899', '#4c1d95', 'Tried every accent color'],
];
export const MASTERY = { done: 0.85, right: 0.9 };
const LEVEL = { district: ['District'], state: ['State', 'Association'], icdc: ['ICDC'] };

const ready = (questions, last, levels) => {
  const fams = new Set(questions.filter(q => scorable(q) && examLevels(q).some(l => levels.includes(l))).map(q => q.familyId));
  const done = [...fams].filter(f => last.has(f)), right = done.filter(f => last.get(f)).length;
  return fams.size > 0 && done.length >= fams.size * MASTERY.done && right >= done.length * MASTERY.right;
};
// days: what each plan day asked and got, from progress(). met(date, answers): whether that day's goal was reached.
export function measure({ sessions, questions, days = {}, met, learned = 0, glass = 0, tests = [], topics = 0, sent = 0, accents = [], colors = 12, examDay = null }) {
  const byId = new Map(questions.map(q => [q.id, q]));
  const answers = sessions.flatMap(s => s.items || []).filter(i => i.choice && i.at).sort((a, b) => a.at - b.at);
  const per = new Map(), last = new Map(), missed = new Set(), fixed = new Set(), seen = new Set();
  let right = 0, run = 0, best = 0, fast = 0, quick = false, early = false;
  for (const a of answers) {
    const day = localISO(new Date(a.at)), fam = a.familyId || byId.get(a.qid)?.familyId || a.qid, hour = new Date(a.at).getHours();
    per.set(day, (per.get(day) || 0) + 1); last.set(fam, !!a.correct); seen.add(byId.get(a.qid)?.ia);
    if (hour >= 4 && hour < 8) early = true;
    if (a.correct) { right++; run++; if (missed.has(fam)) fixed.add(fam); } else { run = 0; missed.add(fam); }
    best = Math.max(best, run);
    fast = a.correct && a.ms > 0 && a.ms < 10000 ? fast + 1 : 0; if (fast >= 10) quick = true;
  }
  const noon = d => new Date(d + 'T12:00'), dates = [...per.keys()].sort();
  const next = d => { const n = noon(d); n.setDate(n.getDate() + 1); return localISO(n); };
  const every = [...new Set(questions.filter(q => scorable(q) && q.ia).map(q => q.ia))];
  const before = examDay && (() => { const d = noon(examDay); d.setDate(d.getDate() - 1); return localISO(d); })();
  return {
    answered: answers.length, learned, accuracy: answers.length >= 200 ? Math.floor(right / answers.length * 100) : 0, run: best,
    tests: tests.length, top: Math.max(0, ...tests.map(t => t.pct)), fixed: fixed.size, topics, sent,
    early, quick, weekend: dates.some(d => noon(d).getDay() === 6 && met(d, per.get(d)) && met(next(d), per.get(next(d)) || 0)),
    perfect: sessions.some(s => (s.items || []).filter(i => i.choice).length >= 20 && s.items.every(i => i.correct) && (s.endedAt || s.items.length >= (s.queue?.length || Infinity))),
    explorer: every.length > 0 && every.every(t => seen.has(t)), marathon: [...per.values()].some(n => n >= 100),
    district: ready(questions, last, LEVEL.district), state: ready(questions, last, LEVEL.state), icdc: ready(questions, last, LEVEL.icdc),
    comeback: dates.some((d, i) => i && Math.round((noon(d) - noon(dates[i - 1])) / 864e5) >= 10),
    overflow: Object.values(days).some(x => x.goal > 0 && x.done >= 2 * x.goal), bottoms: glass >= 1,
    night: !!before && per.has(before), chameleon: new Set(accents).size >= colors,
  };
}
// What is newly earned, added to what was already. Once earned it stays, even if a number drops again.
export function award(stats, had = {}, now = Date.now()) {
  const got = { ...had };
  for (const [id, , , , , by, need] of TIERED) { const tier = need.filter(n => stats[by] >= n).length; if (tier > (got[id]?.tier || 0)) got[id] = { tier, at: now }; }
  for (const [id] of [...ONCE, ...SECRET]) if (stats[id] && !got[id]) got[id] = { at: now };
  return got;
}

// ---- the pictures, each drawn around 40,40 ----
const line = (d, w = 5) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const letter = l => `<text x="40" y="51" text-anchor="middle" font-size="32" font-weight="800">${l}</text>`;
const GLYPH = {
  bolt: '<path d="M44 20 28 44h10l-4 17 18-26H42z"/>', glass: '<path d="M22 23 40 29 58 23 51 43 40 48 29 43ZM37 46h6v10h-6zM30 55h20v5H30z"/>',
  target: line('M40 23a17 17 0 1 0 .1 0M40 32a8 8 0 1 0 .1 0', 4) + '<circle cx="40" cy="40" r="2.500"/>', checks: line('M24 42l8 8 13-18M42 48l3 3 13-18'),
  paper: '<path d="M27 21h19l9 9v30H27z"/><path d="M33 36h16M33 43h16M33 50h10" stroke="#555" stroke-width="3"/>',
  cup: '<path d="M28 22h24v12a12 12 0 0 1-24 0zM37 45h6v9h-6zM30 54h20v6H30z"/>' + line('M28 26h-7q0 12 10 12M52 26h7q0 12-10 12', 4),
  loop: line('M54 40a14 14 0 1 1-5-11', 6) + '<path d="M53 17v16H38z"/>', book: '<path d="M21 25q10-5 18 2v33q-8-6-18-2zM59 25q-10-5-18 2v33q8-6 18-2z"/>',
  swords: line('M25 23l28 30M55 23 27 53M46 57l12-11M34 57 22 46'), sunrise: '<path d="M26 50a14 14 0 0 1 28 0z"/>' + line('M21 57h38M40 20v8M22 32l5 5M58 32l-5 5', 4),
  shield: line('M40 21l17 6v13c0 11-8 17-17 20-9-3-17-9-17-20V27z', 4) + line('M32 40l6 6 11-12'), timer: line('M40 27a16 16 0 1 0 .1 0M40 43V33M35 20h10', 4),
  star: '<path d="M40 20l6 13 14 1.500-10.500 9.500 3 14L40 51l-12.500 7 3-14L20 34.500 34 33z"/>', compass: line('M40 22a18 18 0 1 0 .1 0', 4) + '<path d="M50 30l-6 14-14 6 6-14z"/>',
  flag: line('M27 60V22') + '<path d="M29 23h26l-6 9 6 9H29z"/>', drop: '<path d="M40 19c9 12 14 19 14 26a14 14 0 0 1-28 0c0-7 5-14 14-26z"/>',
  moon: '<path d="M48 22a19 19 0 1 0 10 27 16 16 0 0 1-10-27z"/>', palette: '<path d="M40 22a18 18 0 1 0 0 36c5 0 3-6 6-8s12 2 12-9c0-11-8-19-18-19z"/><g fill="#555"><circle cx="31" cy="35" r="3"/><circle cx="41" cy="30" r="3"/><circle cx="50" cy="36" r="3"/><circle cx="31" cy="47" r="3"/></g>',
  d: letter('D'), s: letter('S'), i: letter('I'),
};
const HEX = 'M40 5 70 22.500V57.500L40 75 10 57.500V22.500Z', CREST = 'M40 9 66 18V42C66 59 54 68 40 74 26 68 14 59 14 42V18Z';
const RIM = ['#c98a5b', '#dbe2ea', '#f5b820'];
let drawn = 0;
// tier 1 to 3 for ones that upgrade; 'once' and 'secret' have shapes of their own. A secret not found yet is only a question mark.
export function badge(glyph, light, dark, tier, locked = false) {
  const id = `aw${++drawn}`, fill = `fill="url(#${id})"`;
  const defs = `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient>`;
  let frame, plate = '';
  if (tier === 'secret') frame = `<path d="M40 5 75 40 40 75 5 40Z" ${locked ? 'fill="#111114" stroke="#55555c"' : `${fill} stroke="#e9d5ff"`} stroke-width="4" stroke-linejoin="round"/>`;
  else if (tier === 'once') frame = `<circle cx="40" cy="40" r="33" ${fill} stroke="#f5b820" stroke-width="4"/><circle cx="40" cy="40" r="27" fill="none" stroke="#fff" stroke-opacity=".35"/>`;
  else {
    const t = Math.max(0, tier - 1);
    frame = t === 0 ? `<circle cx="40" cy="40" r="29" ${fill} stroke="${RIM[0]}" stroke-width="4"/>`
      : t === 1 ? `<path d="${HEX}" ${fill} stroke="${RIM[1]}" stroke-width="4" stroke-linejoin="round"/>`
      : `<g fill="${RIM[2]}">${[0, 1, 2, 3].map(i => `<ellipse cx="${7 + i * 3}" cy="${36 + i * 10}" rx="3.500" ry="7" transform="rotate(${-10 - i * 14} ${7 + i * 3} ${36 + i * 10})"/><ellipse cx="${73 - i * 3}" cy="${36 + i * 10}" rx="3.500" ry="7" transform="rotate(${10 + i * 14} ${73 - i * 3} ${36 + i * 10})"/>`).join('')}</g><path d="${CREST}" ${fill} stroke="${RIM[2]}" stroke-width="5" stroke-linejoin="round"/><path d="M28 12 31 0l6 7 3-9 3 9 6-7 3 12z" fill="${RIM[2]}"/>`;
    plate = `<rect x="27" y="64" width="26" height="15" rx="7.500" fill="${RIM[t]}"/><text x="40" y="75.500" text-anchor="middle" font-size="11" font-weight="800" fill="#1d1d1f">${['I', 'II', 'III'][t]}</text>`;
  }
  const inside = tier === 'secret' && locked ? '<text x="40" y="52" text-anchor="middle" font-size="34" font-weight="800" fill="#8a8a92">?</text>' : `<g fill="#fff">${GLYPH[glyph]}</g>`;
  return `<svg class="aw${locked && tier !== 'secret' ? ' locked' : ''}" viewBox="-2 -4 84 85" aria-hidden="true">${defs}${frame}${inside}${plate}</svg>`;
}

const ROMAN = ['I', 'II', 'III'];
const card = (cls, picture, name, note, more = '') => `<li class="${cls}">${picture}<b>${name}</b><small>${note}</small>${more}</li>`;
export function gallery(stats, got) {
  const total = TIERED.length * 3 + ONCE.length + SECRET.length, count = TIERED.reduce((t, [id]) => t + (got[id]?.tier || 0), 0) + [...ONCE, ...SECRET].filter(([id]) => got[id]).length;
  const tiered = TIERED.map(([id, name, glyph, a, b, by, need, unit]) => {
    const tier = got[id]?.tier || 0, next = need[tier], have = Math.min(stats[by], next || stats[by]), say = n => n.toLocaleString() + (unit.startsWith('%') ? '' : ' ') + unit;
    return card(tier ? 'got' : '', badge(glyph, a, b, tier || 1, !tier), `${name} ${ROMAN[Math.max(0, tier - 1)]}`, next ? (unit.startsWith('%') ? `${have}% now, need ${say(next)}` : `${have.toLocaleString()} of ${say(next)}`) : 'All three earned',
      next ? `<i class="bar"><i style="width:${have / next * 100}%"></i></i>` : '');
  }).join('');
  return `<h2>Achievements <span class="muted small">${count} of ${total}</span></h2><ul class="badges">${tiered}${ONCE.map(([id, name, glyph, a, b, how]) => card(got[id] ? 'got' : '', badge(glyph, a, b, 'once', !got[id]), name, how)).join('')}</ul>
    <h2>Secrets <span class="muted small">${SECRET.filter(([id]) => got[id]).length} of ${SECRET.length} found</span></h2>
    <ul class="badges">${SECRET.map(([id, name, glyph, a, b, how]) => got[id] ? card('got', badge(glyph, a, b, 'secret'), name, how) : card('', badge(glyph, a, b, 'secret', true), '???', 'Secret')).join('')}</ul>`;
}
