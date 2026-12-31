// The profile: who you are, your numbers, and how the app looks and behaves for you. Every choice is saved in settings,
// so it follows you to each device. The account and data panels come after it.
import { COMPETITION } from './model.js';
import { streak, dailyGoal } from './streak.js';
import { ics, offer } from './reminder.js';

export const FACES = ['', '🏆', '🚀', '🎯', '⚡', '🌟', '📈', '🦊', '🐼'];
export const GLASS = [['', 'Match accent'], ['gold', 'Gold'], ['green', 'Green'], ['purple', 'Purple'], ['pink', 'Pink']];
export const CARDS = { study: 'Quick study', week: 'This week', score: 'Predicted score', graphs: 'Graphs' };
// The Home cards in this person's order, with any they haven't placed at the end.
export const cardOrder = s => [...new Set([...(Array.isArray(s?.homeOrder) ? s.homeOrder : []), ...Object.keys(CARDS)])].filter(k => CARDS[k]);
export const ACCENTS = [['', 'Blue'], ['green', 'Green'], ['purple', 'Purple'], ['orange', 'Orange'], ['pink', 'Pink']];
const SIZES = [['', 'Normal'], ['big', 'Large'], ['bigger', 'Larger']];
const STARTS = [['', 'Home'], ['practice', 'Practice'], ['progress', 'Progress'], ['bank', 'Questions']];
const GOALS = [5, 10, 20, 40];
const BANNERS = [['', 'None'], ['blue', 'Blue'], ['green', 'Green'], ['purple', 'Purple'], ['orange', 'Orange'], ['pink', 'Pink']];
const GRADES = ['', '9', '10', '11', '12', 'College'];
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

// A chosen photo, cut square from the middle and made small enough to sync with the other settings.
async function shrink(file) {
  const img = await createImageBitmap(file), side = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 192;
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
  return c.toDataURL('image/jpeg', .85);
}

// How the app looks for this person. Kept in the browser too, so the next visit doesn't flash the default look.
export function applyLook(s = {}) {
  const root = document.documentElement, look = { accent: s.accent || '', text: s.text || '', calm: s.calm ? '1' : '', glass: s.glass || '', font: s.readable ? 'readable' : '', contrast: s.contrast ? 'high' : '', focus: s.focus ? '1' : '' };
  for (const [k, v] of Object.entries(look)) if (v) root.dataset[k] = v; else delete root.dataset[k];
  localStorage.setItem('study-look', JSON.stringify(look));
}
export const startPage = s => STARTS.some(([v]) => v && v === s?.start) ? s.start : 'today';
const initial = (s, email) => (s.nick || email || '?').trim().charAt(0).toUpperCase();
export const face = (s, email) => FACES.includes(s.face) && s.face ? s.face : initial(s, email);

export function makeProfile({ S, $, esc, goal, editMeta, toast, sessions, learned, api }) {
  const set = () => S.meta.settings;
  let mine = null; // { email, username }: the server keeps usernames, so no two are alike
  const username = () => mine?.email === S.me.email ? mine.username : '';
  const picture = cls => PHOTO.test(set().photo || '') ? `<img class="avatar ${cls}" src="${set().photo}" alt="">` : `<span class="avatar ${cls}" aria-hidden="true">${esc(face(set(), S.me.email))}</span>`;
  const field = (id, label, value, more = '') => `<label class="lbl">${label} <input type="text" id="${id}" value="${esc(value)}" ${more}></label>`;
  const seg = (key, options, label, now = set()[key] || '') => `<div class="seg" role="group" aria-label="${label}">${options.map(([v, l]) => `<button type="button" class="btn" data-pref="${key}" data-v="${v}" aria-pressed="${String(now) === String(v)}">${l}</button>`).join('')}</div>`;
  const onOff = (key, label, hint, on) => `<label class="switch"><span><b>${label}</b><small>${hint}</small></span><input type="checkbox" role="switch" data-switch="${key}" ${on ? 'checked' : ''}></label>`;

  function stats() {
    const items = sessions().flatMap(s => s.items || []).filter(i => i.choice), right = items.filter(i => i.correct).length;
    const days = COMPETITION.noDate ? null : Math.ceil((new Date(COMPETITION.startDate + 'T00:00') - Date.now()) / 864e5);
    return [
      [streak(sessions(), dailyGoal(set().daily), new Date(), !!set().freeze).days, 'day streak'],
      [items.length.toLocaleString(), 'answered'],
      [items.length ? Math.round(right / items.length * 100) + '%' : '–', 'right'],
      [learned().toLocaleString(), 'learned'],
      ...(days > 0 ? [[days, `days to ${COMPETITION.level}`]] : []),
    ];
  }
  const html = () => `
    <div class="card">
      ${set().banner ? `<div class="banner ${BANNERS.some(([v]) => v === set().banner) ? set().banner : ''}"></div>` : ''}
      <div class="who">
        ${picture('big')}
        <div><p class="name" id="who-name">${esc(set().nick || 'Add your name')}</p>
        <p class="muted" id="who-user">${username() ? '@' + esc(username()) : 'No username yet'}</p>
        <p class="muted">${esc(S.me.email)}</p></div>
      </div>
      ${set().bio ? `<p class="bio">${esc(set().bio)}</p>` : ''}
      <p class="muted small">${[set().event, set().school, set().grade && (set().grade === 'College' ? 'College' : 'Grade ' + set().grade)].filter(Boolean).map(esc).join(' · ')}</p>
    </div>
    <ul class="stats">${stats().map(([n, l]) => `<li><b>${n}</b><span>${l}</span></li>`).join('')}</ul>
    <div class="chips jump" role="group" aria-label="Jump to">${[['about', 'Profile'], ['study', 'Study goals'], ['look', 'Appearance'], ['account', 'Account and data']].map(([k, l]) => `<button type="button" class="chip" data-jump="${k}">${l}</button>`).join('')}</div>
    <div class="panel" id="sec-about">
      <h2>Profile</h2>
      ${field('pname', 'Name', set().nick || '', 'maxlength="40" autocomplete="name"')}
      <p class="muted small">Filled in for you when you challenge a friend or join a chapter.</p>
      ${field('puser', 'Username', username(), 'maxlength="21" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="3 to 20 letters, numbers or _"')}
      <p class="muted small" id="puser-say" role="status">Nobody else can have the same one.</p>
      <label class="lbl">Email <input type="email" value="${esc(S.me.email)}" readonly></label>
      <p class="muted small">Comes from the Google account you sign in with.</p>
      <p class="lbl">Profile picture</p>
      <div class="row">${picture('')}<button type="button" class="btn small" id="pphoto">Upload a photo</button>${set().photo ? '<button type="button" class="link" id="nophoto">Remove photo</button>' : ''}</div>
      <p class="muted small">Or pick one of these.</p>
      ${seg('face', FACES.map(f => [f, f || initial(set(), S.me.email)]), 'Picture', set().photo ? null : set().face || '')}
      <p class="lbl">Banner</p>
      <div class="seg swatches" role="group" aria-label="Banner">${BANNERS.map(([v, l]) => `<button type="button" class="btn" data-pref="banner" data-v="${v}" aria-pressed="${(set().banner || '') === v}">${v ? `<i class="dot ${v}"></i>` : ''}${l}</button>`).join('')}</div>
      <label class="lbl">About you <textarea id="pbio" maxlength="160" rows="2">${esc(set().bio || '')}</textarea></label>
      ${field('pevent', 'DECA event', set().event || '', 'maxlength="60" placeholder="For example, Marketing Communications"')}
      ${field('pschool', 'School or chapter', set().school || '', 'maxlength="60" autocomplete="organization"')}
      <p class="lbl">Grade</p>
      ${seg('grade', GRADES.map(g => [g, g || 'Not set']), 'Grade')}
      <p class="muted small">Your event doesn't change which questions you get.</p>
    </div>
    <div class="panel" id="sec-study">
      <h2>Study goals</h2>
      <p class="lbl">Questions a day</p>
      ${seg('daily', GOALS.map(n => [n, n]), 'Daily goal', dailyGoal(set().daily))}
      <label class="lbl">Or your own number <input type="number" id="pdaily" min="1" max="500" inputmode="numeric" value="${dailyGoal(set().daily)}"></label>
      <p class="muted small">Counts toward your streak. A study plan still sets its own target for each day.</p>
      ${goal.pick()}
      ${onOff('freeze', 'Streak freeze', 'One missed day a week keeps your streak', !!set().freeze)}
      ${onOff('later', 'Explanations at the end', 'Practice moves straight to the next question', !!set().later)}
      <p class="lbl">Questions in a new set</p>${seg('setLen', [['', 'Last used'], [10, 10], [20, 20], [50, 50]], 'Set length')}
      <label class="lbl">Daily reminder <input type="time" id="remind" value="${esc(set().remind || '17:00')}"></label>
      <p class="row"><button type="button" class="btn small" id="ics">Add to my calendar</button>${offer ? '<button type="button" class="btn small" id="install">Install GetGlass</button>' : ''}</p>
      <p class="muted small">Opens in your calendar app, which does the reminding.</p>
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
      ${onOff('focus', 'Focus mode', 'Only the question while you study', !!set().focus)}
      ${onOff('readable', 'Readable font', 'A wider, more spaced typeface', !!set().readable)}
      ${onOff('contrast', 'Higher contrast', 'Darker text and stronger lines', !!set().contrast)}
      <p class="lbl">Glass color</p>${seg('glass', GLASS, 'Glass color')}
      <p class="lbl">The glass fills with</p>${seg('glassOf', [['', 'Questions learned'], ['today', "Today's goal"]], 'What fills the glass')}
      <p class="lbl">Home cards</p>
      <ul class="incl order">${cardOrder(set()).map((k, i) => `<li><label><input type="checkbox" data-card="${k}" ${(set().homeHide || []).includes(k) ? '' : 'checked'}><b>${CARDS[k]}</b></label>${i ? `<button type="button" class="btn small" data-up="${k}" aria-label="Move ${CARDS[k]} up">Up</button>` : ''}</li>`).join('')}</ul>
    </div>`;

  // `again` redraws the page, keeping the place and the focus.
  function bind(again) {
    const save = (key, value) => { set()[key] = value; applyLook(set()); editMeta('settings', { [key]: value }).then(() => toast('Saved.')); };
    const clean = e => e.target.value = e.target.value.replace(/\s+/g, ' ').trim();
    $('#pname').onchange = e => { save('nick', clean(e)); again('#pname'); };
    $('#pevent').onchange = e => { save('event', clean(e)); again('#pevent'); };
    $('#pschool').onchange = e => { save('school', clean(e)); again('#pschool'); };
    $('#pbio').onchange = e => { save('bio', clean(e)); again('#pbio'); };
    $('#puser').onchange = async e => {
      const email = S.me.email;
      try { const r = await api('POST', '/me/username', { username: e.target.value }); mine = { email, username: r.username }; again('#puser'); toast('Saved.'); }
      catch (x) { $('#puser-say').textContent = x.message; e.target.setAttribute('aria-invalid', 'true'); }
    };
    if (mine?.email !== S.me.email) { const email = S.me.email; api('GET', '/me/username').then(r => { mine = { email, username: r.username }; if ($('#puser') && !$('#puser').value) { $('#puser').value = r.username; if (r.username) $('#who-user').textContent = '@' + r.username; } }).catch(() => {}); }
    // The picker is made when asked for, so it only ever takes a picture.
    $('#pphoto').onclick = () => {
      const pick = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      pick.onchange = async () => { try { save('photo', await shrink(pick.files[0])); again('#pphoto'); } catch { toast('That file isn\'t a picture this browser can read.', true); } };
      pick.click();
    };
    if ($('#nophoto')) $('#nophoto').onclick = () => { save('photo', ''); again('#pphoto'); };
    $('#pdaily').onchange = e => { save('daily', dailyGoal(e.target.value)); again('#pdaily'); };
    document.querySelectorAll('[data-pref]').forEach(b => b.onclick = () => { const { pref, v } = b.dataset; if (pref === 'face' && set().photo) save('photo', ''); save(pref, pref === 'daily' || pref === 'setLen' && v ? +v : v); again(`[data-pref="${pref}"][data-v="${v}"]`); });
    document.querySelectorAll('[data-switch]').forEach(i => i.onchange = () => save(i.dataset.switch, i.checked));
    document.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { const to = $('#sec-' + b.dataset.jump), h = to.querySelector('h2'); to.scrollIntoView({ block: 'start', behavior: set().calm || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); h.tabIndex = -1; h.focus({ preventScroll: true }); });
    goal.bind(focus => { again(focus); toast('Saved.'); });
    document.querySelectorAll('[data-card]').forEach(i => i.onchange = () => { const hide = new Set(set().homeHide || []); if (i.checked) hide.delete(i.dataset.card); else hide.add(i.dataset.card); save('homeHide', [...hide]); });
    document.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const order = cardOrder(set()), i = order.indexOf(b.dataset.up); [order[i - 1], order[i]] = [order[i], order[i - 1]]; save('homeOrder', order); again(i > 1 ? `[data-up="${b.dataset.up}"]` : `[data-card="${b.dataset.up}"]`); });
    $('#remind').onchange = e => save('remind', e.target.value);
    $('#ics').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics($('#remind').value || '17:00', location.origin + '/')], { type: 'text/calendar' })); a.download = 'getglass-reminder.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
    if ($('#install')) $('#install').onclick = () => offer.prompt();
  }
  return { html, bind };
}
