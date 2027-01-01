// Onboarding: a setup card, a tour of the site, then the first question and its answer explained. Once each.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/tour.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, errors = [], b = await chromium.launch();
const person = async (width, height, colorScheme = 'light') => {
  const c = await b.newContext({ viewport: { width, height }, colorScheme, deviceScaleFactor: OUT ? 2 : 1 }), p = await c.newPage();
  p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(U + '#try'); await p.waitForSelector('#tour .tcard');
  return p;
};
// The card is wholly on screen and nothing spills out of it.
const fits = p => p.evaluate(() => ['.tcard', '.next'].every(s => { const r = document.querySelector('#tour ' + s).getBoundingClientRect(); return r.width > 20 && r.height > 10 && r.left >= -8 && r.top >= -8 && r.right <= innerWidth + 8 && r.bottom <= innerHeight + 8; }) && (() => { const c = document.querySelector('#tour .tcard'); return c.scrollWidth <= c.clientWidth + 1; })());
// Goes through whatever tour is open and returns its titles.
const walk = async (p, at, name) => {
  const titles = [];
  while (await p.$('#tour')) {
    titles.push(await p.innerText('#tour h2'));
    if (await p.$('#tour .sample')) await p.click('#tour [data-pick="0"]');
    assert.ok(await fits(p), `${at}: ${titles.at(-1)} off screen`);
    if (OUT) await p.screenshot({ path: `${OUT}/${name}-${at}-${titles.length}.png` });
    const end = ['Start Practicing', 'Got It', 'Done'].includes(await p.innerText('#tour .next'));
    await p.click('#tour .next');
    if (end) break; // another tour may open straight after
    assert.ok(titles.length < 20, 'the tour ends');
  }
  return titles;
};

for (const [w, h, scheme] of [[1280, 800, 'light'], [1280, 800, 'dark'], [390, 700, 'light'], [320, 568, 'dark']]) {
  const p = await person(w, h, scheme), at = `${w}-${scheme}`;
  assert.equal(await p.innerText('#tour h2'), 'Welcome to GetGlass', at);
  assert.equal(await p.$('#tuser'), null, `${at}: guests have no username`);
  await p.fill('#tname', 'Sam'); await p.selectOption('#tevent', 'Professional Selling');
  const site = await walk(p, at, 'tour');
  assert.equal(site.length, 13, at);
  assert.match(site[1], /^Sample Question 1 \(Selling\)/, at);
  await p.waitForSelector('#tour'); // the first question explains itself
  const asking = await walk(p, at, 'question');
  assert.ok(asking.includes('Pick an answer') && asking.includes('Then say how sure you are') && asking.includes('Leave any time'), `${at}: ${asking}`);
  await p.click('.choice'); await p.click('[data-sure="sure"]'); await p.waitForSelector('#tour');
  assert.deepEqual(await walk(p, at, 'answer'), ['Learn the why', 'Keep going'], at);
  await p.click('#next'); await p.waitForTimeout(300);
  assert.equal(await p.$('#tour'), null, `${at}: shown twice`);
  await p.goto(U + '#profile'); await p.reload(); await p.waitForSelector('#pevent');
  assert.equal(await p.inputValue('#pevent'), 'Professional Selling', at);
  assert.match(await p.innerText('main'), /Sam/, at);
  await p.click('#replay'); await p.waitForSelector('#tour');
  assert.equal(await p.inputValue('#tname'), 'Sam', `${at}: replay keeps what you typed`);
  await p.click('#tour .tskip'); await p.waitForSelector('#tour', { state: 'detached' }); // a replay can be left
  await p.context().close();
}
console.log('ok  setup, site tour and first question fit on screen, once, and can be replayed');

// The first run can't be skipped: no Skip button, Escape and Back do nothing, and the question must be solved.
{
  const p = await person(1280, 800);
  assert.equal(await p.isVisible('#tour .tskip'), false);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  assert.ok(await p.isVisible('#tour .tcard'), 'Escape left it');
  await p.click('#tour .next');
  assert.equal(await p.isDisabled('#tour .next'), true);
  await p.click('#tour [data-pick="1"]'); assert.match(await p.innerText('#tour p'), /Try another/); assert.equal(await p.isDisabled('#tour .next'), true);
  await p.keyboard.press('Enter'); await p.evaluate(() => { location.hash = '#progress'; }); await p.waitForTimeout(300); assert.notEqual(await p.evaluate(() => location.hash), '#progress');
  assert.match(await p.innerText('#tour h2'), /Sample Question 1/);
  await p.click('#tour [data-pick="0"]'); await p.click('#tour .next');
  assert.equal(await p.innerText('#tour .tcard small'), 'Step 3 of 13');
  await p.context().close();
}
console.log('ok  first run: no skipping, and the sample question must be solved');

// A new account also picks a username, and a taken one keeps the card open.
for (const [who, user, taken] of [['first', 'onboard_one', false], ['second', 'onboard_one', true]]) {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(U);
  assert.equal(await p.evaluate(async email => {
    const { nonce } = await (await fetch('/api/signin')).json(), credential = await (await fetch(`/fake-google?email=${email}&nonce=${nonce}`)).text();
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential, remember: true }) });
    if (res.ok) { const { me, session, remember } = await res.clone().json(); (await import('/js/device.js')).startDevice({ ...me, session, remember }); }
    return res.status;
  }, `tour-${who}-${Date.now()}@example.com`), 200);
  await p.goto(U + '#home'); await p.reload();
  await p.waitForSelector('#tuser');
  const name = user + '_' + (process.env.RUN ||= String(Date.now() % 100000));
  await p.fill('#tuser', name); await p.click('#tour .next');
  if (taken) { await p.waitForSelector('#tour [role=alert]'); assert.equal(await p.innerText('#tour h2'), 'Welcome to GetGlass'); }
  else await p.waitForFunction(() => document.querySelector('#tour h2').textContent !== 'Welcome to GetGlass');
  await c.close();
}
console.log('ok  a new account picks a username, and a taken one is refused');
await b.close(); assert.deepEqual(errors, []); console.log('All good');
