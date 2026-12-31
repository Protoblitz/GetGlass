// Study plan and finished days. Pure, like model.js, so it can be unit-tested.
//
// Two saved items hold it, both in the "meta" collection:
//   plan     what the person chose: { history: [{ from, target, days }] }, where from can be a day still to come
//            history keeps earlier choices, so changing the plan today never changes what past days were asked for.
//            Older ones may also hold "rewards" and "look", from parts Jaiden dropped. They stay saved and are ignored.
//   glasses  finished days: { log: { '2026-12-26': { done } } }. The name, any "xp" and "got" (milestones) in it are
//            left over from things Jaiden dropped. Saved items keep them.
// The log can also be worked out from saved answers. Saving it only keeps it from ever going down.
import { STUDY } from './study-config.js';
import { next, dayStart } from './scheduler.js';
import { COMPETITION, DUPLICATES, difficulty, examLevels, historyHere, localISO, repeated, scorable } from './model.js';

const DAY = 864e5, C = STUDY.plan;
export const TARGETS = { light: 0.5, medium: 0.75, full: 1 };
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const local = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export const examStart = () => local(COMPETITION.startDate);
const iso = t => localISO(new Date(t));
const weightOf = (days, t) => { const d = new Date(t).getDay(); return !days.includes(d) ? 0 : d === 0 || d === 6 ? C.weekend : 1; };

// What goes into the plan. pick: { exams: ['District', 'ICDC', 'Duplicates'], diff: { ICDC: ['hard'] } }. A question is in if it
// belongs to any picked group at a difficulty picked for that group; no difficulty picked means any. No group picked means every
// question, and diff.all then narrows by difficulty. It applies to the whole plan, so it is read from the latest choice.
export const GROUPS = ['District', 'Association', 'ICDC', DUPLICATES];
export const pickOf = plan => { const p = plan?.history?.[plan.history.length - 1]?.pick; return { exams: p?.exams || [], diff: p?.diff || {} }; };
export const groupsOf = (q, repeats) => [...new Set(examLevels(q).map(l => l === 'State' ? 'Association' : l)), ...(repeats.has(q.familyId) ? [DUPLICATES] : [])];
export function planned(questions, plan, ratings) {
  const { exams, diff } = pickOf(plan), any = (g, q) => !diff[g]?.length || diff[g].includes(difficulty(q, ratings));
  if (!exams.length) return diff.all?.length ? questions.filter(q => any('all', q)) : questions;
  const repeats = repeated(questions);
  return questions.filter(q => { const mine = groupsOf(q, repeats); return exams.some(g => mine.includes(g) && any(g, q)); });
}

// The choice that held on a given day, or null for none.
export function choiceOn(plan, t) {
  const day = iso(t), h = (plan?.history || []).filter(x => x.from <= day).pop();
  return h && TARGETS[h.target] ? h : null;
}
// A plan picked to begin on a later day, or null.
export function coming(plan, now = Date.now()) { const h = choiceOn(plan, now) ? null : (plan?.history || []).find(x => x.from > iso(now)); return h && TARGETS[h.target] ? h : null; }
// Begins the plan on another day, and forgets what days before it asked for. Finished days stay finished.
export const startOn = (plan, from, now = Date.now()) => { const c = choiceOn(plan, now) || coming(plan, now); return c ? { ...plan, id: 'plan', history: [{ target: c.target, days: c.days, ...(c.pick && { pick: c.pick }), from }] } : plan; };
// The day the plan began or begins, or null.
export const beginsOn = plan => (plan?.history || []).find(x => TARGETS[x.target])?.from || null;
// Sets today's choice, or changes the one that is coming. A second change on the same day replaces the first.
export function choose(plan, change, now = Date.now()) {
  const next = coming(plan, now), day = next ? next.from : iso(now), was = next || choiceOn(plan, now) || { target: null, days: ALL_DAYS };
  const pick = plan?.history?.[plan.history.length - 1]?.pick; // kept even while no plan is running
  return { ...plan, id: 'plan', history: [...(plan?.history || []).filter(x => x.from < day), { target: was.target, days: was.days, ...(pick && { pick }), ...change, from: day }] };
}

// One day's share. Whatever is left to try is spread over the study days left, so a missed day just makes the
// rest a little bigger. Reviews get at most as many places as new ones, or a small floor once those run low.
//   tried, due: as they stood when the day began
export function shareOf({ target, days }, { total, tried, due, day, exam = examStart() }) {
  const want = Math.ceil(total * TARGETS[target]), left = Math.max(0, want - tried), w = day < exam ? weightOf(days, day) : 0;
  let sum = 0; for (let t = day; t < exam; t = dayStart(t, 1)) sum += weightOf(days, t);
  const fresh = w ? Math.min(left, Math.ceil(left * w / sum)) : 0, review = w ? Math.min(due, Math.max(fresh, C.reviewFloor * w)) : 0;
  return { fresh, review, goal: fresh + review, want, left, off: !w };
}
// The next n days if every one is finished. Reviews are the most there could be.
export function ahead(choice, { total, tried, now = Date.now(), n = 7, exam = examStart() }) {
  const out = []; let t = dayStart(now);
  for (let i = 0; i < n && t < exam; i++, t = dayStart(t, 1)) {
    const s = shareOf(choice, { total, tried, due: Infinity, day: t, exam }); tried += s.fresh;
    out.push({ day: t, fresh: s.fresh, goal: s.goal, off: s.off });
  }
  return out;
}

// Walks through every answer in order and works out each day: what was asked for, what was done, and whether it was finished.
// Days with a plan and no answers are in there too, so a missed one shows. The day a plan began is never a missed one.
export function progress(all, sessions, plan, glasses, now = Date.now(), ratings = null) {
  const questions = planned(all, plan, ratings); // only what was put in the plan counts, here and toward each day
  const byId = new Map(questions.map(q => [q.id, q])), live = new Set(questions.filter(scorable).map(q => q.familyId));
  const exam = examStart(), today = dayStart(now), fam = new Map(), days = {}, total = live.size;
  const att = historyHere(sessions, byId).filter(a => live.has(a.familyId));
  const open = day => {
    const c = choiceOn(plan, day); if (!c) return null;
    let due = 0; for (const s of fam.values()) if (s.due <= day) due++;
    return { ...shareOf(c, { total, tried: fam.size, due, day, exam }), tried: fam.size, due, fresh0: 0, review0: 0, seen: new Set() };
  };
  let cur = null, at = null;
  const close = () => { if (!cur) return; const done = cur.fresh0 + cur.review0, k = iso(at);
    days[k] = { goal: cur.goal, done, full: !!glasses?.log?.[k]?.done || (cur.goal > 0 && done >= cur.goal), off: cur.off, first: !choiceOn(plan, dayStart(at, -1)), tried: cur.tried }; };
  // Moves on to a day, stopping at every day in between that had a plan.
  const began = beginsOn(plan), start = began ? local(began) : Infinity;
  const moveTo = day => { for (let d = Math.min(day, at === null ? start : Math.max(start, dayStart(at, 1))); d <= day; d = dayStart(d, 1)) { close(); at = d; cur = open(d); } };
  for (const a of att) {
    const day = Math.min(today, dayStart(a.at)); // a device with a fast clock
    if (day !== at) moveTo(day);
    const was = fam.get(a.familyId);
    if (cur && !a.blank && !cur.seen.has(a.familyId)) {
      cur.seen.add(a.familyId); if (was) cur.review0++; else cur.fresh0++;
    }
    fam.set(a.familyId, next(was || null, a, exam));
  }
  if (at !== today) moveTo(today);
  close();

  // Study days in a row, up to yesterday, with nothing done, and what today would have asked for if they had been finished.
  let missed = null;
  if (cur?.goal) {
    const gone = []; for (let d = dayStart(today, -1); ; d = dayStart(d, -1)) { const x = days[iso(d)]; if (!x || x.done || x.full || x.first) break; if (x.goal) gone.unshift(d); }
    if (gone.length) {
      let tried = days[iso(gone[0])].tried; for (const day of gone) tried += shareOf(choiceOn(plan, day), { total, tried, due: 0, day, exam }).fresh;
      missed = { n: gone.length, from: shareOf(choiceOn(plan, now), { total, tried, due: cur.due, day: today, exam }).goal, to: cur.goal };
    }
  }

  // Never less than what was already noted down.
  const log = { ...glasses?.log };
  for (const [d, x] of Object.entries(days)) if (x.full && !log[d]?.done) log[d] = { ...log[d], done: true };
  const t = cur && { goal: cur.goal, fresh: cur.fresh, review: cur.review, off: cur.off, freshDone: cur.fresh0, reviewDone: cur.review0, done: cur.fresh0 + cur.review0 };
  if (t && glasses?.log?.[iso(today)]?.done && t.done) t.goal = Math.min(t.goal, t.done) || t.done; // finished stays finished, even if the plan changes later today
  if (t) {
    let dueNow = 0; for (const s of fam.values()) if (s.due <= now) dueNow++;
    t.left = Math.max(0, t.goal - t.done);
    const unseen = total - fam.size;
    t.reviewLeft = Math.min(t.left, dueNow, Math.max(0, t.review - t.reviewDone)); t.freshLeft = Math.min(unseen, t.left - t.reviewLeft);
    t.reviewLeft = Math.min(dueNow, t.left - t.freshLeft); t.full = t.goal > 0 && t.left === 0;
    if (!t.freshLeft && !t.reviewLeft) t.left = 0;
  }
  // Before the plan begins: its first day, if nothing more is answered until then.
  const soon = coming(plan, now), first = soon && local(soon.from); let dueThen = 0; if (soon) for (const s of fam.values()) if (s.due <= first) dueThen++;
  return {
    coming: soon && { ...soon, day: first, ...shareOf(soon, { total, tried: fam.size, due: dueThen, day: first, exam }) },
    choice: choiceOn(plan, now), total, tried: fam.size, want: cur?.want ?? 0, today: t, missed, days, log,
    daysDone: Object.values(log).filter(d => d.done).length, daysLeft: Math.round((exam - today) / DAY),
  };
}

// How one day went, for the calendar: full, part, missed, off, or null for nothing to say. Today isn't missed until it is over.
export function dayState(p, key, today = iso(Date.now())) {
  const d = p.days[key]; if (!d) return p.log[key]?.done ? 'full' : null;
  return d.full ? 'full' : d.done && d.goal ? 'part' : d.off ? 'off' : d.goal && !d.first && key < today ? 'missed' : null;
}

// What should be saved under "glasses", or null if it is already there.
export function toSave(glasses, p) {
  const doc = { ...glasses, id: 'glasses', log: p.log };
  const same = (a, b) => { const ka = Object.keys(a || {}), kb = Object.keys(b || {}); return ka.length === kb.length && ka.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k])); };
  return same(glasses?.log, doc.log) ? null : doc;
}
// Two copies of "glasses" from two devices: a day finished on either one counts.
export function joinGlasses(a, b) {
  const log = { ...a?.log }; for (const [d, x] of Object.entries(b?.log || {})) log[d] = { ...log[d], ...x, ...((x.done || log[d]?.done) && { done: true }) };
  return { id: 'glasses', log, got: { ...b?.got, ...a?.got } };
}
