// Someone who isn't signed in must be able to see and press their way in. Run against every new version, local or live:
// BASE=https://get-glass.vercel.app/ OUT=folder node tests/signedout.browser.js
// Google's own script is replaced by a plain button, so this needs no account and no connection to Google.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const U = process.env.BASE || 'http://localhost:3457/', OUT = process.env.OUT;
const b = await chromium.launch(), bad = [];
// Really visible: solid all the way up, inside the window, and on top of whatever else is there.
const seen = (p, sel) => p.locator(sel).first().evaluate(el => {
  let o = 1; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); o *= s.opacity; if (s.visibility !== 'visible' || s.display === 'none') o = 0; }
  const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return { opacity: o, inside: r.width > 20 && r.height > 10 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight, onTop: !!top && (el === top || el.contains(top)) };
});
for (const [w, h] of [[375, 812], [820, 1180], [1280, 800]]) for (const scheme of ['light', 'dark']) {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: OUT ? 2 : 1 }), p = await c.newPage(), at = `${w}px ${scheme}`;
  p.on('pageerror', e => bad.push(`${at}: ${e.message}`));
  await c.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: 'window.google={accounts:{id:{initialize(){},renderButton(el){el.innerHTML="<button style=\\"width:300px;height:40px\\">Sign in with Google</button>"}}}}' }));
  const check = async sels => { for (const s of sels) { const v = await seen(p, s); if (v.opacity < 1 || !v.inside || !v.onTop) bad.push(`${at}: ${s} ${JSON.stringify(v)}`); } };
  await p.goto(U); await p.waitForSelector('.hero h1', { state: 'attached' }); await p.waitForTimeout(300);
  await check(['.hero h1', '.hero .btn', '.land .lnav a']); if (OUT) await p.screenshot({ path: `${OUT}/home-${w}-${scheme}.png` });
  await p.evaluate(() => document.querySelector('.land .lnav a').click());
  await p.waitForSelector('#gbtn button', { state: 'attached' }); await p.waitForTimeout(300);
  assert.doesNotMatch(await p.innerText('.signin'), /3,?072/);
  assert.match(await p.innerText('.signin'), /an hour of inactivity/);
  await check(['.signin h1', '#gbtn button']); if (OUT) await p.screenshot({ path: `${OUT}/signin-${w}-${scheme}.png` });
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad.push(`${at}: scrolls sideways`);
  await c.close();
}
await b.close();
assert.deepEqual(bad, []); console.log('ok  homepage and sign-in page can be seen signed out');
