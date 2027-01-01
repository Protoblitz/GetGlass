// Sample questions, friend challenges between two people, topic gaps, the Account page and deleting an account, in a real browser.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/social.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, t = Date.now(), errors = [], b = await chromium.launch();
const person = async () => { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: OUT ? 2 : 1 }), p = await c.newPage(); await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } }); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack)); return p; };
const login = (p, email) => p.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const loginResponse = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
  if (loginResponse.ok) {
    const { me, session, remember } = await loginResponse.clone().json();
    (await import('/js/device.js')).startDevice({ ...me, session, remember });
  }
  return loginResponse.status;
}, email);
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/y-${n}.png`, fullPage: true }); };
const play = async (p, key) => { for (let i = 0; i < 10; i++) { await p.click(`.choice[data-k=${key}]`); if (i === 4) { await p.reload(); await p.waitForSelector('.choice.picked'); assert.match(await p.innerText('.qhead'), /5 of 10/); } await p.click('#next'); } await p.waitForSelector('.scores'); };

const a = await person(); await a.goto(U);
assert.equal(await a.evaluate(async () => (await fetch('/api/bank')).status), 200); // guests study the bank too
await login(a, 'sam'+t+'@example.com');
await a.goto(U + '#bank'); await a.reload();
const count = async page => {
  await page.waitForSelector('.qsum');
  const bank = await page.evaluate(async () => (await (await fetch('/api/bank')).json()).questions.length);
  assert.match((await page.innerText('#blist > p:first-child')).replaceAll(',', ''), new RegExp(`${bank} questions`));
};
await count(a);
await a.click('.qsum');
assert.equal(await a.locator('.e-del').count(), 0);
await a.fill('.e-note', 'my own note'); await a.click('.e-save');
await a.reload(); await count(a); await a.click('.qsum');
assert.equal(await a.inputValue('.e-note'), 'my own note');
await a.goto(U + '#practice'); await a.click('#go'); await a.waitForSelector('.choice');
await a.click('.choice'); await a.click('[data-sure=sure]'); await a.waitForSelector('#why');
console.log('ok  built-in questions, note saved and practice works');
await a.goto(U + '#challenge'); await a.fill('#nick', 'Sam'); await a.click('#make'); await a.waitForSelector('#play'); await shot(a, 'challenge'); await a.click('#play'); await shot(a, 'play'); await play(a, 'A');
const code = await a.evaluate(async () => (await (await fetch('/api/challenges')).json()).list[0].code);
const z = await person(); await z.goto(`${U}?c=${code}`); await z.waitForSelector('.signin'); assert.match(await z.innerText('.signin'), /friend sent you a challenge/); await shot(z, 'invited');
await login(z, `zoe${t}@example.com`); await z.reload(); await z.waitForSelector('#play'); assert.match(await z.innerText('main'), /Challenge from Sam/); assert.equal(await z.evaluate(() => location.search), ''); assert.doesNotMatch(await z.innerText('main'), /You got/);
await z.fill('#nick', '<b>Zoe'); await z.click('#play'); await play(z, 'B'); assert.equal(await z.$$eval('.scores li', l => l.length), 2); assert.match(await z.innerText('.scores'), /<b>Zoe \(you\)/); await shot(z, 'board'); console.log('ok  a friend opens the link, signs in, plays the same ten and sees both scores');

await z.goto(U + '#data'); await z.waitForSelector('#erase'); await shot(z, 'account');
assert.match(await z.innerText('main'), /when you were last here and how many practice sets/);
assert.equal(await z.locator('#reminder').count(), 0);
await z.click('#erase'); await z.click('#erase'); await z.waitForSelector('.hero'); assert.equal((await z.evaluate(async () => (await fetch('/api/me')).json())).me, null); console.log('ok  account deleted, and signed out');
await b.close(); assert.deepEqual(errors, []); console.log('All good');
