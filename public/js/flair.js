// The bits that make it feel alive: a streak flame that grows at each milestone, achievements, a calendar of study days,
// and a small burst when today is done. The numbers are pure, so they can be tested.
import { localISO } from './model.js';

export const FLAMES = [[0, 'cold', 'No streak yet'], [1, 'spark', 'Spark'], [3, 'kindle', 'Kindling'], [7, 'fire', 'On fire'], [14, 'pink', 'Pink flame'], [30, 'violet', 'Violet flame'], [50, 'blue', 'Blue flame'], [100, 'emerald', 'Emerald flame'], [200, 'ice', 'Ice flame'], [300, 'rainbow', 'Rainbow flame']];
export function tier(days) {
  let i = 0; while (FLAMES[i + 1] && days >= FLAMES[i + 1][0]) i++;
  return { level: i, key: FLAMES[i][1], name: FLAMES[i][2], next: FLAMES[i + 1] ? { days: FLAMES[i + 1][0], name: FLAMES[i + 1][2] } : null };
}
const LOOKS = {
  cold: [['#a9a9af', '#7c7c83'], '#d4d4d8'],
  spark: [['hsl(47 100% 67%)', 'hsl(43 100% 51%)'], 'hsl(51 100% 88%)'],
  kindle: [['hsl(27 100% 64%)', 'hsl(23 100% 48%)'], 'hsl(31 100% 88%)'],
  fire: [['hsl(2 90% 63%)', 'hsl(-2 90% 47%)'], 'hsl(6 100% 88%)'],
  pink: [['hsl(332 88% 69%)', 'hsl(328 88% 53%)'], 'hsl(336 100% 88%)'],
  violet: [['hsl(268 85% 72%)', 'hsl(264 85% 56%)'], 'hsl(272 100% 88%)'],
  blue: [['hsl(213 92% 66%)', 'hsl(209 92% 50%)'], 'hsl(217 100% 88%)'],
  emerald: [['hsl(154 72% 56%)', 'hsl(150 72% 40%)'], 'hsl(158 100% 88%)'],
  ice: [['hsl(203 95% 81%)', 'hsl(199 95% 65%)'], '#fff'],
  rainbow: [['#f87171', '#facc15', '#4ade80', '#60a5fa', '#c084fc'], '#fff'],
};
let drawn = 0; // each flame needs its own gradient: a shared one vanishes when the first that used it is hidden
export function flame(days, cls = '') {
  const t = tier(days), [stops, core] = LOOKS[t.key], id = `flame${++drawn}`;
  return `<svg class="flame f-${t.key} ${cls}" viewBox="13 6 40 57" role="img" aria-label="${t.name}"><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient><path class="out" fill="url(#${id})" d="M34 8c2 12 18 17 18 33a19 20 0 0 1-38 0c0-9 4-14 8-18 0 6 3 9 6 9-2-9 0-18 6-24z"/><path class="core" fill="${core}" d="M33 34c2 6 9 9 9 17a10 10 0 0 1-20 0c0-4 2-7 4-9 0 3 2 4 4 4-1-5 0-9 3-12z"/></svg>`;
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
