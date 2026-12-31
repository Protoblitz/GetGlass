import { api } from './store.js';

// Only an explicit choice on this browser enables offline account recovery.
const OFFLINE = 'study-me', SESSION = 'study-session', ACTIVE = 'study-active', PENDING = 'study-logout';
const IDLE = 60 * 60 * 1000;
export const pendingLogout = () => localStorage.getItem(PENDING);
export const currentSession = () => localStorage.getItem(SESSION);
export function offlineAccount() {
  try {
    const me = JSON.parse(localStorage.getItem(OFFLINE));
    if (me?.remember === true && me.session && me.session === currentSession() && !pendingLogout()) return me;
  } catch { /* an unreadable preference requires a fresh sign-in */ }
  return null;
}

export function startDevice(me) {
  if (me.remember) localStorage.setItem(OFFLINE, JSON.stringify(me));
  else localStorage.removeItem(OFFLINE);
  if (!me.remember) localStorage.setItem(ACTIVE, String(Date.now()));
  else localStorage.removeItem(ACTIVE);
  localStorage.setItem(SESSION, me.session);
}

export function clearDevice() {
  for (const key of [OFFLINE, ACTIVE, 'study-out', 'study-set', 'study-test', 'study-clock', 'study-look', SESSION]) localStorage.removeItem(key);
  sessionStorage.removeItem('study-challenge');
}

export async function finishLogout() {
  const session = pendingLogout();
  if (!session) return true;
  try {
    await api('POST', '/logout', { session }, 4000);
    if (pendingLogout() === session) localStorage.removeItem(PENDING);
    return !pendingLogout();
  } catch { return false; }
}

export function lockDevice(session) {
  if (session) localStorage.setItem(PENDING, session);
  clearDevice();
}

export function expired() {
  return Date.now() - Number(localStorage.getItem(ACTIVE) || 0) >= IDLE;
}

// Check elapsed time again after sleep. Background syncing never extends a login.
export function watchDevice(me, leave, lock, warn) {
  let timer, ping = 0, warned = false;
  function check() {
    if (pendingLogout() || currentSession() !== me.session) { clearTimeout(timer); leave(); return false; }
    if (me.remember) return true;
    clearTimeout(timer);
    const left = IDLE + Number(localStorage.getItem(ACTIVE)) - Date.now();
    if (!(left > 0)) { lock(); return false; }
    if (left <= 60000 && !warned) { warned = true; warn(); }
    timer = setTimeout(check, left > 60000 ? left - 60000 : left);
    return true;
  }
  function activity(e) {
    if (!e.isTrusted || !check()) return;
    const now = Date.now();
    if (now - Number(localStorage.getItem(ACTIVE)) < 1000) return;
    warned = false;
    localStorage.setItem(ACTIVE, String(now));
    if (now - ping < 30000) return;
    ping = now;
    api('POST', '/activity', { session: me.session }, 5000).catch(e => {
      if (e.status === 401 || e.status === 409) leave();
      else ping = 0;
    });
  }
  addEventListener('storage', e => {
    if (e.key === ACTIVE) warned = false;
    if (e.key === null || [OFFLINE, SESSION, ACTIVE, PENDING].includes(e.key)) check();
  });
  addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
  if (!me.remember) {
    for (const kind of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(kind, activity, { capture: true, passive: true });
    addEventListener('pagehide', e => { if (e.persisted) leave(); });
  }
  return check();
}
