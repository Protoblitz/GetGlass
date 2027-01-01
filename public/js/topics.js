// The Topic map, opened from Home, Questions and Progress: every topic on the exam, and the skills (performance indicators) inside it.
// Worked out from saved answers, so there is nothing extra to store. Linked copies of a question count once, by the latest answer.
import { BLUEPRINTS, ACTIVE_BLUEPRINT, IAS, countsIn, estAccuracy, historyHere, piLabel, scorable } from './model.js';

// Under ENOUGH answers a percentage is mostly luck, so the skill isn't judged yet.
export const ENOUGH = 3, STRONG = .8, CLOSE = .6;
export const standOf = (right, n) => !n ? 'new' : n < ENOUGH ? 'early' : right / n >= STRONG ? 'strong' : right / n >= CLOSE ? 'close' : 'weak';
const ORDER = ['weak', 'close', 'early', 'new', 'strong'];

// [{ ia, items, right, n, total, ids, s, gain, skills: [{ pi, name, right, n, total, ids, s }] }], the most to gain first.
// items: questions on the exam. gain: about how many of those are still being lost. Topics the exam leaves out come last.
export function topicMap(questions, sessions, level = 'Association') {
  const weight = BLUEPRINTS[ACTIVE_BLUEPRINT].levels[level], live = questions.filter(q => scorable(q) && countsIn(q)), byId = new Map(live.map(q => [q.id, q])), last = new Map();
  for (const a of historyHere(sessions, byId)) if (!a.blank) last.set(a.familyId, a);
  const blank = o => ({ ...o, right: 0, n: 0, ids: [], fams: new Set() }), topics = new Map(IAS.map(a => [a.name, blank({ ia: a.name, items: weight[a.name] || 0, skills: new Map() })]));
  for (const q of live) {
    const t = topics.get(q.ia); if (!t) continue;
    const pi = q.pi || ''; if (!t.skills.has(pi)) t.skills.set(pi, blank({ pi, names: new Map() }));
    const k = t.skills.get(pi), name = pi && piLabel(q.piText); if (name) k.names.set(name, (k.names.get(name) || 0) + 1);
    for (const x of [t, k]) { x.ids.push(q.id); if (x.fams.has(q.familyId)) continue; x.fams.add(q.familyId); const a = last.get(q.familyId); if (a) { x.n++; if (a.correct) x.right++; } }
  }
  const done = ({ fams, names, ...x }) => ({ ...x, total: fams.size, s: standOf(x.right, x.n) });
  return [...topics.values()].filter(t => t.ids.length).map(t => ({
    ...done(t), gain: t.items * (1 - estAccuracy(t.right, t.n)),
    skills: [...t.skills.values()].map(k => ({ ...done(k), name: [...k.names].sort((a, b) => b[1] - a[1])[0]?.[0] || (k.pi ? `Skill ${k.pi}` : 'Questions without a skill') }))
      .sort((a, b) => !a.pi - !b.pi || ORDER.indexOf(a.s) - ORDER.indexOf(b.s) || estAccuracy(a.right, a.n) - estAccuracy(b.right, b.n) || b.total - a.total),
  })).sort((a, b) => !a.items - !b.items || b.gain - a.gain || b.items - a.items);
}

export function makeTopics(app) {
  const { S, $, main, esc, many, scored, level, LEVEL_NAME } = app, FIRST = 3, SET = 10;
  const SAY = { weak: 'Needs work', close: 'Close', strong: 'Strong', early: 'Too early to say', new: 'Not tried' };
  const open = new Set(); let find = '';
  const score = x => x.n ? `${x.right} of ${x.n}` : '', exam = () => LEVEL_NAME[level()] || level();
  function view() {
    const map = topicMap(scored(), app.sessions(), level()), skills = map.flatMap(t => t.skills.filter(k => k.pi)), sum = s => skills.filter(k => k.s === s).length, first = map.filter(t => t.items).slice(0, FIRST);
    const practice = (x, label) => app.startSession({ mode: 'mixed', n: Math.min(SET, x.total), only: new Set(x.ids), label });
    main.innerHTML = `
    <section class="band"><div class="wrap">
      <h1>Topic Map</h1>
      <p class="lead">${many(map.length, 'topic')} and the ${many(skills.length, 'skill')} inside, with the most to gain on the ${esc(exam())} exam first.</p>
      <ul class="keys">${['weak', 'close', 'strong', 'early', 'new'].map(s => `<li><i class="cell ${s}"></i>${SAY[s]} <b>${sum(s)}</b></li>`).join('')}</ul>
      ${first.length ? `<h2>Work on These First</h2><ul class="list first3">${first.map((t, i) => `<li><button data-first="${i}"><b>${esc(t.ia)}</b><span>${t.n ? `${score(t)} right` : 'Not tried yet'}, ${t.items} of 100 on the exam</span></button></li>`).join('')}</ul>` : ''}
      <p class="row"><a class="btn small" href="#flashcards">Skill Flashcards</a><a class="btn small" href="#plan">Change Level</a></p>
      <h2 class="all">All Topics</h2>
      <input type="search" id="find" placeholder="Find a topic or skill" aria-label="Find a topic or skill" value="${esc(find)}">
      ${map.map((t, i) => `<section class="slip topic" data-t="${i}"><details class="fold" ${open.has(t.ia) ? 'open' : ''}><summary>${esc(t.ia)}<small>${t.items ? `${t.items} of 100 on the exam` : `Not on the ${esc(exam())} exam`}${t.n ? `, ${score(t)} right` : ''}</small><span class="cells" aria-hidden="true">${t.skills.filter(k => k.pi).map(k => `<i class="cell ${k.s}"></i>`).join('')}</span></summary>
        <ul class="tp">${t.skills.map((k, j) => `<li><button data-k="${i},${j}" aria-label="${esc(`${k.name}. ${SAY[k.s]}${k.n ? `, ${score(k)} right` : ''}. Practice ${many(Math.min(SET, k.total), 'question')}.`)}"><b>${esc(k.name)}</b><em class="st ${k.s}">${SAY[k.s]}</em><span>${score(k) || many(k.total, 'question')}</span></button></li>`).join('')}</ul></details><button class="btn small" data-go="${i}" aria-label="Practice ${esc(t.ia)}">Practice</button></section>`).join('')}
      <p class="muted" id="none" hidden>Nothing matches that.</p>
      <p class="muted small">Based on your latest answer to each question. A skill is judged after ${ENOUGH} answers: strong is ${STRONG * 100}% or better, close is ${CLOSE * 100}% or better.</p>
    </div></section>`;
    main.querySelectorAll('[data-first],[data-go]').forEach(b => b.onclick = () => { const t = b.dataset.go ? map[+b.dataset.go] : first[+b.dataset.first]; practice(t, t.ia); });
    main.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const [i, j] = b.dataset.k.split(',').map(Number), k = map[i].skills[j]; practice(k, k.pi ? k.name : map[i].ia); });
    // Searching opens what matches. Clearing it puts back what was open.
    const show = () => {
      const w = find.trim().toLowerCase(); let any = false;
      main.querySelectorAll('.topic').forEach(el => {
        const t = map[+el.dataset.t], all = !w || t.ia.toLowerCase().includes(w), hit = t.skills.map(k => all || k.name.toLowerCase().includes(w) || k.pi.toLowerCase() === w);
        el.hidden = !hit.some(Boolean); any ||= !el.hidden; el.querySelectorAll('li').forEach((li, j) => { li.hidden = !hit[j]; });
        el.querySelector('details').open = w ? !el.hidden : open.has(t.ia);
      });
      $('#none').hidden = any; main.querySelectorAll('.first3,.wrap>h2').forEach(el => { el.hidden = !!w; });
    };
    main.querySelectorAll('.topic summary').forEach(s => s.onclick = () => { if (find.trim()) return; const ia = map[+s.closest('.topic').dataset.t].ia; if (s.parentElement.open) open.delete(ia); else open.add(ia); });
    $('#find').oninput = e => { find = e.target.value; show(); };
    if (find) show();
  }
  // The row on Progress.
  function link() { const n = topicMap(scored(), app.sessions(), level()).flatMap(t => t.skills).filter(k => k.pi && k.s === 'weak').length; return `<li><a href="#topics"><b>Topic Map</b><span>${n ? `${many(n, 'skill')} to work on` : 'Every topic and skill'}</span></a></li>`; }
  return { view, link };
}
