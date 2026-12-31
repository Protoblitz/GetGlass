// What people choose to share: a public profile (#who), and, for the site owner, reported questions (#reports).
// Nothing is shared until someone turns it on, and only signed-in people can look anyone up.
import { api } from './store.js';

export const whoCode = () => { const u = new URLSearchParams(location.search).get('u') || ''; return /^[a-z0-9_]{3,20}$/.test(u) ? u : ''; };

export function makeSocial({ S, $, main, esc, toast, editMeta, card }) {
  let name = '';
  const page = html => { main.innerHTML = `<section class="band"><div class="wrap narrow">${html}</div></section>`; };
  const fail = e => toast(e.status === 0 ? 'This needs internet.' : e.message, true);
  async function view() {
    page(`<h1>Find someone</h1><label class="lbl">Username <input type="text" id="wname" maxlength="21" autocapitalize="none" spellcheck="false" value="${esc(name)}"></label><p><button class="btn primary" id="wgo">Look up</button></p><div id="wout" role="status"></div>
      <h2>Your public profile</h2><p class="muted">When on, signed-in people who know your username see your name, bio, streak and answer count. Never your email, answers or notes.</p>
      <label class="switch"><span><b>Public profile</b></span><input type="checkbox" role="switch" id="wpub" disabled></label><p id="wlink" class="muted small"></p>`);
    const look = async () => {
      name = $('#wname').value.trim().replace(/^@/, '').toLowerCase(); if (!name) return;
      try {
        const d = await api('GET', '/u?name=' + encodeURIComponent(name)); if (!$('#wout')) return;
        const c = d.card;
        $('#wout').innerHTML = `<h2>${esc(c.name || '@' + d.username)}</h2><p class="muted">@${esc(d.username)}</p>${c.bio ? `<p>${esc(c.bio)}</p>` : ''}<p>${c.streak} day streak · ${c.answered.toLocaleString()} answered</p>${c.badges.length ? `<p class="chips">${c.badges.map(b => `<span class="pill">${esc(b)}</span>`).join('')}</p>` : ''}`;
      } catch (e) { if ($('#wout')) $('#wout').textContent = e.message; }
    };
    $('#wgo').onclick = look; $('#wname').onkeydown = e => { if (e.key === 'Enter') look(); };
    if (name) look();
    const link = u => { if ($('#wlink')) $('#wlink').textContent = u ? `${location.origin}/?u=${u}` : ''; };
    try {
      const me = await api('GET', '/me/card'); if (!$('#wpub')) return;
      $('#wpub').disabled = false; $('#wpub').checked = me.public; link(me.public && me.username);
      if (me.public) api('POST', '/me/card', { public: true, card: card() }).catch(() => {}); // keep the numbers current
      $('#wpub').onchange = async e => {
        try { const r = await api('POST', '/me/card', { public: e.target.checked, card: card() }); link(r.public && r.username); toast('Saved.'); }
        catch (x) { e.target.checked = !e.target.checked; fail(x); }
      };
    } catch (e) { fail(e); }
  }
  async function reports() {
    page('<h1>Reported questions</h1><div id="rlist"><p class="muted">Loading…</p></div>');
    try {
      const { list } = await api('GET', '/reports'); if (!$('#rlist')) return;
      $('#rlist').innerHTML = list.length ? `<ul class="missed">${list.map(r => `<li>${esc(r.stem)}<br><span class="muted small">${esc(r.reason)} · ${esc(r.email)} · ${esc(r.qid)}</span><br><button class="btn small" data-done="${r.id}">Done</button></li>`).join('')}</ul>` : '<p class="muted">Nothing reported.</p>';
      document.querySelectorAll('[data-done]').forEach(b => b.onclick = async () => { try { await api('POST', '/reports/done', { id: b.dataset.done }); reports(); } catch (e) { fail(e); } });
    } catch (e) { fail(e); }
  }
  return { view, reports, open: u => { name = u; } };
}
