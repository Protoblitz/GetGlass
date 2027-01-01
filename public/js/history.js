// History (#history): every practice set and mock test, with a way to delete each one.
export function makeHistory({ S, main, esc, many, confirmInline, isTest, scoreOf, open, drop }) {
  const day = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const row = (what, more, actions) => `<li><span><b>${esc(what)}</b><small>${esc(more)}</small></span>${actions}</li>`;
  const button = (kind, id, text, label) => `<button type="button" class="btn small" data-${kind}="${esc(id)}" aria-label="${esc(label)}">${text}</button>`;
  function line(s) {
    const test = isTest(s), answered = (s.items || []).filter(i => i.choice), right = answered.filter(i => i.correct).length;
    const name = s.label || (test ? 'Mock Test' : 'Practice Set'), when = day(s.startedAt);
    const sc = test && s.endedAt ? scoreOf(s) : null;
    const more = [when, !s.endedAt ? 'Unfinished' : sc ? `${sc.k} of ${sc.of} right (${sc.pct}%)` : `${right} of ${many(answered.length, 'answer')} right`].join(' · ');
    return row(name, more, button('open', s.id, s.endedAt ? 'View' : 'Resume', `${s.endedAt ? 'View' : 'Resume'} ${name}, ${when}`) + button('drop', s.id, 'Delete', `Delete ${name}, ${when}`));
  }
  function view() {
    const all = [...S.sessions.values()].filter(s => s.items?.length || s.marks).sort((a, b) => b.startedAt - a.startedAt);
    const section = (title, list, none) => `<h2>${title} <span class="muted small">${list.length}</span></h2>${list.length ? `<ul class="past">${list.map(line).join('')}</ul>` : `<p class="muted">${none}</p>`}`;
    main.innerHTML = `<section class="band"><div class="wrap narrow"><h1>History</h1>
      <p class="muted">Deleting a set or test also removes its answers from your stats and streak. Badges you have earned stay.</p>
      ${section('Mock Tests', all.filter(isTest), 'No mock tests yet.')}
      ${section('Practice Sets', all.filter(s => !isTest(s)), 'No practice sets yet.')}
    </div></section>`;
    const on = (kind, fn) => main.querySelectorAll(`[data-${kind}]`).forEach(b => b.onclick = () => fn(b.getAttribute(`data-${kind}`), b));
    on('open', id => open(S.sessions.get(id)));
    const again = () => { const y = scrollY; view(); scrollTo(0, y); };
    on('drop', (id, b) => { if (confirmInline(b, 'Tap again to delete')) drop(id).then(again); });
  }
  return { view };
}
