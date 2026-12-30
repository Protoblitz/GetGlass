// The Mistakes page, opened from Progress, and the warm-up Home offers in the last week before State.
// Both are worked out from saved answers, so there is nothing extra to store. Linked copies of a question count once.
import { countsIn, evidence, historyHere, scorable, shuffle, standings } from './model.js';

// topics: what is still wrong, [{ ia, list: [{ q, choice, at, wrong, sure }] }], most mistakes first. fixed: how many missed
// ones have since been answered right. A right second try in the same set doesn't fix one, because the answer was just shown.
export function mistakes(questions, sessions) {
  const byId = new Map(questions.filter(q => scorable(q) && countsIn(q)).map(q => [q.id, q])), fam = new Map(), topics = new Map(); let fixed = 0;
  for (const a of historyHere(sessions, byId)) { if (!fam.has(a.familyId)) fam.set(a.familyId, []); fam.get(a.familyId).push(a); }
  for (const tries of fam.values()) {
    const last = tries[tries.length - 1], wrong = tries.filter(a => !a.correct).length;
    if (last.correct) { if (wrong) fixed++; continue; }
    const q = byId.get(last.qid), ia = q.ia || null; if (!topics.has(ia)) topics.set(ia, []);
    topics.get(ia).push({ q, choice: last.choice, at: last.at, wrong, sure: last.confidence === 'sure' });
  }
  const list = [...topics].map(([ia, l]) => ({ ia, list: l.sort((a, b) => b.sure - a.sure || b.wrong - a.wrong || b.at - a.at) }));
  return { topics: list.sort((a, b) => b.list.length - a.list.length || !a.ia - !b.ia), open: list.reduce((n, t) => n + t.list.length, 0), fixed };
}

// A short set shared evenly between the weakest topics: what was missed, then what was shaky, then new, then the rest.
// Anything already answered today goes last.
export const WARM = { days: 7, topics: 3, n: 10 };
export function warmup(questions, sessions, weak, now = Date.now()) {
  const stand = standings(questions, sessions), today = new Date(now).setHours(0, 0, 0, 0), seen = new Set(), done = new Set();
  const famOf = new Map(questions.map(q => [q.id, q.familyId])); for (const a of evidence(sessions)) if (a.at >= today) done.add(famOf.get(a.qid));
  const rank = q => ['missed', 'shaky', 'new'].indexOf(stand.get(q.id).s) + 1 || 4, order = q => rank(q) + (done.has(q.familyId) ? 9 : 0);
  const open = shuffle(questions.filter(scorable)).sort((a, b) => order(a) - order(b)).filter(q => !seen.has(q.familyId) && seen.add(q.familyId));
  const lists = weak.slice(0, WARM.topics).map(ia => open.filter(q => q.ia === ia)).filter(l => l.length), out = [];
  while (out.length < WARM.n && lists.some(l => l.length)) for (const l of lists) if (l.length && out.length < WARM.n) out.push(l.shift().id);
  return out;
}

export function makeMistakes(app) {
  const { S, $, main, esc, many, noArea, scored } = app, MOST = 20;
  const text = (q, k) => esc((q.choices.find(c => c.key === k) || {}).text || k);
  const item = ({ q, choice, wrong, sure }) => {
    const more = [sure && 'You were sure', wrong > 1 && `Missed ${wrong} times`].filter(Boolean).join('. ');
    return `<li><p>${esc(q.stem)}</p><p class="yours">${choice ? `You picked: ${text(q, choice)}` : 'You left it blank on a test'}</p><p class="key">Answer: ${text(q, q.answer)}${q.answerStatus === 'claude' ? ' <span class="muted">(unofficial answer)</span>' : ''}</p>${more ? `<p class="muted">${more}</p>` : ''}${q.explanation ? `<details><summary>Why</summary><p>${esc(q.explanation)}</p></details>` : ''}</li>`;
  };
  // The first topic starts open; after that, whatever was opened or closed stays that way until the page is reloaded.
  const shut = new Map();
  function view() {
    const m = mistakes(scored(), app.sessions());
    const practice = (list, label) => app.startSession({ mode: 'mixed', n: Math.min(MOST, list.length), only: new Set(list.map(x => x.q.id)), label });
    main.innerHTML = `
    <section class="band"><div class="wrap narrow">
      <h1>Mistakes</h1>
      <p class="lead">${m.open ? `${m.open.toLocaleString()} to fix${m.fixed ? `, ${m.fixed.toLocaleString()} fixed so far` : ''}.` : m.fixed ? `All ${m.fixed.toLocaleString()} fixed.` : 'Nothing here yet. Questions you miss show up on this page.'}</p>
      ${m.open ? `<p class="muted">Get one right in a new set and it leaves this page.</p>${m.topics.length > 1 ? `<p class="row"><button class="btn primary" id="fixall">${m.open > MOST ? `Practice ${MOST} of them` : `Practice all ${m.open}`}</button></p>` : ''}` : `<p><a class="btn primary" href="#practice">Practice</a></p>`}
      ${m.topics.map((t, i) => { const name = esc(t.ia || noArea), n = Math.min(MOST, t.list.length); return `<section class="slip"><details class="fold" data-i="${i}" ${(shut.has(t.ia) ? !shut.get(t.ia) : !i) ? 'open' : ''}><summary>${name}<small>${t.list.length}</small></summary><ul>${t.list.map(item).join('')}</ul></details><button class="btn small" data-fix="${i}" aria-label="Practice ${many(n, 'mistake')} in ${name}">Practice${t.list.length > MOST ? ` ${MOST}` : ''}</button></section>`; }).join('')}
    </div></section>`;
    if ($('#fixall')) $('#fixall').onclick = () => practice(m.topics.flatMap(t => t.list), 'Mistakes');
    main.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { const t = m.topics[+b.dataset.fix]; practice(t.list, `Mistakes, ${t.ia || noArea}`); });
    main.querySelectorAll('[data-i]').forEach(d => d.ontoggle = () => shut.set(m.topics[+d.dataset.i].ia, !d.open));
  }
  // The row on Progress.
  function link() { const m = mistakes(scored(), app.sessions()); return m.open || m.fixed ? `<li><a href="#mistakes"><b>Mistakes</b><span>${m.open ? `${m.open.toLocaleString()} to fix` : 'All fixed'}</span></a></li>` : ''; }
  return { view, link };
}
