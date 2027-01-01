// Start scripts/dev-google.js with the disposable test database. Uses a fresh browser profile.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { localSite } from './local-site.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = localSite();
const browser = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.addInitScript(() => { try { localStorage.setItem('study-tour', 'off'); } catch { /* a blank page has no storage */ } });
  const errors = [];
  context.on('weberror', e => errors.push(e.error().message));
  // Use the dev server's signed test identities, without loading Google or the full study bank.
  await context.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'application/javascript', body: `
    window.google = { accounts: { id: {
      initialize(o) { this.options = o; },
      renderButton(el) {
        const button = document.createElement('button');
        button.textContent = 'Test Google';
        button.onclick = async () => {
          const credential = await (await fetch('/fake-google?email=device@example.com&nonce=' + this.options.nonce)).text();
          this.options.callback({ credential });
        };
        el.append(button);
      }
    } } };
  ` }));
  await context.route('**/api/bank', r => r.fulfill({ json: { questions: [{ id: 'q1', stem: 'Practice', choices: [], occurrences: [] }], sources: [{ id: 'src1', name: 'Local' }] } }));
  const p = await context.newPage();
  p.setDefaultTimeout(9000);
  const signIn = async remember => {
    await p.goto(url + '#signin');
    await p.locator('#remember').waitFor();
    assert.equal(await p.isChecked('#remember'), false);
    if (remember) await p.check('#remember');
    await p.getByText('Test Google').click();
    await p.waitForSelector('body.in');
  };
  await signIn(false);
  assert.equal(await p.evaluate(() => localStorage.getItem('study-me')), null);
  assert.equal(await p.evaluate(async () => (await indexedDB.databases()).some(x => x.name.includes('@'))), false);
  await p.evaluate(async () => {
    const { openStore } = await import('/js/store.js');
    const store = await openStore('device@example.com', { temporary: true });
    await store.put('meta', { id: 'device-check', ok: true });
    // Old imports can have different origins even when the bank ID is identical.
    await store.put('questions', { id: 'q_14cpyjf2mxf', origin: 'imported', stem: 'Old item', choices: [], occurrences: [] });
    await store.put('questions', { id: 'q1', origin: 'included', stem: 'Practice', choices: [], occurrences: [], notes: 'Keep this note' });
    if (await store.settle()) throw Error('Could not sync');
    if (!(await store.all('meta')).some(x => x.id === 'device-check')) throw Error('Missing study item');
    if (!await store.get('meta', 'device-check')) throw Error('Shared tab could not read its own work');
    const second = await openStore('device@example.com', { temporary: true });
    if (!await second.get('meta', 'device-check')) throw Error('Server did not persist the saved item');
    second.close();
    store.close();
  });
  const tab = await context.newPage();
  await tab.goto(url + '#bank');
  await tab.waitForSelector('#bq');
  assert.equal(await tab.getAttribute('#bq', 'placeholder'), 'Search 1 question');
  assert.equal(await tab.locator('#bst option[value="retired"]').count(), 0);
  await tab.locator('#blist .qsum').first().click();
  assert.equal(await tab.inputValue('#blist .e-note'), 'Keep this note');
  await tab.waitForFunction(async () => {
    const r = await fetch('/api/docs?since=0', { headers: { 'x-study-account': encodeURIComponent('device@example.com') } });
    return r.ok && (await r.json()).docs.some(([coll, id, doc]) => coll === 'questions' && id === 'q_14cpyjf2mxf' && doc === null);
  });
  await p.evaluate(() => { location.hash = '#data'; });
  await p.locator('#signout').waitFor();
  await context.setOffline(true);
  await p.click('#signout');
  await p.getByText(/finish signing out/).waitFor();
  assert.equal(await p.evaluate(() => localStorage.getItem('study-me')), null);
  assert.ok(await p.evaluate(() => localStorage.getItem('study-logout')));
  await tab.waitForSelector('body.in', { state: 'detached' });
  await context.setOffline(false);
  await p.waitForSelector('.hero');
  assert.equal(await p.evaluate(async () => (await (await fetch('/api/me')).json()).me), null);
  await tab.close();
  await signIn(false);
  // Simulate a session cookie restored without the accompanying browser state.
  await p.evaluate(() => localStorage.removeItem('study-session'));
  await p.reload();
  await p.waitForSelector('body.in', { state: 'detached' });
  await p.waitForSelector('.hero');
  await signIn(false);
  const idleFor = minutes => p.evaluate(n => {
    localStorage.setItem('study-active', String(Date.now() - n * 60000));
    document.dispatchEvent(new Event('visibilitychange'));
  }, minutes);
  await idleFor(59);
  assert.ok(await p.evaluate(() => localStorage.getItem('study-session')));
  assert.ok(await p.isVisible('body.in'));
  await idleFor(60);
  await p.waitForSelector('.hero');
  await signIn(true);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('study-me')).remember), true);
  assert.ok(await p.evaluate(async () => (await indexedDB.databases()).some(x => x.name.includes('@'))));
  await context.route('**/api/**', r => r.abort());
  await p.reload();
  await p.waitForSelector('body.in');
  await context.unroute('**/api/**');
  await p.evaluate(() => { location.hash = '#data'; });
  await p.click('#signout');
  await p.waitForSelector('.hero');
  assert.equal(await p.evaluate(async () => (await indexedDB.databases()).some(x => x.name.includes('@'))), false);
  assert.deepEqual(errors, []);
  console.log('Device modes, sync, idle lock, cross-tab offline logout and reconnection passed.');
} finally { await browser.close(); }
