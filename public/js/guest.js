// Guest mode: the sample questions without an account. Everything a guest does stays in this browser, in a store of its own
// that never talks to the server, until they sign in to a new account.
import { openStore, forgetDevice } from './store.js';

const KEY = 'study-guest';
export const GUEST = { guest: true, email: 'guest', admin: false }; // no @, so it can't be anyone's account
export const isGuest = () => localStorage.getItem(KEY) === '1';
export const setGuest = on => on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY);

// What a guest has done with the samples: each question's latest first try.
export function guestScore(questions, sessions) {
  const last = new Map(), ids = new Set(questions.map(q => q.id));
  for (const i of sessions.flatMap(s => s.items || []).filter(i => !i.retry && ids.has(i.qid)).sort((a, b) => a.at - b.at)) last.set(i.qid, i);
  const tries = [...last.values()], topics = new Map();
  for (const q of questions) { const i = last.get(q.id); if (!i) continue; const r = topics.get(q.ia) || [0, 0]; r[1]++; if (i.correct) r[0]++; topics.set(q.ia, r); }
  return { total: questions.length, answered: tries.length, right: tries.filter(i => i.correct).length, topics: [...topics] };
}

// Moves a guest's questions and answers into the account that just signed in, but only a new one: someone's own progress should
// not get samples mixed in. The page can close at any point: everything is saved in one go, and a move that was saved but not
// tidied up is recognized by its sets and finished on the next visit. Gives back 'moved', 'kept' (the account already has things) or null (nothing to move).
export async function moveGuest(store) {
  if (!isGuest()) return null;
  const from = await openStore(GUEST.email, { local: true });
  let did = null;
  try {
    const got = await Promise.all(['questions', 'sources', 'sessions'].map(async c => [c, await from.all(c)]));
    if (got[2][1].some(s => s.items?.length)) {
      const have = new Set((await store.all('sessions')).map(s => s.id)), done = got[2][1].every(s => have.has(s.id));
      const isNew = !have.size && !(await store.all('questions')).length;
      if (isNew) await store.putTogether(got.flatMap(([c, docs]) => docs.map(d => [c, d])));
      did = isNew || done ? 'moved' : 'kept';
    }
  } finally { from.close(); }
  if (did === 'moved' && await store.settle()) return null; // Keep the only saved copy if sync failed.
  if (did === 'moved') await forgetDevice(GUEST.email); // only once every answer is written to the account's own copy
  setGuest(false);
  return did;
}

// Another tab signed in or erased the answers: this one follows, instead of taking answers it can no longer save.
export const followTabs = () => addEventListener('storage', e => { if (e.key === KEY && !e.newValue) location.reload(); });

export function makeGuest({ S, $, main, esc, many, questions, sessions, confirmInline, waitingSets, resumeSet, startSession, trySamples, forgetHere }) {
  const go = () => { const open = waitingSets()[0]; if (open) resumeSet(open.id); else if (!questions().length) trySamples(20); else startSession({ mode: 'mixed', n: 20, label: 'Sample questions' }); };
  const keep = () => `<div class="panel keep"><h2>Keep your progress</h2>
    <p>Your answers are saved only in this browser. If you clear it or switch devices, they're gone. Sign in with Google and they move into your new account, where you can follow a daily plan and challenge friends.</p>
    <p><a class="btn" href="#signin">Sign in</a></p></div>`;
  function view() {
    const g = guestScore(questions(), sessions()), open = waitingSets()[0];
    main.innerHTML = `<section class="band"><div class="wrap narrow">
      <h1>${g.answered ? `${g.right} of ${g.answered} right` : 'Sample questions'}</h1>
      <p class="lead">${!g.answered ? 'Twenty questions written for this site, with explanations.' : g.answered < g.total ? `${many(g.total - g.answered, 'question')} left to try.` : `You've tried all ${g.total}.`}</p>
      <p class="row"><button class="btn primary" id="go">${open ? 'Keep going' : g.answered ? 'Practice again' : 'Start'}</button></p>
      ${g.topics.length ? `<h2>By topic</h2><div class="bars">${g.topics.map(([k, [c, n]]) => `<div class="brow"><span>${esc(k || 'No topic')}</span><span class="track"><i style="width:${c / n * 100}%"></i></span><b>${c}/${n}</b></div>`).join('')}</div>` : ''}
      ${keep()}
      <p><button class="link" id="wipe">Erase my answers and leave</button></p>
    </div></section>`;
    $('#go').onclick = go;
    $('#wipe').onclick = e => { if (confirmInline(e.target, "Click again. This can't be undone")) forgetHere(); };
  }
  return { view, keep, start: () => trySamples(20) };
}
