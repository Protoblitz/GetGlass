// Opens the site in a real browser and turns the server off, swaps in new versions and goes back to old ones.
// Needs Playwright: sh scripts/testdb.sh node tests/offline.browser.js [folder of a version without sw.js]
import { configureTestDatabase } from '../scripts/test-db.js';
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { cpSync, mkdtempSync, symlinkSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
if (!configureTestDatabase()) throw new Error('Run with sh scripts/testdb.sh node tests/offline.browser.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const parts = ['use', 'deploys', 'back', 'off'], part = process.env.PART;
if (!part) { // each part has its own server, person and browser, so they run side by side
  const codes = await Promise.all(parts.map((PART, i) => new Promise(r => spawn(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, PART, PORT: 3456 + i } }).on('exit', r))));
  console.log(codes.every(c => c === 0) ? 'All good' : 'FAILED'); process.exit(codes.every(c => c === 0) ? 0 : 1);
}
const PORT = process.env.PORT, URL_ = `http://localhost:${PORT}/`, here = resolve(import.meta.dirname, '..');
const me = `off${part}${Date.now()}@example.com`;
function version(change, env = {}, from = here) {
  const d = mkdtempSync(join(tmpdir(), 'gb-'));
  cpSync(from, d, { recursive: true, filter: s => !/node_modules|\.git$|public\/sw\.js|public\/vendor/.test(s) });
  symlinkSync(join(here, 'node_modules'), join(d, 'node_modules'));
  change && change(d);
  execSync('node scripts/build.js', { cwd: d, env: { ...process.env, ...env } });
  return d;
}
let srv;
async function serve(dir) {
  srv = spawn('node', ['scripts/dev-google.js'], { cwd: dir, env: { ...process.env, PORT, ADMIN_EMAIL: 'owner@example.com', JOIN_PER_DAY: '9999' }, stdio: 'inherit' });
  for (let i = 0; i < 100; i++) { try { await fetch(URL_); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error('server did not start');
}
const stop = () => new Promise(r => { srv.on('exit', r); srv.kill(); });
const edit = (d, f, a, b) => { const p = join(d, 'public', f), s = readFileSync(p, 'utf8'); assert.ok(s.includes(a)); writeFileSync(p, s.replace(a, b)); };
const signIn = page => page.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json();
  const credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const loginResponse = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
  if (loginResponse.ok) {
    const { me, session, remember } = await loginResponse.clone().json();
    (await import('/js/device.js')).startDevice({ ...me, session, remember });
  }
  const r = loginResponse;
  if (!r.ok) throw new Error(await r.text());
}, me);
const server = page => page.evaluate(async () => { const r = await (await fetch('/api/docs?since=0', { headers: { 'X-Study-Account': encodeURIComponent(JSON.parse(localStorage.getItem('study-me')).email) } })).json(); return r.docs; });
const answers = docs => docs.filter(d => d[0] === 'sessions' && d[2]).flatMap(d => d[2].items.map(i => i.at));
const ready = page => page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
const home = page => page.waitForSelector('body.in');
const pill = (page, t) => page.waitForFunction(x => document.querySelector('#store-kind').textContent === x, t, { timeout: 60000 });
// Reopening within a few hundredths of a second of closing can catch Chrome halfway through swapping workers; people don't.
const leave = async page => { await page.goto('about:blank'); await page.waitForTimeout(700); };
const ver = page => page.evaluate(() => document.documentElement.dataset.v || '1');
const ok = m => console.log(`ok  [${part}] ` + m);

const v1 = version(), v2 = version(d => { edit(d, 'index.html', '<html ', '<html data-v="2" '); edit(d, 'js/app.js', 'boot();\n', 'globalThis.V = 2; boot();\n'); });
const off = part === 'off' && version(null, { OFFLINE: 'off' }), old = part === 'back' && process.argv[2] && version(null, {}, resolve(process.argv[2]));
const browser = await chromium.launch(); const errors = [];
const device = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } }); p.on('pageerror', e => errors.push(e.message)); if (process.env.TRACE) { const t0 = Date.now(); p.on('framenavigated', f => console.log(part, Date.now() - t0, 'nav', f.url())); p.on('load', () => console.log(part, Date.now() - t0, 'load')); } await p.goto(URL_); await signIn(p); return [c, p]; };
const answer = async (page, n) => { for (let i = 0; i < n; i++) { await page.locator('.choice, [data-choice], .opt').first().click(); await page.keyboard.press('Enter'); await page.waitForTimeout(150); await page.keyboard.press('Enter'); await page.waitForTimeout(150); } };
try {
  await serve(v1);
  let [c, p] = await device();
  await p.evaluate(async email => { // 30 made-up questions
    const puts = Array.from({ length: 30 }, (_, i) => ['questions', { id: 'q' + i, fp: 'f' + i, familyId: 'f' + i, stem: `Made-up question number ${i}?`, choices: ['A', 'B', 'C', 'D'].map(k => ({ key: k, text: `Option ${k} of ${i}` })), answer: 'A', answerStatus: 'source', occurrences: [], ia: 'Pricing' }]);
    const r = await fetch('/api/docs', { method: 'POST', headers: { 'X-Study-Account': encodeURIComponent(email), 'Content-Type': 'application/json' }, body: JSON.stringify({ puts, dels: [] }) }); if (!r.ok) throw new Error(await r.text());
  }, me);
  await p.reload(); await home(p); await ready(p); await pill(p, 'Saved');
  const urls = await p.evaluate(async () => { const o = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) o.push(new URL(r.url).pathname); return o; });
  assert.ok(urls.length > 10 && !urls.some(u => u.startsWith('/api'))); ok(`copy saved, ${urls.length} files, nothing from /api`);
  if (part === 'use') {
  if (process.env.LOOK) { await p.goto(URL_ + '#practice'); await p.waitForTimeout(500); console.log((await p.innerHTML('#main')).slice(0, 5000)); }

  await stop(); await p.close(); p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(URL_); await home(p); await pill(p, 'Offline: will sync'); ok('opens from closed with the server off');
  await p.evaluate(() => { location.hash = '#practice'; }); await p.waitForTimeout(300);
  await p.locator('#start, button.primary').last().click(); await p.waitForTimeout(300);
  await answer(p, 3);
  const mine = () => p.evaluate(async email => { const db = await new Promise(r => { const q = indexedDB.open('study:' + email); q.onsuccess = () => r(q.result); }); const all = await new Promise(r => { const q = db.transaction('docs').objectStore('docs').getAll(); q.onsuccess = () => r(q.result); }); db.close(); return all.filter(d => d.items).flatMap(d => d.items.map(i => i.at)); }, me);
  const local = await mine(); assert.equal(local.length, 3);
  await p.reload(); await home(p); assert.equal((await mine()).length, 3);
  await p.evaluate(() => { location.hash = '#progress'; }); await p.waitForTimeout(300);
  if (process.env.SHOT) { await p.screenshot({ path: process.env.SHOT + '/progress.png' }); await p.evaluate(() => { location.hash = '#data'; }); await p.waitForTimeout(500); await p.locator('#offline-state').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT + '/account.png' }); }
  ok('3 answers offline survive a reload');

  await serve(v1); await pill(p, 'Saved');
  assert.deepEqual(answers(await server(p)).sort(), local.sort()); ok('synced once online again, nothing lost or doubled');

  // Two devices carry on the same set while one is offline.
  const [c2, p2] = await device(); await p2.reload(); await home(p2); await ready(p2); await pill(p2, 'Saved');
  const add = (page, n) => page.evaluate(async ([n, email]) => { // answers n more in the open set, through the app's own storage
    const { openStore } = await import('/js/store.js'); const st = await openStore(email); const s = (await st.all('sessions')).find(x => !x.id.includes('~'));
    const left = s.queue.filter(q => !s.items.some(i => i.qid === q)); for (let i = 0; i < n; i++) s.items.push({ qid: left[i], familyId: left[i], choice: 'A', correct: true, at: Date.now() + i });
    await st.put('sessions', s); await st.settle(); st.close(); return s.items.map(i => i.at);
  }, [n, me]);
  await c2.setOffline(true); const b = await add(p2, 2); const a = await add(p, 4); await c2.setOffline(false);
  await p2.reload(); await home(p2); await pill(p2, 'Saved'); await p2.waitForTimeout(1500); await p.reload(); await home(p); await p.waitForTimeout(1500);
  const all = answers(await server(p)), want = new Set([...a, ...b]);
  assert.equal(all.length, want.size); assert.deepEqual(new Set(all), want); ok(`two devices in one set: all ${want.size} different answers kept once`);
  await c2.close();

  }
  if (part === 'deploys') {
  // A deploy, seen while the page is open and untouched, then one while someone is using it.
  await stop(); await serve(v2);
  await p.reload(); await p.waitForFunction(() => globalThis.V === 2 && document.documentElement.dataset.v === '2', null, { timeout: 15000 }); await home(p); ok('one ordinary visit after a deploy ends on the new version');
  await stop(); await serve(v1);
  await p.route('**/api/me', async r => { await p.mouse.click(5, 400).catch(() => {}); r.continue(); });
  await p.reload(); await home(p); await p.mouse.click(5, 400); await p.waitForTimeout(4000);
  const during = await ver(p); await p.unrouteAll(); await leave(p); await p.goto(URL_); await p.waitForFunction(() => document.documentElement.dataset.v !== '2' && !globalThis.V, null, { timeout: 15000 });
  assert.ok(during === '2', 'page in use was not reloaded'); ok('a page in use is left alone, and the next visit is new');

  // A weak signal: the server accepts but never answers.
  await home(p); await p.route('**/api/**', () => {}); const t = Date.now(); await p.reload(); await home(p); assert.ok(Date.now() - t < 12000); ok(`opens on a hanging connection in ${Math.round((Date.now() - t) / 1000)} s`); await p.unrouteAll();

  }
  if (part === 'back' && !old) console.log('--  [back] skipped: no older version given');
  else if (part === 'back' || part === 'off') {
    const [name, dir] = part === 'off' ? ['off switch', off] : ['older version with no sw.js', old];
    await stop(); await serve(v2); await leave(p); await p.goto(URL_); await p.waitForFunction(() => globalThis.V === 2, null, { timeout: 15000 }); await ready(p); await home(p);
    await stop(); await serve(dir); await p.reload(); await p.waitForTimeout(2500); await leave(p); await p.goto(URL_); await home(p); // reloading in place can hang while the worker goes
    assert.ok((await ver(p)) !== '2');
    assert.equal(await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), false);
    assert.equal((await server(p)).filter(d => d[0] === 'questions').length, 30); ok(name + ': back to normal on the second visit, study data intact');
  }
  if (part === 'deploys') {
  await leave(p); await p.goto(URL_ + '#data'); await p.locator('#signout').click(); await p.waitForSelector('.hero');
  assert.ok(!(await p.evaluate(async () => (await indexedDB.databases()).map(d => d.name))).some(n => n.startsWith('study:'))); await ready(p);
  await stop(); await p.reload(); await p.waitForTimeout(500); assert.ok(!(await p.locator('body.in').count())); ok('after signing out, nothing of theirs is left, online or offline');
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); srv?.kill(); for (const d of [v1, v2, off, old]) d && rmSync(d, { recursive: true, force: true }); }
