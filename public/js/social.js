// People (#members is the owner's account list): a list of those who turned their public profile on,
// and each person's page at #people/username. Also the owner's list of reported questions (#reports).
// Nothing is shared until someone turns it on, and only signed-in people can see it.
import { api } from './store.js';
import { flame, tier } from './flair.js';
import { LOGO_PICTURE } from './profile.js';

export const whoCode = () => { const u = new URLSearchParams(location.search).get('u') || ''; return /^[a-z0-9_.]{3,20}$/.test(u) ? u : ''; };
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export function makeSocial({ S, $, main, esc, toast, challenge, card }) {
  let name = '', find = '';
  const page = html => { main.innerHTML = `<section class="band"><div class="wrap narrow">${html}</div></section>`; };
  const why = e => e.status === 0 ? 'This needs internet.' : e.message;
  const picture = (c, cls = '') => PHOTO.test(c.photo || '') ? `<img class="avatar ${cls}" src="${c.photo}" alt="">` : `<span class="avatar ${cls}" aria-hidden="true">${LOGO_PICTURE}</span>`;
  const view = () => name ? person() : list();

  async function list() {
    page(`<h1>People</h1><div id="mine" class="callout"></div>
      <input type="search" id="pfind" placeholder="Search by name or username" aria-label="Search people" value="${esc(find)}">
      <ul class="people" id="plist" aria-live="polite"><li class="muted">Loading…</li></ul>`);
    let turn = 0;
    const load = async () => {
      const mine = ++turn;
      try {
        const { list } = await api('GET', '/people?q=' + encodeURIComponent(find)); if (mine !== turn || !$('#plist')) return;
        $('#plist').innerHTML = list.length ? list.map(p => `<li><a href="#people/${esc(p.username)}">${picture(p.card)}<span><b>${esc(p.card.name || p.username)}</b><small>@${esc(p.username)}${p.card.event ? ' · ' + esc(p.card.event) : ''}</small></span><em>${flame(p.card.streak)}${p.card.streak}</em></a></li>`).join('')
          : `<li class="muted">${find ? 'Nobody matches that.' : 'Nobody is listed yet.'}</li>`;
      } catch (e) { if ($('#plist')) $('#plist').innerHTML = `<li class="muted">${esc(why(e))}</li>`; }
    };
    let wait; $('#pfind').oninput = e => { find = e.target.value.trim(); clearTimeout(wait); wait = setTimeout(load, 250); };
    load();
    try {
      const me = await api('GET', '/me/card'); if (!$('#mine')) return;
      $('#mine').innerHTML = `<label class="switch"><span><b>Show Me in People</b><small>Signed-in people see your name, picture, bio, event, streak and answer count. Never your email, answers or notes.</small></span><input type="checkbox" role="switch" id="wpub" ${me.public ? 'checked' : ''}></label>${me.username ? (me.public ? `<p class="small"><a href="#people/${esc(me.username)}">See your public profile</a></p>` : '') : '<p class="small muted">Choose a <a href="#profile">username</a> first.</p>'}`;
      if (me.public) api('POST', '/me/card', { public: true, card: card() }).catch(() => {}); // keep it current
      $('#wpub').onchange = async e => {
        try { await api('POST', '/me/card', { public: e.target.checked, card: card() }); toast('Saved.'); list(); }
        catch (x) { e.target.checked = !e.target.checked; toast(why(x), true); }
      };
    } catch (e) { if ($('#mine')) $('#mine').textContent = why(e); }
  }
  async function person() {
    const want = name;
    page('<p><a href="#people">← People</a></p><div id="who" role="status"><p class="muted">Loading…</p></div>');
    try {
      const d = await api('GET', '/u?name=' + encodeURIComponent(want)); if (want !== name || !$('#who')) return;
      const c = d.card;
      $('#who').innerHTML = `<div class="who">${picture(c, 'big')}<div><h1>${esc(c.name || d.username)}</h1><p class="muted">@${esc(d.username)}${c.event ? ` <span class="pill event">${esc(c.event)}</span>` : ''}</p></div></div>
        ${c.bio ? `<p class="bio">${esc(c.bio)}</p>` : ''}
        <div class="flamecard f-${tier(c.streak).key}">${flame(c.streak, 'huge')}<div><p class="name">${c.streak} day streak</p><p class="muted">${tier(c.streak).name}</p></div></div><ul class="stats"><li><b>${c.answered.toLocaleString()}</b><span>answered</span></li></ul>
        ${c.badges.length ? `<p class="chips">${c.badges.map(b => `<span class="pill">${esc(b)}</span>`).join('')}</p>` : ''}
        ${d.you ? '<p><a class="btn" href="#profile">Edit Your Profile</a></p>' : '<p><button class="btn primary" id="dare">Challenge</button></p>'}`;
      if ($('#dare')) $('#dare').onclick = () => challenge(d.username);
    } catch (e) { if (want === name && $('#who')) $('#who').textContent = why(e); }
  }
  async function reports() {
    page('<h1>Reports and Feedback</h1><div id="rlist"><p class="muted">Loading…</p></div>');
    try {
      const { list } = await api('GET', '/reports'); if (!$('#rlist')) return;
      $('#rlist').innerHTML = list.length ? `<ul class="missed">${list.map(r => { const fed = r.qid.startsWith('feedback:'); return `<li>${fed ? `<b>${esc(r.stem)}:</b> ${esc(r.reason)}` : esc(r.stem)}<br><span class="muted small">${fed ? 'Feedback' : esc(r.reason)} · ${esc(r.email || 'Guest')}${fed ? '' : ` · ${esc(r.qid)}`}</span><br><button class="btn small" data-done="${r.id}">Done</button></li>`; }).join('')}</ul>` : '<p class="muted">Nothing reported.</p>';
      document.querySelectorAll('[data-done]').forEach(b => b.onclick = async () => { try { await api('POST', '/reports/done', { id: b.dataset.done }); reports(); } catch (e) { toast(why(e), true); } });
    } catch (e) { toast(why(e), true); }
  }
  return { view, reports, open: u => { name = u; } };
}
