// Achievements: ones that upgrade from I to III, ones earned once, and secret ones. The numbers are pure, so they can be tested.
import { localISO, scorable } from './model.js';

// [id, name, picture, light, dark, what it counts, what I, II and III take, how the number reads]
export const TIERED = [
  ['grinder', 'Workhorse', 'zap', '#3b82f6', '#1e3a8a', 'answered', [100, 500, 1500], 'answered'],
  ['filler', 'Glass Filler', 'logo', '#22b8cf', '#0b5566', 'learned', [250, 750, 1500], 'learned'],
  ['sharp', 'Sharpshooter', 'target', '#f0524b', '#8a1414', 'accuracy', [70, 80, 85], '% right over 200 answers'],
  ['roll', 'On a Roll', 'fast-forward', '#34c77b', '#0f5c38', 'run', [5, 15, 25], 'right in a row'],
  ['tests', 'Seasoned', 'scroll-text', '#6a7fc1', '#2f3c70', 'tests', [1, 3, 10], 'mock tests'],
  ['top', 'Ace', 'crown', '#6366f1', '#312e81', 'top', [65, 75, 85], '% on a mock test'],
  ['redeem', 'Redemption', 'rotate-ccw', '#f97316', '#8a2f06', 'fixed', [10, 50, 150], 'misses fixed'],
  ['topics', 'Specialist', 'graduation-cap', '#a66bf0', '#4a1d8f', 'topics', [1, 3, 8], 'topics over 80%'],
  ['challenger', 'Challenger', 'swords', '#ec4899', '#831843', 'sent', [1, 3, 10], 'challenges sent'],
];
// [id, name, picture, light, dark, how to earn it]
export const ONCE = [
  ['early', 'Early Bird', 'sun', '#fbbf24', '#b45309', 'Study before 8am'],
  ['weekend', 'Weekend Warrior', 'shield-check', '#14b8a6', '#115e59', 'Meet your goal on Saturday and Sunday'],
  ['quick', 'Quick Draw', 'timer', '#f43f5e', '#881337', '10 right in a row, each under 10 seconds'],
  ['perfect', 'Flawless', 'star', '#eab308', '#854d0e', 'A set of 20 with no misses'],
  ['explorer', 'Explorer', 'compass', '#0ea5e9', '#075985', 'Try every topic'],
  ['marathon', 'Centurion', 'flag', '#22c55e', '#166534', '100 questions in one day'],
];
export const SECRET = [
  ['comeback', 'Resurrection', 'history', '#ff8a3d', '#b3123f', 'Came back after 10 days away'],
  ['overflow', 'Double Pour', 'droplet', '#5eead4', '#0e6470', 'Doubled your daily goal'],
  ['bottoms', 'Full Glass', 'trophy', '#c084fc', '#581c87', 'Filled your glass to 100%'],
  ['night', 'Lights Out', 'moon', '#334a8f', '#070b1f', 'Studied the day before competition'],
  ['chameleon', 'Chameleon', 'palette', '#a3e635', '#15803d', 'Tried every accent color'],
];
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

// ---- the pictures ----
// The site's glass in its own 32 by 32 space: bowl, stem and base as one outline.
const LOGO = 'M2.800 3.800 16 8 29.200 3.800 25.200 16.600 20 18.630V25H24.400Q26 25 26 26.600V28.400Q26 30 24.400 30H7.600Q6 30 6 28.400V26.600Q6 25 7.600 25H12V18.630L6.800 16.600Z';
// Drawn from Lucide (lucide.dev, ISC license), each in a 24 by 24 space.
const ICONS = {
  'compass': '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/>',
  'crown': '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
  'droplet': '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7"/>',
  'fast-forward': '<path d="M12 6a2 2 0 0 1 3.414-1.414l6 6a2 2 0 0 1 0 2.828l-6 6A2 2 0 0 1 12 18z"/><path d="M2 6a2 2 0 0 1 3.414-1.414l6 6a2 2 0 0 1 0 2.828l-6 6A2 2 0 0 1 2 18z"/>',
  'flag': '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>',
  'graduation-cap': '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  'history': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  'moon': '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
  'palette': '<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><circle cx="13.5" cy="6.5" r=".5" fill="#fff"/><circle cx="17.5" cy="10.5" r=".5" fill="#fff"/><circle cx="6.5" cy="12.5" r=".5" fill="#fff"/><circle cx="8.5" cy="7.5" r=".5" fill="#fff"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  'scroll-text': '<path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>',
  'shield-check': '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  'star': '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"/>',
  'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  'swords': '<path d="m13 19 6-6"/><path d="M14.5 17.5 3.586 6.586A2 2 0 0 1 3 5.172V3h2.172a2 2 0 0 1 1.414.586L17.5 14.5"/><path d="m14.828 6.172 2.586-2.586A2 2 0 0 1 18.828 3H21v2.172a2 2 0 0 1-.586 1.414l-2.586 2.586"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="m5 14 4 4"/><path d="m5 21-2-2"/><path d="M7.5 16.5 4 20"/>',
  'target': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  'timer': '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  'trophy': '<path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"/><path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"/><path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"/>',
  'zap': '<path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z"/>',
};
// Around 40,40, whichever frame it goes in.
const picture = name => name === 'logo' ? `<path d="${LOGO}" fill="#fff" stroke="#fff" stroke-width="1.600" stroke-linejoin="round" transform="translate(19.200 19.700) scale(1.300)"/>`
  : `<g transform="translate(21.400 21.400) scale(1.550)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</g>`;
const HEX = 'M40 5 70 22.500V57.500L40 75 10 57.500V22.500Z';
// Each secret has a shape of its own, by its picture: a phoenix burst, a drop, a poured seal, a night window, a paint splash.
const SECRETS = {
  history: ['M40 1 49 17 66 9 63 27 80 34 66 45 74 62 55 60 51 79 40 65 29 79 25 60 6 62 14 45 0 34 17 27 14 9 31 17Z', '#ffd166'],
  droplet: ['M40-1C52 17 72 30 72 48a32 31 0 0 1-64 0C8 30 28 17 40-1Z', '#ccfbf1'],
  trophy: ['M11 13Q18 3 26 10T40 10T54 10T69 13L61 72Q60 77 54 77H26Q20 77 19 72Z', '#e9d5ff'],
  moon: ['M10 76V34a30 31 0 0 1 60 0v42Z', '#c7d2fe'],
  palette: ['M39 3c13-2 14 11 24 13s16 12 9 21 9 20-3 29-17-2-27 7-25 6-25-7-18-12-12-25-1-14 6-22S26 5 39 3Z', '#fff'],
};
const STARS = '<g fill="#fff"><circle cx="20" cy="27" r="1.500"/><circle cx="60" cy="22" r="2"/><circle cx="56" cy="65" r="1.300"/><circle cx="19" cy="62" r="1.800"/><circle cx="66" cy="45" r="1.200"/></g>';
// III: the glass's bowl, with the notched rim of the logo.
const BOWL = 'M4 5 40 17 76 5 66 55 40 71 14 55Z';
const RIM = ['#c98a5b', '#dbe2ea', '#f5b820'];
let drawn = 0;
// tier 1 to 3 for ones that upgrade; 'once' and 'secret' have shapes of their own. A secret not found yet is only a question mark.
export function badge(glyph, light, dark, tier, locked = false) {
  const id = `aw${++drawn}`, fill = `fill="url(#${id})"`;
  const stops = tier === 'secret' && glyph === 'palette' ? ['#f43f5e', '#f59e0b', '#22c55e', '#0ea5e9', '#a855f7'] : [light, dark];
  const defs = `<linearGradient id="${id}" x1="0" y1="0" x2="${stops.length > 2 ? 1 : 0}" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>` + (tier === 3 ? `<linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="80" y2="80"><stop stop-color="#ffe89a"/><stop offset=".5" stop-color="#f5b820"/><stop offset="1" stop-color="#b57a08"/></linearGradient>` : '');
  let frame, plate = '';
  // Not found yet, every secret looks the same, so the shape gives nothing away.
  if (tier === 'secret' && locked) frame = '<path d="M40 5 75 40 40 75 5 40Z" fill="#111114" stroke="#55555c" stroke-width="4" stroke-linejoin="round"/>';
  else if (tier === 'secret') {
    const [shape, edge] = SECRETS[glyph];
    frame = `<path d="${shape}" ${fill} stroke="${edge}" stroke-width="3.500" stroke-linejoin="round"/>${glyph === 'moon' ? STARS : ''}`;
  }
  else if (tier === 'once') frame = `<rect x="10" y="10" width="60" height="60" rx="17" ${fill} stroke="${light}" stroke-width="4"/>`;
  else {
    const t = Math.max(0, tier - 1);
    frame = t === 0 ? `<circle cx="40" cy="40" r="29" ${fill} stroke="${RIM[0]}" stroke-width="4"/>`
      : t === 1 ? `<path d="${HEX}" ${fill} stroke="${RIM[1]}" stroke-width="4" stroke-linejoin="round"/>`
      : `<path d="${BOWL}" ${fill} stroke="url(#${id}g)" stroke-width="5" stroke-linejoin="round"/>`;
    const metal = t === 2 ? `url(#${id}g)` : RIM[t];
    plate = `<rect x="27" y="${t === 2 ? 65 : 64}" width="26" height="15" rx="7.500" fill="${metal}"/><text x="40" y="${t === 2 ? 76.5 : 75.5}" text-anchor="middle" font-size="11" font-weight="800" fill="#1d1d1f">${['I', 'II', 'III'][t]}</text>`;
  }
  const inside = tier === 'secret' && locked ? '<text x="40" y="52" text-anchor="middle" font-size="34" font-weight="800" fill="#8a8a92">?</text>' : picture(glyph);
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
