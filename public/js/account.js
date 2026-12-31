// Signing in with Google, and the owner's list of people who have.
import { api } from './store.js';
import { linkCode } from './challenge.js';
import { joinCode } from './chapter.js';
import { GUEST, isGuest, setGuest } from './guest.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = $('#main');
const page = html => { main.innerHTML = `<section class="band"><div class="wrap narrow auth">${html}</div></section>`; };

let google = null;
const loadGoogle = () => google ||= new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => res(globalThis.google.accounts.id); s.onerror = () => { google = null; rej(new Error('Google sign-in could not load. Check your connection or ad blocker, then reload.')); };
  document.head.appendChild(s);
});

// Before signing in there are two pages: the homepage, and #signin behind its button. #try opens the samples as a guest.
const logo = () => $('.brand .logo').outerHTML;

// Resolves with {email, admin} once someone is in, or with GUEST.
export function askSignIn() {
  return new Promise(res => {
    const draw = () => {
      const home = location.hash !== '#signin' && !linkCode() && !joinCode();
      if (location.hash === '#try' && !linkCode() && !joinCode()) setGuest(true);
      if (home && isGuest()) { // also the way back from the sign-in page
        removeEventListener('hashchange', draw); document.body.classList.remove('signed-out', 'home');
        history.replaceState(null, '', '#today'); return res(GUEST);
      }
      document.body.classList.add('signed-out'); // no header: the page shows the logo itself
      document.body.classList.toggle('home', home);
      if (home) main.innerHTML = `<section class="hero"><p class="mark">${logo()}GetGlass</p>
        <div class="pitch"><h1>See you on stage</h1><p class="sub">Practice for the DECA Marketing Cluster Exam. Answer a question, then see why it's right.</p>
          <div class="go"><a class="btn primary" href="#signin">Start Studying</a><p class="try"><a class="btn" href="#try">Try without an account</a></p></div>
          <p class="fine">Free with a Google account.</p></div>
        <figure class="peek" aria-label="Example of a practice question"><figcaption>Example question</figcaption>
          <p class="ask1">Which of these is an example of price bundling?</p>
          <ul><li><b>A</b>A coupon for one dollar off shampoo</li><li class="yes"><b>B</b>A burger, fries and drink sold for one price</li><li><b>C</b>A store matching a rival's price</li><li><b>D</b>A free sample handed out at the door</li></ul>
          <p class="because"><strong>Why it's right:</strong> bundling sells several items together for a single price.</p></figure>
        <p class="legal">Not made or endorsed by DECA.</p></section>`;
      else signInPage(me => { removeEventListener('hashchange', draw); document.body.classList.remove('signed-out'); history.replaceState(null, '', '#today'); res(me); });
    };
    addEventListener('hashchange', draw);
    draw();
  });
}

function signInPage(done) {
  main.innerHTML = `<section class="signin">${logo()}<h1>Sign in</h1><p class="lead">${joinCode() ? 'Your advisor invited you to a chapter. Sign in to join.' : linkCode() ? 'A friend sent you a challenge: ten questions, same for both of you.' : 'Practice exam questions and review the explanations. Your progress syncs across devices.'}</p>${isGuest() ? '<p class="muted">Your guest answers move into your account if it is new.</p>' : ''}
    <label class="remember"><input type="checkbox" id="remember"> Remember me on this device and let me study offline</label>
    <p class="muted" id="privacy-note">Leave this off on shared computers. After an hour of inactivity, you’ll need to sign in again.</p>
    <div id="gbtn"></div><p class="formmsg" id="signmsg" role="alert"></p></section>`;
  const remember = $('#remember');
  remember.onchange = () => {
    $('#privacy-note').textContent = remember.checked
      ? 'Use only on a personal device. Anyone using this browser can open your saved work offline.'
      : 'Leave this off on shared computers. After an hour of inactivity, you’ll need to sign in again.';
  };
  const say = t => { const m = $('#signmsg'); if (m) m.textContent = t; };
  (async () => {
    const { clientId, nonce } = await api('GET', '/signin');
    if (!clientId) return say('Google sign-in isn\'t set up yet.');
    const g = await loadGoogle();
    if (!$('#gbtn')) return; // went back to the homepage meanwhile
    g.initialize({ client_id: clientId, nonce, auto_select: false, callback: async r => {
      say('');
      if (!remember.isConnected) return;
      try {
        const { me, session, remember: saved } = await api('POST', '/login', { credential: r.credential, remember: remember.checked });
        done({ ...me, session, remember: saved });
      }
      catch (e) { say(e.message); }
    } });
    const chosen = document.documentElement.dataset.theme, dark = chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    // Google draws this button; a solid one stands out on either background.
    g.renderButton($('#gbtn'), { theme: dark ? 'outline' : 'filled_blue', size: 'large', text: 'signin_with', shape: 'rectangular', logo_alignment: 'center', width: 300 });
  })().catch(e => say(e.message));
}

const ago = t => {
  if (!t) return 'not yet';
  const d = Math.floor((Date.now() - new Date(t)) / 864e5);
  return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

export async function viewPeople(toast) {
  page(`<h1>People</h1><p class="lead">Anyone with a Google account can sign in. Everyone who has is listed here, and you can block someone. You can't see anyone's answers.</p>
    <p class="muted">If someone can't sign in to their old account, check that it's really them, then press Relink. The next Google account that signs in with that address within 7 days gets the account and everything saved in it.</p>
    <p><button class="btn" id="copysite">Copy site link</button></p>
    <div id="plist"><p class="muted">Loading…</p></div>`);
  $('#copysite').onclick = async () => { try { await navigator.clipboard.writeText(location.origin); toast('Link copied'); } catch (e) { toast('Copy this address: ' + location.origin); } };
  async function draw() {
    const { members } = await api('GET', '/members');
    const box = $('#plist'); if (!box) return;
    box.innerHTML = `<h2>${members.filter(m => m.active).length === 1 ? '1 person' : members.filter(m => m.active).length + ' people'}</h2><ul class="people">${members.map(m => `<li data-email="${esc(m.email)}">
      <div><b>${esc(m.email)}</b> ${m.admin ? '<span class="pill">You run this site</span>' : !m.active ? '<span class="pill bad">Blocked</span>' : m.joined ? '' : '<span class="pill warn">Hasn\'t signed in yet</span>'} ${m.relink ? '<span class="pill warn">Waiting to relink</span>' : ''}
      <span class="muted small">${m.joined ? `Last here ${ago(m.lastSeen)} · ${m.sessions} practice set${m.sessions === 1 ? '' : 's'}` : ''}</span></div>
      ${m.admin ? '' : `<div class="row">${m.active ? `<button class="btn small ghost" data-act="${m.relink ? 'cancel' : 'relink'}">${m.relink ? 'Cancel relink' : 'Relink'}</button><button class="btn small ghost" data-act="block">Block</button>` : '<button class="btn small" data-act="back">Unblock</button><button class="btn small ghost" data-act="delete">Delete their data</button>'}</div>`}</li>`).join('')}</ul>`;
    box.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const email = b.closest('li').dataset.email, a = b.dataset.act;
      if (a !== 'back' && a !== 'cancel' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = a === 'delete' ? 'Click again: this can\'t be undone' : a === 'relink' ? 'Click again to relink' : 'Click again to block'; return; }
      b.disabled = true;
      try { await api('POST', '/members/' + ({ back: 'unblock', cancel: 'relink' }[a] || a), { email, ...(a === 'cancel' && { cancel: true }) }); await draw(); }
      catch (e) { toast(e.message, true); b.disabled = false; }
    });
  }
  try { await draw(); } catch (e) { $('#plist').innerHTML = `<p class="note bad">${esc(e.message)}</p>`; }
}
