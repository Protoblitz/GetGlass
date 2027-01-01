// The Plan page: how much to cover before State, which days, what that makes each day,
// and when to start. Also the calendar on Progress. app.js passes in its state and helpers, as it does for tests.js.
import { COMPETITION, DIFFICULTIES, DUPLICATES, difficulty, repeated, scorable } from './model.js';
import { GROUPS, TARGETS, ALL_DAYS, groupsOf, pickOf, planned, ahead, beginsOn, choose, choiceOn, dayState, startOn } from './plan-model.js';

const NAMES = { light: 'Light', medium: 'Medium', full: 'Full' };
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];

export function makePlan(app) {
  const { S, $, main, esc, many, toast, confirmInline } = app;
  const all = sel => [...document.querySelectorAll(sel)];
  const num = n => n.toLocaleString();
  // On this page changes wait in a draft until Save plan is pressed. Picking a plan on Home saves at once.
  let draft = null, editing = false; // a saved plan is shown as it is until Edit Plan is pressed
  const plan = () => draft || S.meta.plan || null;
  const keep = doc => { S.meta.plan = { ...doc, id: 'plan', updatedAt: Date.now() }; app.saveMeta(S.meta.plan); };
  const save = doc => { draft = { ...doc, id: 'plan' }; };
  const dirty = () => !!draft && JSON.stringify(draft.history) !== JSON.stringify(S.meta.plan?.history);

  // How long a question takes this person, or 40 seconds until there are enough answers to tell.
  function seconds() {
    const ms = app.sessions().flatMap(s => s.items || []).map(i => i.ms).filter(x => x > 0).slice(-400).sort((a, b) => a - b);
    return ms.length < 20 ? 40 : Math.max(15, Math.min(90, ms[ms.length >> 1] / 1000));
  }
  const time = n => { const m = Math.max(5, Math.round(n * seconds() / 300) * 5); return (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`).replaceAll(' ', '\u00a0'); };
  // What a target asks for on a weekday and on a weekend day.
  function rate(target, days, p) {
    const week = ahead({ target, days }, { total: p.total, tried: p.tried, now: p.coming?.day }).filter(d => !d.off), end = d => [0, 6].includes(new Date(d.day).getDay());
    return { day: week.find(d => !end(d)), end: week.find(end) };
  }
  function options(p, days, name = 'target') {
    const on = (p.choice || p.coming)?.target;
    return `<div class="picks3" role="radiogroup" aria-label="How much to cover">${Object.keys(TARGETS).map(t => {
      const r = rate(t, days, p), want = Math.ceil(p.total * TARGETS[t]), left = Math.max(0, want - p.tried);
      const part = (d, name) => d && `${name}: ${d.fresh} new plus reviews, about ${time(d.goal)}.`;
      const say = !left ? 'You have already tried this many.' : [part(r.day, 'Weekdays'), part(r.end, 'Weekends')].filter(Boolean).join('<br>');
      return `<label class="opt"><input type="radio" name="${name}" value="${t}" ${on === t ? 'checked' : ''}><span><b>${NAMES[t]}: ${t === 'full' ? `all ${num(want)}` : num(want)} questions</b><span class="muted">${say}</span></span></label>`;
    }).join('')}</div>`;
  }
  // What goes in: any mix of exam groups, each at any mix of difficulties.
  const LABEL = { District: 'District', Association: 'State (Association)', ICDC: 'ICDC', [DUPLICATES]: 'Duplicates', all: 'All Questions' };
  const DIFF = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  function contents() {
    const qs = app.questions().filter(scorable), repeats = repeated(qs), { exams, diff } = pickOf(plan()), count = new Map();
    for (const q of qs) for (const g of groupsOf(q, repeats)) count.set(g, (count.get(g) || new Set()).add(q.familyId));
    const on = (choiceOn(plan(), Date.now()) || plan()?.history?.find(x => x.target))?.target;
    const families = new Set(planned(app.questions(), plan(), app.ratings()).filter(scorable).map(q => q.familyId)).size;
    const levels = g => `<div class="chips" role="group" aria-label="${LABEL[g]} difficulty">${DIFFICULTIES.map(d => `<button type="button" class="chip" data-level="${d}" data-of="${g}" aria-pressed="${!!diff[g]?.includes(d)}">${DIFF[d]}</button>`).join('')}</div>`;
    const row = (g, on, n) => `<li class="${on ? 'on' : ''}"><label><input type="checkbox" data-group="${g}" ${on ? 'checked' : ''}><b>${LABEL[g]}</b><span class="muted">${num(n)}</span></label>${on ? levels(g) : ''}</li>`;
    const rated = qs.some(q => difficulty(q, app.ratings()));
    return `<h2>What Goes In</h2>
      <p class="muted small">Tick any mix. A question in any ticked group is in.${rated ? ' Under each, pick difficulties, or none for all of them. Difficulty is estimated.' : ''}</p>
      <ul class="incl ${rated ? '' : 'norate'}">${row('all', !exams.length, new Set(qs.map(q => q.familyId)).size)}${GROUPS.filter(g => count.get(g)).map(g => row(g, exams.includes(g), count.get(g).size)).join('')}</ul>
      <p class="inplan" role="status"><b>${num(families)}</b> ${families === 1 ? 'question' : 'questions'} picked${!families ? '. Pick another difficulty or group' : TARGETS[on] < 1 ? `. ${NAMES[on]} covers <b>${num(Math.ceil(families * TARGETS[on]))}</b> of them` : ''}</p>`;
  }
  function setPick(change) {
    const now = pickOf(plan());
    save(choose(plan(), { pick: { exams: now.exams, diff: now.diff, ...change } }));
  }

  // Used by Home too, for someone without a plan yet.
  function bindOptions(then) {
    all('.picks3 input').forEach(i => i.onchange = () => { save(choose(plan(), { target: i.value })); then(i.value); });
  }

  function week(p) {
    const c = p.coming, list = ahead(c || p.choice, { total: p.total, tried: p.tried - (c ? 0 : p.today.freshDone), now: c?.day }), first = c || p.today;
    const rows = list.map((d, i) => i ? { ...d, review: d.goal - d.fresh } : { ...d, fresh: first.fresh, review: first.review, goal: first.goal });
    const top = Math.max(1, ...rows.map(d => d.goal));
    const name = (d, i) => i || c ? new Date(d.day).toLocaleDateString(undefined, { weekday: 'short' }) : 'Today';
    return `<div class="wk" role="img" aria-label="${esc(rows.map((d, i) => `${name(d, i)}: ${d.goal ? `${d.goal}, ${d.fresh} new` : 'off'}`).join('. '))}">${rows.map((d, i) => `<div class="${i ? '' : 'on'}"><b>${d.goal || 'Off'}</b><span class="col"><i class="rv" style="height:${d.review / top * 100}%"></i><i style="height:${d.fresh / top * 100}%"></i></span><span>${name(d, i)}</span></div>`).join('')}</div>
      <p class="k muted small"><span><i></i>New</span><span><i class="a"></i>Reviews, at most</span></p>`;
  }

  // After missed days: how many, and what that did to today's number.
  function missedLine(p) {
    const m = p.missed; if (!m || !p.today?.left) return '';
    return `<p class="gone">You missed ${many(m.n, 'day')}, so ${m.n === 1 ? 'its' : 'their'} questions are spread over the days left. ${m.to > m.from ? `Today went from ${m.from} to ${m.to}.` : `Today is still ${m.to}.`}</p>`;
  }

  // The calendar on Progress, a month at a time from the month the plan began.
  let month = 0; // 0 is this month, -1 the one before
  const STATES = { full: 'Finished', part: 'Partly done', missed: 'Missed', off: 'Day Off' };
  function calendar(p) {
    const keys = Object.keys(p.days).concat(Object.keys(p.log).filter(k => p.log[k].done)).sort(); 
    const now = new Date(), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, today = iso(now); if (!keys.length) keys.push(today);
    const [y0, m0] = keys[0].split('-').map(Number), oldest = Math.min(0, (y0 - now.getFullYear()) * 12 + m0 - 1 - now.getMonth()); month = Math.max(oldest, Math.min(0, month));
    const a = new Date(now.getFullYear(), now.getMonth() + month, 1), count = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate(), sum = { full: 0, part: 0, missed: 0, off: 0 };
    const cells = Array.from({ length: count }, (_, i) => {
      const d = new Date(a.getFullYear(), a.getMonth(), i + 1), key = iso(d), st = dayState(p, key, today), x = p.days[key]; if (st) sum[st]++;
      const say = `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${key === today ? ', today' : ''}${st ? `: ${STATES[st].toLowerCase()}${x?.goal && st !== 'off' ? `, ${x.done} of ${x.goal}` : ''}` : ''}`;
      return `<li class="${st || ''}${key === today ? ' tod' : ''}"${i ? '' : ` style="grid-column:${(a.getDay() + 6) % 7 + 1}"`} title="${esc(say)}"><span role="img" aria-label="${esc(say)}">${i + 1}</span></li>`;
    }).join('');
    const turn = (by, label, path, on) => `<button type="button" class="turn" data-month="${by}" aria-label="${label}" ${on ? '' : 'disabled'}><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>`;
    return `<div class="cal"><div>
      <div class="calt">${turn(-1, 'Month before', 'M14.5 5.5 8 12l6.5 6.5', month > oldest)}<b aria-live="polite">${a.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>${turn(1, 'Month after', 'M9.5 5.5 16 12l-6.5 6.5', month < 0)}</div>
      <div class="cald" aria-hidden="true">${DAYS.map(([, l]) => `<span>${l}</span>`).join('')}</div><ol class="days">${cells}</ol></div>
      <ul class="calk">${Object.entries(STATES).map(([k, l]) => `<li><i class="${k}"></i>${l}<b>${sum[k]}</b></li>`).join('')}</ul></div>`;
  }
  function showCalendar(p) {
    const box = $('#cal'); if (!box) return;
    box.innerHTML = calendar(p);
    box.querySelectorAll('[data-month]').forEach(b => b.onclick = () => { month += +b.dataset.month; showCalendar(p); const same = box.querySelector(`[data-month="${b.dataset.month}"]`); (same.disabled ? box.querySelector('.turn:not(:disabled)') : same)?.focus(); });
  }

  const iso = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dayName = t => iso(t) === iso(new Date().setDate(new Date().getDate() + 1)) ? 'tomorrow' : new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const begin = from => { save(startOn(plan(), from)); };
  const startTomorrow = () => begin(iso(new Date().setDate(new Date().getDate() + 1)));
  // On the plan's first day, Home offers to begin a day later.
  const firstDay = p => !!p.choice && p.daysLeft > 1 && beginsOn(plan()) === iso(Date.now());

  // The saved plan, set out to be read rather than changed.
  function mine(p, c, days, next) {
    const { exams, diff } = pickOf(plan()), want = p.choice ? p.want : Math.ceil(p.total * TARGETS[c.target]), done = Math.min(p.tried, want);
    const group = g => LABEL[g] + (diff[g]?.length ? ` (${diff[g].map(d => DIFF[d]).join(', ')})` : '');
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    return `<div class="myplan"><dl>
      ${row('Covering', `${NAMES[c.target]}: ${num(want)} questions`)}
      ${row('Includes', (exams.length ? exams : ['all']).map(group).join(', '))}
      ${row('Study Days', DAYS.filter(([d]) => days.includes(d)).map(([, l]) => l).join(', '))}
      ${row(next ? 'Starts' : 'Started', new Date(beginsOn(plan()) + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' }))}
    </dl>
      <div class="meter" role="progressbar" aria-label="Questions covered" aria-valuemin="0" aria-valuemax="${want}" aria-valuenow="${done}"><i style="width:${want ? done / want * 100 : 0}%"></i></div>
      <p class="muted small">${num(done)} of ${num(want)} covered</p></div>
      <h2>${next ? 'The First Week' : 'The Week Ahead'}</h2>${week(p)}
      <p class="row"><button type="button" class="btn" id="editplan">Edit Plan</button></p>
      <p class="stop"><button class="link" id="stopplan">Delete Plan</button></p>`;
  }

  function view() {
    if (!dirty()) draft = null;
    const p = draft ? app.preview(draft) : app.note().p, next = p.coming, c = p.choice || next, days = c?.days || ALL_DAYS;
    if (!app.questions().some(scorable)) { main.innerHTML = '<section class="band"><div class="wrap narrow"><h1>Plan</h1><p class="lead">You need questions with answers first.</p><p><a class="btn primary" href="#today">Back to Home</a></p></div></section>'; return; }
    const none = COMPETITION.noDate, over = none || p.daysLeft <= 0, t = none ? null : p.today;
    const line = none ? 'Add your competition date to plan your days.' : over ? `${COMPETITION.level} is here, so there is nothing left to plan. Pick your next level below.` : !c ? `${many(p.daysLeft, 'day')} to ${COMPETITION.level}. Pick how much you want to cover.`
      : next ? `Starts ${dayName(next.day)} with ${next.goal ? `${next.goal} questions` : 'a day off'}. Nothing is asked of you before then.`
      : t.off ? 'Today is a day off.' : t.goal ? `Today is ${t.goal}: ${t.fresh} new and ${many(t.review, 'review')}.` : 'Nothing is due today.';
    const saved = !!c && !over && !draft && !editing;
    main.innerHTML = `
    <section class="band"><div class="wrap narrow plan">
      <h1>${saved ? 'My Plan' : 'Plan'}</h1>
      <p class="lead">${line}</p>
      ${app.goal.pick()}
      ${none ? '' : missedLine(p)}
      ${!over && t?.left && !draft ? `<p class="row"><button class="btn primary" id="today">${t.done ? 'Keep Going' : 'Start Today'}</button>${t.done ? `<span class="muted with">${t.done} of ${t.goal} done</span>` : ''}</p>` : ''}
      ${saved ? mine(p, c, days, next) : ''}
      ${over || saved ? '' : `${contents()}
      <h2>How Much of It</h2>
      ${p.total ? options(p, days) : ''}
      <h2>Study Days</h2>
      <div class="chips" role="group" aria-label="Study Days">${DAYS.map(([d, l]) => `<button type="button" class="chip" data-day="${d}" aria-pressed="${days.includes(d)}" ${c ? '' : 'disabled'}>${l}</button>`).join('')}</div>
      <p class="muted small">Weekend days carry twice as much as weekdays. Miss a day and its questions spread over the days you have left. A practice test counts toward the day too.</p>
      ${c ? `<h2>Start Day</h2><p class="row"><input type="date" id="from" aria-label="Start day" value="${beginsOn(plan())}" max="${iso(Date.now() + (p.daysLeft - 1) * 864e5)}">${beginsOn(plan()) > iso(Date.now()) ? '' : '<button class="btn small" id="tomorrow">Start Over Tomorrow</button>'}</p>
      <p class="muted small">Days before this ask for nothing and never count as missed.</p>` : ''}
      ${c ? `<h2>${next ? 'The First Week' : 'The Week Ahead'}</h2>${week(p)}` : ''}`}
      ${editing && !draft && !saved ? '<p class="row"><button type="button" class="btn" id="doneplan">Back to My Plan</button></p>' : ''}
      <div class="savebar${draft ? ' on' : ''}" role="status">${draft ? '<span><b>Not Saved Yet.</b> This is a preview.</span><button type="button" class="link" id="undoplan">Discard</button><button type="button" class="btn primary" id="saveplan">Save Plan</button>' : ''}</div>
    </div></section>`;
    bind(days, p);
    app.extra?.(main);
  }
  function bind(days, p) {
    if ($('#today')) $('#today').onclick = app.start;
    const again = sel => { const y = scrollY; view(); scrollTo(0, y); $(sel)?.focus({ preventScroll: true }); };
    app.goal.bind(again);
    if ($('#saveplan')) $('#saveplan').onclick = () => { keep(draft); draft = null; editing = false; toast('Plan saved.'); view(); scrollTo(0, 0); };
    if ($('#editplan')) $('#editplan').onclick = () => { editing = true; view(); scrollTo(0, 0); };
    if ($('#doneplan')) $('#doneplan').onclick = () => { editing = false; view(); scrollTo(0, 0); };
    if ($('#undoplan')) $('#undoplan').onclick = () => { draft = null; editing = false; view(); scrollTo(0, 0); };
    bindOptions(t => { again(`.picks3 [value="${t}"]`); });
    all('[data-group]').forEach(i => i.onchange = () => {
      const g = i.dataset.group, { exams } = pickOf(plan());
      setPick({ exams: g === 'all' ? [] : i.checked ? [...exams, g] : exams.filter(x => x !== g) }); again(`[data-group="${g}"]`);
    });
    all('[data-level]').forEach(b => b.onclick = () => {
      const { level: d, of: g } = b.dataset, { diff } = pickOf(plan()), has = diff[g] || [];
      setPick({ diff: { ...diff, [g]: has.includes(d) ? has.filter(x => x !== d) : [...has, d] } }); again(`[data-level="${d}"][data-of="${g}"]`);
    });
    all('[data-day]').forEach(b => b.onclick = () => {
      const d = +b.dataset.day, now = days.includes(d) ? days.filter(x => x !== d) : [...days, d].sort();
      if (!now.length) return toast('Keep at least one study day.');
      save(choose(plan(), { days: now })); again(`[data-day="${d}"]`);
    });
    const from = $('#from'); if (from) { from.onchange = () => { const v = from.value; if (!v || v > from.max) return; if (v < iso(Date.now())) { from.value = beginsOn(plan()); return toast('Pick today or later.'); } begin(v); again('#from'); }; }
    if ($('#tomorrow')) $('#tomorrow').onclick = () => { startTomorrow(); again('#from'); };
    const st = $('#stopplan'); if (st) st.onclick = () => { if (confirmInline(st, 'Tap again to delete. Your finished days stay.')) { keep(choose(S.meta.plan, { target: null })); draft = null; editing = false; view(); scrollTo(0, 0); } };
  }
  const pickNow = then => all('.picks3 input').forEach(i => i.onchange = () => { keep(choose(S.meta.plan, { target: i.value })); toast('Plan saved.'); then(i.value); });
  return { view, options, discard: () => { draft = null; editing = false; }, bindOptions: pickNow, missedLine, dayName, firstDay, startTomorrow: () => { startTomorrow(); if (draft) { keep(draft); draft = null; } }, showCalendar: p => { month = 0; showCalendar(p); } };
}
