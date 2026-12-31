// The profile: who you are, your numbers, and how the app looks and behaves for you. Every choice is saved in settings,
// so it follows you to each device. The account and data panels come after it.
import { COMPETITION } from './model.js';
import { streak, dailyGoal } from './streak.js';
import { flame, tier, achievements, bestStreak, activity } from './flair.js';
import { ics, offer } from './reminder.js';

export const FACES = ['', '🏆', '🚀', '🎯', '⚡', '🌟', '📈', '🦊', '🐼'];
export const GLASS = [['', 'Match accent'], ['gold', 'Gold'], ['green', 'Green'], ['purple', 'Purple'], ['pink', 'Pink']];
export const ACCENTS = [['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['', 'Blue'], ['indigo', 'Indigo'], ['purple', 'Violet'], ['pink', 'Pink'], ['teal', 'Teal'], ['cyan', 'Cyan'], ['brown', 'Brown'], ['gray', 'Graphite']];
const SIZES = [['', 'Normal'], ['big', 'Large'], ['bigger', 'Larger']];
const STARTS = [['', 'Home'], ['practice', 'Practice'], ['progress', 'Progress'], ['bank', 'Questions']];
const GOALS = [5, 10, 20, 40];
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

export function makeProfile({ S, $, esc, goal, editMeta, toast, sessions, learned, api, strengths, tests }) {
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
      [items.length.toLocaleString(), 'answered'],
      [items.length ? Math.round(right / items.length * 100) + '%' : '–', 'right'],
      [learned().toLocaleString(), 'learned'],
      ...(days > 0 ? [[days, `days to ${COMPETITION.level}`]] : []),
    ];
  }
  // The streak's flame, every achievement, the last weeks of study and the strongest topics.
  function showcase() {
    const goalN = dailyGoal(set().daily), now = streak(sessions(), goalN, new Date(), !!set().freeze).days, t = tier(now), best = Math.max(now, bestStreak(sessions(), goalN));
    const items = sessions().flatMap(s => s.items || []).filter(i => i.choice), right = items.length >= 50 ? Math.round(items.filter(i => i.correct).length / items.length * 100) : 0;
    const got = achievements({ answered: items.length, best, learned: learned(), sharp: right, tests: tests() }), top = strengths();
    return `<div class="flamecard f-${t.key}">${flame(now, 'huge')}<div><p class="name">${now} day streak</p><p class="muted">${t.name}. Best: ${best}.</p>
        ${t.next ? `<div class="meter" role="progressbar" aria-label="Toward ${t.next.name}" aria-valuemin="0" aria-valuemax="${t.next.days}" aria-valuenow="${now}"><i style="width:${now / t.next.days * 100}%"></i></div><p class="muted small">${t.next.days - now} more for ${t.next.name}</p>` : '<p class="muted small">The top flame. Keep it lit.</p>'}</div></div>
      <h2>Achievements <span class="muted small">${got.filter(a => a.done).length} of ${got.length}</span></h2>
      <ul class="badges">${got.map(a => `<li class="${a.done ? 'got' : ''}"><span aria-hidden="true">${a.icon}</span><b>${a.name}</b><small>${a.done ? 'Earned' : `${a.have.toLocaleString()} of ${a.need.toLocaleString()}`}</small></li>`).join('')}</ul>
      ${chart(goalN)}
      ${top.length ? `<h2>Strongest topics</h2><ul class="tp">${top.map(r => `<li><div><b>${esc(r.ia)}</b><i class="bar"><i style="width:${r.k / r.n * 100}%"></i></i><span>${r.k} of ${r.n}</span></div></li>`).join('')}</ul>` : ''}`;
  }
  // The settings about studying sit on the Plan page.
  const studyHTML = () => `<section class="band" id="study"><div class="wrap narrow">
      <h2>Study settings</h2>
      <p class="lbl">Questions a day</p>
      ${seg('daily', GOALS.map(n => [n, n]), 'Daily goal', dailyGoal(set().daily))}
      <label class="lbl">Or your own number <input type="number" id="pdaily" min="1" max="500" inputmode="numeric" value="${dailyGoal(set().daily)}"></label>
      <p class="muted small">Counts toward your streak. A study plan still sets its own target for each day.</p>
      ${onOff('freeze', 'Streak freeze', 'One missed day a week keeps your streak', !!set().freeze)}
      ${onOff('later', 'Explanations at the end', 'Practice moves straight to the next question', !!set().later)}
      <p class="lbl">Questions in a new set</p>${seg('setLen', [['', 'Last used'], [10, 10], [20, 20], [50, 50]], 'Set length')}
      <label class="lbl">Daily reminder <input type="time" id="remind" value="${esc(set().remind || '17:00')}"></label>
      <p class="row"><button type="button" class="btn small" id="ics">Add to my calendar</button>${offer ? '<button type="button" class="btn small" id="install">Install GetGlass</button>' : ''}</p>
      <p class="muted small">Opens in your calendar app, which does the reminding.</p>
    </div></section>`;
  const save = (key, value) => { set()[key] = value; applyLook(set()); editMeta('settings', { [key]: value }).then(() => toast('Saved.')); };
  const prefs = (root, again) => {
    document.querySelectorAll(`${root} [data-pref]`).forEach(b => b.onclick = () => { const { pref, v } = b.dataset; if (pref === 'face' && set().photo) save('photo', ''); save(pref, pref === 'daily' || pref === 'setLen' && v ? +v : v); again(`[data-pref="${pref}"][data-v="${v}"]`); });
    document.querySelectorAll(`${root} [data-switch]`).forEach(i => i.onchange = () => save(i.dataset.switch, i.checked));
  };
  function bindStudy(again) {
    prefs('#study', again);
    $('#pdaily').onchange = e => { save('daily', dailyGoal(e.target.value)); again('#pdaily'); };
    $('#remind').onchange = e => save('remind', e.target.value);
    $('#ics').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics($('#remind').value || '17:00', location.origin + '/')], { type: 'text/calendar' })); a.download = 'getglass-reminder.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
    if ($('#install')) $('#install').onclick = () => offer.prompt();
  }

  function chart(goalN) {
    const days = activity(sessions(), goalN, 53), weeks = Math.ceil(days.length / 7), month = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short' });
    // A month is named over the first week that starts in it, unless the next name would run into it.
    const marks = days.filter((d, i) => i % 7 === 0).map((d, i) => ({ i, name: month(d.day) })).filter((m, i, all) => !i || m.name !== all[i - 1].name).filter((m, i, all) => !all[i + 1] || all[i + 1].i - m.i > 2);
    return `<h2>Study days <span class="muted small">${days.reduce((t, d) => t + d.n, 0).toLocaleString()} answers in the last year</span></h2>
      <div class="graph"><div class="gscroll" tabindex="0" role="img" aria-label="Answers each day for the last year, darker or brighter for more"><div class="gbody">
        <div class="months" style="grid-template-columns:repeat(${weeks},11px)">${marks.map(m => `<span style="grid-column:${m.i + 1}">${m.name}</span>`).join('')}</div>
        <div class="dows" aria-hidden="true"><span style="grid-row:2">Mon</span><span style="grid-row:4">Wed</span><span style="grid-row:6">Fri</span></div>
        <div class="heat">${days.map(d => `<i class="h${d.heat}" title="${d.n} answered on ${d.day}"></i>`).join('')}</div>
      </div></div><p class="scale muted small">Less ${[0, 1, 2, 3, 4].map(n => `<i class="h${n}"></i>`).join('')} More</p></div>`;
  }

  const html = () => `
    <div class="card">
      <div class="who">
        ${picture('big')}
        <div><p class="name" id="who-name">${esc(set().nick || 'Add your name')}</p>
        <p class="muted"><span id="who-user">${username() ? '@' + esc(username()) : 'No username yet'}</span>${set().event ? ` <span class="pill event">${esc(set().event)}</span>` : ''}</p>
        <p class="muted small">${[set().school, set().grade && (set().grade === 'College' ? 'College' : 'Grade ' + set().grade), S.me.email].filter(Boolean).map(esc).join(' · ')}</p></div>
      </div>
      ${set().bio ? `<p class="bio">${esc(set().bio)}</p>` : ''}
    </div>
    <ul class="stats">${stats().map(([n, l]) => `<li><b>${n}</b><span>${l}</span></li>`).join('')}</ul>
    ${showcase()}
    <div class="chips jump" role="group" aria-label="Jump to">${[['about', 'Profile'], ['look', 'Appearance'], ['account', 'Account and data']].map(([k, l]) => `<button type="button" class="chip" data-jump="${k}">${l}</button>`).join('')}</div>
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
      <label class="lbl">About you <textarea id="pbio" maxlength="160" rows="2">${esc(set().bio || '')}</textarea></label>
      ${field('pevent', 'DECA event', set().event || '', 'maxlength="60" placeholder="For example, Marketing Communications"')}
      ${field('pschool', 'School or chapter', set().school || '', 'maxlength="60" autocomplete="organization"')}
      <p class="lbl">Grade</p>
      ${seg('grade', GRADES.map(g => [g, g || 'Not set']), 'Grade')}
      <p class="muted small">Your event doesn't change which questions you get.</p>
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
      <p><a class="btn small" href="#today">Arrange your Home</a></p>
    </div>`;

  // `again` redraws the page, keeping the place and the focus.
  function bind(again) {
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
    prefs('#main', again);
    const g = $('.gscroll'); if (g) g.scrollLeft = g.scrollWidth;
    document.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { const to = $('#sec-' + b.dataset.jump), h = to.querySelector('h2'); to.scrollIntoView({ block: 'start', behavior: set().calm || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); h.tabIndex = -1; h.focus({ preventScroll: true }); });
  }
  return { html, bind, studyHTML, bindStudy };
}
