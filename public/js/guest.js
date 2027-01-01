// Guest mode: studying without an account. Everything a guest does stays in this browser, in a store of its own
// that never talks to the server, until they sign in to a new account.
import { openStore, forgetDevice } from './store.js';

const KEY = 'study-guest';
export const GUEST = { guest: true, email: 'guest', admin: false }; // no @, so it can't be anyone's account
export const isGuest = () => localStorage.getItem(KEY) === '1';
export const setGuest = on => on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY);

// Moves a guest's questions and answers into the account that just signed in, but only a new one: someone's own progress should
// not get samples mixed in. The page can close at any point: everything is saved in one go, and a move that was saved but not
// tidied up is recognized by its sets and finished on the next visit. Gives back 'moved', 'kept' (the account already has things) or null (nothing to move).
export async function moveGuest(store) {
  if (!isGuest()) return null;
  const from = await openStore(GUEST.email, { local: true });
  let did = null;
  try {
    const got = await Promise.all(['questions', 'sources', 'sessions', 'meta'].map(async c => [c, await from.all(c)]));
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

export function makeGuest({ main, questions, startSession, trySamples }) {
  const keep = () => `<div class="panel keep"><h2>Keep Your Progress</h2>
    <p>Your answers are saved only in this browser. If you clear it or switch devices, they're gone. Sign in with Google and they move into your new account, which syncs and adds friends and chapters.</p>
    <p><a class="btn" href="#signin">Sign In</a></p></div>`;
  // The pages that are about other people, so they need to know who you are.
  const wall = () => { main.innerHTML = `<section class="band"><div class="wrap narrow"><h1>Sign In to Use This</h1><p class="lead">Friends, challenges and chapters need an account. Everything else works without one.</p><p><a class="btn primary" href="#signin">Sign In</a></p></div></section>`; };
  // A first visit opens on twenty questions. Without the bank (no server), the samples stand in.
  const start = () => questions().length ? startSession({ mode: 'mixed', n: 20, label: 'First 20 questions' }) : trySamples(20);
  return { wall, keep, start };
}
