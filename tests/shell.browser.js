// The side bar, the phone's drawer of sections and the breadcrumbs.
// Needs the dev-google server: BASE=http://localhost:3457/ node tests/shell.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), errors = [], b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 375, height: 700 } })).newPage();
p.on('pageerror', e => { if (!/gis is not defined/.test(e.message)) errors.push(e.message); }); await p.context().addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } }); p.setDefaultTimeout(8000);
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
await p.click('#menu'); await p.click('#sections a[href="#questions"]'); await p.waitForSelector('#bq'); assert.equal(await open(), false); assert.equal(await p.innerText('#where'), 'Questions'); console.log('ok  choosing a section goes there and closes it');
await p.click('a[href="#topics"]'); await p.waitForSelector('#crumbs:not([hidden])'); assert.match(await p.innerText('#crumbs'), /Questions\s*\/\s*Topic map/i);
await p.click('#crumbs a'); await p.waitForSelector('#bq'); assert.equal(await p.isVisible('#crumbs'), false); console.log('ok  breadcrumbs lead back');
await p.click('#menu'); await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(200); assert.equal(await open(), false); assert.equal(await p.isVisible('#menu'), false);
for (const h of ['home', 'plan', 'practice', 'mock-tests', 'flashcards', 'roleplay', 'questions', 'progress', 'mistakes', 'chapter']) { await p.click(`#sections a[href="#${h}"]`); await p.waitForSelector(`#sections a[href="#${h}"][aria-current=page]`, { state: 'attached' }); }
console.log('ok  every side bar entry opens and is marked as current');
// Every page's title starts at the same left edge, and the calendar on Progress keeps its seven columns.
for (const width of [375, 1024, 1440]) {
  await p.setViewportSize({ width, height: 800 }); const lefts = new Set();
  for (const h of ['today', 'plan', 'bank', 'mistakes', 'chapter', 'data', 'practice']) { await p.goto(U + '#' + h); await p.waitForSelector('main h1'); lefts.add(await p.evaluate(() => Math.round(document.querySelector('main h1').getBoundingClientRect().left))); }
  assert.equal(lefts.size, 1, `titles at ${width}: ${[...lefts]}`);
}
console.log('ok  titles line up from page to page');
await p.goto(U + '#practice'); await p.click('#go'); await p.click('.choice'); await p.click('[data-sure=sure]'); await p.waitForSelector('#next');
await p.goto(U + '#progress'); await p.waitForSelector('.days li');
for (const width of [375, 768, 1024, 1440]) {
  await p.setViewportSize({ width, height: 800 });
  const days = await p.$$eval('.days li', l => Math.min(...l.map(x => x.getBoundingClientRect().width)));
  assert.ok(days >= 28, `calendar day ${days}px wide at ${width}`);
}
console.log('ok  the study calendar is not squeezed');
assert.deepEqual(errors, []); await b.close();
