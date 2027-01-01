// Days in a row on which at least `goal` questions were answered. Today only adds to it: an unfinished day doesn't break the run.
import { localISO } from './model.js';

export const GOAL_DEFAULT = 10;
export const dailyGoal = v => Math.min(500, Math.max(1, Math.round(+v) || GOAL_DEFAULT));
// freeze: one missed day is forgiven in each week of the run, never two in a row.
export function streak(sessions, goal, now = new Date(), freeze = false) {
  const per = new Map();
  for (const s of sessions) for (const i of s.items || []) if (i.choice && i.at) { const d = localISO(new Date(i.at)); per.set(d, (per.get(d) || 0) + 1); }
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12), goalOn = d => typeof goal === 'function' ? goal(localISO(d)) : goal, met = (d = day) => goalOn(d) > 0 && (per.get(localISO(d)) || 0) >= goalOn(d);
  const today = per.get(localISO(day)) || 0;
  let days = met() ? 1 : 0;
  let frozen = -7, back = 1;
  for (day.setDate(day.getDate() - 1); ; day.setDate(day.getDate() - 1), back++) {
    if (met()) { days++; continue; }
    if (!goalOn(day)) continue; // a day off
    if (!freeze || back - frozen < 7) break;
    const before = new Date(day); before.setDate(before.getDate() - 1);
    if (!met(before)) break;
    frozen = back;
  }
  return { days, today };
}
