// After a mock test: what to work on next, with a drill, and a score card to share.
// Needs the dev-google server: BASE=http://localhost:3457/ OUT=folder node tests/results.browser.js
import { localSite } from './local-site.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = localSite(), OUT = process.env.OUT, errors = [], b = await chromium.launch();
for (const [w, h] of [[1280, 800], [390, 700]]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, acceptDownloads: true }), p = await c.newPage();
  await c.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } });
  p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(U + '#try'); await p.waitForSelector('.choice');
  await p.goto(U + '#mock-tests'); await p.reload(); await p.click('#tstart');
  await p.click('.choice'); if (w < 1000) await p.click('.qhead .count'); await p.click('#done'); await p.click('#hand');
  await p.waitForSelector('#share');
  const topic = await p.innerText('.focus b');
  assert.match(await p.innerText('.focus'), new RegExp('you missed \\d+ of \\d+'), `${w}`);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}: scrolls sideways`);
  if (OUT) await p.screenshot({ path: `${OUT}/results-${w}.png` });
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#share')]);
  assert.equal(file.suggestedFilename(), 'getglass-score.png', `${w}`);
  const png = readFileSync(await file.path());
  assert.deepEqual([...png.subarray(0, 4)], [137, 80, 78, 71]); assert.equal(png.readUInt32BE(16), 1080); assert.equal(png.readUInt32BE(20), 1080);
  if (OUT) await file.saveAs(`${OUT}/card.png`);
  await p.click('#drillweak'); await p.waitForSelector('#howsure');
  assert.ok(topic, `${w}`);
  await c.close();
  console.log(`ok  ${w}px: next topic, its drill, and the score card`);
}
await b.close(); assert.deepEqual(errors, []); console.log('All good');
