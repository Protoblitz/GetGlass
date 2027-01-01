// The audit fixes in a real browser: letters by place, focus, one title, Smart pick first, blanks and the test clock.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/audit.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, me = `audit${Date.now()}@example.com`, errors = [];
const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: OUT ? 2 : 1 }), p = await c.newPage(); await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } });
p.on('pageerror', e => { errors.push(e.message); console.log('page error', e.stack); }); p.setDefaultTimeout(8000);
const shot = async n => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png` }); };
const docs = () => p.evaluate(async () => (await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json()).docs);
const saved = async () => { await p.waitForTimeout(700); await p.waitForFunction(() => document.querySelector('#store-kind').textContent === 'Saved', null, { timeout: 30000 }); };
const focused = () => p.evaluate(() => document.activeElement.className || document.activeElement.tagName);
const shown = () => p.$$eval('.choice', l => l.map(x => [x.querySelector('.let').textContent, x.dataset.k]));
await p.goto(U);
await p.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const loginResponse = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
  if (loginResponse.ok) {
    const { me, session, remember } = await loginResponse.clone().json();
    (await import('/js/device.js')).startDevice({ ...me, session, remember });
  }
  const T = ['Pricing', 'Promotion', 'Selling'], ago = Date.now() - 4 * 864e5;
  const puts = Array.from({ length: 60 }, (_, i) => ['questions', { id: 'q' + i, fp: 'f' + i, familyId: 'q' + i, stem: `Made-up question number ${i}: which of these choices is the right one?`, choices: ['A', 'B', 'C', 'D'].map(k => ({ key: k, text: `Option ${k.toLowerCase()} of ${i}` })), answer: 'A', answerStatus: 'source', occurrences: [], ia: T[i % 3] }]);
  puts.push(['sessions', { id: 's_old', mode: 'mixed', n: 12, queue: Array.from({ length: 12 }, (_, i) => 'q' + i), idx: 12, startedAt: ago, endedAt: ago + 99, items: Array.from({ length: 12 }, (_, i) => ({ qid: 'q' + i, familyId: 'q' + i, choice: 'B', correct: false, confidence: 'unsure', ms: 9, at: ago + i })) }], ['meta', { id: 'settings', keys: { b: 'b', c: 'c' } }]);
  await fetch('/api/docs', { method: 'POST', headers: { 'X-Study-Account': encodeURIComponent(email), 'Content-Type': 'application/json' }, body: JSON.stringify({ puts, dels: [] }) });
  localStorage.setItem('study-set', JSON.stringify({ mode: 'mixed', n: 20 })); localStorage.setItem('study-test', JSON.stringify({ n: 100, minutes: 0 })); // as the old version left them
}, me);
await p.reload(); await p.waitForSelector('body.in');
const titles = []; for (const h of ['today', 'plan', 'practice', 'test', 'bank', 'progress', 'mistakes', 'data']) { await p.goto(U + '#' + h); await p.waitForTimeout(80); titles.push(await p.title()); }
assert.equal(await p.locator('a[href="#import"]').count(), 0);
assert.equal(await p.locator('input[type=file]').count(), 1);
const restore = p.locator('#restore');
await restore.setInputFiles({ name: 'exam.json', mimeType: 'application/json', buffer: Buffer.from('{"questions":[]}') });
await p.waitForFunction(() => /backup/i.test(document.querySelector('[data-file-note]')?.textContent || ''));
const [download] = await Promise.all([p.waitForEvent('download'), p.click('#export')]);
await restore.setInputFiles(await download.path());
await p.waitForFunction(() => /Restored/.test(document.querySelector('[data-file-note]')?.textContent || ''));
assert.deepEqual([...new Set(titles)], ['GetGlass']); console.log('ok  the browser title is GetGlass on every page');

await p.goto(U + '#practice'); await p.waitForSelector('#mixer');
assert.equal(await p.getAttribute('.chip[data-v=adaptive]', 'aria-pressed'), 'true'); assert.match(await p.innerText('.chip[data-v=adaptive]'), /12 due/); await shot('setup');
await p.click('#go'); await p.waitForSelector('.stem');
const orders = new Set(); let reviews = 0;
for (let i = 0; i < 12; i++) {
  const now = await shown(); assert.deepEqual(now.map(x => x[0]), ['A', 'B', 'C', 'D']); orders.add(now.map(x => x[1]).join(''));
  if (+(await p.innerText('.stem')).match(/number (\d+)/)[1] < 12) reviews++;
  await p.keyboard.press('c'); assert.equal(await p.getAttribute('.choice.picked', 'data-k'), now[2][1]); // the third one on the screen, whatever its key
  if (!i) await shot('picked');
  await p.click('[data-sure=unsure]'); await p.waitForSelector('#next'); assert.deepEqual(await shown(), now);
  assert.equal(!!(await p.locator('.choice.wrong').count()), now[2][1] !== 'A'); if (!i) await shot('answered');
  await p.click('#next'); assert.equal(await focused(), 'stem');
}
assert.ok(orders.size > 5); assert.ok(reviews >= 5); console.log(`ok  ${orders.size} orders in 12 questions, ${reviews} reviews, letters and hotkeys match, focus on each new question`);
const here = await shown(); await saved(); await p.reload(); await p.waitForSelector('.stem'); assert.deepEqual(await shown(), here); console.log('ok  same order after a reload');
await p.click('#skip'); assert.equal(await focused(), 'stem'); await p.click('#quit'); await p.waitForSelector('#go');

await p.goto(U + '#test'); await p.waitForSelector('#maker');
const mins = () => p.inputValue('[data-num=minutes]'), press = (f, v) => p.click(`.chip[data-f=${f}][data-v="${v}"]`);
assert.equal(await mins(), '60'); await shot('maker'); await press('n', 50); assert.equal(await mins(), '30'); await press('minutes', 'each'); assert.equal(await mins(), '50');
await p.fill('[data-num=n]', '12'); assert.equal(await mins(), '12'); await press('minutes', '0'); await press('n', 25); assert.equal(await mins(), '0'); await press('minutes', 'pace'); assert.equal(await mins(), '15');
await p.click('[data-way=practice]'); await p.waitForSelector('#mixer'); assert.equal(await p.getAttribute('.chip[data-v=adaptive]', 'aria-pressed'), 'true');
await p.click('[data-way=mock-tests]'); await p.waitForSelector('#maker'); assert.equal(await p.getAttribute('.chip[data-f=mix][data-v=Association]', 'aria-pressed'), 'true'); console.log('ok  time limit follows the number of questions, and the modes hand over without changing the exam mix');
await press('mix', 'any'); await press('n', 25); await p.click('#tstart'); await p.waitForSelector('.clock'); assert.match(await p.innerText('.clock'), /^1[45]:/);
await p.waitForTimeout(300); const t1 = await shown(); await p.keyboard.press('b'); assert.equal(await p.getAttribute('.choice.picked', 'data-k'), t1[1][1]); await shot('test');
await p.click('#next'); assert.equal(await focused(), 'stem');
await p.click('#quit'); await p.waitForSelector('#maker'); await p.waitForTimeout(7000); await p.click('[data-resume]'); await p.waitForSelector('.choice'); assert.equal(await p.title(), 'GetGlass');
await p.click('#done'); assert.equal(await focused(), 'check'); await p.click('#hand'); await p.waitForSelector('#same');
const text = await p.innerText('main'); assert.match(text, /24 left blank/); assert.match(text, /clock was stopped for [6-9] seconds/); assert.equal((text.match(/Left blank/g) || []).length, 24); assert.ok(!/undefined/.test(text)); assert.equal(await p.title(), 'GetGlass'); await shot('results');
await saved(); const t = (await docs()).find(d => d[0] === 'sessions' && d[2].marks)[2]; assert.equal(t.items.length, 1); assert.ok(t.blanks); console.log('ok  blanks are worked out, not saved as answers, and the result shows the time away');
await p.goto(U + '#mistakes'); await p.waitForSelector('.slip'); assert.match(await p.innerText('main'), /You left it blank on a test/); await shot('mistakes');
await p.goto(U + '#progress'); await p.waitForSelector('.sess'); assert.match(await p.innerText('.sess'), /of 25/);
await p.goto(U + '#bank'); await p.click('.qsum'); await shot('bank');
await p.reload(); await p.waitForSelector('body.in');
for (const [w, h, n] of [[320, 568, 'small'], [390, 844, 'phone'], [820, 1180, 'ipad']]) { await p.setViewportSize({ width: w, height: h }); await p.goto(U + '#practice'); await p.waitForSelector('#mixer, .stem'); await shot('setup-' + n); if (await p.locator('#go').count()) await p.click('#go'); await p.waitForSelector('.choice'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n); await p.click('.choice >> nth=1'); await p.click('[data-sure=guess]'); await p.waitForSelector('#next'); await p.evaluate(() => scrollTo(0, 0)); await shot('answered-' + n); await p.click('#next'); await p.click('#quit'); }
assert.deepEqual(errors, []); console.log('All good'); await b.close();
