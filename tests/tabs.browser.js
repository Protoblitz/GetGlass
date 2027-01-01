// Two tabs of one browser, and two devices, change the same question: nothing either one saved is lost (audit G-02). Also the
// notice on answers that aren't official, and the choice on Progress (G-05).
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/tabs.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, me = `tabs${Date.now()}@example.com`, errors = [];
const b = await chromium.launch();
const signIn = p => p.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const loginResponse = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
  if (loginResponse.ok) {
    const { me, session, remember } = await loginResponse.clone().json();
    (await import('/js/device.js')).startDevice({ ...me, session, remember });
  }
}, me);
const watch = p => { p.setDefaultTimeout(8000); p.posts = 0; p.on('pageerror', e => errors.push(e.stack)); p.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/docs')) p.posts++; }); return p; };
const device = async () => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: OUT ? 2 : 1, serviceWorkers: 'block' }), p = watch(await c.newPage()); await c.route('**/api/bank', r => r.fulfill({ json: { questions: [{ id: 'none', fp: 'none', familyId: 'none', stem: 'Not for practice', choices: [], answerStatus: 'missing', occurrences: [] }], sources: [{ id: 'none', name: 'None' }] } })); await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } }); await p.goto(U); await signIn(p); return [c, p]; };
const saved = async p => { await p.waitForTimeout(600); await p.waitForFunction(() => document.querySelector('#store-kind').textContent === 'Saved', null, { timeout: 20000 }); };
const server = async (p, id, coll = 'questions') => p.evaluate(async ([coll, id]) => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs.find(d => d[0] === coll && d[1] === id)?.[2], [coll, id]);
const open = async (p, hash) => { await p.goto(U + '#' + hash); await p.reload(); await p.waitForSelector('body.in'); };
const edit = async (p, id) => { await p.fill('#bq', 'number ' + id.slice(1) + ':'); await p.waitForTimeout(400); await p.click(`.qsum[data-id="${id}"]`); await p.waitForSelector('.qedit'); };

const [ca, a] = await device();
await a.evaluate(async email => {
  const more = i => i < 20 ? {} : i < 23 ? { answerStatus: 'claude' } : i < 26 ? { answerStatus: 'claude', answerUnsure: true } : {};
  const puts = Array.from({ length: 40 }, (_, i) => ['questions', { id: 'q' + i, fp: 'f' + i, familyId: 'q' + i, stem: `Made-up question number ${i}: which one is right?`, choices: ['A', 'B', 'C', 'D'].map(k => ({ key: k, text: `Option ${k.toLowerCase()} of ${i}` })), answer: 'A', answerStatus: 'source', occurrences: [], ia: ['Pricing', 'Promotion', 'Selling'][i % 3], ...more(i) }]);
  const at = Date.now() - 4 * 864e5; puts.push(['sessions', { id: 's_old', mode: 'mixed', n: 30, queue: Array.from({ length: 30 }, (_, i) => 'q' + i), idx: 30, startedAt: at, endedAt: at + 99, items: Array.from({ length: 30 }, (_, i) => ({ qid: 'q' + i, familyId: 'q' + i, choice: 'A', correct: true, confidence: 'sure', ms: 9, at: at + i })) }]);
  await fetch('/api/docs', { method: 'POST', headers: { 'X-Study-Account': encodeURIComponent(email), 'Content-Type': 'application/json' }, body: JSON.stringify({ puts, dels: [] }) });
}, me);
await open(a, 'bank'); await saved(a);
const a2 = watch(await ca.newPage()); await open(a2, 'bank');

// The audit's own case: tab 2 has the question open from before, tab 1 saves a note, tab 2 changes only the difficulty.
await edit(a2, 'q1'); await edit(a, 'q1');
await a.fill('.e-note', 'Note from tab 1'); await a.click('.e-save'); await saved(a);
await a2.selectOption('.e-dif', 'hard'); await a2.click('.e-save'); await saved(a2);
let q = await server(a, 'q1'); assert.equal(q.notes, 'Note from tab 1'); assert.equal(q.difficulty, 'hard');
await a.waitForTimeout(300); assert.equal(await a.inputValue('.e-dif'), 'hard'); assert.equal(await a2.inputValue('.e-note'), 'Note from tab 1');
console.log('ok  a note in one tab and a difficulty in the other both stay, and both tabs show both');

// Typing in one tab isn't disturbed by the other.
await a2.fill('.e-note', 'Half typed'); await a.fill('.e-pi', 'PR:001'); await a.click('.e-save'); await saved(a); await a2.waitForTimeout(300);
assert.equal(await a2.inputValue('.e-note'), 'Half typed'); await a2.click('.e-save'); await saved(a2);
q = await server(a, 'q1'); assert.equal(q.notes, 'Half typed'); assert.equal(q.pi, 'PR:001'); assert.equal(q.difficulty, 'hard'); console.log('ok  typing in one tab survives a save in the other');

// Two devices, one with no signal.
const [cc, c] = await device(); await open(c, 'bank'); await saved(c); await edit(c, 'q2'); await cc.setOffline(true);
await c.selectOption('.e-dif', 'easy'); await c.click('.e-save');
await edit(a, 'q2'); await a.fill('.e-note', 'Written elsewhere'); await a.click('.e-save'); await saved(a);
await cc.setOffline(false); await c.evaluate(() => dispatchEvent(new Event('online'))); await saved(c); await c.waitForTimeout(500);
q = await server(a, 'q2'); assert.equal(q.notes, 'Written elsewhere'); assert.equal(q.difficulty, 'easy');
await a.evaluate(() => dispatchEvent(new Event('online'))); await a.waitForTimeout(1200); assert.equal(await a.inputValue('.e-dif'), 'easy');
console.log('ok  the same on two devices, one of them offline');

// One set open in two tabs, offline: every answer is kept, and the other tab moves along.
await a.bringToFront(); await open(a, 'practice'); await a.click('#go'); await a.waitForSelector('.stem'); await saved(a);
await a2.bringToFront(); await open(a2, 'practice'); await a2.waitForSelector('.stem'); await ca.setOffline(true);
for (const p of [a, a, a2, a]) { await p.bringToFront(); await p.click('.choice[data-k=A]'); await p.click('[data-sure=sure]'); await p.click('#next'); await p.waitForTimeout(250); }
assert.match(await a2.innerText('.qhead'), /Question 5/); assert.match(await a.innerText('.qhead'), /Question 5/);
await ca.setOffline(false); await a.evaluate(() => dispatchEvent(new Event('online'))); await saved(a);
const sets = await a.evaluate(async () => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs.filter(d => d[0] === 'sessions' && d[2] && d[1] !== 's_old').map(d => d[2].items.length));
assert.deepEqual(sets, [4]); console.log('ok  one set in two tabs: 4 answers, one set, both tabs at question 5');
a.posts = a2.posts = 0; await a.waitForTimeout(3000); assert.equal(a.posts + a2.posts, 0); console.log('ok  the tabs go quiet afterwards');

// Answers that aren't official.
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png` }); };
await a.click('#quit'); await a.waitForSelector('.fill'); assert.match(await a.innerText('.fill'), /of 37 learned/);
await a.evaluate(() => { location.hash = '#progress'; }); await a.waitForSelector('#official'); assert.match(await a.innerText('.figs'), /100%/); await shot(a, 'progress');
await a.check('#official'); await saved(a); assert.equal((await server(a, 'settings', 'meta')).official, true);
await a.goto(U + '#today'); await a.waitForSelector('.fill'); assert.match(await a.innerText('.fill'), /of 34 learned/);
console.log('ok  unsure answers are left out, and the choice on Progress leaves official keys only');
await cc.close(); const [, d] = await device();
await d.evaluate(async () => { const at = Date.now(); await fetch('/api/docs', { method: 'POST', headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email), 'Content-Type': 'application/json' }, body: JSON.stringify({ puts: [['meta', { id: 'settings', official: false }], ['sessions', { id: 's_new', mode: 'mixed', n: 3, queue: ['q24', 'q20', 'q30'], idx: 0, startedAt: at, items: [] }], ...['s_x'].map(id => ['sessions', { id, mode: 'mixed', n: 1, queue: ['q30'], idx: 1, startedAt: 1, endedAt: 2, items: [] }])], dels: [] }) }); });
await open(d, 'practice'); await d.waitForSelector('.stem'); assert.match(await d.innerText('.nokey'), /uncertain: doesn't count/); await shot(d, 'unsure');
await d.click('.choice[data-k=B]'); await d.click('[data-sure=sure]'); assert.match(await d.innerText('#why'), /doesn't count in your scores/); await d.click('#next');
assert.match(await d.innerText('.nokey'), /^Unofficial answer$/); await d.click('.choice[data-k=A]'); await d.click('[data-sure=sure]'); await d.click('#next');
assert.equal(await d.$('.nokey'), null); await d.click('.choice[data-k=A]'); await d.click('[data-sure=sure]'); await d.click('#next');
assert.match(await d.innerText('main'), /2 of 2 right/); assert.match(await d.innerText('main'), /1 question isn't counted, because the unofficial answer is uncertain/); await shot(d, 'summary');
console.log('ok  said before answering, and left out of the result');
await b.close(); assert.deepEqual(errors, []); console.log('All good');
