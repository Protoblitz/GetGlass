// Key terms (#cards, opened from Progress): flashcards of the marketing terms in the questions someone missed.
// The terms and meanings are in terms.js, the same for everyone. Which ones to show is worked out here from the wording of each missed
// question, so it works for any import and nothing about it is saved. Only how each card went is: the meta item "cards", with one
// field per term, { b: step, at }, so two devices or tabs can each save their own terms.
import { countsIn, historyHere, normText, scorable } from './model.js';
import { dayStart } from './scheduler.js';
import { TERMS } from './terms.js';

const WAIT = [0, 1, 3, 7, 21]; // days until a card comes back, by how many times in a row it was known
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A term also matches with -s, -es or -ies at its end.
const form = w => /[^aeiou]y$/.test(w) ? esc(w.slice(0, -1)) + '(?:y|ies)' : esc(w) + '(?:s|es)?';
const WORDS = TERMS.flatMap(t => [t.name, ...t.other].map(n => [normText(n), t])).sort((a, b) => b[0].length - a[0].length);
const FIND = new RegExp(`\\b(${WORDS.map(([w]) => form(w)).join('|')})\\b`, 'g');
const byForm = new Map(); for (const [w, t] of WORDS) for (const f of [w, w + 's', w + 'es', w.replace(/y$/, 'ies')]) if (!byForm.has(f)) byForm.set(f, t);
// The terms in a text. Longer ones come first, so "market segmentation" isn't also "segmentation".
export const termsIn = text => new Set([...normText(text).matchAll(FIND)].map(m => byForm.get(m[1])).filter(Boolean));

// One card per term, from every question missed at least once. Terms in the right answer or the answer picked matter most,
// then those in the question. The other choices are left out: they weren't part of the mistake.
//   { term, q: the question to show, picked, n: how many missed questions have it }
export function deck(questions, sessions) {
  const byId = new Map(questions.filter(q => scorable(q) && countsIn(q)).map(q => [q.id, q])), missed = new Map(), cards = new Map();
  for (const a of historyHere(sessions, byId)) if (!a.correct) missed.set(a.familyId, a);
  for (const a of missed.values()) {
    const q = byId.get(a.qid), of = k => q.choices.find(c => c.key === k)?.text || '';
    const main = termsIn(`${of(q.answer)} . ${of(a.choice)}`), rest = termsIn(q.stem);
    for (const t of new Set([...main, ...rest])) {
      const w = main.has(t) ? 3 : 1, c = cards.get(t.name) || { term: t, n: 0, w: 0, best: 0, at: 0 };
      c.n++; c.w += w; if (w > c.best || w === c.best && a.at > c.at) Object.assign(c, { best: w, at: a.at, q, picked: a.choice });
      cards.set(t.name, c);
    }
  }
  return [...cards.values()].sort((a, b) => b.w - a.w || b.at - a.at);
}
export const cardKey = name => 't ' + name;
export const isDue = (saved, name, now = Date.now()) => { const s = saved?.[cardKey(name)]; return !s || dayStart(s.at, WAIT[Math.min(s.b, WAIT.length - 1)]) <= now; };
export const after = (was, knew, now = Date.now()) => ({ b: knew ? Math.min((was?.b || 0) + 1, WAIT.length - 1) : 0, at: now });

export function makeCards(app) {
  const { S, $, main, many } = app, html = app.esc, MOST = 20;
  let R = null; // the round: { list, i, open, knew, again }
  const cards = () => deck(app.questions(), app.sessions()), due = l => l.filter(c => isDue(S.meta.cards, c.term.name));
  const cap = s => s[0].toUpperCase() + s.slice(1), names = c => cap(c.term.name);
  function save(name, knew) {
    const k = cardKey(name), v = after(S.meta.cards?.[k], knew); S.meta.cards = { ...S.meta.cards, id: 'cards', [k]: v };
    app.editMeta('cards', { [k]: v });
  }
  function view() {
    if (R && R.i < R.list.length) return card();
    const all = cards(), now = due(all), done = R; R = null;
    main.innerHTML = `
    <section class="band"><div class="wrap narrow">
      <h1>Key terms</h1>
      ${done ? `<p class="lead">${done.knew} of ${done.list.length} known.${done.again ? ` The other ${done.again === 1 ? 'one comes' : `${done.again} come`} back today.` : ''}</p>` : `<p class="lead">${all.length ? `${many(all.length, 'term')} from questions you missed${now.length ? `, ${now.length} ready now` : ''}.` : 'Terms from questions you miss show up here.'}</p>`}
      <p class="row">${now.length ? `<button class="btn primary" id="deal">${done ? 'Keep going' : 'Start'}</button>` : all.length ? '<button class="btn" id="deal">Go through them again</button>' : '<a class="btn primary" href="#practice">Practice</a>'}${done ? '<a class="btn" href="#progress">Done</a>' : ''}</p>
      ${all.length ? `<details class="fold"><summary>All terms<small>${all.length}</small></summary><dl class="terms">${[...all].sort((a, b) => a.term.name.localeCompare(b.term.name)).map(c => `<dt>${html(names(c))}</dt><dd>${html(c.term.means)}</dd>`).join('')}</dl></details>` : ''}
    </div></section>`;
    if ($('#deal')) $('#deal').onclick = () => { R = { list: (now.length ? now : all).slice(0, MOST), i: 0, open: false, knew: 0, again: 0 }; card(); scrollTo(0, 0); };
  }
  function card() {
    const c = R.list[R.i], text = k => c.q.choices.find(x => x.key === k)?.text;
    main.innerHTML = `
    <section class="band"><div class="wrap narrow">
      <div class="qhead"><button id="out">Exit</button><span>${R.i + 1} of ${R.list.length}</span></div>
      <div class="card"><h1 class="stem" tabindex="-1">${html(names(c))}</h1>
      ${R.open ? `<p class="means">${html(c.term.means)}</p><div class="from"><p class="muted small">From a question you missed</p><p>${html(c.q.stem)}</p><p class="key">Answer: ${html(text(c.q.answer) || '')}</p></div>` : '<p class="muted">Say what it means, then check.</p>'}</div>
      <div class="act">${R.open ? '<button class="btn" id="no">Didn\'t know it</button><button class="btn primary" id="yes">Knew it</button>' : '<button class="btn primary" id="turn">Show meaning</button>'}</div>
    </div></section>`;
    $('#out').onclick = () => { R = null; view(); scrollTo(0, 0); };
    const next = knew => { save(c.term.name, knew); knew ? R.knew++ : R.again++; R.i++; R.open = false; view(); scrollTo(0, 0); (main.querySelector('.stem') || main).focus({ preventScroll: true }); };
    if (R.open) { $('#yes').onclick = () => next(true); $('#no').onclick = () => next(false); }
    else $('#turn').onclick = () => { R.open = true; card(); $('#yes').focus({ preventScroll: true }); };
  }
  // The row on Progress.
  function link() { const all = cards(), n = due(all).length; return all.length ? `<li><a href="#cards"><b>Key terms</b><span>${n ? `${n} to go over` : 'All done for now'}</span></a></li>` : ''; }
  return { view, link };
}
