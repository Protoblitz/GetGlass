// The first-visit tour: shown once to someone new, five stops, skippable, and it leads a guest into the first questions.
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
// The card is wholly on screen, and so is what it points at.
const fits = p => p.evaluate(() => ['.tcard', '.thole', '.next', '.tskip'].every(s => { const r = document.querySelector('#tour ' + s).getBoundingClientRect(); return r.width > 20 && r.height > 10 && r.left >= -8 && r.top >= -8 && r.right <= innerWidth + 8 && r.bottom <= innerHeight + 8; }) && (() => { const c = document.querySelector('#tour .tcard'); return c.scrollWidth <= c.clientWidth + 12; })());

for (const [w, h, scheme] of [[1280, 800, 'light'], [1280, 800, 'dark'], [800, 700, 'light'], [390, 700, 'light'], [320, 568, 'dark']]) {
  const p = await person(w, h, scheme), at = `${w}x${h} ${scheme}`;
  for (let i = 1; i <= 5; i++) {
    assert.match(await p.innerText('#tour .tcard'), new RegExp(`Step ${i} of 5`), at);
    assert.ok(await fits(p), `${at}: step ${i} off screen`);
    if (OUT) await p.screenshot({ path: `${OUT}/tour-${w}-${scheme}-${i}.png` });
    if (i < 5) await p.click('#tour .next');
  }
  assert.equal(await p.innerText('#tour .next'), 'Start Practicing', at);
  await p.click('#tour .next');
  await p.waitForSelector('.choice');
  assert.equal(await p.$('#tour'), null, at);
  await p.reload(); await p.waitForSelector('.choice');
  assert.equal(await p.$('#tour'), null, `${at}: shown twice`);
  await p.context().close();
}
console.log('ok  five stops fit on screen and lead to the first questions, once');

for (const how of ['button', 'Escape']) {
  const p = await person(1280, 800);
  if (how === 'button') await p.click('#tour .tskip'); else await p.keyboard.press('Escape');
  await p.waitForSelector('.choice');
  assert.equal(await p.$('#tour'), null, how);
  await p.context().close();
}
console.log('ok  Skip and Escape leave it');
await b.close(); assert.deepEqual(errors, []); console.log('All good');
