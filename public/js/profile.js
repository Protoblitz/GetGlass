// The profile: who you are, your numbers, and how the app looks and behaves for you. Every choice is saved in settings,
// so it follows you to each device. The account and data panels come after it.
import { COMPETITION } from './model.js';
import { streak, dailyGoal } from './streak.js';

export const FACES = ['', '🏆', '🚀', '🎯', '⚡', '🌟', '📈', '🦊', '🐼'];
export const ACCENTS = [['', 'Blue'], ['green', 'Green'], ['purple', 'Purple'], ['orange', 'Orange'], ['pink', 'Pink']];
const SIZES = [['', 'Normal'], ['big', 'Large'], ['bigger', 'Larger']];
const STARTS = [['', 'Home'], ['practice', 'Practice'], ['progress', 'Progress'], ['bank', 'Questions']];
const GOALS = [5, 10, 20, 40];

// How the app looks for this person. Kept in the browser too, so the next visit doesn't flash the default look.
export function applyLook(s = {}) {
  const root = document.documentElement, look = { accent: s.accent || '', text: s.text || '', calm: s.calm ? '1' : '' };
  for (const [k, v] of Object.entries(look)) if (v) root.dataset[k] = v; else delete root.dataset[k];
  localStorage.setItem('study-look', JSON.stringify(look));
}
export const startPage = s => STARTS.some(([v]) => v && v === s?.start) ? s.start : 'today';
const initial = (s, email) => (s.nick || email || '?').trim().charAt(0).toUpperCase();
export const face = (s, email) => FACES.includes(s.face) && s.face ? s.face : initial(s, email);

export function makeProfile({ S, $, esc, goal, editMeta, toast, sessions, learned }) {
  const set = () => S.meta.settings;
  // The account button in the side bar and the phone's bar wears your picture.
  function badge() {
    const a = $('#gear'); if (!a || !S.me || S.me.guest) return;
    let b = a.querySelector('.avatar'); if (!b) { b = document.createElement('span'); b.className = 'avatar'; b.setAttribute('aria-hidden', 'true'); a.querySelector('svg')?.remove(); a.append(b); }
    b.textContent = face(set(), S.me.email);
  }
  const seg = (key, options, label, now = set()[key] || '') => `<div class="seg" role="group" aria-label="${label}">${options.map(([v, l]) => `<button type="button" class="btn" data-pref="${key}" data-v="${v}" aria-pressed="${String(now) === String(v)}">${l}</button>`).join('')}</div>`;
  const onOff = (key, label, hint, on) => `<label class="switch"><span><b>${label}</b><small>${hint}</small></span><input type="checkbox" role="switch" data-switch="${key}" ${on ? 'checked' : ''}></label>`;

  function stats() {
    const items = sessions().flatMap(s => s.items || []).filter(i => i.choice), right = items.filter(i => i.correct).length;
    const days = COMPETITION.noDate ? null : Math.ceil((new Date(COMPETITION.startDate + 'T00:00') - Date.now()) / 864e5);
    return [
      [streak(sessions(), dailyGoal(set().daily)).days, 'day streak'],
      [items.length.toLocaleString(), 'answered'],
      [items.length ? Math.round(right / items.length * 100) + '%' : '–', 'right'],
      [learned().toLocaleString(), 'learned'],
      ...(days > 0 ? [[days, `days to ${COMPETITION.level}`]] : []),
    ];
  }
  const html = () => `
    <div class="who">
      <span class="avatar big" aria-hidden="true">${face(set(), S.me.email)}</span>
      <div><p class="name" id="who-name">${esc(set().nick || 'Add your name')}</p><p class="muted">${esc(set().event || S.me.email)}</p></div>
    </div>
    <ul class="stats">${stats().map(([n, l]) => `<li><b>${n}</b><span>${l}</span></li>`).join('')}</ul>
    <div class="chips jump" role="group" aria-label="Jump to">${[['about', 'Profile'], ['study', 'Study goals'], ['look', 'Appearance'], ['account', 'Account and data']].map(([k, l]) => `<button type="button" class="chip" data-jump="${k}">${l}</button>`).join('')}</div>
    <div class="panel" id="sec-about">
      <h2>Profile</h2>
      <label class="lbl">Your name <input type="text" id="pname" maxlength="20" autocomplete="nickname" value="${esc(set().nick || '')}"></label>
      <p class="muted small">Filled in for you when you challenge a friend or join a chapter.</p>
      <label class="lbl">Your DECA event <input type="text" id="pevent" maxlength="60" placeholder="For example, Marketing Communications" value="${esc(set().event || '')}"></label>
      <p class="muted small">Shown on your profile. It doesn't change which questions you get.</p>
      <p class="lbl" id="facel">Picture</p>
      ${seg('face', FACES.map(f => [f, f || initial(set(), S.me.email)]), 'Picture')}
    </div>
    <div class="panel" id="sec-study">
      <h2>Study goals</h2>
      <p class="lbl">Questions a day</p>
      ${seg('daily', GOALS.map(n => [n, n]), 'Daily goal', dailyGoal(set().daily))}
      <label class="lbl">Or your own number <input type="number" id="pdaily" min="1" max="500" inputmode="numeric" value="${dailyGoal(set().daily)}"></label>
      <p class="muted small">Counts toward your streak. A study plan still sets its own target for each day.</p>
      ${goal.pick()}
    </div>
    <div class="panel" id="sec-look">
      <h2>Appearance</h2>
      <p class="lbl">Light or dark</p>
      <div class="seg" role="group" aria-label="Light or dark">${[['', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button type="button" class="btn" data-theme-set="${v}" aria-pressed="${(localStorage.getItem('study-theme') || '') === v}">${l}</button>`).join('')}</div>
      <p class="lbl">Accent color</p>
      <div class="seg swatches" role="group" aria-label="Accent color">${ACCENTS.map(([v, l]) => `<button type="button" class="btn" data-pref="accent" data-v="${v}" aria-pressed="${(set().accent || '') === v}"><i class="dot ${v || 'blue'}"></i>${l}</button>`).join('')}</div>
      <p class="lbl">Text size</p>${seg('text', SIZES, 'Text size')}
      <p class="lbl">Open GetGlass on</p>${seg('start', STARTS, 'Start page')}
      ${onOff('graphs', 'Graphs on Home', 'Your pace, weak topics and scores', set().graphs !== false)}
      ${onOff('showStreak', 'Streak on Home', 'Days in a row you met your goal', set().showStreak !== false)}
      ${onOff('calm', 'Reduce motion', 'Turns off transitions and animations', !!set().calm)}
    </div>`;

  // `again` redraws the page, keeping the place and the focus.
  function bind(again) {
    const save = (key, value) => { set()[key] = value; applyLook(set()); badge(); editMeta('settings', { [key]: value }).then(() => toast('Saved.')); };
    const clean = e => e.target.value = e.target.value.replace(/\s+/g, ' ').trim();
    $('#pname').onchange = e => { save('nick', clean(e)); again('#pname'); };
    $('#pevent').onchange = e => { save('event', clean(e)); again('#pevent'); };
    $('#pdaily').onchange = e => { save('daily', dailyGoal(e.target.value)); again('#pdaily'); };
    document.querySelectorAll('[data-pref]').forEach(b => b.onclick = () => { const { pref, v } = b.dataset; save(pref, pref === 'daily' ? +v : v); again(`[data-pref="${pref}"][data-v="${v}"]`); });
    document.querySelectorAll('[data-switch]').forEach(i => i.onchange = () => save(i.dataset.switch, i.checked));
    document.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { const to = $('#sec-' + b.dataset.jump), h = to.querySelector('h2'); to.scrollIntoView({ block: 'start', behavior: set().calm || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); h.tabIndex = -1; h.focus({ preventScroll: true }); });
    goal.bind(focus => { again(focus); toast('Saved.'); });
  }
  return { html, bind, badge };
}
