// Days in a row on which at least `goal` questions were answered. Today only adds to it: an unfinished day doesn't break the run.
import { localISO } from './model.js';

export const GOAL_DEFAULT = 10;
export const dailyGoal = v => Math.min(500, Math.max(1, Math.round(+v) || GOAL_DEFAULT));
export function streak(sessions, goal, now = new Date()) {
  const per = new Map();
  for (const s of sessions) for (const i of s.items || []) if (i.choice && i.at) { const d = localISO(new Date(i.at)); per.set(d, (per.get(d) || 0) + 1); }
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12), met = () => (per.get(localISO(day)) || 0) >= goal;
  const today = per.get(localISO(day)) || 0;
  let days = met() ? 1 : 0;
  for (day.setDate(day.getDate() - 1); met(); day.setDate(day.getDate() - 1)) days++;
  return { days, today };
}
