// When something should be reviewed and how likely it is to be answered right. Pure functions, no storage or page.
// The rest of the site uses only next() and recall() for memory, so another method (such as FSRS) can take their place.
import { STUDY } from './study-config.js';

const DAY = 864e5;
export const dayStart = (t, plus = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime(); };
const daysTo = (from, to) => Math.round((dayStart(to) - dayStart(from)) / DAY);

// Longest gap allowed with this many days until the exam. No exam, or one that is over, uses the plain limit.
export function capDays(left) {
  const c = STUDY.cap; if (left === null || left <= 0) return c.noExam;
  const along = Math.min(1, Math.max(0, (left - c.nearDays) / (c.farDays - c.nearDays)));
  return Math.max(1, Math.round(left * (c.near + (c.far - c.near) * along)));
}

// state: { stability, at (last review), due, days (different days right in a row, guesses not counted), mastered,
//          check (day of the extra check after being sure but wrong, else null) }. null means never answered.
// answer: { correct, confidence: 'sure' | 'unsure' | 'guess' | null, at }. Not asked (tests, older answers) counts as unsure.
// exam: first day of the exam in milliseconds, or null.
export function next(state, { correct, confidence, at }, exam = null) {
  const sameDay = !!state && dayStart(state.at) === dayStart(at), guess = confidence === 'guess', how = confidence === 'sure' ? 'sure' : 'unsure';
  if (sameDay && correct && !guess) return state; // only remembering on another day counts
  let { stability = 0, days = 0, check = null, right = false } = state || {};
  if (!correct) { stability = STUDY.reset; days = 0; if (confidence === 'sure') check = dayStart(at, STUDY.sureWrongCheck); }
  else if (guess) stability = STUDY.reset;
  else {
    stability = right ? stability * STUDY.grow[how] : STUDY.first[how]; right = true; days++;
    if (check && at >= check) check = null;
  }
  const left = exam === null ? null : daysTo(at, exam);
  let due = dayStart(at, Math.max(1, Math.min(Math.round(stability), capDays(left))));
  if (check) due = Math.min(due, Math.max(check, dayStart(at, 1)));
  if (left > 0) due = Math.min(due, left > 1 ? dayStart(exam, -1) : dayStart(exam));
  return { stability, days, check, right, at, due, mastered: days >= STUDY.masteredDays };
}

// Chance it is still remembered: 90% after `stability` days.
export const recall = (state, now) => 0.9 ** (Math.max(0, now - state.at) / DAY / state.stability);
// Chance of a right answer from skill and difficulty, never below blind guessing.
export const chance = (skill, difficulty, choices) => 1 / choices + (1 - 1 / choices) / (1 + Math.exp(difficulty - skill));
export const stepSize = n => Math.max(STUDY.kMin, STUDY.k / (1 + STUDY.kFade * n));
// Every input runs from 0 to 1.
export const priority = ({ risk, weakness, weight, confidentError }) => { const w = STUDY.weights; return w.risk * risk + w.weakness * weakness + w.exam * weight + w.confidentError * confidentError; };
