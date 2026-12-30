// UI layer. Renders views into <main> from the in-memory state, saves through store.js.
import {
  COMPETITION, BLUEPRINTS, ACTIVE_BLUEPRINT, IAS, scorable, mergeRecords, iaStats, recommend, pickQuestions,
  annotateAttempts, allAttempts, scoreSession, localISO, daysBetween, linkFamily, unlinkFamily, matchIA, iaFromPI, hash, applyKeyToSource,
  predictAreas, sortQuestions, nearIdentical, reviewPlan, reviewCounts, homeStats, resumeAt, shownChoices, showing, soundSession, openIA, matchImported, keyFit,
  DIFFICULTIES, difficulty, examLevels, fits, repeated, DUPLICATES, applyTopicHints, adjustRatings, applyClaudeAnswers, readAnswersFile, rescore, poolFor, NO_TOPIC, standings, slots, placeRetry, weakSkills, pickReason, countsIn, unsureKey, officialKey,
} from './model.js';
import { parseExamText, parseCSV, parseRows, parseJSONQuestions, guessMeta, itemsToText, applyKeys, matchKey } from './parse.js';
import { STUDY } from './study-config.js';
import { openStore, putMany, forgetDevice, api } from './store.js';
import { askSignIn, viewPeople } from './account.js';
import { glass, pour, graphs, testScores, drawGraphs } from './home.js';
import { makeTests } from './tests.js';
import { isTest, mergeTests, regrade } from './tests-model.js';
import { ALL_DAYS, joinGlasses, progress, toSave } from './plan-model.js';
import { makePlan } from './plan.js';
import { makeMistakes, warmup, WARM } from './mistakes.js';
import { makeCards } from './cards.js';
import { makeChallenge, linkCode } from './challenge.js';
import { GUEST, isGuest, setGuest, moveGuest, followTabs, makeGuest } from './guest.js';
import { loadLibrary, withLibrary } from './library.js';

// Difficulty and topic estimates, fetched with the questions. Without them everything shows as not rated.
let BASE = new Map(), RATINGS = BASE, MOVED = new Map(), TOPICS = new Map(); // BASE is Claude's estimate; RATINGS has your answers applied
const loadRatings = () => import('./ratings.js').then(m => { BASE = RATINGS = m.RATINGS; TOPICS = m.TOPICS; }).catch(() => {});

const $ = s => document.querySelector(s);
const main = $('#main');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (k, n) => n ? Math.round(k / n * 100) + '%' : '–';
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const S = { me: null, store: null, questions: new Map(), sessions: new Map(), sources: new Map(), meta: { settings: { id: 'settings', level: 'Association' }, review: { id: 'review', dismissed: [] } }, loaded: false, practice: null, pending: [], hideNums: localStorage.getItem('study-nums') === 'hidden' };

const PROV = {
  verified: ['Verified by you', 'ok'], source: ['Exam answer key', 'ok'], user: ['Answer entered by you (unverified)', 'warn'],
  claude: ['Unofficial answer', 'warn'],
  'original-demo': ['Original practice question', 'demo'], missing: ['No answer key: not scored', 'bad'], conflict: ['Sources disagree: not scored', 'bad'],
};
const provOf = q => q.answerStatus === 'claude' && q.answerYours ? ['Unofficial answer, picked by you', 'warn'] : q.answerStatus === 'claude' && q.answerUnsure ? ['Unofficial answer, uncertain', 'warn'] : PROV[q.answerStatus] || ['', ''];
const ICON = {
  check: '<svg class="i" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 11.5l5 5L18.5 6"/></svg>',
  cross: '<svg class="i" viewBox="0 0 22 22" aria-hidden="true"><path d="M5.5 5.5l11 11M16.5 5.5l-11 11"/></svg>',
  grid: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>',
  out: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/></svg>',
  down: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  flag: '<svg class="i" viewBox="0 0 18 20" aria-hidden="true"><path d="M3 19V2h12l-3 4.5 3 4.5H3"/></svg>',
};
const EXPL_PROV = { source: 'Explanation from exam', user: 'Your note', 'original-demo': 'Written for this site', unofficial: 'Unofficial explanation' };
const IA_PROV = { source: 'from file', 'pi-code': 'from its PI code', predicted: 'estimate', user: 'set by you' };
const DIFF = { easy: 'Easy', medium: 'Medium', hard: 'Hard', none: 'Not rated' };
const LEVEL_NAME = { Association: 'State' };
const rerate = () => { ({ ratings: RATINGS, moved: MOVED } = adjustRatings(questions(), sessions(), BASE)); };
const ratedBy = q => { const m = MOVED.get(q.fp); return q.difficulty ? 'set by you' : m ? `the unofficial rating was ${DIFF[m.from].toLowerCase()}, but you got ${m.k} of ${m.n} like it right on the first try` : 'unofficial rating'; };

// The exam levels in your imports, in competition order, then Duplicates if any question is on more than one exam.
function levelsHere() {
  const order = ['District', 'State', 'Association', 'ICDC'], at = l => (order.indexOf(l) + 1 || 9);
  const qs = questions(), found = [...new Set(qs.flatMap(examLevels))].filter(l => l !== DUPLICATES).sort((a, b) => at(a) - at(b) || a.localeCompare(b));
  return repeated(qs).size ? [...found, DUPLICATES] : found;
}
const diffOptions = (list, cur) => { const n = {}; for (const q of list) { const d = difficulty(q, RATINGS) || 'none'; n[d] = (n[d] || 0) + 1; }
  return `<option value="">Any difficulty</option>${[...DIFFICULTIES, 'none'].filter(d => n[d]).map(d => `<option value="${d}" ${cur === d ? 'selected' : ''}>${DIFF[d]} (${n[d]})</option>`).join('')}`; };
const levelOptions = cur => `<option value="">Any exam level</option>${levelsHere().map(l => `<option value="${esc(l)}" ${cur === l ? 'selected' : ''}>${esc(LEVEL_NAME[l] || l)}</option>`).join('')}`;
const MODES = {
  adaptive: ['Smart pick', 'Reviews that are due, plus new ones on your weak topics that count most at State, State exams first.'],
  mixed: ['Random', "Any question, shuffled. New ones come first, State exams before the rest."],
  new: ['New to me', "Only ones you've never seen, State exams first."],
  missed: ['Missed', 'Ones you got wrong last time.'],
  unsure: ['Not sure', "Ones you guessed or weren't sure about last time."],
  due: ['Due for review', "Ones you missed, guessed on or haven't seen for a while."],
  flagged: ['Flagged', 'Ones you flagged to come back to.'],
};
// A choice of questions in a few words, such as "Random · Pricing · Hard". Older sets saved one topic as plain text.
const listOf = v => [v ?? []].flat().filter(Boolean);
function mixName(s) {
  const some = (v, name, word) => { const l = listOf(v); return l.length > 2 ? `${l.length} ${word}` : l.map(name).join(', '); };
  return [s.label || MODES[s.mode]?.[0] || s.mode, some(s.ia, x => x === NO_TOPIC ? NO_AREA : x, 'topics'), some(s.diff, d => DIFF[d], 'difficulties'), some(s.exam, l => LEVEL_NAME[l] || l, 'exam levels')].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
const PILL = { saved: ['Saved', 'ok'], saving: ['Saving…', ''], offline: ['Offline: will sync', 'warn'], signedout: ['Sign in to sync', 'bad'], slow: ['Still saving', 'warn'], error: ['Not synced yet', 'bad'] };
// Says nothing while saving works. A problem stays up until something is saved, and so does a save that takes too long.
let slowSave = 0;
function showStatus(kind, msg) {
  const el = $('#store-kind'), fine = kind === 'saved' || kind === 'saving';
  if (kind !== 'saving') { clearTimeout(slowSave); slowSave = 0; } else { slowSave ||= setTimeout(() => showStatus('slow'), 1e4); if (!el.hidden) return; }
  const [t, c] = PILL[kind];
  el.className = `pill ${c}`; el.title = msg || t; el.textContent = t; el.hidden = fine;
  if (kind === 'signedout' && S.loaded) toast('You were signed out. Reload the page to sign in; your answers are kept on this device until then.', true);
}

const guestHere = () => isGuest() && location.hash !== '#signin' && !linkCode();
async function getMe() {
  const last = localStorage.getItem('study-me');
  try {
    const me = (await api('GET', '/me', null, last || isGuest() ? 4000 : 0)).me;
    if (me) { localStorage.setItem('study-me', JSON.stringify(me)); return me; }
  } catch (e) {
    // No connection: carry on as whoever last signed in on this browser.
    if (e.status === 0 && last) return { ...JSON.parse(last), away: true };
    if (!last && guestHere()) return GUEST; // the samples need no server
    renderLoading(e.message + ' Reload to try again.'); return null;
  }
  localStorage.removeItem('study-me');
  return guestHere() ? GUEST : askSignIn();
}

// The site used to come with its own questions. Copies of those can still be in someone's account
// (saved with a note or flag) or in a backup, so they are left out here. Anything a person imported stays.
const RETIRED = new Set(['src_shared', 'src_demo_v1']);
function keepQuestion(q) {
  const occ = q.occurrences || [], mine = occ.filter(o => !RETIRED.has(o.sourceId));
  if (occ.length && !mine.length) return false;
  if (mine.length < occ.length) q.occurrences = mine;
  return true;
}

const included = { questions: new Map(), sources: new Map() };
const fromLibrary = q => withLibrary(q, included.questions.get(q.id));

// The cookie is shared across tabs, but each tab has its own in-memory study data.
let leaving = false;
function leaveAccount() {
  if (leaving) return;
  leaving = true;
  S.store?.close();
  document.body.replaceChildren();
  location.reload();
}
function checkAccount() {
  if (!S.me || S.me.guest || leaving) return;
  const current = JSON.parse(localStorage.getItem('study-me') || 'null');
  if (current?.email !== S.me.email) leaveAccount();
}
addEventListener('study-account-changed', leaveAccount);
addEventListener('storage', e => { if (e.key === 'study-me' || e.key === null) checkAccount(); });
addEventListener('pageshow', checkAccount);

async function boot() {
  const pending = localStorage.getItem('study-cleanup');
  if (pending) return clearCopy(pending);
  renderLoading('Loading…');
  S.me = await getMe();
  if (!S.me) return;
  const { away, ...who } = S.me, guest = !!S.me.guest; let was = null; if (!guest) localStorage.setItem('study-me', JSON.stringify(who));
  document.body.classList.toggle('guest', guest); if (guest) followTabs();
  try {
    S.store = await openStore(S.me.email, { onStatus: showStatus, onRemote: applyRemote, onWait: renderLoading, patience: away ? 0 : 4000, local: guest });
    if (!guest && isGuest()) was = await moveGuest(S.store);
    const [qs, ss, src, meta, library] = await Promise.all([
      ...['questions', 'sessions', 'sources', 'meta'].map(c => S.store.all(c)),
      guest ? null : loadLibrary(S.store, api),
      loadRatings(),
    ]);
    if (library) {
      for (const exam of library.sources) {
        included.sources.set(exam.id, exam);
        S.sources.set(exam.id, exam);
      }
      for (const q of library.questions) {
        included.questions.set(q.id, q);
        S.questions.set(q.id, structuredClone(q));
      }
    }
    qs.filter(keepQuestion).forEach(q => S.questions.set(q.id, fromLibrary(q)));
    applyTopicHints(questions(), TOPICS);
    ss.filter(soundSession).forEach(x => S.sessions.set(x.id, x));
    for (const x of sessions()) if (regrade(x, questions())) saveSession(x);
    src.filter(x => !RETIRED.has(x.id)).forEach(x => S.sources.set(x.id, x));
    meta.forEach(m => { S.meta[m.id] = { ...S.meta[m.id], ...m }; });
  } catch (e) {
    // Never show an empty account when the saved one just couldn't be read.
    renderLoading('Could not open your study data: ' + (e.message || e) + ' Reload to try again.');
    return;
  }
  if (linkCode()) { CHALLENGE.open(linkCode()); history.replaceState(null, '', '/#challenge'); }
  S.loaded = true; nameTheme(); applyRemote(early.splice(0));
  document.body.classList.add('in');
  for (const x of S.sessions.values()) if (!x.endedAt && x.queue) x.idx = resumeAt(x);
  const open = [...S.sessions.values()].filter(x => !x.endedAt && x.queue && x.queue.slice(x.idx).some(id => S.questions.has(id))).sort((a, b) => b.startedAt - a.startedAt)[0];
  if (open && !open.paused && !S.practice && (!isTest(open) || location.hash === '#practice')) S.practice = { session: open, revealed: false, picked: null, conf: null, t0: Date.now() };
  if (guest && !questions().length) { await GUESTS.start(); if (S.practice) return; } // the button opens the first question right away
  route();
  if (was) toast(was === 'moved' ? 'Your guest answers are in your account now.' : "Your guest answers weren't added, because this account already has its own.");
}

// Changes made on another device while this page is open.
const early = []; // arrived while the page was still opening
function applyRemote(list) {
  if (!S.loaded) { early.push(...list); return; }
  let moved = false; // the set on this page went on somewhere else
  for (const [coll, id, value] of list) {
    const base = included[coll]?.get(id);
    const doc = value ?? (base ? structuredClone(base) : null);
    if (doc && coll === 'questions') fromLibrary(doc);
    if (coll === 'meta') { if (doc) S.meta[id] = id === 'glasses' ? joinGlasses(S.meta[id], doc) : { ...S.meta[id], ...doc }; else if (id.startsWith('test_')) delete S.meta[id]; continue; }
    const map = S[coll]; if (!map || doc && (coll === 'sessions' && !soundSession(doc) || coll === 'questions' && !keepQuestion(doc) || coll === 'sources' && RETIRED.has(id))) continue;
    const P = S.practice, cur = coll === 'sessions' && map.get(id);
    if (cur && cur.marks && doc?.marks) { // one test on two devices
      const m = mergeTests(cur, doc), idx = cur.idx, was = cur.endedAt; Object.assign(cur, m.doc);
      if (regrade(cur, questions()) || m.news) saveSession(cur);
      if (P?.session === cur) {
        if (!cur.endedAt) cur.idx = idx; else if (!was) P.showSummary = true;
        if (location.hash === '#practice' && (!P.check || P.showSummary)) route();
      }
      continue;
    }
    if (coll === 'sessions' && doc && P && P.session.id === id) {
      if (P.showSummary) { P.session = doc; map.set(id, doc); continue; }
      const mine = new Set(P.session.items.map(i => i.qid + ' ' + i.at));
      if (!doc.endedAt && (doc.items || []).every(i => mine.has(i.qid + ' ' + i.at))) continue;
      if (!doc.endedAt) doc.idx = resumeAt(doc);
      const open = S.questions.get(P.session.queue[P.look ?? P.session.idx]); if (open && location.hash === '#practice') keepNote(open);
      S.practice = doc.endedAt || doc.idx >= doc.queue.length ? null : { session: doc, revealed: false, picked: null, conf: null, t0: Date.now() };
      moved = true;
    }
    if (doc && coll === 'questions' && map.has(id)) { become(map.get(id), doc); continue; }
    if (doc && coll === 'questions') applyTopicHints([doc], TOPICS);
    if (doc) map.set(id, doc);
    else map.delete(id);
  }
  // Redraw only pages where nobody is typing or halfway through a question.
  if (['', '#today', '#progress'].includes(location.hash) || moved && location.hash === '#practice' && !S.mixing) route();
  else if (location.hash === '#bank' && list.some(([coll]) => coll === 'questions') && !editing() && !main.contains(document.activeElement?.closest('input,select,textarea'))) { const y = scrollY; rerate(); viewBank(); scrollTo(0, y); }
}

async function signOut() {
  const err = await S.store.settle();
  if (err && !confirmInline($('#signout'), 'Some answers aren\'t saved online yet. Click again to sign out and lose them')) return;
  try { await api('POST', '/logout', {}); } catch (e) { toast('Could not sign out: ' + e.message, true); return; }
  await forgetHere();
}
async function forgetHere() {
  leaving = true;
  S.store.close();
  localStorage.setItem('study-cleanup', S.me.email);
  if (S.me.guest) setGuest(false);
  localStorage.removeItem('study-me');
  localStorage.removeItem('study-look');
  localStorage.removeItem('study-out');
  sessionStorage.removeItem('study-challenge');
  await clearCopy(S.me.email);
}

async function clearCopy(email) {
  document.body.replaceChildren();
  try {
    await forgetDevice(email);
    localStorage.removeItem('study-cleanup');
    location.hash = '';
    location.reload();
  } catch (e) {
    const message = document.createElement('p'), retry = document.createElement('button');
    message.textContent = 'Saved work may still be on this device. ' + e.message;
    retry.textContent = 'Try clearing again';
    retry.onclick = () => clearCopy(email);
    document.body.append(message, retry);
  }
}
// True once a whole copy of the site is on this device.
const offlineReady = async () => { try { return !!(await navigator.serviceWorker.getRegistration())?.active && (await caches.keys()).some(k => k.startsWith('site-')); } catch (e) { return false; } };
function renderLoading(msg) { main.innerHTML = `<section class="band"><p class="muted">${esc(msg)}</p></section>`; }

// Changes some fields of a question and saves only those, so an edit made in another tab or on another device stays.
function editQ(q, change) {
  const fields = { ...change, updatedAt: Date.now() };
  for (const [k, v] of Object.entries(fields)) if (v === undefined) delete q[k]; else q[k] = v;
  return S.store.patch('questions', q.id, fields, included.questions.get(q.id)).then(doc => {
    if (doc) become(q, fromLibrary(doc));
    return !!doc;
  }).catch(e => { toast('Not saved: ' + (e.message || e.code), true); return false; });
}
// The open page holds on to its question, so new contents go into the same object.
function become(q, doc) { applyTopicHints([doc], TOPICS); for (const k of Object.keys(q)) if (!(k in doc)) delete q[k]; Object.assign(q, doc); }
let sessionChain = Promise.resolve();
const saveSession = s => { s.updatedAt = Date.now(); const copy = JSON.parse(JSON.stringify(s)); sessionChain = sessionChain.then(() => S.store.put('sessions', copy)).catch(e => toast('Progress not saved: ' + (e.message || e.code), true)); return sessionChain; };
const saveMeta = m => S.store.put('meta', m).catch(e => toast('Not saved: ' + (e.message || e.code), true));

// Saves only some fields of a meta item, so another tab or device can change the others at the same time.
const editMeta = (id, fields) => S.store.patch('meta', id, fields).then(doc => doc || S.store.put('meta', { ...S.meta[id], id })).catch(e => toast('Not saved: ' + (e.message || e.code), true));

function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = 'toast', bad ? 6000 : 2800);
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
const ROUTES = { today: viewToday, plan: () => PLANNER.view(), practice: viewPractice, test: () => TESTS.view(), bank: viewBank, import: viewImport, progress: viewProgress, mistakes: () => MISTAKES.view(), cards: () => CARDS.view(), challenge: () => CHALLENGE.view(), data: viewData, people: () => S.me.admin ? viewPeople(toast) : viewToday() };
function route() {
  if (!S.loaded) return;
  let name = (location.hash || '#today').slice(1);
  if (S.me.guest) { // a guest has the samples and their score; signing in starts from a fresh page
    if (name === 'signin') return location.reload();
    if (name !== 'practice' || !S.practice) name = 'today';
  }
  const fn = name === 'today' && S.me.guest ? GUESTS.view : ROUTES[name] || viewToday;
  const tab = { import: 'bank', people: 'data', test: 'practice', mistakes: 'progress', cards: 'progress', challenge: 'practice' }[name] || (ROUTES[name] ? name : 'today');
  document.querySelectorAll('nav a, #gear').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + tab ? 'page' : 'false'));
  document.body.classList.remove('studying');
  const P = name === 'practice' && S.practice;
  rerate();
  fn();
  main.focus({ preventScroll: true });
}
// Works out today, saves finished days, and says when one is done.
function note() {
  const p = progress(questions(), sessions(), S.meta.plan, S.meta.glasses), was = S.meta.glasses, doc = toSave(was, p);
  if (doc) { const t = localISO(); S.meta.glasses = doc; saveMeta(doc); if (doc.log[t]?.done && !was?.log?.[t]?.done) toast("That's today done."); }
  return { p };
}
addEventListener('hashchange', () => { S.mixing = false; window.scrollTo(0, 0); route(); });

const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const questions = () => [...S.questions.values()];
const sessions = () => [...S.sessions.values()];
// Scores leave out answers Claude wasn't sure of, and with the choice on Progress everything without an official key.
const officialOnly = () => !!S.meta.settings.official;
const scored = () => questions().filter(q => countsIn(q, officialOnly()));
const counts = id => { const q = S.questions.get(id); return !q || countsIn(q, officialOnly()); };
const leftOut = n => officialOnly() ? `${many(n, 'question')} without an official key ${n === 1 ? "isn't" : "aren't"} counted.` : `${many(n, 'question')} ${n === 1 ? "isn't" : "aren't"} counted, because the unofficial answer is uncertain.`;
// Said before answering, so a miss against an answer that isn't DECA's own is no surprise.
const keyNote = q => q.answerStatus === 'claude' ? `<p class="nokey"><span class="pill warn">${q.answerYours ? 'Unofficial answer, picked by you' : q.answerUnsure ? "Unofficial answer, uncertain: doesn't count" : 'Unofficial answer'}</span></p>` : '';
const level = () => S.meta.settings.level || 'Association';

function bankCounts() {
  const qs = questions();
  const sc = qs.filter(scorable);
  return {
    unique: qs.length, scorable: sc.length,
    appearances: qs.reduce((s, q) => s + (q.occurrences || []).length, 0),
    families: new Set(qs.map(q => q.familyId)).size,
    missing: qs.filter(q => q.answerStatus === 'missing').length,
    conflict: qs.filter(q => q.answerStatus === 'conflict').length,
    review: qs.filter(q => q.issues && q.issues.length).length,
    unclassified: sc.filter(q => !q.ia).length,
    imported: qs.filter(q => q.origin === 'imported').length,
    demo: qs.filter(q => q.origin === 'demo').length,
  };
}

// ---------------------------------------------------------------------------
// Home (the address stays #today, so old links and bookmarks still work)
// ---------------------------------------------------------------------------
// Today's number and one button on the left, the glass that fills as questions are learned on the right, then the graphs.
function viewToday() {
  const c = bankCounts();
  if (!c.scorable) {
    // Nothing to practice yet: the one thing to do is import.
    main.innerHTML = `<section class="band today"><div class="wrap dash"><div class="cup"><div class="fill">${glass(0)}<p><b>Empty for now</b></p></div><div>
      <h1>${c.unique ? 'Add an answer key' : 'Import your first exam'}</h1>
      <p class="sub">${c.unique ? "Your questions don't have answers yet. Import the answer key and it pairs up by itself." : 'Add practice exams you have. They turn into questions, a daily plan and graphs that only you can see.'}</p>
      <a class="btn primary" href="#import">${c.unique ? 'Import the key' : 'Import exams'}</a>${c.unique ? '' : '<p class="skip"><button class="link" id="sample">Try 20 sample questions</button></p>'}</div></div></div></section>`;
    if ($('#sample')) $('#sample').onclick = () => trySamples();
    return;
  }
  const h = homeStats(scored(), sessions()), { p } = note(), t = p.today, days = h.daysLeft, share = h.total ? h.learned / h.total : 0;
  // A set from today carries on with the main button. Older ones wait in a row, so they can't hold up today.
  const sets = waitingSets(), set = sets.find(s => localISO(new Date(lastAt(s))) === localISO()) || null;
  const flagged = questions().filter(q => q.flagged && scorable(q)).length;
  const exam = recommend(iaStats(scored(), sessions(), level())).ranked.sort((a, b) => b.items - a.items).slice(0, 5);
  const until = days > 0 ? `${many(days, 'day')} to State` : days === 0 ? 'State starts today' : 'State is over';

  const pick = !p.choice && !p.coming && days > 0 && !set;
  let title, line = '', go = 'Practice', bar = null;
  if (pick) title = 'Pick your plan';
  else if (p.coming && days > 0) { title = `Starts ${PLANNER.dayName(p.coming.day)}`; line = p.coming.goal ? `${p.coming.goal} questions that day` : ''; go = 'Practice anyway'; }
  else if (!p.choice || days <= 0) title = 'Practice';
  else if (t.off) { title = 'Day off'; line = t.done ? `${t.done} done anyway` : ''; go = 'Practice anyway'; }
  else if (!t.goal) { title = 'All caught up'; line = 'Nothing is due today'; go = 'Practice anyway'; }
  else {
    title = `Today: ${Math.min(t.done, t.goal)} of ${t.goal}`; bar = Math.min(1, t.done / t.goal);
    line = t.left ? [t.reviewLeft && many(t.reviewLeft, 'review'), t.freshLeft && `${t.freshLeft} new`].filter(Boolean).join(' and ') + ' to go' : 'Done for today';
    go = !t.left ? 'Do a few more' : t.done ? 'Keep going' : 'Start today';
  }
  if (set) { go = 'Resume'; line = `You're on question ${set.idx + 1}${set.endless ? '' : ` of ${set.queue.length}`}`; }

  // The last week before State: one short set a day on the weakest topics, the same ones the graph below shows.
  const weak = days > 0 && days <= WARM.days ? h.topics.slice(0, WARM.topics).map(t => t.ia) : [];
  const warm = weak.length && !sessions().some(s => s.label === WARMUP && s.items?.length && localISO(new Date(lastAt(s))) === localISO()) ? warmup(questions(), sessions(), weak) : [];
  const row = (attrs, what, more) => `<li><button ${attrs}><b>${what}</b><span>${more}</span></button></li>`;
  const list = [
    warm.length && row('id="warm"', 'Warm-up', `${warm.length} on ${weak.length > 1 ? 'weak topics' : esc(weak[0])}`),
    set && row('id="stop"', 'End this set', 'See your results'),
    ...sets.filter(s => s !== set).slice(0, 2).map(s => row(`data-resume="${esc(s.id)}"`, 'Unfinished set', answered(s))),
    ...TESTS.waiting().slice(0, 2).map(s => row(`data-resume="${esc(s.id)}"`, 'Unfinished test', `${Object.values(s.marks).filter(m => m.choice).length} of ${s.queue.length} answered`)),
    flagged && row(`data-start="flagged" data-n="${Math.min(50, flagged)}"`, 'Flagged questions', `${flagged} saved`),
    PLANNER.firstDay(p) && !t.done && row('id="later"', 'Start tomorrow instead', ''),
  ].filter(Boolean).join('');
  main.innerHTML = `
  <section class="band today"><div class="wrap dash">
    <div class="now">
      <div>
        <div class="top1"><h1>${title}</h1><span>${until}</span></div>
        ${bar === null ? '' : `<div class="goal" role="progressbar" aria-label="Today" aria-valuemin="0" aria-valuemax="${t.goal}" aria-valuenow="${Math.min(t.done, t.goal)}"><i style="width:${bar * 100}%"></i></div>`}
        ${pick ? `<p class="sub">How much do you want to cover before State? You can change it any time.</p>${PLANNER.options(p, ALL_DAYS)}<p class="skip"><button class="link" id="go">Not now, just practice</button></p>`
          : `<div class="step1"><button class="btn primary" id="go">${go}</button>${line ? `<span>${line}</span>` : ''}</div>`}
        ${pick ? '' : `${PLANNER.missedLine(p)}${list && `<ul class="list">${list}</ul>`}`}
      </div>
      <div class="fill">${glass(share)}<p><b>${h.learned.toLocaleString()} of ${h.total.toLocaleString()} learned</b></p></div>
    </div>
    ${graphs(h, exam)}
  </div></section>`;
  pour(share); drawGraphs(h);
  PLANNER.bindOptions(() => { route(); scrollTo(0, 0); });
  $('#go').onclick = () => { if (set) resumeSet(set.id); else startToday(); };
  document.querySelectorAll('[data-resume]').forEach(b => b.onclick = () => resumeSet(b.dataset.resume));
  if ($('#later')) $('#later').onclick = () => { PLANNER.startTomorrow(); route(); scrollTo(0, 0); };
  if ($('#warm')) $('#warm').onclick = () => startSession({ mode: 'mixed', n: warm.length, only: new Set(warm), label: WARMUP });
  const stop = $('#stop'); if (stop) stop.onclick = () => endSet(set.id);
  bindStart();
}
// Twenty questions written for this site, for someone with no exams at hand. They come in like an import, so Remove under
// Sources on the Import page takes them all out again.
async function trySamples(n = 10) {
  if ($('#sample')) $('#sample').disabled = true;
  const { OWN, SAMPLES, SAMPLE_NAME } = await import('./samples.js'), records = OWN.slice(0, SAMPLES).map((q, i) => ({ ...q, number: i + 1 }));
  await commitImport({ name: SAMPLE_NAME, sample: true, records }, { exam: SAMPLE_NAME }, SAMPLE_NAME);
  startSession({ mode: 'mixed', n, label: SAMPLE_NAME });
}
const TODAY = "Today's plan", WARMUP = 'Warm-up';
// The next piece of today: its share of new ones and reviews, up to `set` at a time. With nothing left, a short smart pick.
function startToday() {
  const open = waitingSets().find(s => s.label === TODAY && localISO(new Date(lastAt(s))) === localISO()); if (open) return resumeSet(open.id);
  const t = progress(questions(), sessions(), S.meta.plan, S.meta.glasses).today, size = STUDY.plan.set;
  if (!t?.left) return startSession({ mode: 'adaptive', n: t ? 10 : size });
  const n = t.left <= size * 1.25 ? t.left : size;
  startSession({ mode: 'adaptive', n, fresh: Math.round(n * t.freshLeft / (t.freshLeft + t.reviewLeft)), label: TODAY });
}

// ---------------------------------------------------------------------------
// Side bar: light or dark in one tap, and a narrow version that is remembered on this device
// ---------------------------------------------------------------------------
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function setTheme(v) {
  if (v) { localStorage.setItem('study-theme', v); document.documentElement.dataset.theme = v; }
  else { localStorage.removeItem('study-theme'); delete document.documentElement.dataset.theme; }
  document.querySelectorAll('[data-theme-set]').forEach(x => x.setAttribute('aria-pressed', x.dataset.themeSet === v));
  nameTheme();
}
// The phone's status bar follows a light or dark choice made here, not only the device's own.
const bars = [...document.querySelectorAll('meta[name=theme-color]')], barWas = bars.map(m => m.content);
function nameTheme() { const pick = document.documentElement.dataset.theme; if (S.loaded) bars.forEach((m, i) => { m.content = pick ? barWas[pick === 'dark' ? 1 : 0] : barWas[i]; }); const b = $('#theme'), to = `Switch to ${isDark() ? 'light' : 'dark'} mode`; b.title = to; b.setAttribute('aria-label', to); b.classList.toggle('to-light', isDark()); }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', nameTheme);
$('#theme').onclick = () => setTheme(isDark() ? 'light' : 'dark');
function setSlim(on) { document.body.classList.toggle('slim', on); const b = $('#slim'); b.title = on ? 'Widen the side bar' : 'Shrink the side bar'; b.setAttribute('aria-label', b.title); }
$('#slim').onclick = () => { const on = !document.body.classList.contains('slim'); setSlim(on); localStorage.setItem('study-slim', on ? '1' : ''); };
setSlim(localStorage.getItem('study-slim') === '1'); nameTheme();

function bindStart() {
  document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => startSession({ mode: b.dataset.start, ia: b.dataset.ia || null, n: +b.dataset.n || 20 }));
}

// ---------------------------------------------------------------------------
// Practice
// ---------------------------------------------------------------------------
// n of 0 means no limit: questions arrive BATCH at a time until you end the set.
const BATCH = 20;
const pickMore = (mix, except, n) => pickQuestions(questions(), sessions(), { perDay: Math.max(STUDY.newPerDay, progress(questions(), sessions(), S.meta.plan, S.meta.glasses).today?.fresh || 0), ...mix, ratings: RATINGS, level: level(), except, n });
const mixOf = s => ({ mode: s.mode, ia: s.ia, diff: s.diff, exam: s.exam });
// Practice sets left halfway, newest first. They wait on Home and on the Practice page until resumed or ended.
const lastAt = s => s.items[s.items.length - 1]?.at || s.startedAt;
const waitingSets = () => sessions().filter(s => !s.marks && !s.endedAt && s.queue && s.items?.length && s.queue.slice(resumeAt(s)).some(id => S.questions.has(id))).sort((a, b) => lastAt(b) - lastAt(a));
const answered = s => `${s.items.filter(i => !i.retry).length}${s.endless ? '' : ` of ${new Set(s.queue).size}`} answered`;
const KEEP = 3; // older ones than this end by themselves, with their answers kept
// Leaves whatever is open. A practice set with answers waits; one without is dropped. A test waits on the Test page.
function leaveSet() {
  const P = S.practice, s = P?.session; S.practice = null;
  if (!s || s.endedAt) return;
  if (isTest(s)) return void saveSession(s);
  const end = x => { x.endedAt = Date.now(); x.abandoned = true; delete x.paused; saveSession(x); };
  if (!s.items.length || resumeAt(s) >= s.queue.length) return end(s);
  s.paused = true; saveSession(s); waitingSets().slice(KEEP).forEach(end);
}
// Goes to a set or test that was left, or back to the open one.
function resumeSet(id) { if (S.practice?.session.id === id) location.hash = '#practice'; else TESTS.resume(id); }
function endSet(id) {
  if (S.practice?.session.id !== id) { leaveSet(); S.practice = { session: S.sessions.get(id) }; }
  if (location.hash !== '#practice') location.hash = '#practice';
  finish();
}
// Answers crossed out as ruled out. Kept on this device only, for the last few sets.
const outs = (() => { try { return JSON.parse(localStorage.getItem('study-out')) || {}; } catch (e) { return {}; } })();
const crossed = (s, id) => outs[s.id]?.[id] || [];
function cross(s, id, key, on) {
  const had = crossed(s, id); if (had.includes(key) === on) return;
  (outs[s.id] ||= {})[id] = on ? [...had, key] : had.filter(k => k !== key);
  for (const old of Object.keys(outs).slice(0, -5)) if (old !== s.id) delete outs[old];
  localStorage.setItem('study-out', JSON.stringify(outs));
}
const letter = i => `<b class="let">${String.fromCharCode(65 + i)}</b>`; // by place on the screen, not the saved key
const outBtn = (c, off) => `<button class="cross-out" data-out="${esc(c.key)}" aria-pressed="${off}" aria-label="${off ? 'Bring back' : 'Cross out'}: ${esc(c.text)}" title="${off ? 'Bring back' : 'Cross out'}">${ICON.out}</button>`;
function startSession({ mode, ia, diff, exam, n, only, label, fresh }) {
  const mix = { mode, ia, diff, exam }, qs = pickMore({ ...mix, only, fresh }, null, n || BATCH);
  if (!qs.length) { toast(mode === 'new' ? 'No unfamiliar questions left for that choice.' : mode === 'due' ? 'Nothing is due for review right now.' : 'No questions match that choice yet.', true); return; }
  leaveSet();
  const s = { id: 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...mix, ...(label && { label }), n, ...(!n && !only && { endless: true }), queue: qs.map(q => q.id), idx: 0, items: [], startedAt: Date.now(), endedAt: null };
  S.sessions.set(s.id, s);
  S.practice = { session: s, revealed: false, picked: null, conf: null, t0: Date.now() };
  S.mixing = false;
  saveSession(s);
  if (location.hash !== '#practice') location.hash = '#practice'; else { route(); scrollTo(0, 0); }
}
// Change what comes next in the open set. Everything answered so far stays, and so does the score.
function changeMix({ n, ...mix }) {
  const P = S.practice, s = P.session, done = s.queue.slice(0, resumeAt(s));
  const qs = pickMore(mix, done, n || BATCH);
  if (!qs.length) { toast('Nothing new matches that choice.', true); return; }
  delete s.label; delete s.endless;
  Object.assign(s, mix, { n, queue: [...done, ...qs.map(q => q.id)], idx: done.length }, !n && { endless: true });
  S.practice = { session: s, revealed: false, picked: null, conf: null, t0: Date.now() }; S.mixing = false;
  saveSession(s); viewPractice(); scrollTo(0, 0);
}
// With no limit, line up more as the last one is reached.
function topUp(s, spare = 0) { if (s.endless && s.idx + 1 + spare >= s.queue.length) s.queue.push(...pickMore(mixOf(s), s.queue, BATCH).map(q => q.id)); }
function skip() {
  const P = S.practice, s = P.session; if (P.revealed) return;
  topUp(s);
  if (s.idx + 1 >= s.queue.length) { toast('This is the last one in the set.'); return; }
  s.queue.push(...s.queue.splice(s.idx, 1));
  P.picked = null; P.t0 = Date.now();
  saveSession(s); viewPractice(); toStem();
}
// Takes the keyboard and screen readers to the question that just came up, instead of the top of the page.
function toStem() { document.querySelector('.stem, .check')?.focus({ preventScroll: true }); scrollTo(0, 0); }

function viewPractice() {
  const P = S.practice;
  if (!P || (P.session.endedAt && !P.showSummary)) return viewPracticeSetup();
  if (P.showSummary) return P.session.recipe ? TESTS.results(P.session) : viewSummary(P.session);
  if (isTest(P.session)) return TESTS.take();
  if (S.mixing) return viewPracticeSetup();
  const s = P.session, given = slots(s);
  // Looking back at an answered one (P.look). The open question waits, with anything picked on it.
  if (P.look != null && !(given[P.look] && S.questions.has(s.queue[P.look]))) P.look = null;
  const past = P.look != null ? given[P.look] : null, shown = !!past || P.revealed, picked = past ? past.choice : P.picked, on = past ? P.look : s.idx;
  const q = S.questions.get(s.queue[on]);
  if (!q) { s.idx++; if (s.idx >= s.queue.length) return finish(); return viewPractice(); }
  const famSeenBefore = annotateAttempts(allAttempts(sessions(), true), S.questions).some(a => a.familyId === q.familyId);
  document.body.classList.add('studying');
  const right = shown && picked === q.answer;
  const choice = (c, i) => {
    const kind = !shown ? (c.key === picked ? 'picked' : '') : c.key === q.answer ? 'right' : c.key === picked ? 'wrong' : 'rest';
    const icon = { right: ICON.check, wrong: ICON.cross }[kind] || '';
    const label = { right: q.answerStatus === 'claude' ? (q.answerYours ? 'Unofficial answer, picked by you' : 'Unofficial answer') : right ? 'Correct' : 'Correct answer', wrong: 'Your answer' }[kind];
    const off = !shown && crossed(s, q.id).includes(c.key);
    return `<div class="opt1"><button class="choice ${kind}${off ? ' off' : ''}" data-k="${esc(c.key)}" ${shown ? 'disabled' : ''} aria-pressed="${c.key === picked}">${letter(i)}<span>${esc(c.text)}${label ? `<small>${label}</small>` : ''}</span>${icon}</button>${shown ? '' : outBtn(c, off)}</div>`;
  };
  const dis = q.distractors || {};
  const yours = shown && !right && dis[picked];
  const others = shown ? q.choices.filter(c => c.key !== q.answer && c.key !== picked && dis[c.key]) : [];
  const occ = q.occurrences || [];
  const d = difficulty(q, RATINGS);
  const about = [q.ia || 'Topic not set', d ? `${DIFF[d]} (${ratedBy(q)})` : 'Difficulty not rated', famSeenBefore && !shown ? 'Seen before' : '', q.concept, provOf(q)[0], q.pi ? 'PI ' + q.pi + (q.piText ? ': ' + q.piText : '') : '', q.explanation ? EXPL_PROV[q.explanationProvenance] || 'Explanation source unknown' : '', occ.length > 1 ? `Appeared ${occ.length} times in your sources` : ''].filter(Boolean);
  const again = s.items.some(i => i.qid === q.id && i !== given[on]);
  // One thin line for the whole set: a piece per question, green or red once answered. An endless set shows the latest 20.
  const from = s.endless ? Math.max(0, s.idx - 19) : 0, line = (s.endless ? s.queue.slice(from, s.idx + 1) : s.queue).map((id, i) => {
    const d = given[from + i]?.correct; return `<i class="${d === true ? 'g' : d === false ? 'b' : from + i === s.idx ? 'c' : ''}"></i>`;
  }).join('');
  const got = given.filter(Boolean), good = got.filter(x => x.correct).length;
  const nums = (s.endless ? s.queue.slice(0, s.idx + 1) : s.queue).map((id, i) => {
    const g = given[i], open = i === s.idx, k = `${g ? g.correct ? 'g' : 'b' : ''} ${i === on ? 'c' : open ? 'o' : ''}`, say = `Question ${i + 1}${g ? g.correct ? ', right' : ', wrong' : ''}`;
    return `<li class="${k}">${g || open ? `<button data-look="${i}" ${i === on ? 'aria-current="true"' : ''} aria-label="${say}" title="${open ? 'The question you are on' : 'See this one again'}">${i + 1}</button>` : `<span>${i + 1}</span>`}</li>`;
  }).join('');
  const why = s.mode === 'adaptive' && !s.idx && !s.items.length && !shown && !listOf(s.ia).length ? pickReason(questions(), sessions(), s.queue, level(), LEVEL_NAME[level()] || level()) : '';
  const at = `Question ${on + 1}${s.endless ? '' : ` of ${s.queue.length}`}`;
  main.innerHTML = `
  <section class="study ${S.hideNums ? 'shut' : ''}">
    ${numsPanel(nums, 'Questions in this set', s.items.length ? '<button class="btn small" id="done">End set</button>' : '')}
    <div class="q ${shown ? 'done' : ''}">
      <div class="qhead"><button id="quit">Exit</button>${countBtn(at)}${TESTS.clockHTML(s)}<button class="flag" id="flag" aria-pressed="${!!q.flagged}">${ICON.flag}${q.flagged ? 'Flagged' : 'Flag'}</button></div>
      <div class="line${s.queue.length > 40 && !s.endless ? ' many' : ''}" role="img" aria-label="${good} right and ${got.length - good} wrong so far">${line}</div>
      <p class="mix"><span>${past ? 'Looking back' : again ? 'You missed this one earlier' : esc(mixName(s))}</span>${s.recipe || past ? '' : '<button class="link" id="mix">Change</button>'}</p>
      ${why ? `<p class="muted small">${esc(why)}</p>` : ''}
      ${S.me.guest && !s.items.length ? '<p class="muted small">Your answers are saved only in this browser. Sign in later to keep them.</p>' : ''}
      ${shown ? '' : keyNote(q)}<h1 class="stem" tabindex="-1">${esc(q.stem)}</h1>
      <div class="choices">${shownChoices(q, s.id, showing(s.queue, on)).map(choice).join('')}</div>
      ${shown ? `
      <div class="why" id="why" tabindex="-1">
        ${q.answerStatus === 'claude' ? `<p class="note">This exam came without an answer key, so ${q.answerYours ? 'this is the answer you picked' : q.answerUnsure ? 'this answer is unofficial, and another choice may be right' : 'this answer is unofficial'}.${unsureKey(q) ? " It doesn't count in your scores." : ''}</p>` : ''}
        ${q.explanation ? `<p><b>${q.explanationProvenance === 'unofficial' ? 'Unofficial explanation:' : "Why it's right:"}</b> ${esc(q.explanation)}</p>` : '<p class="muted">No explanation for this one yet. Try writing your own in the note below.</p>'}
        ${yours ? `<p><b>Why yours is wrong:</b> ${esc(yours)}</p>` : ''}
        ${past ? '' : nextReview(q)}
        ${others.length ? `<details class="more"><summary>Why the other${others.length > 1 ? 's are' : ' is'} wrong</summary><ul>${others.map(c => `<li><b>${esc(c.text)}:</b> ${esc(dis[c.key])}</li>`).join('')}</ul></details>` : ''}
        <details class="more" ${q.notes ? 'open' : ''}><summary>${q.notes ? 'Your note' : 'Add a note'}</summary><textarea id="note" rows="2" aria-label="Your note on this question" placeholder="In your own words: why is the answer right?">${esc(q.notes)}</textarea><p></p></details>
        <details class="more"><summary>About this question</summary><p class="muted small">${about.map(esc).join('<br>')}</p></details>
      </div>
      <div class="act"><button class="btn primary" id="next">${past ? `Back to question ${s.idx + 1}` : s.idx + 1 < s.queue.length ? 'Next question' : 'See results'}</button></div>` : `
      <div class="act how"><p id="howsure"><span>How sure are you?</span>${s.endless || s.idx + 1 < s.queue.length ? '<button class="guess" id="skip" title="Come back to this one later">Skip</button>' : ''}</p><div class="sure3" role="group" aria-labelledby="howsure">${[['guess', 'Guess'], ['unsure', 'Unsure'], ['sure', 'Sure']].map(([v, l]) => `<button class="btn${picked ? ' primary' : ''}" data-sure="${v}" ${picked ? '' : 'disabled'}>${l}</button>`).join('')}</div></div>`}
    </div>
  </section>`;
  document.querySelectorAll('.choice').forEach(b => b.onclick = () => pick(b.dataset.k));
  document.querySelectorAll('[data-sure]').forEach(b => b.onclick = () => reveal(q, b.dataset.sure));
  const nx = $('#next'); if (nx) nx.onclick = () => past ? lookAt(s.idx) : advance(q);
  const lookAt = i => { keepNote(q); const now = Date.now(); if (P.look == null) P.left = now; else if (i === s.idx) P.t0 += now - P.left; P.look = i === s.idx ? null : i; S.showNums = false; viewPractice(); toStem(); };
  document.querySelectorAll('[data-look]').forEach(b => b.onclick = () => lookAt(+b.dataset.look));
  const sk = $('#skip'); if (sk) sk.onclick = skip;
  if ($('#mix')) $('#mix').onclick = () => { keepNote(q); S.mixing = true; viewPractice(); scrollTo(0, 0); };
  document.querySelectorAll('[data-out]').forEach(b => b.onclick = () => {
    const k = b.dataset.out, on = !crossed(s, q.id).includes(k);
    cross(s, q.id, k, on); if (on && P.picked === k) P.picked = null;
    viewPractice(); [...document.querySelectorAll('[data-out]')].find(x => x.dataset.out === k)?.focus({ preventScroll: true });
  });
  // Leaving keeps the set. Home and the Practice page have it, to resume or to end.
  $('#quit').onclick = () => { keepNote(q); if (P.revealed) s.idx = resumeAt(s); if (s.idx >= s.queue.length) return finish(); leaveSet(); location.hash = '#today'; };
  if ($('#done')) $('#done').onclick = () => { keepNote(q); S.showNums = false; finish(); scrollTo(0, 0); };
  bindNums();
  $('#flag').onclick = () => { keepNote(q); editQ(q, { flagged: !q.flagged }); viewPractice(); $('#flag').focus({ preventScroll: true }); };
}

// The numbered boxes, in both modes. Beside the question on wide screens, where Hide leaves a Show button in their
// place (and the choice is remembered); a sheet opened from "Question 3 of 20" on narrow ones.
const numsPanel = (items, label, more = '') => `<button class="show" id="show" aria-label="Show question numbers">${ICON.grid}Show</button>
    <aside class="nums ${S.showNums ? 'open' : ''}" id="nums" aria-label="${label}"><div class="hd">Questions<button class="link" id="hide">Hide</button></div><ol class="grid">${items}</ol>${more}</aside>`;
const countBtn = at => `<button class="count" id="count" aria-expanded="${!!S.showNums}" aria-controls="nums" title="All questions">${at}${ICON.down}</button><span>${at}</span>`;
function bindNums() {
  const box = $('#nums'), here = box.querySelector('.c');
  const centre = () => { if (here && box.scrollHeight > box.clientHeight) box.scrollTop = here.offsetTop - box.clientHeight / 2; };
  const sheet = on => { S.showNums = on; box.classList.toggle('open', on); $('#count').setAttribute('aria-expanded', on); centre(); };
  const shut = on => { S.hideNums = on; localStorage.setItem('study-nums', on ? 'hidden' : ''); $('.study').classList.toggle('shut', on); $(on ? '#show' : '#hide').focus(); centre(); };
  $('#count').onclick = () => sheet(!S.showNums);
  $('#show').onclick = () => shut(false);
  $('#hide').onclick = () => { if (matchMedia('(max-width:999px)').matches) { sheet(false); $('#count').focus(); } else shut(true); };
  centre();
}

function pick(key) {
  const P = S.practice; if (P.revealed || P.look != null) return;
  if (isTest(P.session)) return TESTS.pick(key);
  cross(P.session, P.session.queue[P.session.idx], key, false);
  P.picked = key; viewPractice();
  document.querySelector('.choice.picked')?.focus({ preventScroll: true });
}
function keepNote(q) {
  const note = $('#note');
  if (note && note.value !== note.defaultValue) { note.defaultValue = note.value; return editQ(q, { notes: note.value }); } // only if typed in here: another tab may have saved one since
}

function nextReview(q) {
  if (S.me.guest) return ''; // no reviews without an account
  const r = reviewPlan(questions(), sessions()).get(q.familyId); if (!r) return '';
  const s = S.practice.session, last = s.items[s.items.length - 1], soon = s.queue.indexOf(q.id, s.idx + 1) > 0;
  const d = daysBetween(localISO(), localISO(new Date(r.due))), when = d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
  const again = soon ? `It comes back later in this set, and again ${when}.` : `Next review: ${when}.`;
  return `<p class="muted small">${!last.correct && last.confidence === 'sure' ? `You were sure about this one, so it goes to the front of your reviews. ${again}` : again}${r.mastered ? ` Mastered: right on ${STUDY.masteredDays} different days.` : ''}</p>`;
}

function reveal(q, sure) {
  const P = S.practice, s = P.session; if (!P.picked || P.revealed) return;
  P.revealed = true; P.conf = sure;
  crossed(s, q.id).forEach(k => cross(s, q.id, k, false)); // a fresh start if it comes back
  const correct = P.picked === q.answer, now = Date.now();
  // Right after seeing the answer, a second try is practice only. Picked up on another day, it counts like any other.
  const retry = s.items.some(i => i.qid === q.id && localISO(new Date(i.at)) === localISO(new Date(now)));
  s.items.push({ qid: q.id, familyId: q.familyId, choice: P.picked, correct, confidence: P.conf, ms: now - P.t0, at: now, ...(retry && { retry }) });
  topUp(s, correct ? 0 : STUDY.retryAfter);
  if (!correct && !s.recipe) placeRetry(s); // a test keeps the questions it was made with
  saveSession(P.session);
  viewPractice();
  const why = $('#why'); why.focus({ preventScroll: true });
  // Bring the explanation up if it landed low on the screen or below it.
  const low = why.getBoundingClientRect().top - innerHeight * .55;
  if (low > 0) scrollBy({ top: low, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
function advance(q) {
  const P = S.practice;
  keepNote(q);
  P.session.idx++;
  P.revealed = false; P.picked = null; P.conf = null; P.t0 = Date.now();
  if (P.session.idx >= P.session.queue.length) return finish();
  saveSession(P.session);
  viewPractice(); toStem();
}
function finish() {
  document.body.classList.remove('studying');
  const P = S.practice; P.session.endedAt = Date.now(); delete P.session.paused; P.showSummary = true;
  saveSession(P.session); viewPractice(); main.focus({ preventScroll: true });
}

addEventListener('keydown', e => {
  const tg = e.target && e.target.closest ? e.target : null;
  if (location.hash !== '#practice' || !S.practice || S.practice.showSummary || S.mixing || (tg && tg.closest('input,textarea,select'))) return;
  const P = S.practice;
  const k = e.key.toUpperCase();
  // The letter or number of the place on the screen, whatever that choice's saved key is.
  const at = /^[1-5]$/.test(k) ? k - 1 : /^[A-E]$/.test(k) ? k.charCodeAt(0) - 65 : -1;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const on = S.meta.settings.hotkeys; // off unless turned on in Account; Enter always works
  if (on && k === 'F') $('#flag')?.click();
  else if (on && (k === 'G' || k === 'U') && !P.revealed && P.picked) $(`[data-sure="${k === 'G' ? 'guess' : 'unsure'}"]`)?.click();
  else if (on && k === 'S') $('#skip')?.click();
  else if (on && at >= 0 && !P.revealed && P.look == null && !P.check) { const s = P.session, q = S.questions.get(s.queue[s.idx]), c = q && shownChoices(q, s.id, showing(s.queue, s.idx))[at]; if (c) pick(c.key); }
  else if (e.key === 'Enter' && !(tg && tg.closest('button:not(.choice.picked),a,summary'))) { const b = $('[data-sure="sure"]') || $('#next') || $('#hand'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});

function viewSummary(s) {
  const sc = scoreSession(s, counts);
  const firsts = s.items.filter(i => !i.retry && counts(i.qid));
  const byIA = new Map();
  for (const it of firsts) { const q = S.questions.get(it.qid); const k = q?.ia || 'No topic'; const r = byIA.get(k) || [0, 0]; r[1]++; if (it.correct) r[0]++; byIA.set(k, r); }
  const guessed = firsts.filter(i => i.correct && i.confidence === 'guess').length, sureWrong = firsts.filter(i => !i.correct && i.confidence === 'sure').length;
  const early = s.queue.length > s.items.length && resumeAt(s) < s.queue.length;
  const seen = new Set(s.items.map(i => i.qid)), unanswered = new Set(s.queue.filter(id => !seen.has(id))).size;
  const later = new Map(s.items.filter(i => i.retry).map(i => [i.qid, i.correct])), fixed = [...later.values()].filter(Boolean).length;
  const times = s.items.map(i => i.ms).filter(Boolean).sort((a, b) => a - b), each = Math.round((times[times.length >> 1] || 0) / 1000);
  const again = !early && !s.label && poolFor(questions(), sessions(), { ...mixOf(s), ratings: RATINGS }).length;
  const missed = s.items.filter(i => !i.retry && !i.correct).map(i => S.questions.get(i.qid)).filter(Boolean);
  const { p } = note(), t = p.today;
  const go = t?.left && !(early && unanswered), first = go ? '' : ' primary'; // with more to do today, that is the next step
  main.innerHTML = `
  <section class="band"><div class="wrap narrow">
    <h1>${sc.answered ? `${sc.correct} of ${sc.answered} right` : sc.out ? 'Set finished' : 'No answers recorded'}</h1>
    ${sc.out ? `<p class="muted">${leftOut(sc.out)}</p>` : ''}
    ${early && !s.endless && unanswered ? `<p class="muted">You ended early, so ${many(unanswered, 'question')} went unanswered.</p>` : ''}
    ${later.size ? `<p class="muted">${later.size} you missed came back later in the set, and you got ${later.size === 1 ? (fixed ? 'it' : "it wrong again") : `${fixed} of them`}${later.size === 1 && !fixed ? '' : ' right'}. The score counts first tries.</p>` : ''}
    ${times.length > 4 ? `<p class="muted">You usually took about ${many(each, 'second')} a question.</p>` : ''}
    ${t?.goal ? `<p class="lead">${t.left ? `Today: ${t.done} of ${t.goal}` : `Today's ${t.goal} are done.`}</p>` : ''}
    <p class="row">${go ? '<button class="btn primary" id="nextset">Keep going</button>' : ''}${missed.length ? `<button class="btn${first}" data-start="missed" data-n="20">Retry missed questions</button>` : ''}${early ? `<button class="btn${missed.length ? '' : first}" id="more">${go ? 'Reopen this set' : 'Keep going'}</button>` : ''}${again ? `<button class="btn${missed.length ? '' : first}" id="again">Same mix again</button>` : ''}<button class="btn" id="new">New mix</button><a class="btn ${missed.length || early || again || go ? '' : 'primary'}" href="#today" id="home">Done</a></p>
    ${!S.me.guest && guessed ? `<p class="muted">You guessed ${guessed} of the ones you got right, so ${guessed === 1 ? 'it comes' : 'they come'} back sooner.</p>` : ''}
    ${!S.me.guest && sureWrong ? `<p class="muted">You were sure about ${sureWrong} you missed. ${sureWrong === 1 ? 'It comes' : 'They come'} first in your next review.</p>` : ''}
    ${missed.length ? `<h2>What you missed</h2><ul class="missed">${missed.map(q => `<li>${esc(q.stem)}<br><span class="muted small">Answer: ${esc((q.choices.find(c => c.key === q.answer) || {}).text)}${q.answerStatus === 'claude' ? ' (unofficial answer)' : ''}</span>${q.explanation ? `<details><summary>Why</summary><p>${esc(q.explanation)}</p></details>` : ''}</li>`).join('')}</ul>` : ''}
    ${byIA.size > 1 ? `<h2>By topic</h2><div class="bars">${[...byIA].map(([k, [c, n]]) => `<div class="brow"><span>${esc(k)}</span><span class="track"><i style="width:${c / n * 100}%"></i></span><b>${c}/${n}</b></div>`).join('')}</div>` : ''}
    ${S.me.guest ? GUESTS.keep() : ''}
  </div></section>`;
  if (go) $('#nextset').onclick = startToday;
  $('#home').onclick = () => { S.practice = null; };
  $('#new').onclick = () => { viewPracticeSetup(); scrollTo(0, 0); };
  if (again) $('#again').onclick = () => startSession({ ...mixOf(s), n: s.endless ? 0 : s.n });
  // Ended by accident, or have more time after all: pick the same set back up.
  if (early) $('#more').onclick = () => { s.endedAt = null; delete s.abandoned; s.idx = resumeAt(s); saveSession(s); S.practice = { session: s, revealed: false, picked: null, conf: null, t0: Date.now() }; viewPractice(); scrollTo(0, 0); };
  bindStart();
}

// On the results page the address is already #practice, so tapping the tab wouldn't open anything by itself.
$('nav a[href="#practice"]').onclick = () => { if (location.hash === '#practice' && S.practice?.showSummary) { S.practice = null; viewPracticeSetup(); scrollTo(0, 0); } };
// The Practice page: tap what the questions should come from, and they arrive shuffled, one at a time.
// Nothing has to be chosen. Opened from inside a set, it changes what comes next there.
const MOST = 500; // typed set lengths stop here; no limit goes on past it
// Random used to be what the page started on, so a Random remembered from then (no v) was not a choice: Smart pick takes over.
function lastMix() { try { const m = JSON.parse(localStorage.getItem('study-set')) || {}; return m.v || m.mode !== 'mixed' ? m : { ...m, mode: 'adaptive' }; } catch (e) { return {}; } }
const keepMix = m => localStorage.setItem('study-set', JSON.stringify({ ...m, v: 2 }));
const lastN = () => { const n = lastMix().n; return Number.isInteger(n) && n >= 0 && n <= MOST ? n : 20; };
function viewPracticeSetup() {
  if (S.me.guest) { S.practice = null; S.mixing = false; location.hash = '#today'; return; }
  const open = S.mixing ? S.practice.session : null;
  if (!open) S.practice = null;
  if (!questions().some(scorable)) {
    main.innerHTML = '<section class="band"><div class="wrap narrow"><h1>Practice</h1><p class="lead">You need questions with answers first.</p><p><a class="btn primary" href="#import">Import exams</a></p></div></section>';
    return;
  }
  const qs = questions(), ss = sessions(), from = open || lastMix(), levels = levelsHere();
  const areas = iaStats(qs, ss, level()).rows.filter(r => r.bankScorable).sort((a, b) => b.items - a.items || b.bankScorable - a.bankScorable).map(r => r.ia);
  if (qs.some(q => !q.ia && scorable(q))) areas.push(NO_TOPIC);
  const keep = (v, all) => listOf(v).filter(x => all.includes(x));
  const diffs = [...DIFFICULTIES, ...(qs.some(q => scorable(q) && !difficulty(q, RATINGS)) ? ['none'] : [])];
  const m = { mode: MODES[from.mode] ? from.mode : 'adaptive', ia: keep(from.ia, areas), diff: keep(from.diff, diffs), exam: keep(from.exam, levels), n: open ? (open.endless ? 0 : lastN()) : lastN() };
  let typed = m.n || 20; // what No limit goes back to when it is tapped off
  const except = open ? open.queue.slice(0, resumeAt(open)) : null;
  const pool = o => poolFor(qs, ss, { ...m, ratings: RATINGS, except, ...o });
  const has = Object.keys(MODES).filter(k => k === 'mixed' || k === 'adaptive' || k === m.mode || poolFor(qs, ss, { mode: k }).length);
  const chip = (f, v, label, on, n) => `<button type="button" class="chip" data-f="${f}" data-v="${esc(v)}" aria-pressed="${!!on}">${esc(label)}${n === undefined ? '' : `<small>${n}</small>`}</button>`;
  const group = (f, title, all, items) => `<fieldset><legend>${title}</legend><div class="chips">${all ? chip(f, '', all, !m[f].length) : ''}${items}</div></fieldset>`;
  main.innerHTML = '<section class="band"><div class="wrap narrow" id="mixer"></div></section>';
  const draw = () => {
    const total = pool().length, due = pool({ mode: 'due' }).length, byArea = new Map();
    for (const q of pool({ ia: null })) byArea.set(q.ia || NO_TOPIC, (byArea.get(q.ia || NO_TOPIC) || 0) + 1);
    $('#mixer').innerHTML = `
    ${open ? '<h1>Change your mix</h1>' : TESTS.tabs('practice') + waitingSets().map(s => `<div class="test now"><div><b>${esc(mixName(s))}</b><span>${answered(s)}</span></div><p><button class="btn small primary" data-resume="${esc(s.id)}">Resume</button><button class="link" data-end="${esc(s.id)}">End</button></p></div>`).join('')}
    <fieldset><legend>Pick from</legend><div class="chips">${has.map(k => chip('mode', k, MODES[k][0], m.mode === k, k === 'adaptive' && due ? `${due} due` : undefined)).join('')}</div><p class="muted small">${MODES[m.mode][1]}</p></fieldset>
    ${group('diff', 'Difficulty <span class="muted small">(estimated)</span>', 'Any', diffs.map(d => chip('diff', d, DIFF[d], m.diff.includes(d))).join(''))}
    ${levels.length > 1 ? group('exam', 'Exam level', 'Any', levels.map(l => chip('exam', l, LEVEL_NAME[l] || l, m.exam.includes(l))).join('')) : ''}
    <fieldset><legend>${open ? 'How many more' : 'How many'}</legend><div class="chips"><span class="step"><button type="button" data-by="-5" aria-label="Fewer">−</button><input id="howmany" type="number" inputmode="numeric" min="1" max="${MOST}" value="${m.n || ''}" aria-label="How many questions"><button type="button" data-by="5" aria-label="More">+</button></span>${chip('n', 0, 'No limit', !m.n)}</div></fieldset>
    ${group('ia', 'Topics', 'All', areas.map(a => chip('ia', a, a === NO_TOPIC ? NO_AREA : a, m.ia.includes(a), byArea.get(a) || 0)).join(''))}
    <div class="gobar"><span aria-live="polite">${total ? `${total} match${total === 1 ? "es" : ""}` : 'Nothing matches'}</span>${open ? '<button class="btn" id="back">Back</button>' : ''}<button class="btn primary" id="go" ${total ? '' : 'disabled'}>${open ? 'Shuffle in' : 'Shuffle and start'}</button></div>`;
    document.querySelectorAll('.chip').forEach(b => b.onclick = () => {
      const { f, v } = b.dataset;
      if (f === 'mode') m.mode = v; else if (f === 'n') m.n = m.n ? 0 : typed;
      else m[f] = !v ? [] : m[f].includes(v) ? m[f].filter(x => x !== v) : [...m[f], v];
      draw();
      [...document.querySelectorAll('.chip')].find(x => x.dataset.f === f && x.dataset.v === v)?.focus({ preventScroll: true });
    });
    document.querySelectorAll('#mixer [data-resume]').forEach(b => b.onclick = () => { resumeSet(b.dataset.resume); });
    document.querySelectorAll('#mixer [data-end]').forEach(b => b.onclick = () => { endSet(b.dataset.end); scrollTo(0, 0); });
    const way = $('[data-way="test"]'); if (way) way.onclick = () => TESTS.adopt(m);
    // Typing changes the number in place, so the box keeps its cursor. An emptied box gets its number back.
    const box = $('#howmany'), show = () => $('.chip[data-f="n"]').setAttribute('aria-pressed', !m.n);
    const set = v => { if (v >= 1) { m.n = typed = Math.min(MOST, Math.round(v)); show(); } };
    box.onfocus = () => box.select();
    box.oninput = () => set(+box.value);
    box.onblur = () => { box.value = m.n || ''; };
    document.querySelectorAll('#mixer [data-by]').forEach(b => b.onclick = () => { set(m.n ? Math.max(1, m.n === 1 && +b.dataset.by > 0 ? 5 : m.n + +b.dataset.by) : typed); box.value = m.n; });
    $('#go').onclick = () => { keepMix(m); (open ? changeMix : startSession)({ ...m }); };
    const back = $('#back'); if (back) back.onclick = () => { S.mixing = false; viewPractice(); scrollTo(0, 0); };
  };
  document.body.classList.remove('studying');
  draw();
}

// ---------------------------------------------------------------------------
// Question bank
// ---------------------------------------------------------------------------
const BANK = { q: '', ia: '', diff: '', exam: '', status: '', src: '', stand: '', by: 'topic', sort: 'area', page: 0, open: null };
const STAND = { new: 'Not tried', missed: 'Missed', shaky: 'Shaky', solid: 'Solid', mastered: 'Mastered' };
let STANDS = new Map(), PLAN = new Map(); // where each question stands and when it comes back, worked out when Questions opens
const NO_AREA = 'No topic';
function viewBank() {
  const c = bankCounts();
  if (!c.unique) {
    main.innerHTML = '<section class="band"><div class="wrap"><h1>Questions</h1><p class="lead">Every question you import shows up here, sorted by topic.</p><p><a class="btn primary" href="#import">Import exams</a></p></div></section>';
    return;
  }
  if (BANK.status === 'missing' && !c.missing) BANK.status = '';
  if (!S.sources.has(BANK.src)) BANK.src = '';
  STANDS = standings(questions(), sessions()); PLAN = reviewPlan(questions(), sessions());
  const set = [BANK.ia, BANK.diff, BANK.exam, BANK.status].filter(Boolean).length;
  const suggestions = pendingSuggestions();
  const sure = suggestions.filter(x => nearIdentical(S.questions.get(x.a), S.questions.get(x.b)));
  main.innerHTML = `
  <section class="band"><div class="wrap">
    <div class="row between headrow"><h1>Questions</h1><a class="btn small" href="#import">Import exams</a></div>
    <input id="bq" type="search" placeholder="Search ${many(c.unique, 'question')}" value="${esc(BANK.q)}" aria-label="Search">
    <div id="stand"></div>
    <details class="fold" id="bfold" ${BANK.fold ? 'open' : ''}><summary>Filter and sort${set ? `<small>${set} on</small>` : ''}</summary><div class="filters">
      <select id="bia" aria-label="Topic"><option value="">All topics</option>${S.sources.size ? `<option value="__none" ${BANK.ia === '__none' ? 'selected' : ''}>No topic</option>` : ''}${IAS.map(a => `<option ${BANK.ia === a.name ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <select id="bdi" aria-label="Difficulty">${diffOptions(questions(), BANK.diff)}</select>
      ${levelsHere().length ? `<select id="bex" aria-label="Exam level">${levelOptions(BANK.exam)}</select>` : ''}
      <select id="bst" aria-label="Show">
        ${[['', 'All questions'], ['flagged', 'Flagged'], ['notes', 'With my notes'], ...(S.sources.size ? [['included', 'Built-in questions'], ['imported', 'My imports'], ['scorable', 'Ready to practice'], ...(questions().some(q => q.answerStatus === 'missing') ? [['missing', 'No answer key']] : []), ['claude', 'Unofficial answer'], ['conflict', 'Conflicting keys'], ['review', 'Needs review'], ['repeat', 'Appeared 2+ times'], ['family', 'Linked to another question'], ['estimated', 'Topic estimated']] : [])].map(([v, l]) => `<option value="${v}" ${BANK.status === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <select id="bso" aria-label="Sort by">${[['area', 'Sort by topic'], ...(S.sources.size ? [['repeat', 'Sort by most repeated']] : []), ['weak', 'Sort by weakest first'], ['az', 'Sort A to Z']].map(([v, l]) => `<option value="${v}" ${BANK.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div></details>
    <div id="board"></div>
    ${suggestions.length ? `<details class="panel sugg"><summary>${suggestions.length} possible matches to review</summary><p class="muted small">These were flagged as possibly the same question or concept. Nothing is merged unless you link them. Linked questions count as one family, so the second one is never treated as unfamiliar.</p>${sure.length ? `<p class="row"><button class="btn small primary" id="link-sure">Link the ${sure.length} near-identical pairs</button><span class="muted small">Same answer, almost the same wording. You can unlink any of them later.</span></p>` : ''}<div id="sugg-list"></div></details>` : ''}
    <div id="blist"></div>
  </div></section>`;
  const draw = () => {
    const all = filterBank(), list = BANK.stand ? all.filter(q => standOf(q) === BANK.stand) : all;
    drawStand(all); board();
    const per = 40, pages = Math.max(1, Math.ceil(list.length / per));
    BANK.page = Math.min(BANK.page, pages - 1);
    const slice = list.slice(BANK.page * per, BANK.page * per + per);
    $('#blist').innerHTML = `<p class="muted small">${many(list.length, 'question')}</p>` + (slice.length ? `<ul class="qlist">${groupedRows(slice)}</ul>` : '<p class="empty">No questions match. Try clearing the search or filters.</p>') +
      (pages > 1 ? `<p class="row"><button class="btn small" id="pv" ${BANK.page ? '' : 'disabled'}>Previous</button><span class="muted">Page ${BANK.page + 1} of ${pages}</span><button class="btn small" id="nx" ${BANK.page < pages - 1 ? '' : 'disabled'}>Next</button></p>` : '');
    const pv = $('#pv'), nx = $('#nx');
    if (pv) pv.onclick = () => { BANK.page--; draw(); };
    if (nx) nx.onclick = () => { BANK.page++; draw(); };
    document.querySelectorAll('.qrow > button.qsum').forEach(b => b.onclick = () => { BANK.open = BANK.open === b.dataset.id ? null : b.dataset.id; draw(); });
    bindEditor();
  };
  let t;
  $('#bq').oninput = e => { clearTimeout(t); t = setTimeout(() => { BANK.q = e.target.value; BANK.page = 0; draw(); }, 150); };
  $('#bia').onchange = e => { BANK.ia = e.target.value; BANK.page = 0; draw(); };
  $('#bdi').onchange = e => { BANK.diff = e.target.value; BANK.page = 0; draw(); };
  if ($('#bex')) $('#bex').onchange = e => { BANK.exam = e.target.value; BANK.page = 0; draw(); };
  $('#bso').onchange = e => { BANK.sort = e.target.value; BANK.page = 0; draw(); };
  $('#bfold').ontoggle = e => { BANK.fold = e.target.open; };
  // How the questions the filters leave stand; each part is also a filter.
  const drawStand = all => {
    const n = tally(all);
    $('#stand').innerHTML = `${standBar(n)}<div class="chips">${['new', 'missed', 'shaky', 'solid', 'mastered'].map(k => `<button class="chip" data-stand="${k}" aria-pressed="${BANK.stand === k}"><i class="dotk ${k}"></i>${STAND[k]}<small>${n[k]}</small></button>`).join('')}</div>${BANK.stand === 'shaky' ? '<p class="muted small">Right last time, but you guessed or had missed it the time before.</p>' : BANK.stand === 'mastered' ? `<p class="muted small">Right on ${STUDY.masteredDays} different days without guessing.</p>` : ''}`;
    document.querySelectorAll('[data-stand]').forEach(b => b.onclick = () => { const k = b.dataset.stand; BANK.stand = BANK.stand === k ? '' : k; BANK.page = 0; draw(); $(`[data-stand="${k}"]`).focus({ preventScroll: true }); });
  };
  const bindBoard = () => {
    document.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { BANK.by = b.dataset.by; board(); $(`[data-by="${BANK.by}"]`).focus({ preventScroll: true }); });
    document.querySelectorAll('[data-src]').forEach(b => b.onclick = () => { BANK.src = BANK.src === b.dataset.src ? '' : b.dataset.src; BANK.page = 0; viewBank(); });
    const nk = $('#nokey'); if (nk) nk.onclick = () => { BANK.status = 'missing'; BANK.page = 0; viewBank(); };
    document.querySelectorAll('[data-area]').forEach(b => b.onclick = () => { BANK.ia = BANK.ia === b.dataset.area ? '' : b.dataset.area; BANK.page = 0; viewBank(); });
    const re = $('#resort'); if (re) re.onclick = async () => { re.disabled = true; await sortNewAreas(true); viewBank(); };
  };
  const board = () => { $('#board').innerHTML = areaBoard(); bindBoard(); }; // counts follow the difficulty and exam level filters
  const ls = $('#link-sure'); if (ls) ls.onclick = async () => {
    ls.disabled = true;
    const ch = new Map(); for (const p of sure) for (const q of linkFamily(questions(), p.a, p.b)) ch.set(q.id, q);
    const errs = await putMany(S.store, 'questions', [...ch.values()]);
    toast(errs.length ? `${errs.length} links failed to save` : `Linked ${sure.length} pairs`, !!errs.length); viewBank();
  };
  $('#bst').onchange = e => { BANK.status = e.target.value; BANK.page = 0; draw(); };
  draw();
  if (suggestions.length) drawSuggestions(suggestions);
}

const standOf = q => STANDS.get(q.id)?.s || 'new';
const tally = qs => { const n = { new: 0, missed: 0, shaky: 0, solid: 0, mastered: 0 }; for (const q of qs) n[standOf(q)]++; return n; };
const standBar = n => { const all = Object.values(n).reduce((a, b) => a + b, 0); return `<span class="sbar" aria-hidden="true">${['mastered', 'solid', 'shaky', 'missed'].map(k => n[k] ? `<i class="${k}" style="width:${n[k] / all * 100}%"></i>` : '').join('')}</span>`; };

// Every topic or exam and how far through it you are; tap one to see just its questions. Once you are looking for
// something in particular, it folds down to what is chosen, so the list is right there.
function areaBoard() {
  const card = (attr, key, name, qs, on) => { const n = tally(qs), tried = qs.length - n.new; return `<button class="area" ${attr}="${esc(key)}" aria-pressed="${on}"><b>${esc(name)}</b>${standBar(n)}<span>${tried ? `${tried} of ${qs.length} tried` : many(qs.length, 'question')}</span></button>`; };
  const examName = s => s.exam || s.name || 'Exam';
  const off = [BANK.ia && ['data-area', BANK.ia, BANK.ia === NO_TOPIC ? NO_AREA : BANK.ia], BANK.src && ['data-src', BANK.src, examName(S.sources.get(BANK.src))]].filter(Boolean);
  if (off.length) return `<div class="chips picked">${off.map(([a, k, l]) => `<button class="chip" ${a}="${esc(k)}" aria-pressed="true" aria-label="${esc(l)}, tap to clear">${esc(l)}${ICON.cross}</button>`).join('')}</div>`;
  if (BANK.q.trim() || BANK.stand || BANK.status) return '';
  const repeats = repeated(questions()), qs = questions().filter(q => fits(q, { diff: BANK.diff, exam: BANK.exam }, RATINGS, repeats));
  const group = keys => { const m = new Map(); for (const q of qs) for (const k of new Set(keys(q))) { if (!m.has(k)) m.set(k, []); m.get(k).push(q); } return m; };
  const exams = group(q => (q.occurrences || []).map(o => o.sourceId).filter(id => S.sources.has(id)));
  const by = exams.size ? BANK.by : 'topic';
  const head = exams.size ? `<div class="seg small">${[['topic', 'By topic'], ['exam', 'By exam']].map(([k, l]) => `<button class="btn small" data-by="${k}" aria-pressed="${by === k}">${l}</button>`).join('')}</div>` : '';
  if (by === 'exam') {
    // Two exams can carry the same name, so those also show the file they came from.
    const names = new Map(); for (const id of exams.keys()) { const n = examName(S.sources.get(id)); names.set(n, (names.get(n) || 0) + 1); }
    const label = id => { const s = S.sources.get(id), n = examName(s); return names.get(n) > 1 && s.name !== n ? `${n} (${s.name})` : n; };
    return `${head}<div class="areas">${[...exams].map(([id, l]) => [label(id), id, l]).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([n, id, l]) => card('data-src', id, n, l, false)).join('')}</div>`;
  }
  const topics = group(q => [q.ia || NO_TOPIC]), none = (topics.get(NO_TOPIC) || []).length;
  const est = qs.filter(q => q.iaProvenance === 'predicted').length, noKey = qs.filter(q => q.answerStatus === 'missing').length;
  const w = BLUEPRINTS[ACTIVE_BLUEPRINT].levels[level()] || {};
  const rows = [...topics].filter(([k]) => k !== NO_TOPIC).sort((a, b) => (w[b[0]] || 0) - (w[a[0]] || 0) || b[1].length - a[1].length);
  const notes = [
    noKey ? `${many(noKey, 'question')} ${noKey === 1 ? 'needs' : 'need'} an answer key before you can practice ${noKey === 1 ? 'it' : 'them'}. <button class="link" id="nokey">Show ${noKey === 1 ? 'it' : 'them'}</button>` : '',
    est ? `${many(est, 'topic')} ${est === 1 ? 'is an estimate' : 'are estimates'}, for questions whose file didn't name one.` : '',
    none ? `${many(none, 'question')} ${none === 1 ? 'has' : 'have'} no topic. <button class="link" id="resort">Estimate topics from my other questions</button>` : '',
  ].filter(Boolean);
  return `${head}<div class="areas">${rows.map(([k, l]) => card('data-area', k, k, l, false)).join('')}${none ? card('data-area', NO_TOPIC, NO_AREA, topics.get(NO_TOPIC), false) : ''}</div>${notes.map(n => `<p class="muted small">${n}</p>`).join('')}`;
}

// Fill in areas for questions whose file gave none, and save the ones that changed.
async function sortNewAreas(say) {
  const { changed, report } = predictAreas(questions(), Date.now(), { topics: TOPICS });
  const errs = changed.length ? await putMany(S.store, 'questions', changed) : [];
  if (errs.length) toast(`${errs.length} topic estimates failed to save`, true);
  else if (say) toast(report.predicted ? `Estimated topics for ${report.predicted} questions. ${report.unsure} were too unclear.` : report.labelled < 200 ? 'Import more exams with PI codes first, so there is something to compare with.' : 'None could be estimated with enough confidence.');
  return report;
}

// Rows under area and PI headings when sorted by area.
function groupedRows(list) {
  let last = null;
  return list.map(q => {
    const key = (q.ia || NO_AREA) + '|' + (q.pi || '');
    const head = BANK.sort === 'area' && key !== last ? `<li class="ghead"><b>${esc(q.ia || NO_AREA)}</b>${q.pi ? ` <span>${esc(q.pi)}${q.piText ? ' ' + esc(q.piText) : ''}</span>` : ''}</li>` : '';
    last = key;
    return head + rowHTML(q);
  }).join('');
}

function filterBank() {
  const words = BANK.q.toLowerCase().split(/\s+/).filter(Boolean);
  const famSize = new Map(); for (const q of S.questions.values()) famSize.set(q.familyId, (famSize.get(q.familyId) || 0) + 1);
  const repeats = repeated(questions());
  const list = sortQuestions(questions().filter(q => {
    if (BANK.src && !(q.occurrences || []).some(o => o.sourceId === BANK.src)) return false;
    if (BANK.ia === '__none' ? q.ia : BANK.ia && q.ia !== BANK.ia) return false;
    if (!fits(q, { diff: BANK.diff, exam: BANK.exam }, RATINGS, repeats)) return false;
    switch (BANK.status) {
      case 'scorable': if (!scorable(q)) return false; break;
      case 'missing': if (q.answerStatus !== 'missing') return false; break;
      case 'claude': if (q.answerStatus !== 'claude') return false; break;
      case 'conflict': if (q.answerStatus !== 'conflict') return false; break;
      case 'review': if (!(q.issues && q.issues.length)) return false; break;
      case 'repeat': if ((q.occurrences || []).length < 2) return false; break;
      case 'family': if (famSize.get(q.familyId) < 2) return false; break;
      case 'notes': if (!q.notes) return false; break;
      case 'flagged': if (!q.flagged) return false; break;
      case 'estimated': if (q.iaProvenance !== 'predicted') return false; break;
      case 'included': if (!included.questions.has(q.id)) return false; break;
      case 'imported': if (q.origin !== 'imported') return false; break;
    }
    if (words.length) {
      const hay = (q.stem + ' ' + q.choices.map(c => c.text).join(' ') + ' ' + (q.explanation || '') + ' ' + (q.pi || '') + ' ' + (q.notes || '')).toLowerCase();
      if (!words.every(w => hay.includes(w))) return false;
    }
    return true;
  }), BANK.sort === 'weak' ? 'area' : BANK.sort, level());
  if (BANK.sort !== 'weak') return list;
  const wrong = q => STANDS.get(q.id)?.tries.filter(x => !x).length || 0, rank = q => ['missed', 'shaky', 'new', 'solid', 'mastered'].indexOf(standOf(q));
  return list.sort((a, b) => rank(a) - rank(b) || wrong(b) - wrong(a));
}

function rowHTML(q) {
  const [pl, pc] = provOf(q);
  const occ = q.occurrences || [];
  const open = BANK.open === q.id;
  const tries = STANDS.get(q.id)?.tries || [], due = PLAN.get(q.familyId)?.due;
  const days = due ? daysBetween(localISO(), localISO(new Date(due))) : null, back = !scorable(q) || days === null ? '' : days <= 0 ? 'Due for review' : days === 1 ? 'Back tomorrow' : `Back in ${days} days`;
  const attempts = allAttempts(sessions(), true).filter(a => a.qid === q.id);
  return `<li class="qrow ${open ? 'open' : ''}">
    <button class="qsum" data-id="${esc(q.id)}" aria-expanded="${open}">
      <span class="qt">${esc(q.stem || '(no question text)')}</span>
      <span class="qm"><span class="tag"><i class="dotk ${standOf(q)}"></i>${STAND[standOf(q)]}</span>${tries.length ? `<span class="tries" role="img" aria-label="Your last tries: ${tries.slice(-6).map(x => x ? 'right' : 'wrong').join(', ')}">${tries.slice(-6).map(x => x ? ICON.check : ICON.cross).join('')}</span>` : ''}${back ? `<span class="tag">${back}</span>` : ''}${pc === 'warn' || pc === 'bad' ? `<span class="pill ${pc}">${esc(pl)}</span>` : ''}${q.ia && BANK.sort !== 'area' ? `<span class="tag">${esc(q.ia)}</span>` : ''}${difficulty(q, RATINGS) ? `<span class="tag">${DIFF[difficulty(q, RATINGS)]}</span>` : ''}${q.flagged ? '<span class="pill warn">Flagged</span>' : ''}${occ.length > 1 ? `<span class="tag">On ${occ.length} exams</span>` : ''}</span>
    </button>
    ${open ? editorHTML(q, occ, attempts) : ''}
  </li>`;
}

function editorHTML(q, occ, attempts) {
  const fam = questions().filter(x => x.familyId === q.familyId && x.id !== q.id);
  const srcName = id => (S.sources.get(id) || {}).name || 'Removed source';
  return `<div class="qedit" data-id="${esc(q.id)}">
    <ol class="clist" type="A">${q.choices.map(c => `<li class="${c.key === q.answer ? 'right' : ''}">${esc(c.text)}${c.key === q.answer ? ' ✓' : ''}</li>`).join('')}</ol>
    ${q.issues && q.issues.length ? `<p class="note bad">Needs review: ${esc(q.issues.join('; '))}. Not used in practice until fixed. Fix the question in your source file and re-import, or delete it below.</p>` : ''}
    ${q.answerStatus === 'conflict' ? `<p class="note bad">Your sources give different answers: ${esc((q.answerCandidates || []).join(' or '))}. Pick the right one below to use it.</p>` : ''}
    ${q.explanation ? `<p>${esc(q.explanation)}</p><p class="prov">${esc(EXPL_PROV[q.explanationProvenance] || '')}</p>` : ''}
    <div class="row wrapr">
      <label class="lbl">Answer<select class="e-ans"><option value="">Not set</option>${q.choices.map(c => `<option ${c.key === q.answer ? 'selected' : ''}>${esc(c.key)}</option>`).join('')}</select></label>
      <label class="lbl">Topic<select class="e-ia"><option value="">Not set</option>${IAS.map(a => `<option ${q.ia === a.name ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      ${q.iaProvenance === 'predicted' ? '<label class="chk"><input type="checkbox" class="e-iaok"> The estimated topic is right</label>' : ''}
      <label class="lbl">Difficulty<select class="e-dif"><option value="">${RATINGS.has(q.fp) ? `${DIFF[RATINGS.get(q.fp)]} (${MOVED.has(q.fp) ? 'adjusted from your answers' : 'unofficial rating'})` : 'Not rated'}</option>${DIFFICULTIES.map(d => `<option value="${d}" ${q.difficulty === d ? 'selected' : ''}>${DIFF[d]}</option>`).join('')}</select></label>
      <label class="lbl">PI code<input class="e-pi" value="${esc(q.pi || '')}" placeholder="e.g. PR:001"></label>
      <label class="chk"><input type="checkbox" class="e-ver" ${q.answerStatus === 'verified' ? 'checked' : ''}> I checked this key against an official source</label>
    </div>
    <p class="muted small">Topic: ${q.ia ? esc(q.ia) + ' (' + esc(IA_PROV[q.iaProvenance] || 'source unknown') + ')' : 'not set'}. Answer: ${esc(provOf(q)[0])}.</p>
    <label class="lbl">My note<textarea class="e-note" rows="2">${esc(q.notes || '')}</textarea></label>
    <p class="row"><button class="btn small primary e-save">Save changes</button>${included.questions.has(q.id) ? '' : '<button class="btn small ghost e-del">Delete question</button>'}</p>
    <h4>Appearances (${occ.length})</h4>
    <ul class="occ">${occ.map(o => `<li>${esc(o.exam || srcName(o.sourceId))}${o.year ? ' · ' + esc(o.year) : ''}${o.level ? ' · ' + esc(o.level) : ''}${o.number != null ? ' · #' + esc(o.number) : ''}${o.answer ? ' · key ' + esc(o.answer) : ''}</li>`).join('')}</ul>
    ${fam.length ? `<h4>Same family (${fam.length})</h4><ul class="occ">${fam.map(f => `<li>${esc(f.stem.slice(0, 120))} <button class="link e-unlink" data-id="${esc(f.id)}">Unlink</button></li>`).join('')}</ul>` : ''}
    ${attempts.length ? `<h4>Your attempts</h4><p class="small">${attempts.map(a => `${fmtDate(a.at)}: ${a.blank ? 'left blank on a test' : a.correct ? 'right' : `wrong, picked "${esc((q.choices.find(c => c.key === a.choice) || {}).text || a.choice)}"`}${a.confidence ? ', ' + esc(a.confidence) : ''}`).join(' · ')}</p>` : ''}
  </div>`;
}

// What the editor's boxes hold. Compared with what they held when it opened, so saving touches only what was changed in it.
const inEditor = box => ({ ans: box.querySelector('.e-ans').value || null, ver: box.querySelector('.e-ver').checked, ia: box.querySelector('.e-ia').value || null, iaok: !!box.querySelector('.e-iaok')?.checked, pi: box.querySelector('.e-pi').value.trim().toUpperCase() || null, dif: box.querySelector('.e-dif').value, note: box.querySelector('.e-note').value });
const editing = () => { const box = document.querySelector('.qedit'); return !!box && JSON.stringify(inEditor(box)) !== box.dataset.was; };
function bindEditor() {
  const box = document.querySelector('.qedit'); if (!box) return;
  const q = S.questions.get(box.dataset.id); box.dataset.was = JSON.stringify(inEditor(box));
  box.querySelector('.e-save').onclick = () => {
    const was = JSON.parse(box.dataset.was), now = inEditor(box), did = k => now[k] !== was[k], ch = {};
    if (did('ans') || did('ver') || q.answerStatus === 'conflict' && now.ans) {
      ch.answer = did('ans') || q.answerStatus === 'conflict' ? now.ans : q.answer;
      const other = ch.answer !== q.answer;
      if (!ch.answer) ch.answerStatus = 'missing';
      else if (now.ver) ch.answerStatus = 'verified';
      else if (other || ['conflict', 'missing', 'verified'].includes(q.answerStatus)) ch.answerStatus = q.origin === 'demo' && !other ? 'original-demo' : 'user';
    }
    if (did('ia') || now.ia && now.iaok) { ch.ia = now.ia; ch.iaProvenance = now.ia ? 'user' : null; }
    if (did('pi')) { ch.pi = now.pi; if (openIA({ ...q, ...ch }) && iaFromPI(now.pi)) { ch.ia = iaFromPI(now.pi); ch.iaProvenance = 'pi-code'; } }
    if (did('dif')) ch.difficulty = now.dif || undefined;
    if (did('note')) ch.notes = now.note;
    editQ(q, ch).then(ok => toast(ok ? 'Saved' : 'Not saved. This question may have been deleted in another tab.', !ok));
    rerate(); viewBank();
  };
  const delb = box.querySelector('.e-del'); if (delb) delb.onclick = async () => {
    if (!confirmInline(box.querySelector('.e-del'), 'Click again to delete')) return;
    S.questions.delete(q.id); await S.store.del('questions', q.id); toast('Deleted'); BANK.open = null; viewBank();
  };
  box.querySelectorAll('.e-unlink').forEach(b => b.onclick = () => { const f = S.questions.get(b.dataset.id); unlinkFamily(f); editQ(f, { familyId: f.familyId }); toast('Unlinked'); viewBank(); });
}

function confirmInline(btn, msg) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = msg; btn.classList.add('danger');
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; btn.classList.remove('danger'); } }, 4000);
  return false;
}

function pendingSuggestions() {
  const dismissed = new Set(S.meta.review.dismissed || []);
  const out = [], seen = new Set();
  for (const src of S.sources.values()) for (const s of (src.report && src.report.similar) || []) {
    const key = [s.a, s.b].sort().join('~');
    if (seen.has(key) || dismissed.has(key)) continue; seen.add(key);
    const a = S.questions.get(s.a), b = S.questions.get(s.b);
    if (!a || !b || a.familyId === b.familyId) continue;
    out.push({ ...s, key });
  }
  return out;
}
function drawSuggestions(list) {
  const KIND = { 'same-stem': 'Same wording, different choices', reworded: 'Likely reworded', related: 'Same choices, different wording (same concept?)' };
  $('#sugg-list').innerHTML = list.slice(0, 30).map(s => {
    const a = S.questions.get(s.a), b = S.questions.get(s.b);
    return `<div class="pair" data-key="${esc(s.key)}"><p class="small"><b>${esc(KIND[s.kind] || s.kind)}</b> · similarity ${Math.round(s.score * 100)}%</p>
      <div class="two"><p>${esc(a.stem)}</p><p>${esc(b.stem)}</p></div>
      <p class="row"><button class="btn small" data-link="${esc(s.a)}|${esc(s.b)}">Same family</button><button class="btn small ghost" data-dismiss="${esc(s.key)}">Different</button></p></div>`;
  }).join('');
  document.querySelectorAll('[data-link]').forEach(b => b.onclick = async () => {
    const [x, y] = b.dataset.link.split('|');
    const ch = linkFamily(questions(), x, y);
    await putMany(S.store, 'questions', ch); toast('Linked as one family'); viewBank();
  });
  document.querySelectorAll('[data-dismiss]').forEach(b => b.onclick = () => {
    S.meta.review.dismissed = [...(S.meta.review.dismissed || []), b.dataset.dismiss];
    saveMeta(S.meta.review); viewBank();
  });
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------
async function pdfText(buf, onPage) {
  const pdfjs = await import('/vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({ data: buf, isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const out = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      out.push(itemsToText((await page.getTextContent()).items));
      onPage && onPage(p, pdf.numPages);
    }
    return out.join('');
  } finally { await task.destroy(); }
}
function xlsxRows(buf) {
  return new Promise((res, rej) => {
    const w = new Worker('/js/sheet-worker.js');
    const end = (f, v) => { clearTimeout(t); w.terminate(); f(v); };
    const t = setTimeout(() => end(rej, new Error('This spreadsheet took too long to read. Try saving it as CSV.')), 30000);
    w.onmessage = e => e.data.error ? end(rej, new Error(e.data.error)) : end(res, e.data.sheets);
    w.onerror = () => end(rej, new Error('This spreadsheet could not be read.'));
    w.postMessage(buf);
  });
}

async function extract(file, onProgress) {
  const name = file.name, ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') {
    const text = await pdfText(await file.arrayBuffer(), (p, n) => onProgress(`Reading page ${p} of ${n}`));
    if (text.replace(/\s/g, '').length < 50) return { records: [], warnings: ['No text found in this PDF. It looks scanned (pictures of pages). Text recognition (OCR) is not built yet; a PDF with selectable text, or a copy-paste of the text, will import.'], text };
    return { ...parseExamText(text), text };
  }
  if (ext === 'csv' || ext === 'tsv') { const t = await file.text(); const rows = ext === 'tsv' ? t.split(/\r?\n/).filter(Boolean).map(l => l.split('\t')) : parseCSV(t); return parseRows(rows); }
  if (ext === 'json') { try { return parseJSONQuestions(JSON.parse(await file.text())); } catch (e) { return { records: [], warnings: ['This JSON file could not be read: ' + e.message] }; } }
  if (ext === 'xlsx' || ext === 'xls') {
    const sheets = await xlsxRows(await file.arrayBuffer());
    const recs = [], warn = []; let key = null;
    for (const s of sheets) { const r = parseRows(s.rows); if (r.keyEntries) key = key || r; else if (r.records.length) recs.push(...r.records); else warn.push(`Sheet "${s.sheet}": ${r.warnings[0] || 'no questions'}`); }
    if (key && !recs.length) return key;
    if (key) warn.push(`Answers from the key sheet applied to ${applyKeys(recs, key.keys)} questions.`);
    return { records: recs, warnings: warn };
  }
  if (['txt', 'md', 'markdown', 'text'].includes(ext) || file.type.startsWith('text/')) { const text = await file.text(); return { ...parseExamText(text), text }; }
  return { records: [], warnings: [`".${ext}" files can't be imported yet. Use PDF (with selectable text), TXT, Markdown, CSV, XLSX or JSON. Word files can be saved as PDF first.`] };
}

function viewImport() {
  const srcs = [...S.sources.values()].filter(x => x.origin !== 'included').sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0));
  main.innerHTML = `
  <section class="band"><div class="wrap">
    <h1>Import your own exams</h1>
    <p class="lead">Glass Bound includes 3,072 practice questions. Add any extra exams and answer keys here. Only you can see your imports.</p>
    ${questions().some(scorable) ? '<p><a class="btn primary" href="#today">Start studying</a></p>' : ''}
    <div class="grid2">
      <div class="panel">
        <h2>Files</h2>
        <p class="muted small">PDF with selectable text, TXT, Markdown, CSV, XLSX or JSON. Exams with an answer key at the end, or "Answer: B" after each question, are read automatically. Spreadsheets need a header row like: question, A, B, C, D, answer, explanation, instructional area, pi.</p>
        <label class="drop" for="files"><input type="file" id="files" multiple accept=".pdf,.txt,.md,.csv,.tsv,.json,.xlsx,.xls"><span>Choose files or drop them here</span></label>
      </div>
      <div class="panel">
        <h2>Paste text</h2>
        <textarea id="paste" rows="7" placeholder="Paste exam text with numbered questions, A–D choices and an answer key"></textarea>
        <p class="row"><button class="btn" id="parse-paste">Check pasted text</button></p>
      </div>
    </div>
    ${noteHTML()}
    <div id="pending"></div>
    <h2>Your imports</h2>
    ${srcs.length ? `<ul class="srcs">${srcs.map(srcHTML).join('')}</ul>` : `<p class="empty">No personal imports yet.</p>`}
  </div></section>`;
  const f = $('#files');
  f.onchange = () => { const l = [...f.files]; f.value = ''; handleFiles(l); }; // cleared so the same file can be picked again
  $('#parse-paste').onclick = () => { const t = $('#paste').value; if (!t.trim()) return toast('Paste some text first', true); const a = readSpecial(t); if (a) return takeSpecial(a); addPending({ name: 'Pasted text ' + new Date().toLocaleDateString(), kind: 'text', ...parseExamText(t) }); };
  document.querySelectorAll('[data-rmsrc]').forEach(b => b.onclick = () => { if (confirmInline(b, 'Click again to remove')) removeSource(b.dataset.rmsrc); });
  drawPending();
}

// Backups and the private file of unofficial answers, told by their contents because phones and downloads can rename them.
// Both work wherever a file can be picked, dropped or pasted. Null if it is something else, such as an exam.
function readSpecial(text) {
  const a = readAnswersFile(text); if (a) return a;
  const t = String(text).replace(/^\uFEFF/, '').trim();
  if (!t.startsWith('{') || !t.includes('"deca-rms-prep"')) return null;
  try { const b = JSON.parse(t); return b.app !== 'deca-rms-prep' ? null : b.data ? { backup: b.data } : { problem: 'That backup file is empty.' }; }
  catch (e) { return { problem: 'That backup file is damaged or incomplete. Download it again and pick the new copy.' }; }
}
async function specialFile(file) {
  if (/\.(pdf|xlsx?|csv|tsv)$/i.test(file.name) || file.type === 'application/pdf') return null;
  try { return readSpecial(await file.text()); } catch (e) { return { problem: `Could not open ${file.name}: ${e.message || e}` }; }
}
// What happened to the last file, shown on both the Import and Account pages.
const noteHTML = () => `<p class="note" role="status" data-file-note ${S.fileNote ? '' : 'hidden'}>${esc(S.fileNote || '')}</p>`;
function fileNote(text) { S.fileNote = text; document.querySelectorAll('[data-file-note]').forEach(n => { n.textContent = text; n.hidden = !text; }); }
async function takeSpecial(a) {
  if (location.hash !== '#data' && location.hash !== '#import') { location.hash = '#import'; await new Promise(res => setTimeout(res, 50)); }
  let bad = !!a.problem;
  try {
    if (a.problem) fileNote(a.problem);
    else if (a.backup) await restoreBackup(a.backup);
    else { fileNote('Adding answers…'); await useClaudeAnswers(a.answers); }
  } catch (e) { bad = true; fileNote('That didn\'t work: ' + (e.message || e)); }
  if (location.hash === '#import') viewImport();
  const n = document.querySelector('[data-file-note]'); if (n) n.scrollIntoView({ block: 'center' });
  toast(bad ? 'That file was not added. See the note on this page.' : 'Done. See the note on this page.', bad);
}
async function restoreBackup(d) {
  const had = S.questions.size; let n = 0;
  for (const [coll, map] of [['questions', S.questions], ['sessions', S.sessions], ['sources', S.sources]]) {
    const list = (Array.isArray(d[coll]) ? d[coll] : []).filter(x => x && typeof x.id === 'string' && x.id && (coll !== 'sessions' || soundSession(x)) && (coll !== 'questions' || typeof x.stem === 'string' && Array.isArray(x.choices) && keepQuestion(x)) && (coll !== 'sources' || !RETIRED.has(x.id)));
    if (coll === 'questions') applyTopicHints(list, TOPICS);
    fileNote(`Restoring ${coll}…`);
    const errs = await putMany(S.store, coll, list); if (errs.length) throw new Error(errs[0].error);
    list.forEach(x => map.set(x.id, coll === 'questions' ? fromLibrary(x) : x)); n += list.length;
  }
  for (const m of d.meta || []) if (m && m.id) { S.meta[m.id] = m.id === 'glasses' ? joinGlasses(S.meta.glasses, m) : m; await saveMeta(S.meta[m.id]); }
  const err = await S.store.settle((k, t) => fileNote(`Saving to your account: ${k} of ${t}. Keep this tab open.`));
  fileNote(err ? `Restored ${n} items on this device, but not saved to your account yet: ${err.message} Keep this tab open.`
    : `Restored. ${many(S.questions.size - had, 'question')} added, so you now have ${many(S.questions.size, 'question')}.`);
}
async function useClaudeAnswers(answers) {
  const known = questions().filter(q => Object.hasOwn(answers, q.fp)).length;
  if (!known) { fileNote(`None of the questions in that file are in this account (${S.me.email}). ${S.questions.size ? 'The exams they came from were removed or never imported here. Import those exams or restore a backup first.' : 'Import your exams or restore a backup first.'}`); return; }
  const before = new Map(questions().map(q => [q.id, q.answer]));
  const changed = applyClaudeAnswers(questions(), answers);
  const errs = changed.length ? await putMany(S.store, 'questions', changed) : [];
  await rescoreChanged(before);
  const err = await S.store.settle();
  const left = questions().filter(q => q.answerStatus === 'missing').length;
  fileNote(errs.length || err ? 'The unofficial answers were added on this device, but not saved to your account yet. Keep this tab open.'
    : changed.length ? `Added or updated unofficial answers or explanations for ${many(changed.length, 'question')}.${left ? ` ${many(left, 'question')} still ${left === 1 ? 'has' : 'have'} no answer.` : ''} An official key replaces them if you import one.` : `Nothing to change. This account already has what's in that file for its ${many(known, 'question')}.`);
}
// Past tries were marked against the old answer, so mark them again when it changes.
async function rescoreChanged(before) {
  const list = rescore(sessions(), questions().filter(q => before.get(q.id) && before.get(q.id) !== q.answer));
  if (list.length) await putMany(S.store, 'sessions', list);
}

async function handleFiles(files) {
  if (S.me.guest) return toast('Sign in to import your own exams.');
  const rest = [];
  for (const f of files) { const a = await specialFile(f); if (a) await takeSpecial(a); else rest.push(f); }
  files = rest; if (!files.length) return;
  if (location.hash !== '#import') location.hash = '#import';
  const slots = files.map(file => ({ pid: 'p' + Math.random().toString(36).slice(2), name: file.name, busy: 'Waiting…' }));
  S.pending.push(...slots); drawPending();
  let nextFile = 0, drawAt = 0;
  const say = (slot, msg) => { slot.busy = msg; if (Date.now() - drawAt > 200) { drawAt = Date.now(); drawPending(); } };
  const readOne = async i => {
    const file = files[i], slot = slots[i], pid = slot.pid;
    try {
      const r = await extract(file, msg => say(slot, msg));
      const base = { kind: (file.name.split('.').pop() || '').toLowerCase(), size: file.size };
      const parts = [...new Set((r.records || []).map(q => q.part || 1))];
      if (!(r.records || []).length && r.keyEntries) {
        Object.assign(slot, base, { busy: null, isKey: true, keys: r.keys, keyEntries: r.keyEntries, testNumber: r.testNumber, records: [], warnings: r.warnings || [] });
      } else if (parts.length > 1) {
        const items = parts.map(pt => {
          const info = (r.parts || []).find(x => x.part === pt) || {};
          const label = info.label || `Exam ${pt}`;
          const g = guessMeta(file.name + ' ' + label);
          const tn = (label.match(/\b(\d{4})\b/) || [])[1];
          return { ...base, pid: pid + '_' + pt, name: `${file.name}: ${label}`, records: r.records.filter(q => (q.part || 1) === pt).map(q => ({ ...q, part: 1 })),
            warnings: (r.warnings || []).filter(w => !/separate exams/.test(w)), exam: label, year: /^\d{4}$/.test(tn || '') && +tn > 1999 && +tn < 2100 ? tn : g.year, level: g.level, testNumber: /^Test/.test(label) ? tn : null, fromMulti: file.name };
        });
        S.pending.splice(S.pending.indexOf(slot), 1, ...items);
      } else {
        const g = guessMeta(file.name);
        Object.assign(slot, base, { busy: null, ...r, ...g });
      }
    } catch (e) {
      Object.assign(slot, { busy: null, records: [], warnings: ['Could not read this file: ' + (e.message || e)] });
    }
    pairKeys();
    drawPending();
  };
  const lanes = Math.min(files.length, Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)));
  await Promise.all(Array.from({ length: lanes }, async () => { while (nextFile < files.length) await readOne(nextFile++); }));
}

// Match separate answer-key files to their exams: by test number, or once every file
// is read, by which unkeyed exam has the same question numbers.
function pairKeys() {
  if (S.pending.some(p => p.busy)) return;
  for (const k of S.pending.filter(p => p.isKey)) {
    const m = matchKey(S.pending.filter(p => !p.isKey && (p.records || []).length), k);
    if (m.length) usePendingKey(k, m);
  }
}
function usePendingKey(k, matches) {
  for (const { exam, part } of matches) {
    const n = applyKeys(exam.records, k.keys, part);
    const left = exam.records.filter(r => !r.answer).length;
    exam.warnings = [...(exam.warnings || []).filter(w => !/No answer key found/.test(w)), `Answer key from "${k.name}" applied to ${n} questions${left ? `; ${left} still have no answer` : ''}. Open the preview and check the first answers against your key.`];
  }
  S.pending = S.pending.filter(p => p !== k);
}

function addPending(p) { const g = guessMeta(p.name); S.pending.push({ pid: 'p' + Math.random().toString(36).slice(2), ...g, ...p, exam: p.sample ? 'Original sample' : p.name, level: p.sample ? 'Demo' : g.level }); drawPending(); }

function drawPending() {
  const box = $('#pending'); if (!box) return;
  const ready = S.pending.filter(p => !p.busy && !p.isKey && (p.records || []).length);
  const srcList = [...S.sources.values()].filter(x => x.origin === 'imported');
  box.innerHTML = (ready.length > 1 ? `<div class="panel pend all"><p class="row between"><span><b>${ready.length} files ready</b> · ${ready.reduce((n, p) => n + p.records.length, 0)} questions. Check the names and years below, then import them together.</span><button class="btn primary" id="import-all">Import all</button></p></div>` : '') + S.pending.map(p => {
    if (p.busy) return `<div class="panel pend"><b>${esc(p.name)}</b><p class="muted">${esc(p.busy)}</p></div>`;
    if (p.isKey) {
      const match = srcList.find(x => x.testNumber && x.testNumber === p.testNumber);
      const found = matchImported(questions(), srcList.map(x => x.id), p.keys);
      const openExams = S.pending.filter(x => !x.busy && !x.isKey && (x.records || []).some(r => !r.answer));
      return `<div class="panel pend key" data-pid="${esc(p.pid)}">
        <h3>Answer key: ${esc(p.name)}</h3>
        <p>${p.keyEntries} answers${p.testNumber ? ` for test ${esc(p.testNumber)}` : ''}. ${match ? '' : 'Add the matching exam file and it pairs up by itself, or choose the exam below.'}</p>${(p.warnings || []).map(w => `<p class="note">${esc(w)}</p>`).join('')}
        ${found.length ? `<p class="note"><b>This key fits ${found.length === 1 ? 'an exam' : found.length + ' exams'} you already imported.</b> Checked against questions whose answer you already have from other exams:</p>
        <ul>${found.map(f => `<li>${esc(S.sources.get(f.sourceId).exam)}: ${f.agree} of ${f.known} known answers agree, ${f.open} new answers</li>`).join('')}</ul>
        <p><button class="btn primary k-all">Add these ${found.reduce((n, f) => n + f.open, 0)} answers</button></p>` : ''}
        <div class="row wrapr"><label class="lbl">${found.length ? 'Or apply to one exam' : 'Apply to'}<select class="k-src"><option value="">Choose an exam</option>${openExams.map(x => `<option value="pending:${esc(x.pid)}">${esc(x.exam || x.name)} (${x.records.length} questions, not imported yet)</option>`).join('')}${srcList.map(x => `<option value="${esc(x.id)}" ${match && match.id === x.id ? 'selected' : ''}>${esc(x.exam || x.name)}${x.year ? ' · ' + esc(x.year) : ''}</option>`).join('')}</select></label></div>
        <p class="row"><button class="btn ${found.length ? '' : 'primary'} k-go">Apply answer key</button><button class="btn ghost m-x">Discard</button></p>
      </div>`;
    }
    const recs = p.records || [];
    const withKey = recs.filter(r => r.answer).length;
    const bad = recs.filter(r => (r.choices || []).length !== 4 || !r.stem).length;
    return `<div class="panel pend" data-pid="${esc(p.pid)}">
      <h3>Check: ${esc(p.name)}</h3>
      <div class="figs sm"><div><b>${recs.length}</b><span>questions found</span></div><div><b>${withKey}</b><span>with answer key</span></div><div><b>${recs.length - withKey}</b><span>no key</span></div><div><b>${bad}</b><span>malformed</span></div></div>
      ${(p.warnings || []).map(w => `<p class="note">${esc(w)}</p>`).join('')}
      ${recs.length ? `<details><summary>Preview the first questions</summary>${recs.slice(0, 3).map(r => `<div class="prev"><p><b>${esc(r.number)}.</b> ${esc(r.stem)}</p><ol type="A">${r.choices.map(c => `<li class="${c.key === r.answer ? 'right' : ''}">${esc(c.text)}</li>`).join('')}</ol><p class="muted small">Key: ${esc(r.answer || 'none')}${r.pi ? ' · PI ' + esc(r.pi) : ''}${r.ia ? ' · ' + esc(r.ia) : ''}</p></div>`).join('')}</details>` : ''}
      <div class="row wrapr">
        <label class="lbl">Exam name<input class="m-exam" value="${esc(p.exam || p.name)}"></label>
        <label class="lbl">Year<input class="m-year" inputmode="numeric" value="${esc(p.year || '')}" placeholder="2024"></label>
        <label class="lbl">Level<select class="m-level">${['', 'District', 'State', 'ICDC', 'Practice', 'Demo'].map(l => `<option ${p.level === l ? 'selected' : ''} value="${l}">${l || 'Unknown'}</option>`).join('')}</select></label>
      </div>
      <p class="row"><button class="btn primary m-go" ${recs.length ? '' : 'disabled'}>Import ${recs.length} questions</button><button class="btn ghost m-x">Discard</button></p>
    </div>`;
  }).join('');
  const metaOf = el => ({ exam: el.querySelector('.m-exam').value.trim(), year: el.querySelector('.m-year').value.trim(), level: el.querySelector('.m-level').value });
  box.querySelectorAll('.pend[data-pid]').forEach(el => {
    const p = S.pending.find(x => x.pid === el.dataset.pid);
    el.querySelector('.m-x').onclick = () => { S.pending = S.pending.filter(x => x !== p); drawPending(); };
    const ka = el.querySelector('.k-all'); if (ka) ka.onclick = () => { ka.disabled = true; applyKeyFile(p, null, matchImported(questions(), [...S.sources.values()].filter(x => x.origin === 'imported').map(x => x.id), p.keys)); };
    if (p.isKey) { el.querySelector('.k-go').onclick = () => applyKeyFile(p, el.querySelector('.k-src').value); return; }
    // keep typed metadata when the list redraws
    el.querySelectorAll('input,select').forEach(i => i.onchange = () => Object.assign(p, metaOf(el)));
    el.querySelector('.m-go').onclick = () => commitImport(p, metaOf(el));
  });
  const all = $('#import-all');
  if (all) all.onclick = async () => {
    const list = S.pending.filter(p => !p.busy && !p.isKey && (p.records || []).length);
    all.disabled = true;
    for (let i = 0; i < list.length; i++) {
      const el = box.querySelector(`.pend[data-pid="${CSS.escape(list[i].pid)}"]`);
      const meta = el ? metaOf(el) : { exam: list[i].exam || list[i].name, year: list[i].year || '', level: list[i].level || '' };
      await commitImport(list[i], meta, `${i + 1} of ${list.length}`);
    }
    await sortNewAreas();
    await uploadNow();
    viewImport();
  };
}

async function applyKeyFile(p, sourceId, found = null) {
  if (!found) {
    if (!sourceId) return toast('Choose which exam this key belongs to', true);
    if (sourceId.startsWith('pending:')) {
      const exam = S.pending.find(x => 'pending:' + x.pid === sourceId);
      if (exam) usePendingKey(p, [{ exam, part: 1 }]);
      return drawPending();
    }
    const fit = keyFit(questions(), sourceId, p.keys);
    if (fit.known >= 8 && fit.agree < fit.known * 0.6) return toast(`Not applied: this key disagrees with ${fit.known - fit.agree} of ${fit.known} answers you already have for that exam, so it is probably for a different one.`, true);
    found = [{ sourceId, keys: p.keys }];
  }
  let applied = 0, conflicts = 0; const all = new Map(), before = new Map(questions().map(q => [q.id, q.answer]));
  for (const f of found) {
    const { changed, report } = applyKeyToSource(questions(), f.sourceId, f.keys, 1);
    changed.forEach(q => all.set(q.id, q)); applied += report.applied; conflicts += report.conflicts;
    const src = S.sources.get(f.sourceId);
    src.report = { ...(src.report || {}), keyFile: p.name, keyApplied: report.applied, keyConflicts: report.conflicts, keyUnmatched: report.unmatched };
    src.report.missingKey = Math.max(0, (src.report.missingKey || 0) - report.applied);
  }
  toast(`Saving ${all.size} answers…`);
  const errs = await putMany(S.store, 'questions', [...all.values()]);
  await rescoreChanged(before);
  await putMany(S.store, 'sources', found.map(f => S.sources.get(f.sourceId)));
  await sortNewAreas();
  S.pending = S.pending.filter(x => x !== p);
  toast(errs.length ? `${errs.length} answers failed to save` : `Answer key applied to ${applied} questions${conflicts ? `, ${conflicts} conflicts` : ''}`, !!errs.length);
  viewImport();
}

// Send an import to the account before saying it's done, so closing the tab is safe.
async function uploadNow() {
  const box = $('#pending');
  const err = await S.store.settle((d, n) => { if (box) box.innerHTML = `<div class="panel"><p>Saving to your account: ${d} of ${n}. Keep this tab open.</p></div>`; });
  toast(err ? 'Imported on this device, but not saved to your account yet: ' + err.message : 'Imported and saved. You won\'t need to do this again.', !!err);
}

async function commitImport(p, meta, batchLabel) {
  const id = 'src_' + hash(meta.exam + '|' + meta.year + '|' + meta.level + '|' + (p.records || []).length + '|' + (p.testNumber || ''));
  const source = { id, name: p.fromMulti || p.name, kind: p.kind || 'text', exam: meta.exam || p.name, year: meta.year || null, level: meta.level || null, testNumber: p.testNumber || null, origin: p.sample ? 'demo' : 'imported', importedAt: Date.now(), warnings: p.warnings || [] };
  const recs = (p.records || []).map(r => ({ ...r, number: r.part > 1 ? `${r.part}-${r.number}` : r.number }));
  const before = new Map(questions().map(q => [q.id, q.answer]));
  const { changed, report } = mergeRecords(questions(), recs, source);
  source.report = report;
  const list = [...changed.values()];
  list.forEach(q => S.questions.set(q.id, q));
  S.sources.set(id, source);
  S.pending = S.pending.filter(x => x !== p);
  const prog = $('#pending');
  const errs = await putMany(S.store, 'questions', list, (d, n) => { if (prog) prog.innerHTML = `<div class="panel"><p>${batchLabel ? `File ${esc(batchLabel)}: ` : ''}saving ${d} of ${n} questions…</p></div>`; });
  source.report.saveErrors = errs.length;
  await rescoreChanged(before);
  await S.store.put('sources', source).catch(e => toast('Source not saved: ' + (e.message || e.code), true));
  if (batchLabel) return;
  await sortNewAreas();
  await uploadNow();
  if (errs.length) toast(`${errs.length} questions failed to save. See the report.`, true);
  viewImport();
  const el = document.querySelector(`[data-src="${CSS.escape(id)}"] details`); if (el) el.open = true;
}

function srcHTML(s) {
  const r = s.report || {};
  const linked = questions().filter(q => (q.occurrences || []).some(o => o.sourceId === s.id)), count = linked.length;
  const open = linked.filter(q => q.answerStatus === 'missing').length; // now, not when it was imported
  return `<li class="panel src" data-src="${esc(s.id)}">
    <div class="row between"><div><b>${esc(s.exam || s.name)}</b><span class="muted small"> ${[s.year, s.level, s.testNumber ? 'Test ' + s.testNumber : ''].filter(Boolean).map(esc).join(' · ')}${s.importedAt ? ' · imported ' + fmtDate(s.importedAt) : ''}</span></div>
    <button class="btn small ghost" data-rmsrc="${esc(s.id)}">Remove</button></div>
    <details><summary>Import report: ${count} questions linked</summary>
      <table class="rep"><tbody>
        ${[['Records read', r.records], ['New questions', r.newQuestions], ['Exact duplicates of questions already in the bank', r.exactDuplicates], ['Same question, choices reordered', r.reordered], ['Already imported from this source', r.alreadyImported], ...(open ? [['Still without an answer', open]] : []), ['Conflicting answer keys', r.conflicts], ['Needs review (malformed)', r.needsReview], ['Possible matches flagged', r.similarTotal ?? (r.similar || []).length], ['Failed to save', r.saveErrors || 0], ...(r.keyFile ? [['Answers added from key file', r.keyApplied]] : [])].map(([k, v]) => `<tr><td>${k}</td><td>${v ?? 0}</td></tr>`).join('')}
      </tbody></table>
      ${(s.warnings || []).filter(w => open || !/No answer key found/.test(w)).map(w => `<p class="note">${esc(w)}</p>`).join('')}
      ${(r.issues || []).length ? `<h4>Records needing review</h4><ul class="small">${r.issues.slice(0, 50).map(i => `<li>#${esc(i.number)}: ${esc(i.problems.join('; '))}. "${esc(i.preview)}"</li>`).join('')}</ul>` : ''}
      ${(r.similar || []).length ? '<p class="small"><a href="#bank">Review possible matches in the question bank</a></p>' : ''}
    </details>
  </li>`;
}

async function removeSource(id) {
  const changed = [], removed = [];
  for (const q of questions()) {
    if (!(q.occurrences || []).some(o => o.sourceId === id)) continue;
    q.occurrences = q.occurrences.filter(o => o.sourceId !== id);
    fromLibrary(q);
    if (!q.occurrences.length) { removed.push(q.id); S.questions.delete(q.id); } else changed.push(q);
  }
  if (included.sources.has(id)) S.sources.set(id, included.sources.get(id));
  else S.sources.delete(id);
  await putMany(S.store, 'questions', changed);
  await S.store.delMany('questions', removed);
  await S.store.del('sources', id).catch(() => {});
  toast(`Removed. ${removed.length} questions deleted, ${changed.length} kept because they also appear elsewhere.`);
  viewImport();
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------
// Two columns on a wide screen: days, tests and sets on the left, topics and how sure on the right.
function viewProgress() {
  const st = iaStats(scored(), sessions(), level()), att = st.attempts, side = l => l.filter(Boolean).map(([h, sub, body]) => `<section><div class="row between"><h2>${h}</h2>${sub.startsWith('<label') ? sub : ''}</div>${sub && !sub.startsWith('<label') ? `<p class="s">${sub}</p>` : ''}${body}</section>`).join('');
  if (!allAttempts(sessions()).some(a => S.questions.has(a.qid))) { main.innerHTML = '<section class="band"><div class="wrap narrow"><h1>Progress</h1><p class="lead">Answer a few questions and your scores show up here.</p><p><a class="btn primary" href="#practice">Practice</a></p></div></section>'; return; }
  const first = att.filter(a => a.firstForFamily), repeat = att.filter(a => !a.firstForFamily), right = l => l.filter(a => a.correct).length;
  const conf = ['sure', 'unsure', 'guess'].map(c => { const x = att.filter(a => a.confidence === c); return [c, right(x), x.length]; }).filter(c => c[2]);
  const done = sessions().filter(s => s.items?.some(i => i.choice)).sort((a, b) => b.startedAt - a.startedAt).slice(0, 5), tests = TESTS.scores(), { p } = note(), skill = weakSkills(scored(), sessions());
  const row = (name, k, n, attrs) => `<li><${attrs ? `button ${attrs}` : 'div'}><b>${name}</b><i class="bar"><i style="width:${n ? k / n * 100 : 0}%"></i></i><span>${n ? `${k} of ${n}` : 'Not tried'}</span></${attrs ? 'button' : 'div'}></li>`;
  const topics = st.rows.filter(r => r.items && (r.bankScorable || r.firstN)).sort((a, b) => b.items - a.items);
  const gaps = recommend(iaStats(questions(), sessions(), level())).blocked; // on the exam, but no question here covers it
  const lvl = `<label class="lbl inline"><span class="vh">Exam</span><select id="lvl" aria-label="Exam">${Object.keys(BLUEPRINTS[ACTIVE_BLUEPRINT].levels).map(l => `<option value="${l}" ${l === level() ? 'selected' : ''}>${LEVEL_NAME[l] || l}</option>`).join('')}</select></label>`;
  main.innerHTML = `
  <section class="band"><div class="wrap dash">
    <h1>Progress</h1>
    <div class="figs">
      <div><b>${pct(right(first), first.length)}</b><span>right on the first try</span></div>
      ${repeat.length ? `<div><b>${pct(right(repeat), repeat.length)}</b><span>right when it came back</span></div>` : ''}
    </div>
    ${questions().some(q => scorable(q) && !officialKey(q)) ? `<label class="chk"><input type="checkbox" id="official" ${officialOnly() ? 'checked' : ''}> Count only questions with an official answer key, here and on Home</label>` : ''}
    ${(l => l && `<ul class="list go1">${l}</ul>`)(MISTAKES.link() + CARDS.link())}
    <div class="ev two"><div>${side([
    ['Study days', '', '<div id="cal"></div>'],
    tests.length && testScores(tests),
    TESTS.switched(),
    ['Recent sets', '', `<ul class="sess">${done.map(s => { const sc = scoreSession(s, counts); return `<li><span>${fmtDate(s.startedAt)}, ${esc(mixName(s))}</span><b>${sc.correct} of ${s.marks ? sc.total : sc.answered}</b></li>`; }).join('')}</ul>`],
  ])}</div><div>${side([
    topics.length && ['Topics', lvl, `<p class="s">Right on the first try. Pick one to practice</p><ul class="tp">${topics.map(r => row(esc(r.ia), r.firstK, r.firstN, `data-start="adaptive" data-n="10" data-ia="${esc(r.ia)}"`)).join('')}</ul>${gaps.length ? `<p class="s" id="gaps">Not in your exams: ${gaps.map(r => `${esc(r.ia)} (${r.items} of 100)`).join(', ')}</p>` : ''}`],
    skill.length && ['Skills to work on', 'The ones you miss most inside your topics. Pick one to practice', `<ul class="tp">${skill.map((x, i) => row(esc(x.name), x.right, x.n, `data-skill="${i}"`)).join('')}</ul>`],
    conf.length > 1 && ['How often you were right', 'By how sure you said you were', `<ul class="tp">${conf.map(([c, k, n]) => row(c[0].toUpperCase() + c.slice(1), k, n)).join('')}</ul>`],
  ])}</div></div>
  </div></section>`;
  document.querySelectorAll('[data-skill]').forEach(b => b.onclick = () => { const x = skill[+b.dataset.skill]; startSession({ mode: 'mixed', n: Math.min(20, x.ids.length), only: new Set(x.ids), label: x.name }); });
  $('#official')?.addEventListener('change', e => { S.meta.settings.official = e.target.checked; saveMeta(S.meta.settings); const y = scrollY; viewProgress(); scrollTo(0, y); $('#official')?.focus({ preventScroll: true }); });
  $('#lvl')?.addEventListener('change', e => { S.meta.settings.level = e.target.value; saveMeta(S.meta.settings); const y = scrollY; viewProgress(); scrollTo(0, y); });
  PLANNER.showCalendar(p); drawGraphs({ tests }); bindStart();
}

// ---------------------------------------------------------------------------
// Data: backup, restore, status
// ---------------------------------------------------------------------------
function viewData() {
  main.innerHTML = `
  <section class="band"><div class="wrap narrow">
    <h1>Your account</h1>
    ${S.me.admin ? '<p><a class="btn" href="#people">See who has signed in</a></p>' : ''}
    <div class="panel">
      <h2>Light or dark</h2>
      <div class="seg">${[['', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button class="btn" data-theme-set="${v}" aria-pressed="${(localStorage.getItem('study-theme') || '') === v}">${l}</button>`).join('')}</div>
    </div>
    <div class="panel">
      <h2 id="hk">Hotkeys</h2>
      <p>Answer questions from the keyboard. Enter always checks your answer as Sure and moves on.</p>
      <div class="seg" role="group" aria-labelledby="hk">${[['', 'Off'], ['1', 'On']].map(([v, l]) => `<button class="btn" data-hotkeys="${v}" aria-pressed="${!!S.meta.settings.hotkeys === !!v}">${l}</button>`).join('')}</div>
      <dl class="hotkeys" ${S.meta.settings.hotkeys ? '' : 'hidden'}><dt>A to D, or 1 to 4</dt><dd>Pick an answer</dd><dt>U or G</dt><dd>Check it as unsure or a guess</dd><dt>S</dt><dd>Skip the question</dd><dt>F</dt><dd>Flag the question</dd></dl>
    </div>
    <div class="panel">
      <h2>Where it's saved</h2>
      <p>Signed in as <b>${esc(S.me.email)}</b>. Your answers, notes and imports are saved to this account and show up on any device you sign in on. Other people on the site can't open them. The site's owner can see your email, when you were last here and how many practice sets you've done, but not your answers.</p>
      <p class="row"><button class="btn" id="signout">Sign out</button></p>
    </div>
    <div class="panel">
      <h2>Use it without internet</h2>
      <p id="offline-state" role="status">Checking this device…</p>
      <p>On a phone, add Glass Bound to your home screen: open it in your browser, tap Share (iPhone) or the menu (Android), then <b>Add to Home Screen</b>. Open it from there once with internet and sign in. After that you can practice and see your progress anywhere.</p>
      <p>Answers you give offline are saved on that device and go to your account the next time you open Glass Bound with internet. Importing PDFs and signing in or out need internet.</p>
    </div>
    <div class="panel">
      <h2>Back up</h2>
      <p>A backup holds your imports, edits, attempts and notes. The built-in questions load automatically when you sign in. Keep it private: it contains your study materials.</p>
      <p class="row"><button class="btn primary" id="export">Download backup</button><button class="btn" id="copy">Copy backup</button></p>
      <textarea id="exp-out" rows="4" hidden readonly aria-label="Backup data"></textarea>
    </div>
    <div class="panel">
      <h2>Restore</h2>
      <p>Restoring adds everything from a backup file and replaces items with the same id. Nothing else is deleted.</p>
      <label class="drop small" for="restore"><input type="file" id="restore"><span>Choose a backup file or drop it here</span></label>
      ${noteHTML()}
    </div>
    ${S.me.admin ? '' : `<div class="panel">
      <h2>Delete your account</h2>
      <p>This removes your email, imports, answers, notes and challenges from the site for good. Download a backup first if you may want them back. Another device you use keeps its copy until you sign out there.</p>
      <p class="row"><button class="btn" id="erase">Delete my account</button></p>
    </div>`}
    <div class="panel"><p class="muted small">A free study site, not made or endorsed by DECA. Anything you import is visible only to you. For practice before competition, not for use during a DECA event.</p></div>
  </div></section>`;
  document.querySelectorAll('[data-theme-set]').forEach(b => b.onclick = () => {
    setTheme(b.dataset.themeSet);
  });
  document.querySelectorAll('[data-hotkeys]').forEach(b => b.onclick = () => {
    const on = !!b.dataset.hotkeys; S.meta.settings.hotkeys = on; saveMeta(S.meta.settings);
    document.querySelectorAll('[data-hotkeys]').forEach(x => x.setAttribute('aria-pressed', !!x.dataset.hotkeys === on));
    $('.hotkeys').hidden = !on;
  });
  $('#signout').onclick = signOut;
  if ($('#erase')) $('#erase').onclick = async e => {
    if (!confirmInline(e.target, 'Click again. This can\'t be undone')) return;
    e.target.disabled = true;
    try { await api('POST', '/me/delete', { email: S.me.email }); } catch (x) { toast('Not deleted: ' + x.message, true); e.target.disabled = false; return; }
    await forgetHere();
  };
  offlineReady().then(ok => { const el = $('#offline-state'); if (el) el.innerHTML = ok ? `<b>Ready.</b> This device can open Glass Bound without internet.` : 'Not ready on this device yet. Stay online for a minute, then come back to this page. Private windows can\'t do this.'; });
  const dump = async () => JSON.stringify({ app: 'deca-rms-prep', version: 1, exportedAt: new Date().toString(), data: { questions: (await S.store.all('questions')).filter(keepQuestion), sessions: sessions(), sources: [...S.sources.values()].filter(x => x.origin !== 'included'), meta: Object.values(S.meta) } });
  $('#export').onclick = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await dump()], { type: 'application/json' })); a.download = `study-backup-${localISO()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  $('#copy').onclick = async () => {
    const data = await dump(); const t = $('#exp-out');
    try { await navigator.clipboard.writeText(data); toast('Backup copied. Paste it into a private note or file.'); }
    catch (e) { t.hidden = false; t.value = data; t.select(); toast('Copy was blocked. Select the text below and copy it.', true); }
  };
  $('#restore').onchange = e => { const l = [...e.target.files]; e.target.value = ''; handleFiles(l); };
}

// A file dropped anywhere is read. Without this the browser would open the file in place of the site.
const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
const dropBox = on => document.querySelectorAll('.drop').forEach(d => d.classList.toggle('over', on));
addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); dropBox(true); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) dropBox(false); });
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); dropBox(false); if (S.loaded) handleFiles([...e.dataTransfer.files]); });

const TESTS = makeTests({
  S, $, main, esc, many, toast, fmtDate, confirmInline, ICON, DIFF, MODES, LEVEL_NAME, NO_AREA, questions, sessions, level, levelsHere,
  editQ, saveSession, saveMeta, startSession, leaveSet, finish, bindNums, crossed, cross, outBtn, numsPanel, countBtn, counts, leftOut, keyNote, shareSet: keepMix, letter, toStem, ratings: () => RATINGS,
  go: hash => { if (location.hash === hash) route(); else location.hash = hash; }, note,
});
const MISTAKES = makeMistakes({ S, $, main, esc, many, questions, scored, sessions, startSession, noArea: NO_AREA });
const CARDS = makeCards({ S, $, main, esc, many, questions, sessions, editMeta });
const CHALLENGE = makeChallenge({ S, $, main, esc, many, toast, letter, editMeta, confirmInline });
const GUESTS = makeGuest({ S, $, main, esc, many, questions, sessions, confirmInline, waitingSets, resumeSet, startSession, trySamples, forgetHere });
const PLANNER = makePlan({ S, $, main, esc, many, toast, confirmInline, sessions, saveMeta, note, start: startToday });
globalThis.appStarted = true; // js/offline.js checks this
// js/offline.js asks before it loads a new version: false while files are waiting to be imported. Otherwise it saves what is
// open, on this device at least, so the page comes back to the same place.
globalThis.readyToReload = async () => {
  if (!S.loaded) return true;
  if (S.pending.length) return false;
  const P = S.practice, s = P?.session; if (s && !s.endedAt) { const q = S.questions.get(s.queue[P.look ?? s.idx]); if (q) await keepNote(q); if (isTest(s)) TESTS.spend(P); saveSession(s); }
  await sessionChain; return true;
};
boot();
