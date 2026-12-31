// The bits that make it feel alive: a streak flame that grows at each milestone, achievements, a calendar of study days,
// and a small burst when today is done. The numbers are pure, so they can be tested.
import { localISO } from './model.js';

export const FLAMES = [[0, 'cold', 'No streak yet'], [1, 'spark', 'Spark'], [3, 'kindle', 'Kindling'], [7, 'fire', 'On fire'], [14, 'blaze', 'Blaze'], [30, 'inferno', 'Inferno'], [50, 'blue', 'Blue flame'], [100, 'violet', 'Violet flame'], [200, 'jade', 'Emerald flame'], [300, 'legend', 'Legend']];
export function tier(days) {
  let i = 0; while (FLAMES[i + 1] && days >= FLAMES[i + 1][0]) i++;
  return { level: i, key: FLAMES[i][1], name: FLAMES[i][2], next: FLAMES[i + 1] ? { days: FLAMES[i + 1][0], name: FLAMES[i + 1][2] } : null };
}
export function flame(days, cls = '') {
  const t = tier(days);
  return `<svg class="flame f-${t.key} ${cls}" viewBox="0 0 32 40" role="img" aria-label="${t.name}">${t.level >= 5 ? '<path class="halo" d="M16 1c3 7 14 11 14 23a14 15 0 0 1-28 0C2 17 6 14 8 10c1 4 3 5 4 5C11 9 13 4 16 1z"/>' : ''}<path class="out" d="M17 4c1 8 11 11 11 21a12 13 0 0 1-24 0c0-6 3-9 5-12 0 4 2 6 4 6-1-6 1-11 4-15z"/><path class="mid" d="M16.500 17c1 5 6.500 7 6.500 13a7 7.500 0 0 1-14 0c0-3 1.500-5 3-6.500 0 2 1 3 2.500 3-.500-4 .500-7 2-9.500z"/>${t.level >= 3 ? '<path class="core" d="M16 28c1 2 3.500 3 3.500 6a3.500 3.500 0 0 1-7 0c0-3 2.500-4 3.500-6z"/>' : ''}</svg>`;
}

// Each is [name, how many it takes, which number it goes by, picture].
const GOALS = [['First steps', 1, 'answered', '👣'], ['Century', 100, 'answered', '💯'], ['Grinder', 1000, 'answered', '⚙️'], ['Week strong', 7, 'best', '🔥'], ['Month strong', 30, 'best', '🌋'],
  ['Scholar', 500, 'learned', '📚'], ['Half glass', 1600, 'learned', '🥈'], ['Full glass', 3000, 'learned', '🏆'], ['Sharp', 80, 'sharp', '🎯'], ['Test taker', 1, 'tests', '📝']];
export const achievements = stats => GOALS.map(([name, need, by, icon]) => ({ name, need, icon, have: Math.min(need, stats[by] || 0), done: (stats[by] || 0) >= need }));
// The longest run of days that each met the goal.
export function bestStreak(sessions, goal) {
  const per = new Map(); for (const s of sessions) for (const i of s.items || []) if (i.choice && i.at) { const d = localISO(new Date(i.at)); per.set(d, (per.get(d) || 0) + 1); }
  let best = 0, run = 0, last = null;
  for (const d of [...per.keys()].filter(d => per.get(d) >= goal).sort()) { const next = last && new Date(last + 'T12:00'); next?.setDate(next.getDate() + 1); run = next && localISO(next) === d ? run + 1 : 1; last = d; best = Math.max(best, run); }
  return best;
}
// The last `weeks` weeks, a column a week from Sunday, shaded in quarters of the busiest day (or of the goal, if that is more).
export function activity(sessions, goal, weeks = 16, now = new Date()) {
  const per = new Map(); for (const s of sessions) for (const i of s.items || []) if (i.choice && i.at) { const d = localISO(new Date(i.at)); per.set(d, (per.get(d) || 0) + 1); }
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12); day.setDate(day.getDate() - day.getDay() - 7 * (weeks - 1));
  const out = [];
  for (; day <= now || localISO(day) === localISO(now); day.setDate(day.getDate() + 1)) out.push({ day: localISO(day), n: per.get(localISO(day)) || 0 });
  const top = Math.max(goal, ...out.map(d => d.n));
  return out.map(d => ({ ...d, heat: Math.ceil(d.n / top * 4) }));
}
export function burst() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches || document.documentElement.dataset.calm) return;
  const box = document.createElement('div'); box.className = 'burst'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="--a:${i * 10}deg;--d:${90 + (i * 47) % 140}px;--c:${['#ff7a1a', '#ffd23f', '#4da3ff', '#2fbf71', '#d9468f'][i % 5]}"></i>`).join('');
  document.body.append(box); setTimeout(() => box.remove(), 1400);
}
