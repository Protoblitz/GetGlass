// The profile, the daily goal on Home, and the search box.
// Needs the dev-google server: BASE=http://localhost:3457/ node tests/profile.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), errors = [], b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
p.on('pageerror', e => { if (!/gis is not defined/.test(e.message)) errors.push(e.message); }); p.setDefaultTimeout(8000);
await p.goto(U);
await p.evaluate(async email => {
  const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
  const { me, session, remember } = await (await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) })).json();
  (await import('/js/device.js')).startDevice({ ...me, session, remember });
}, `profile${Date.now()}@example.com`);
await p.reload(); await p.waitForSelector('body.in');
await p.goto(U + '#data'); await p.fill('#pname', '  Sam   Lee '); await p.press('#pname', 'Tab'); await p.fill('#pdaily', '7'); await p.press('#pdaily', 'Tab'); await p.waitForSelector('#toast.show');
await p.waitForTimeout(1500); await p.reload(); await p.waitForSelector('#pname');
assert.equal(await p.inputValue('#pname'), 'Sam Lee'); assert.equal(await p.inputValue('#pdaily'), '7'); assert.equal(await p.innerText('#who-name'), 'Sam Lee'); assert.equal(await p.innerText('#gear .avatar'), 'S'); console.log('ok  the profile is saved');
await p.click('[data-pref=face][data-v="🚀"]'); await p.click('[data-pref=accent][data-v=green]'); await p.click('[data-pref=text][data-v=big]'); await p.click('[data-pref=start][data-v=progress]'); await p.click('[data-switch=graphs]'); await p.waitForTimeout(1500);
await p.goto(U); await p.waitForURL(/#progress/); await p.waitForSelector('body.in');
assert.equal(await p.innerText('#gear .avatar'), '🚀'); assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.accent, document.documentElement.dataset.text]), ['green', 'big']);
await p.goto(U + '#today'); await p.waitForSelector('main h1'); assert.equal(await p.locator('.gfx').count(), 0); console.log('ok  picture, color, text size, start page and Home choices stick');
await p.goto(U + '#today'); await p.waitForSelector('main h1'); assert.match(await p.innerText('main'), /0 of 7 answered/); console.log('ok  Home shows the daily goal');
await p.goto(U + '#chapter'); await p.waitForSelector('#aname'); assert.equal(await p.inputValue('#aname'), 'Sam Lee'); console.log('ok  the name is filled in for a chapter');
const shown = () => p.evaluate(() => document.querySelector('#palette').open);
await p.goto(U + '#today'); await p.keyboard.press('Control+k'); assert.equal(await shown(), true);
await p.keyboard.type('progress'); await p.keyboard.press('Enter'); await p.waitForURL(/#progress/); assert.equal(await shown(), false); console.log('ok  search goes to a page');
await p.click('#find'); await p.keyboard.press('Escape'); assert.equal(await shown(), false); assert.equal(await p.evaluate(() => document.activeElement.id), 'find'); console.log('ok  Escape closes it and gives focus back');
await p.click('#find'); await p.keyboard.type('keyboard'); await p.keyboard.press('Enter'); assert.match(await p.innerText('#palette'), /Keyboard shortcuts/); await p.keyboard.press('Escape');
await p.keyboard.press('?'); assert.equal(await shown(), true); await p.keyboard.press('Escape'); console.log('ok  the shortcut list opens');
await p.click('#find'); await p.keyboard.type('which'); await p.locator('#palette li', { hasText: 'Question' }).first().click(); await p.waitForSelector('#bq'); assert.ok((await p.inputValue('#bq')).length > 5); console.log('ok  a question opens in the bank');
await p.setViewportSize({ width: 375, height: 700 }); await p.click('#find'); assert.equal(await shown(), true);
assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.screenshot({ path: process.env.SHOT || '/dev/null', type: 'png' }).catch(() => {}); console.log('ok  search works on a phone');
assert.deepEqual(errors, []); await b.close();
