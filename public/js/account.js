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

// What DECA is, what the site does, and one question to answer right there. No account is asked for first.
const DEMO = { q: 'A bakery gives a free cookie to anyone who buys a coffee this weekend. What kind of promotion is this?', right: 1, choices: ['Publicity', 'Sales promotion', 'Personal selling', 'Institutional advertising'], why: 'A short-term extra that gets people to buy now is sales promotion. Publicity is unpaid news coverage, and personal selling is a conversation between a seller and a customer.' };
const FEATURES = [
  ['Exam Practice', '3,202 Marketing cluster questions. Check an answer and see right away if it is right.'],
  ['Mock Tests', 'Timed 100-question tests, with your results broken down by topic.'],
  ['Roleplay', 'Plan, present and score yourself the way a judge would.'],
  ['Your Plan', 'Enter your competition date and get a daily amount to study until then.'],
];
function homePage() {
  main.innerHTML = `<div class="land">
    <div class="top"><p class="mark">${logo()}GetGlass</p><a class="btn" href="#signin">Sign In</a></div>
    <section class="hero"><h1>Your Next Trophy Starts Here</h1><p class="sub">Study for DECA competition: practice the cluster exam, rehearse roleplays and learn the performance indicators.</p>
      <div class="go"><p class="try"><a class="btn primary" href="#try">Start Practicing</a></p></div><p class="fine">No account needed to try 20 sample questions.</p></section>
    <section class="demo" aria-label="Try a question"><p class="muted small">Try One · Promotion</p><h2>${DEMO.q}</h2>
      <div class="picks">${DEMO.choices.map((c, i) => `<button type="button" class="btn" data-demo="${i}"><b>${'ABCD'[i]}</b>${c}</button>`).join('')}</div><p class="why" role="status"></p></section>
    <section><h2>What You Can Do</h2><div class="feats">${FEATURES.map(([t, d]) => `<div><h3>${t}</h3><p>${d}</p></div>`).join('')}</div><p class="muted small">Sign in with Google, free, to use all of it and keep your progress.</p></section>
    <section><h2>New to DECA?</h2><p>DECA is a student organization for marketing, finance, hospitality and management. At competition you usually take a multiple-choice exam and act out business roleplays in front of a judge. Do well at districts and you move on to state, then to the International Career Development Conference (ICDC).</p></section>
    <footer class="fine">Not made or endorsed by DECA.</footer></div>`;
  main.querySelectorAll('[data-demo]').forEach(b => b.onclick = () => {
    const right = +b.dataset.demo === DEMO.right;
    main.querySelectorAll('[data-demo]').forEach((x, i) => { x.disabled = true; x.classList.toggle('right', i === DEMO.right); x.classList.toggle('wrong', x === b && !right); });
    main.querySelector('.demo .why').innerHTML = `<b>${right ? 'Correct.' : 'Not quite.'}</b> ${DEMO.why} <a href="#try">Try 20 more</a>`;
  });
}

// Resolves with {email, admin} once someone is in, or with GUEST.
export function askSignIn() {
  return new Promise(res => {
    const draw = () => {
      const home = location.hash !== '#signin' && !linkCode() && !joinCode();
      if (location.hash === '#try' && !linkCode() && !joinCode()) setGuest(true);
      if (home && isGuest()) { // also the way back from the sign-in page
        removeEventListener('hashchange', draw); document.body.classList.remove('signed-out', 'home');
        history.replaceState(null, '', '#home'); return res(GUEST);
      }
      document.body.classList.add('signed-out'); // no header: the page shows the logo itself
      document.body.classList.toggle('home', home);
      if (home) homePage();
      else signInPage(me => { removeEventListener('hashchange', draw); document.body.classList.remove('signed-out'); history.replaceState(null, '', '#home'); res(me); });
    };
    addEventListener('hashchange', draw);
    draw();
  });
}

function signInPage(done) {
  main.innerHTML = `<section class="signin">${logo()}<h1>Sign In</h1><p class="lead">${joinCode() ? 'Your advisor invited you to a chapter. Sign in to join.' : linkCode() ? 'A friend sent you a challenge: ten questions, same for both of you.' : 'Practice exam questions and review the explanations. Your progress syncs across devices.'}</p>${isGuest() ? '<p class="muted">Your guest answers move into your account if it is new.</p>' : ''}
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
  page(`<h1>Members</h1><p class="lead">Anyone with a Google account can sign in. Everyone who has is listed here, and you can block someone. You can't see anyone's answers.</p>
    <p class="muted">If someone can't sign in to their old account, check that it's really them, then press Relink. The next Google account that signs in with that address within 7 days gets the account and everything saved in it.</p>
    <p><button class="btn" id="copysite">Copy Site Link</button></p>
    <div id="plist"><p class="muted">Loading…</p></div>`);
  $('#copysite').onclick = async () => { try { await navigator.clipboard.writeText(location.origin); toast('Link copied'); } catch (e) { toast('Copy this address: ' + location.origin); } };
  async function draw() {
    const { members } = await api('GET', '/members');
    const box = $('#plist'); if (!box) return;
    box.innerHTML = `<h2>${members.filter(m => m.active).length === 1 ? '1 person' : members.filter(m => m.active).length + ' people'}</h2><ul class="people">${members.map(m => `<li data-email="${esc(m.email)}">
      <div><b>${esc(m.email)}</b> ${m.admin ? '<span class="pill">You run this site</span>' : !m.active ? '<span class="pill bad">Blocked</span>' : m.joined ? '' : '<span class="pill warn">Hasn\'t signed in yet</span>'} ${m.relink ? '<span class="pill warn">Waiting to relink</span>' : ''}
      <span class="muted small">${m.joined ? `Last here ${ago(m.lastSeen)} · ${m.sessions} practice set${m.sessions === 1 ? '' : 's'} and test${m.sessions === 1 ? '' : 's'}` : ''}</span></div>
      ${m.admin ? '' : `<div class="row">${m.active ? `<button class="btn small ghost" data-act="${m.relink ? 'cancel' : 'relink'}">${m.relink ? 'Cancel relink' : 'Relink'}</button><button class="btn small ghost" data-act="block">Block</button>` : '<button class="btn small" data-act="back">Unblock</button><button class="btn small ghost" data-act="delete">Delete Their Data</button>'}</div>`}</li>`).join('')}</ul>`;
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
