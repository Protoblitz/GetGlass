// Keeps a copy of the site on this device (scripts/sw.js) and moves it to new versions.
// On its own, apart from app.js, so a fault there can't stop a fixed version from arriving.
(() => {
  const sw = navigator.serviceWorker; if (!sw) return;
  // Changing versions while a page is still loading can give it the old page with new scripts, or lose a script: a calendar
  // with no styling, or a blank page. So a page only asks for the change once it has loaded, and since another tab may do it
  // meanwhile, every page checks itself after loading and loads once more if its parts don't match or the app didn't start.
  const loaded = new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', () => r(), { once: true }));
  let moved = false; const had = !!sw.controller;
  const again = () => { // at most once a minute, so a page that is really broken can't reload forever
    try { if (Date.now() - (+sessionStorage.getItem('study-again') || 0) < 6e4) return; sessionStorage.setItem('study-again', Date.now()); } catch { return; }
    location.reload();
  };
  const styles = html => /<style>([^]*?)<\/style>/.exec(html)?.[1];
  loaded.then(async () => {
    if (moved || !globalThis.appStarted) return again();
    const now = await (await fetch('/')).text(), mine = document.querySelector('style')?.textContent;
    if (styles(now) && mine && styles(now) !== mine) again();
  }).catch(() => { /* no signal */ });
  let touched = 0, going = false, checked = Date.now(), reg = null, behind = false;
  // Holding Ctrl+R lets go of the keys in the new page, so those don't count as using it.
  for (const e of ['pointerdown', 'keydown', 'drop']) addEventListener(e, x => { if (!x.repeat && !['Control', 'Meta', 'Shift', 'Alt', 'F5'].includes(x.key) && !x.ctrlKey && !x.metaKey) touched = Date.now(); }, { capture: true, passive: true });
  // A new version comes in by itself when nobody has done anything in the page yet, on the way to Home, Plan or Progress,
  // or when the page was left alone for half an hour. Anywhere else a button offers it. behind: another tab already moved.
  const calm = () => ['', '#today', '#plan', '#progress'].includes(location.hash);
  const waiting = () => behind || !!reg?.waiting && !!sw.controller;
  const button = () => { const b = document.getElementById('update'); if (b) b.hidden = !waiting() || going; };
  async function go(asked) {
    if (going || !waiting()) return; going = true;
    let ok = true; try { ok = await globalThis.readyToReload?.() ?? true; } catch { ok = asked; }
    if (!ok) { going = false; return button(); }
    if (!reg?.waiting) return location.reload();
    reg.waiting.postMessage('use'); // controllerchange then reloads the page
    // On a connection that hangs, the old worker can't let go yet. Reloading anyway would do the same again every few seconds.
    setTimeout(() => { going = false; button(); }, 4000);
  }
  const swap = () => loaded.then(() => { if (location.hash !== '#signin' && (!touched || Date.now() - touched > 18e5 && calm())) go(); else button(); });
  sw.addEventListener('controllerchange', () => {
    if (going) return location.reload();
    if (!had) return; // the first copy this page ever had
    if (document.readyState !== 'complete') moved = true; else { behind = true; swap(); }
  });
  addEventListener('hashchange', () => { if (waiting() && calm()) go(); else if (Date.now() - checked > 6e4) check(); });
  document.getElementById('update')?.addEventListener('click', () => go(true));
  const check = () => { checked = Date.now(); reg?.update().catch(() => { /* no signal */ }); };
  // Registering again would bring back a worker that is on its way out, so a page that already has one doesn't.
  (sw.controller ? sw.getRegistration() : sw.register('/sw.js', { updateViaCache: 'none' })).then(r => {
    if (!r) return; reg = r;
    const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'installed') swap(); });
    reg.addEventListener('updatefound', () => watch(reg.installing));
    watch(reg.installing); swap(); if (sw.controller) check();
    addEventListener('online', check);
    const look = () => { if (document.visibilityState !== 'visible') return; if (waiting()) swap(); if (Date.now() - checked > 6e4) check(); };
    document.addEventListener('visibilitychange', look); setInterval(look, 6e5);
  }).catch(() => { /* private windows and old browsers: the site still works online */ });
  // Ask the browser not to clear this site's data when space runs low. Only as a home screen app, where no browser shows a question.
  if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.().catch(() => {});
})();
