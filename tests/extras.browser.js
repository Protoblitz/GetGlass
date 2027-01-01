// Mock exam, pacing, changed answers, weak skills and key terms in a real browser.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/extras.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { IAS } from '../public/js/model.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, me = `extras${Date.now()}@example.com`, errors = [];
const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: OUT ? 2 : 1, serviceWorkers: 'block' }), p = await c.newPage(); await c.route('**/api/bank', r => r.fulfill({ json: { questions: [{ id: 'none', fp: 'none', familyId: 'none', stem: 'Not for practice', choices: [], answerStatus: 'missing', occurrences: [] }], sources: [{ id: 'none', name: 'None', level: 'State' }] } })); await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } });
p.on('pageerror', e => errors.push(e.stack)); p.setDefaultTimeout(8000);
p.on('console', m => m.type() === 'error' && console.log(m.text()));
const shot = async (n, full = true) => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }); };
const docs = () => p.evaluate(async () => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs);
const saved = async () => { await p.waitForTimeout(600); await p.waitForFunction(() => document.querySelector('#store-kind').textContent === 'Saved', null, { timeout: 20000 }); };
await p.goto(U);
await p.evaluate(async ([email, areas]) => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const loginResponse = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
  if (loginResponse.ok) {
    const { me, session, remember } = await loginResponse.clone().json();
    (await import('/js/device.js')).startDevice({ ...me, session, remember });
  }
  const T = areas, words = ['price skimming', 'press releases', 'suggestion selling', 'a target market'];
  const puts = Array.from({ length: 340 }, (_, i) => ['questions', { id: 'q' + i, fp: 'f' + i, familyId: 'q' + i, stem: `Made-up question number ${i} about ${words[i % 4]}: which one is right?`, choices: ['A', 'B', 'C', 'D'].map(k => ({ key: k, text: `Option ${k.toLowerCase()} of ${i}` })), answer: 'A', answerStatus: 'source', occurrences: [{ sourceId: 'none', number: i + 1, level: 'State' }], ia: T[i % T.length], pi: ['PR:001', 'PR:002', 'SE:003', 'MP:004'][i % 4], piText: ['Explain the nature of pricing', 'Write a press release', 'Suggest more items', 'Pick a target market'][i % 4] }]);
  const at = Date.now() - 4 * 864e5; puts.push(['sessions', { id: 's_old', mode: 'mixed', n: 12, queue: Array.from({ length: 12 }, (_, i) => 'q' + i), idx: 12, startedAt: at, endedAt: at + 99, items: Array.from({ length: 12 }, (_, i) => ({ qid: 'q' + i, familyId: 'q' + i, choice: i % 4 < 2 ? 'B' : 'A', correct: i % 4 >= 2, confidence: 'sure', ms: 9, at: at + i })) }]);
  await fetch('/api/docs', { method: 'POST', headers: { 'X-Study-Account': encodeURIComponent(email), 'Content-Type': 'application/json' }, body: JSON.stringify({ puts, dels: [] }) });
}, [me, IAS.map(x => x.name || x[0])]);
await p.goto(U + '#progress'); await p.reload(); await p.waitForSelector('[data-skill]');
assert.deepEqual((await p.$$eval('[data-skill] b', l => l.map(x => x.textContent))).sort(), ['Explain the nature of pricing', 'Write a press release']);
assert.match(await p.innerText('.go1'), /Key Terms\s+2 to go over/); await shot('x-progress');
await p.click('[data-skill="0"]'); await p.waitForSelector('.stem'); assert.match(await p.innerText('.qhead'), /of 20/); await p.click('#quit'); console.log('ok  weak skills, and practicing one');

await p.goto(U + '#cards'); await p.waitForSelector('#deal'); await p.click('#deal'); const t1 = await p.innerText('.card .stem'); await shot('x-card1', false);
await p.keyboard.press('Tab').catch(() => {}); await p.click('#turn'); assert.match(await p.innerText('.card'), /From a question you missed/); await shot('x-card2', false); await p.click('#yes');
assert.notEqual(await p.innerText('.card .stem'), t1); await p.click('#turn'); await p.click('#no'); assert.match(await p.innerText('main'), /1 of 2 known/); await shot('x-cards');
await saved(); const cards = (await docs()).find(d => d[1] === 'cards')[2]; assert.deepEqual(Object.entries(cards).filter(([k]) => k !== 'id').map(([, v]) => v.b).sort(), [0, 1]);
await p.goto(U + '#progress'); await p.reload(); await p.waitForSelector('.go1'); assert.match(await p.innerText('.go1'), /Key Terms\s+1 to go over/); console.log('ok  key terms, saved and back when due');

await p.goto(U + '#test'); await p.waitForSelector('#mock'); assert.match(await p.innerText('.mock'), /Mock exam/); await shot('x-mock', false); await p.click('#mock'); await p.waitForSelector('.choice');
const n = +(await p.innerText('.qhead')).match(/of (\d+)/)[1]; assert.ok(n >= 50 && n <= 100, String(n)); assert.ok(await p.$('#clock'));
for (let i = 0; i < 12; i++) { await p.click(`.choice[data-k=${i < 3 ? 'B' : 'A'}]`); if (i === 0 || i === 5) { await p.waitForTimeout(2100); await p.click(`.choice[data-k=${i ? 'B' : 'A'}]`); } await p.click('#next'); }
await p.click('#done'); await p.click('#hand'); await p.waitForSelector('#same'); const text = await p.innerText('main');
assert.match(text, /You usually took/); assert.match(text, /You changed 2 answers: 1 became right, 1 had been right\./); assert.match(text, new RegExp(`9 of ${n} Right`)); await shot('x-results'); console.log(`ok  mock exam of ${n}, pacing and changed answers`);
await b.close(); assert.deepEqual(errors, []); console.log('All good');
