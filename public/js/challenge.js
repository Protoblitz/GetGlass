// Friend challenges (#challenge, opened from the Test page or a friend's link, /?c=CODE). Ten questions written for this site, the
// same ones for everyone with the link, scored by the server. They are kept apart from practice: nothing here is a session.
import { api } from './store.js';
import { OWN } from './samples.js';

const KEY = 'study-challenge';
// A code from a friend's link, taken out of the address once so a reload doesn't bring it back.
export const linkCode = () => { const c = new URLSearchParams(location.search).get('c') || ''; return /^[A-Za-z0-9_-]{12}$/.test(c) ? c : ''; };

export function makeChallenge({ S, $, main, esc, many, toast, letter, editMeta, confirmInline }) {
  const BY = new Map(OWN.map(q => [q.id, q])), top = () => scrollTo(0, 0);
  let R = null, code = '', sendTo = ''; // R: the round being played { code, by, ids, i, answers }
  const keep = () => { try { if (!S.me?.remember) return; R ? sessionStorage.setItem(KEY, JSON.stringify(R)) : sessionStorage.removeItem(KEY); } catch (e) { /* private window */ } };
  const page = html => { main.innerHTML = `<section class="band"><div class="wrap narrow">${html}</div></section>`; };
  const here = () => location.hash === '#challenge';
  const link = c => `${location.origin}/?c=${c}`;
  const nameBox = () => `<label class="lbl">Your Name for This <input type="text" id="nick" maxlength="20" autocomplete="nickname" value="${esc(S.meta.settings.nick || '')}"></label>
    <p class="muted small">People with the link see this name and your score, nothing else. It doesn't change your progress.</p>`;
  function nick() {
    const v = $('#nick').value.replace(/\s+/g, ' ').trim(); if (!v) { toast('Type a name first', true); $('#nick').focus(); return ''; }
    if (v !== S.meta.settings.nick) { S.meta.settings.nick = v; editMeta('settings', { nick: v }); }
    return v;
  }
  const open = c => { code = c; view(); top(); };
  const copy = async c => { try { await navigator.clipboard.writeText(link(c)); toast('Link copied. Send it to a friend.'); } catch (e) { toast('Copy this link: ' + link(c)); } };
  const failed = e => { if (here()) page(`<h1>Challenge a Friend</h1><p class="note bad">${esc(e.status === 0 ? 'Challenges need internet.' : e.message)}</p><p class="row"><button class="btn" id="again">Try Again</button><a class="btn" href="#mock-tests">Back</a></p>`); if ($('#again')) $('#again').onclick = () => open(e.status === 404 ? '' : code); };

  async function view() {
    // The account is assigned after the challenge module is created.
    if (!R && S.me.remember) {
      try { R = JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { /* no previous round */ }
    }
    if (R && (!code || code === R.code)) return play();
    page('<p class="muted">Loading…</p>'); const want = code;
    try { const d = await api('GET', want ? '/challenge?c=' + want : '/challenges'); if (here() && want === code) want ? board(d) : list(d.list); } catch (e) { failed(e); }
  }
  function list(l) {
    page(`<h1>Challenge a Friend</h1><p class="lead">You both answer the same ten questions, then compare scores.</p>
      ${nameBox()}<label class="lbl">Send It to a Username <input type="text" id="cto" maxlength="21" autocapitalize="none" spellcheck="false" placeholder="Optional" value="${esc(sendTo)}"></label><p class="row"><button class="btn primary" id="make">New Challenge</button></p>
      ${l.length ? `<h2>Your Challenges</h2><ul class="list">${l.map(c => `<li><button data-c="${esc(c.code)}"><b>${c.yours ? 'Yours' : `From ${esc(c.by)}`}, ${new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</b><span>${c.mine == null ? 'Not played yet' : `You got ${c.mine}`}, ${many(c.players, 'player')}</span></button></li>`).join('')}</ul>` : ''}`);
    document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => open(b.dataset.c));
    $('#make').onclick = async () => { const name = nick(); if (!name) return; $('#make').disabled = true; try { const { code: made } = await api('POST', '/challenge', { name, to: $('#cto').value.trim() }); const sent = (S.meta.settings.sent || 0) + 1; S.meta.settings.sent = sent; editMeta('settings', { sent }); open(made); } catch (e) { toast(e.status === 0 ? 'Challenges need internet.' : e.message, true); if ($('#make')) $('#make').disabled = false; } };
  }
  function board(d) {
    const done = d.mine != null;
    page(`<h1>${d.yours ? 'Your challenge' : `Challenge from ${esc(d.by)}`}</h1>
      ${done ? `<p class="lead">You got ${d.mine} of ${d.ids.length}.</p><ul class="scores">${d.scores.map(s => `<li${s.you ? ' class="you"' : ''}><b>${esc(s.name)}${s.you ? ' (you)' : ''}</b><span>${s.score} of ${d.ids.length}</span></li>`).join('')}</ul>${d.scores.length < 2 ? '<p class="muted">Nobody else has played yet.</p>' : ''}`
        : `<p class="lead">${d.ids.length} questions, no time limit. ${d.players ? `${many(d.players, 'person').replace('persons', 'people')} played already. You see the scores when you're done.` : 'Your first try is the one that counts.'}</p>${nameBox()}`}
      <p class="row">${done ? '' : '<button class="btn primary" id="play">Start</button>'}<button class="btn${done ? ' primary' : ''}" id="share">Copy Link</button><button class="btn" id="all">All Challenges</button></p>
      ${done ? `<h2>The Questions</h2><ul class="missed">${d.ids.map(id => BY.get(id)).filter(Boolean).map(q => { const a = d.answers?.[q.id], t = k => esc(q.choices.find(c => c.key === k)?.text || ''); return `<li>${esc(q.stem)}${a !== q.answer ? `<br><span class="yours">You chose: ${t(a) || 'nothing'}</span>` : ''}<br><span class="key">Answer: ${t(q.answer)}</span><br><span class="muted small">${esc(q.explanation)}</span></li>`; }).join('')}</ul>` : ''}`);
    $('#share').onclick = () => copy(d.code); $('#all').onclick = () => open('');
    if ($('#play')) $('#play').onclick = () => {
      if (d.ids.some(id => !BY.has(id))) return toast('Reload the page to get the newest version first.', true);
      const name = nick(); if (!name) return; R = { code: d.code, name, ids: d.ids, i: 0, answers: {} }; keep(); play(); top();
    };
  }
  function play() {
    if (R.i >= R.ids.length) return send();
    const q = BY.get(R.ids[R.i]); if (!q) { R = null; keep(); return view(); }
    document.body.classList.add('studying');
    page(`<div class="qhead"><button id="out">Exit</button><span>${R.i + 1} of ${R.ids.length}</span></div><h1 class="stem" tabindex="-1">${esc(q.stem)}</h1>
      <div class="choices">${q.choices.map((c, i) => `<button class="choice${R.pick === c.key ? ' picked' : ''}" data-k="${c.key}" aria-pressed="${R.pick === c.key}">${letter(i)}<span>${esc(c.text)}</span></button>`).join('')}</div>
      <div class="act"><button class="btn primary" id="next" ${R.pick ? '' : 'disabled'}>${R.i + 1 < R.ids.length ? 'Next Question' : 'See scores'}</button></div>`);
    document.querySelectorAll('.choice').forEach(b => b.onclick = () => { R.pick = b.dataset.k; keep(); play(); $(`.choice[data-k=${R.pick}]`).focus({ preventScroll: true }); });
    $('#out').onclick = () => { if (!confirmInline($('#out'), 'Click again to stop. Your answers so far are lost')) return; code = R.code; R = null; keep(); document.body.classList.remove('studying'); view(); };
    $('#next').onclick = () => { R.answers[q.id] = R.pick; delete R.pick; R.i++; keep(); play(); top(); $('.stem')?.focus({ preventScroll: true }); };
  }
  async function send() {
    document.body.classList.remove('studying'); page('<p class="muted">Sending your answers…</p>');
    try { const d = await api('POST', '/challenge/play', { code: R.code, name: R.name, answers: R.answers }); code = R.code; R = null; keep(); if (here()) board(d); }
    catch (e) {
      if (e.status === 404) { R = null; keep(); code = ''; return failed(e); }
      if (!here()) return; page(`<h1>Not Sent Yet</h1><p class="note bad">${esc(e.status === 0 ? 'You seem to be offline. Your answers are kept in this tab.' : e.message)}</p><p><button class="btn primary" id="again">Try Again</button></p>`); $('#again').onclick = send;
    }
  }
  return { view, open: c => { code = c; }, to: u => { sendTo = u; code = ''; } };
}
