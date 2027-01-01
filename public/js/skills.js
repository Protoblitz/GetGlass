// Skill flashcards (#skills): one card per performance indicator, in the order past exams used them most, at the level someone is getting
// ready for first. The back shows how exams have asked about it. How each card went is the meta item "skills", one field per skill,
// { b: step, at }, so two devices can each save their own.
import { REPORT_BTN } from './report.js';
import { COMPETITION, countsIn, piLabel, scorable } from './model.js';
import { dayStart } from './scheduler.js';

export const WAIT = [0, 1, 3, 7, 16, 35, 90]; // days until a card comes back
export const GRADES = [['again', 'Again'], ['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']];
const top = WAIT.length - 1;
export const stepAfter = (was, g) => { const b = was?.b || 0; return g === 'again' ? 0 : g === 'hard' ? Math.max(1, Math.min(b, 2)) : Math.min(top, b + (g === 'easy' ? 2 : 1)); };
export const dueAt = s => dayStart(s.at, WAIT[Math.min(s.b, top)]);

// [{ pi, name, ia, all, here, qs }], most often tested first. all and here: past exams that used it, at any level and at this one.
export function skillDeck(questions, level = 'Association') {
  const mine = l => l === level || level === 'Association' && l === 'State', by = new Map();
  for (const q of questions) {
    if (!q.pi || !scorable(q) || !countsIn(q)) continue;
    if (!by.has(q.pi)) by.set(q.pi, { pi: q.pi, ia: q.ia, names: new Map(), all: new Set(), here: new Set(), qs: [] });
    const s = by.get(q.pi), name = piLabel(q.piText); if (name) s.names.set(name, (s.names.get(name) || 0) + 1); s.qs.push(q);
    for (const o of q.occurrences || []) if (o.sourceId) { s.all.add(o.sourceId); if (mine(o.level)) s.here.add(o.sourceId); }
  }
  const year = q => Math.max(0, ...(q.occurrences || []).map(o => +o.year || 0)), near = q => (q.occurrences || []).some(o => mine(o.level));
  return [...by.values()].filter(s => s.names.size).map(({ names, ...s }) => ({ ...s, name: [...names].sort((a, b) => b[1] - a[1])[0][0], all: s.all.size, here: s.here.size, qs: s.qs.sort((a, b) => near(b) - near(a) || year(b) - year(a)) }))
    .sort((a, b) => b.here - a.here || b.all - a.all || a.name.localeCompare(b.name));
}
export function examCounts(questions, level) { const all = new Set(), here = new Set(); for (const q of questions) for (const o of q.occurrences || []) if (o.sourceId && o.level) { all.add(o.sourceId); if (o.level === level || level === 'Association' && o.level === 'State') here.add(o.sourceId); } return { all: all.size, here: here.size }; }
// Cards that are due, then new ones, most often tested first.
export function roundOf(deck, saved, n = 20, now = Date.now()) {
  const due = deck.filter(c => saved?.[c.pi] && dueAt(saved[c.pi]) <= now).sort((a, b) => dueAt(saved[a.pi]) - dueAt(saved[b.pi])), fresh = deck.filter(c => !saved?.[c.pi]);
  return { due, fresh, list: [...due, ...fresh].slice(0, n) };
}

export function makeSkills(app) {
  const { S, $, main, esc, many, tabs } = app, MOST = 20;
  let R = null, shown = 30;
  const deck = () => skillDeck(app.questions(), COMPETITION.level), saved = () => S.meta.skills || {};
  const seen = (c, n) => [n.here && `${c.here} of ${n.here} past ${COMPETITION.level} exams`, `${c.all} of ${n.all} in all`].filter(Boolean).join(', ');
  function save(pi, g) { const v = { b: stepAfter(saved()[pi], g), at: Date.now() }; S.meta.skills = { ...S.meta.skills, id: 'skills', [pi]: v }; app.editMeta('skills', { [pi]: v }); }
  function view() {
    if (R && R.i < R.list.length) return card();
    const all = deck(), { due, fresh, list } = roundOf(all, saved(), MOST), n = examCounts(app.questions(), COMPETITION.level), done = R; R = null;
    const known = all.filter(c => saved()[c.pi]?.b >= 3).length;
    main.innerHTML = `
    <section class="band"><div class="wrap narrow">${tabs('flashcards')}
      <p class="lead">${done ? `Round done: ${many(done.n, 'card')}.` : `${all.length} skills DECA tests, with the ones on the most past exams first.`}</p>
      ${all.length ? `<dl class="props"><div><dt>To Review</dt><dd>${due.length}</dd></div><div><dt>New</dt><dd>${fresh.length}</dd></div><div><dt>Known Well</dt><dd>${known}</dd></div></dl>
      <p class="row"><button class="btn primary" id="deal" ${list.length ? '' : 'disabled'}>${list.length ? done ? 'Keep Going' : 'Start' : 'All done for today'}</button></p>
      <h2>Most Tested for ${COMPETITION.level}</h2>
      <ol class="most">${all.slice(0, shown).map(c => `<li><b>${esc(c.name)}</b><span>${esc(c.ia || '')}. On ${seen(c, n)}</span></li>`).join('')}</ol>${all.length > shown ? '<p><button class="link" id="more">Show More</button></p>' : ''}` : ''}
    </div></section>`;
    if ($('#deal')) $('#deal').onclick = () => { R = { list, i: 0, open: false, n: 0 }; card(); scrollTo(0, 0); };
    if ($('#more')) $('#more').onclick = () => { shown += 50; const y = scrollY; view(); scrollTo(0, y); };
  }
  function card() {
    const c = R.list[R.i], n = examCounts(app.questions(), COMPETITION.level), was = saved()[c.pi], say = g => { const d = WAIT[stepAfter(was, g)]; return d ? many(d, 'day') : 'today'; };
    main.innerHTML = `
    <section class="band"><div class="wrap narrow">
      <div class="qhead"><button id="out">Exit</button><span>${R.i + 1} of ${R.list.length}</span>${REPORT_BTN}</div>
      <div class="card"><p class="muted small">${esc(c.ia || '')}. On ${seen(c, n)}</p><h1 class="stem" tabindex="-1">${esc(c.name)}</h1>
      ${R.open ? `<div class="from"><p class="muted small">How exams have asked about it</p>${c.qs.slice(0, 2).map(q => `<div class="ask"><p>${esc(q.stem)}</p><p class="key">${esc(q.choices.find(x => x.key === q.answer)?.text || '')}</p>${q.explanation ? `<details><summary>Why</summary><p>${esc(q.explanation)}</p></details>` : ''}</div>`).join('')}</div>` : '<p class="muted">Explain it out loud, as if a judge asked. Then check.</p>'}</div>
      ${R.open ? `<div class="grades">${GRADES.map(([k, l]) => `<button class="btn${k === 'good' ? ' primary' : ''}" data-g="${k}">${l}<small>${say(k)}</small></button>`).join('')}</div>` : '<div class="act"><button class="btn primary" id="turn">Show Answer</button></div>'}
    </div></section>`;
    $('#out').onclick = () => { R = null; view(); scrollTo(0, 0); };
    $('#report').onclick = () => app.report(`skill:${c.pi}`, c.name);
    if ($('#turn')) $('#turn').onclick = () => { R.open = true; card(); $('[data-g="good"]').focus({ preventScroll: true }); };
    document.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
      save(c.pi, b.dataset.g); R.n++; if (b.dataset.g === 'again') R.list.push(c); // back at the end of this round
      R.i++; R.open = false; view(); scrollTo(0, 0); (main.querySelector('.stem') || main).focus({ preventScroll: true });
    });
  }
  function link() { const l = roundOf(deck(), saved()); return deck().length ? `<li><a href="#flashcards"><b>Skill Flashcards</b><span>${l.due.length ? `${l.due.length} to review` : `${l.fresh.length} new`}</span></a></li>` : ''; }
  return { view, link };
}
