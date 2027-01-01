// Roleplay practice (#roleplay): read a scenario, plan against the clock, type what you would say, answer the judge, then get scored on this
// season's form, by AI or by yourself. Each try is its own meta item (rp_…), and so is each scenario someone adds (rps_…).
import { api } from './store.js';
import { COMPETITION } from './model.js';
import { ROLEPLAYS } from './roleplays.js';
import { LEVELS, MAX_TEXT, PREP, RANKS, TALK, cleanScenario, nextUp, pointsFor, rankOf, rowsFor, totalOf } from './roleplay-model.js';

const KEY = 'study-roleplay', TIMES = { official: [PREP, TALK, `${PREP} + ${TALK} minutes, like the event`], short: [5, 5, '5 + 5 minutes'], none: [0, 0, 'No timer'] };
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function makeRoleplay(app) {
  const { S, $, main, esc, many, toast, confirmInline, saveMeta, tabs, letter } = app;
  let R = null, ai = null, level = null, tick = 0, look = null, adding = false, busy = false, quiz = null;
  // R: the one being done { sc, time, stage: read | plan | talk | score, end, notes, answer, replies, scores }
  const keep = () => { try { if (!S.me.remember) return; R ? sessionStorage.setItem(KEY, JSON.stringify(R)) : sessionStorage.removeItem(KEY); } catch (e) { /* private window */ } };
  const here = () => location.hash === '#roleplay', page = html => { clearInterval(tick); main.innerHTML = `<section class="band"><div class="wrap narrow rp">${html}</div></section>`; };
  const tries = () => Object.values(S.meta).filter(m => m?.kind === 'roleplay').sort((a, b) => b.at - a.at), mine = () => Object.values(S.meta).filter(m => m?.kind === 'scenario').sort((a, b) => b.at - a.at);
  const all = () => [...ROLEPLAYS, ...mine().map(m => ({ ...m.sc, id: m.id, own: true }))];
  const say = e => toast(e.status === 0 ? 'That needs internet.' : e.message, true), top = () => scrollTo(0, 0);
  const del = id => { delete S.meta[id]; S.store.del('meta', id).catch(() => toast('Not deleted.', true)); };

  async function view() {
    level ||= COMPETITION.level;
    if (!R && S.me.remember) { try { R = JSON.parse(sessionStorage.getItem(KEY)) || null; } catch (e) { /* nothing kept */ } }
    if (ai === null && !S.me.guest) { ai = false; api('GET', '/roleplay').then(d => { ai = !!d.ai; if (ai && here() && (!R || R.stage === 'read') && !look && !quiz) view(); }).catch(() => { ai = null; }); }
    if (quiz) return ask(); if (look) return result(look); if (R) return stage(); if (adding) return add();
    const done = tries(), list = all().filter(s => s.level === level), next = nextUp(all(), done, level), best = id => Math.max(-1, ...done.filter(t => t.scenario.id === id).map(t => t.total));
    page(`${tabs('roleplay')}
      <p class="lead">Read it, plan it, type what you'd say, and get scored on this season's judge form.</p>
      <div class="chips lv0" role="group" aria-label="Level">${LEVELS.map(l => `<button class="chip" data-l="${l}" aria-pressed="${l === level}">${l}</button>`).join('')}</div>
      ${next ? `<div class="test now"><div><b>${esc(next.title)}</b><span>Do this one next. ${esc(next.event)}</span></div><p><button class="btn small primary" data-open="${esc(next.id)}">Open</button></p></div>` : ''}
      <ul class="list">${list.filter(s => s !== next).map(s => `<li><button data-open="${esc(s.id)}"><b>${esc(s.title)}</b><span>${best(s.id) < 0 ? s.own ? 'Yours' : esc(s.event) : `Best ${best(s.id)}`}</span></button></li>`).join('')}</ul>
      <p class="row">${ai ? '<button class="btn" id="new">Write Me a New One</button>' : ''}<button class="btn" id="own">Add Your Own</button></p>
      ${done.length ? `<h2>Your Tries</h2><ul class="list">${done.slice(0, 12).map(t => `<li><button data-try="${esc(t.id)}"><b>${esc(t.scenario.title)}</b><span>${t.total} of 100, ${t.by === 'ai' ? 'AI' : 'self'} score, ${app.fmtDate(t.at)}</span></button></li>`).join('')}</ul>` : ''}`);
    main.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { level = b.dataset.l; view(); });
    main.querySelectorAll('[data-open]').forEach(b => b.onclick = () => begin(all().find(s => s.id === b.dataset.open)));
    main.querySelectorAll('[data-try]').forEach(b => b.onclick = () => { look = S.meta[b.dataset.try]; view(); top(); });
    $('#own').onclick = () => { adding = true; view(); top(); };
    if ($('#new')) $('#new').onclick = () => working($('#new'), 'Writing one…', async () => { const d = await api('POST', '/roleplay/new', { level }); begin(add1(d.scenario)); });
  }
  async function working(b, text, fn) { if (busy) return; busy = true; const was = b.textContent; b.disabled = true; b.textContent = text; try { await fn(); } catch (e) { say(e); if (b.isConnected) { b.disabled = false; b.textContent = was; } } finally { busy = false; } }
  function add1(sc) { const m = { id: uid('rps_'), kind: 'scenario', sc, at: Date.now() }; S.meta[m.id] = m; saveMeta(m); return { ...sc, id: m.id, own: true }; }
  function begin(sc) { R = { sc, time: R?.time || 'official', stage: 'read', notes: '', answer: '', replies: [], scores: {} }; keep(); view(); top(); }

  function add() {
    const f = (id, label, rows, hint = '') => `<label class="lbl">${label}${rows ? `<textarea id="${id}" rows="${rows}" maxlength="4000"></textarea>` : `<input type="text" id="${id}" maxlength="200">`}${hint && `<small class="muted">${hint}</small>`}</label>`;
    page(`<h1>Add Your Own</h1><p class="lead">Only you can see it. It's saved to your account.</p>
      <div class="chips" role="group" aria-label="Level">${LEVELS.map(l => `<button class="chip" data-l="${l}" aria-pressed="${l === level}">${l}</button>`).join('')}</div>
      ${ai ? '<label class="lbl">From a PDF<input type="file" id="pdf" accept="application/pdf"><small class="muted">One roleplay, up to 3 MB. AI reads it once to fill this in, and the file isn\'t kept.</small></label><p class="muted" id="reading" role="status"></p>' : ''}
      ${f('t', 'Title')}${f('you', 'Your role')}${f('judge', "The judge's role")}${f('sit', 'Situation', 7)}${f('task', 'What you have to do', 3)}${f('sk', 'Performance Indicators', 5, 'One per line, three to five.')}${f('qs', "Judge's questions", 2, 'One per line, if you have them.')}
      <p class="row"><button class="btn primary" id="save">Save and Open</button><button class="btn" id="back">Back</button></p>`);
    main.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { level = b.dataset.l; main.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
    const lines = id => $('#' + id).value.split('\n').map(x => x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    $('#back').onclick = () => { adding = false; view(); top(); };
    $('#save').onclick = () => {
      const sc = cleanScenario({ title: $('#t').value || 'My roleplay', level, event: 'My own', you: $('#you').value, judge: $('#judge').value, situation: $('#sit').value, task: $('#task').value, skills: lines('sk'), questions: lines('qs') });
      if (!sc) return toast('Add a situation, a task and at least three performance indicators.', true); adding = false; begin(add1(sc));
    };
    if ($('#pdf')) $('#pdf').onchange = async e => {
      const file = e.target.files[0]; if (!file) return; const note = t => { if ($('#reading')) $('#reading').textContent = t; };
      if (file.size > 2_900_000) { e.target.value = ''; return note('That file is over 3 MB. Paste the roleplay below instead.'); }
      note('Reading it…'); e.target.disabled = true;
      try {
        const pdf = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(file); });
        const { scenario: s } = await api('POST', '/roleplay/read', { pdf, level }); if (!$('#sit')) return;
        for (const [id, v] of [['t', s.title], ['you', s.you], ['judge', s.judge], ['sit', s.situation], ['task', s.task], ['sk', s.skills.join('\n')], ['qs', s.questions.join('\n')]]) $('#' + id).value = v;
        note('Check that it was read correctly, then save.');
      } catch (x) { note(x.status === 0 ? 'That needs internet.' : x.message || 'That file could not be read.'); } finally { if ($('#pdf')) $('#pdf').disabled = false; }
    };
  }

  const paras = t => esc(t).split(/\n+/).map(x => `<p>${x}</p>`).join('');
  const brief = sc => `<dl class="props"><div><dt>You Are</dt><dd>${esc(sc.you)}</dd></div><div><dt>The Judge Is</dt><dd>${esc(sc.judge)}</dd></div></dl>${paras(sc.situation)}<div class="callout"><b>Your Task</b>${paras(sc.task)}</div><h2>Performance Indicators</h2><ol class="pis">${sc.skills.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
  const box = (id, label, rows, v, hint) => `<label class="lbl">${label}<textarea id="${id}" rows="${rows}" maxlength="${MAX_TEXT}" placeholder="${esc(hint || '')}">${esc(v || '')}</textarea></label>`;
  const head = (l, r = '') => `<div class="qhead"><button id="out">Exit</button><span>${l}</span>${r}</div>`;
  function leave() { $('#out').onclick = () => { if (R.stage !== 'read' && !confirmInline($('#out'), 'Click again to stop. What you typed is lost')) return; R = null; keep(); view(); top(); }; }
  const goTo = st => { R.stage = st; const m = st === 'plan' ? TIMES[R.time][0] : st === 'talk' ? TIMES[R.time][1] : 0; R.end = m ? Date.now() + m * 60000 : 0; R.len = m * 60000; keep(); view(); top(); };
  function run(done) {
    if (!R.end) return; const el = $('#left'), bar = $('#leftbar');
    const show = () => { const ms = R.end - Date.now(); if (!el.isConnected) return clearInterval(tick); el.textContent = clock(ms); el.classList.toggle('low', ms < 60000); bar.style.width = Math.max(0, ms / R.len * 100) + '%'; if (ms <= 0) { clearInterval(tick); done(); } };
    show(); tick = setInterval(show, 250);
  }
  const timer = () => R.end ? '<span class="clock" id="left" role="timer"></span>' : '<span></span>', line = () => R.end ? '<div class="goal tline"><i id="leftbar"></i></div>' : '';

  function stage() {
    const sc = R.sc, at = R.stage;
    if (at === 'score') return selfScore();
    if (at === 'read') {
      page(`${head(esc(sc.level))}<h1>${esc(sc.title)}</h1><p class="muted">${esc(sc.event)}</p>
        <fieldset><legend>Timing</legend><div class="chips">${Object.entries(TIMES).map(([k, t]) => `<button class="chip" data-time="${k}" aria-pressed="${R.time === k}">${t[2]}</button>`).join('')}</div></fieldset>
        <p>The scenario opens when the clock starts, just like at the event. You plan first, then type what you'd say to the judge.</p>
        <p class="row"><button class="btn primary" id="go">Start Planning</button>${ai ? '<button class="btn" id="quiz">Practice Questions From This</button>' : ''}${sc.own ? '<button class="btn danger" id="del">Delete</button>' : ''}</p>`);
      main.querySelectorAll('[data-time]').forEach(b => b.onclick = () => { R.time = b.dataset.time; keep(); stage(); });
      $('#go').onclick = () => goTo('plan'); leave();
      if ($('#quiz')) $('#quiz').onclick = () => working($('#quiz'), 'Writing questions…', async () => { const d = await api('POST', '/roleplay/questions', { scenario: sc }); quiz = { sc, list: d.questions, i: 0, picks: [] }; view(); top(); });
      if ($('#del')) $('#del').onclick = () => { if (confirmInline($('#del'), 'Click again to delete')) { del(sc.id); R = null; keep(); view(); } };
      return;
    }
    if (at === 'plan') {
      page(`${head('Plan', timer())}${line()}<h1>${esc(sc.title)}</h1>${brief(sc)}
        ${box('notes', 'Your thinking', 9, R.notes, 'Ideas, the order you’ll go in, and one line for each performance indicator')}
        <div class="gobar"><span class="muted">You keep these notes while you present.</span><button class="btn primary" id="next">Start Presenting</button></div>`);
      $('#notes').oninput = e => { R.notes = e.target.value; keep(); }; $('#next').onclick = () => goTo('talk'); leave();
      return run(() => { toast("Time's up. Now present."); goTo('talk'); });
    }
    page(`${head('Present', timer())}${line()}<h1>${esc(sc.title)}</h1>
      <details class="fold"><summary>Scenario</summary>${brief(sc)}</details>${R.notes ? `<details class="fold" open><summary>Your Notes</summary><div class="notes">${paras(R.notes)}</div></details>` : ''}
      ${box('answer', 'What you say to the judge', 14, R.answer, 'Type it the way you’d say it. Start by greeting the judge.')}
      ${R.asked ? sc.questions.map((q, i) => `<div class="callout"><b>The Judge Asks</b><p>${esc(q)}</p></div>${box('r' + i, 'Your answer', 3, R.replies[i])}`).join('') : ''}
      <div class="gobar"><span class="muted" id="words"></span>${sc.questions.length && !R.asked ? '<button class="btn primary" id="ask">Hear the Judge’s Questions</button>' : '<button class="btn primary" id="fin">Finish</button>'}</div>`);
    const words = () => { $('#words').textContent = many((R.answer.match(/\S+/g) || []).length, 'word'); }; words();
    $('#answer').oninput = e => { R.answer = e.target.value; words(); keep(); };
    sc.questions.forEach((_, i) => { if ($('#r' + i)) $('#r' + i).oninput = e => { R.replies[i] = e.target.value; keep(); }; });
    if ($('#ask')) $('#ask').onclick = () => { R.asked = true; keep(); stage(); $('#r0').focus(); };
    if ($('#fin')) $('#fin').onclick = () => finish(); leave();
    run(() => { toast("Time's up."); finish(); });
  }
  function finish() { R.end = 0; R.stage = 'score'; keep(); view(); top(); }

  function store(by, scores, extra = {}) {
    const t = { id: uid('rp_'), kind: 'roleplay', at: Date.now(), scenario: R.sc, notes: R.notes, answer: R.answer, replies: R.replies, time: R.time, by, scores, total: totalOf(R.sc, scores), ...extra };
    S.meta[t.id] = t; saveMeta(t); R = null; keep(); look = t; app.sent(); view(); top();
  }
  function selfScore() {
    const sc = R.sc, rows = rowsFor(sc); let group = '';
    const left = () => rows.filter(r => R.scores[r.key] === undefined).length;
    page(`${head('Score')}<h1>How Did It Go?</h1>
      ${ai ? '<div class="callout"><b>Score It with AI</b><p>Claude reads what you typed and fills in the judge’s form, with a reason for each row. It can be wrong, so treat it as practice, not a real judge.</p><p><button class="btn primary" id="ai">Score It for Me</button></p></div><h2>Or Score It Yourself</h2>' : '<p class="lead">Read your answer back, then fill in the form like a judge would.</p>'}
      <details class="fold" ${ai ? '' : 'open'}><summary>What You Said</summary><div class="notes">${paras(R.answer) || '<p class="muted">Nothing typed.</p>'}${sc.questions.map((q, i) => `<p class="muted">${esc(q)}</p>${paras(R.replies[i] || '(no answer)')}`).join('')}</div></details>
      <div class="form">${rows.map(r => `${r.group !== group ? `<h3>${group = r.group}</h3>` : ''}<div class="frow"><p id="l-${r.key}">${esc(r.name)}</p><div class="chips" role="group" aria-labelledby="l-${r.key}">${RANKS.map((n, i) => `<button class="chip" data-r="${r.key}" data-i="${i}" aria-pressed="${R.scores[r.key] === pointsFor(i, r.max)}">${n}<small>${pointsFor(i, r.max)}</small></button>`).join('')}</div></div>`).join('')}</div>
      <div class="gobar"><span id="sum"></span><button class="btn primary" id="keep">Save Score</button></div>`);
    const sum = () => { $('#sum').textContent = left() ? `${many(left(), 'row')} left` : `${totalOf(sc, R.scores)} of 100`; $('#keep').disabled = !!left(); }; sum();
    main.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { const r = rows.find(x => x.key === b.dataset.r); R.scores[r.key] = pointsFor(+b.dataset.i, r.max); keep(); main.querySelectorAll(`[data-r="${r.key}"]`).forEach(x => x.setAttribute('aria-pressed', x === b)); sum(); });
    $('#keep').onclick = () => store('self', R.scores); leave();
    if ($('#ai')) $('#ai').onclick = () => working($('#ai'), 'Reading your answer…', async () => { const g = await api('POST', '/roleplay/grade', { scenario: sc, notes: R.notes, answer: R.answer, replies: R.replies }); if (R?.sc === sc) store('ai', g.scores, { why: g.notes, good: g.good, fix: g.fix, better: g.better }); });
  }

  function result(t) {
    const rows = rowsFor(t.scenario); let group = ''; const part = g => rows.filter(r => r.group === g).reduce((n, r) => [n[0] + (t.scores[r.key] || 0), n[1] + r.max], [0, 0]).join(' of ');
    const li = l => `<ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    page(`<p class="muted">${t.by === 'ai' ? 'AI practice score' : 'Your own score'}, ${app.fmtDate(t.at)}</p><h1>${t.total} of 100</h1><p class="lead">${esc(t.scenario.title)}</p>
      ${t.good?.length ? `<h2>What Worked</h2>${li(t.good)}` : ''}${t.fix?.length ? `<h2>Work on This Next</h2>${li(t.fix)}` : ''}${t.better ? `<div class="callout"><b>One Way to Say It</b>${paras(t.better)}</div>` : ''}
      <h2>Judge's Form</h2><div class="form done">${rows.map(r => `${r.group !== group ? `<h3>${group = r.group}<span>${part(r.group)}</span></h3>` : ''}<div class="frow"><p>${esc(r.name)}${t.why?.[r.key] ? `<small>${esc(t.why[r.key])}</small>` : ''}</p><p class="pt"><b>${t.scores[r.key] ?? 0}</b> of ${r.max}<small>${RANKS[rankOf(t.scores[r.key] || 0, r.max)]}</small></p></div>`).join('')}</div>
      <details class="fold"><summary>What You Said</summary><div class="notes">${paras(t.answer) || '<p class="muted">Nothing typed.</p>'}</div></details>${t.notes ? `<details class="fold"><summary>Your Notes</summary><div class="notes">${paras(t.notes)}</div></details>` : ''}
      <p class="row"><button class="btn primary" id="again">Try It Again</button><button class="btn" id="all">All Roleplays</button><button class="btn danger" id="del">Delete</button></p>`);
    $('#again').onclick = () => { look = null; begin(t.scenario); }; $('#all').onclick = () => { look = null; view(); top(); };
    $('#del').onclick = () => { if (confirmInline($('#del'), 'Click again to delete')) { del(t.id); look = null; view(); top(); } };
  }

  // Questions the AI writes from a scenario. They're for learning the ideas in it, so they aren't saved and never touch exam scores.
  function ask() {
    const q = quiz.list[quiz.i], pick = quiz.picks[quiz.i], end = () => { quiz = null; view(); top(); };
    if (!q) {
      const right = quiz.list.filter((x, i) => x.answer === quiz.picks[i]).length;
      page(`<h1>${right} of ${quiz.list.length} Right</h1><p class="lead">From “${esc(quiz.sc.title)}”.</p><p class="muted">AI wrote these for practice. They don't change your scores.</p><p class="row"><button class="btn primary" id="rp">Now Do the Roleplay</button><button class="btn" id="all">All Roleplays</button></p>`);
      $('#rp').onclick = () => { const sc = quiz.sc; quiz = null; begin(sc); goTo('plan'); }; $('#all').onclick = () => { R = null; keep(); end(); }; return;
    }
    page(`<div class="qhead"><button id="out">Exit</button><span>${quiz.i + 1} of ${quiz.list.length}</span></div><details class="fold"><summary>Scenario</summary>${brief(quiz.sc)}</details><h1 class="stem" tabindex="-1">${esc(q.stem)}</h1>
      <div class="choices">${q.choices.map((c, i) => `<button class="choice${pick === undefined ? '' : i === q.answer ? ' right' : i === pick ? ' wrong' : ''}" data-i="${i}" ${pick === undefined ? '' : 'disabled'}>${letter(i)}<span>${esc(c)}</span></button>`).join('')}</div>
      ${pick === undefined ? '' : `<p class="why"><b>${pick === q.answer ? 'Right.' : 'Not quite.'}</b> ${esc(q.why)}</p><div class="act"><button class="btn primary" id="next">${quiz.i + 1 < quiz.list.length ? 'Next Question' : 'See score'}</button></div>`}`);
    $('#out').onclick = end; main.querySelectorAll('.choice').forEach(b => b.onclick = () => { quiz.picks[quiz.i] = +b.dataset.i; ask(); $('#next').focus({ preventScroll: true }); });
    if ($('#next')) $('#next').onclick = () => { quiz.i++; ask(); top(); };
  }
  return { view, tries };
}
