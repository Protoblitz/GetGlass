// The side bar, the phone's drawer of sections and the breadcrumbs.
// Needs the dev-google server: BASE=http://localhost:3457/ node tests/shell.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), errors = [], b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 375, height: 700 } })).newPage();
p.on('pageerror', e => { if (!/gis is not defined/.test(e.message)) errors.push(e.message); }); p.setDefaultTimeout(8000);
await p.goto(U);
await p.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const { me, session, remember } = await (await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) })).json();
  (await import('/js/device.js')).startDevice({ ...me, session, remember });
}, `shell${Date.now()}@example.com`);
await p.reload(); await p.waitForSelector('body.in');
const open = () => p.evaluate(() => document.body.classList.contains('nav-open')), focused = () => p.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim());
assert.equal(await p.isVisible('#sections'), false); assert.equal(await p.innerText('#where'), 'Home');
await p.click('#menu'); assert.equal(await p.getAttribute('#menu', 'aria-expanded'), 'true'); assert.equal(await focused(), 'Home');
assert.ok(await p.evaluate(() => document.querySelector('.col').inert));
await p.keyboard.press('Shift+Tab'); assert.equal(await focused(), 'menu'); await p.keyboard.press('Shift+Tab'); assert.equal(await focused(), 'Chapter');
await p.keyboard.press('Escape'); assert.equal(await open(), false); assert.equal(await focused(), 'menu'); console.log('ok  the drawer traps focus, closes on Escape and gives focus back');
await p.click('#menu'); await p.mouse.click(360, 400); assert.equal(await open(), false); console.log('ok  a tap outside closes it');
await p.click('#menu'); await p.click('#sections a[href="#bank"]'); await p.waitForSelector('#bq'); assert.equal(await open(), false); assert.equal(await p.innerText('#where'), 'Questions'); console.log('ok  choosing a section goes there and closes it');
await p.click('a[href="#topics"]'); await p.waitForSelector('#crumbs:not([hidden])'); assert.match(await p.innerText('#crumbs'), /Questions\s*\/\s*Topic map/);
await p.click('#crumbs a'); await p.waitForSelector('#bq'); assert.equal(await p.isVisible('#crumbs'), false); console.log('ok  breadcrumbs lead back');
await p.click('#menu'); await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(200); assert.equal(await open(), false); assert.equal(await p.isVisible('#menu'), false);
for (const h of ['today', 'plan', 'practice', 'test', 'skills', 'roleplay', 'bank', 'progress', 'mistakes', 'chapter']) { await p.click(`#sections a[href="#${h}"]`); await p.waitForSelector(`#sections a[href="#${h}"][aria-current=page]`, { state: 'attached' }); }
console.log('ok  every side bar entry opens and is marked as current');
assert.deepEqual(errors, []); await b.close();
