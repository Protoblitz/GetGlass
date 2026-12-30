// The service worker: keeps one complete copy of the site on the device, so it opens with no signal.
// scripts/build.js fills in VERSION and FILES and writes the result to public/sw.js.
// The copy is always from a single version. A new version downloads next to it, and takes over only
// when js/offline.js says so (or once every tab is closed). Study data is not here: see js/store.js.
const VERSION = '__VERSION__', FILES = __FILES__; // path: fingerprint of its contents
const NAME = 'site-', CACHE = NAME + VERSION;

// The fingerprint makes the whole install fail, and get retried later, if a file is from another version.
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c =>
  c.addAll(Object.entries(FILES).map(([path, integrity]) => new Request(path, { integrity, cache: 'no-cache' }))))));

const dropCopies = keep => caches.keys().then(all => Promise.all(all.filter(k => k.startsWith(NAME) && k !== keep).map(k => caches.delete(k))));
self.addEventListener('activate', e => e.waitUntil(dropCopies(CACHE)));
self.addEventListener('message', e => { if (e.data === 'use') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Saving, signing in (/api) and Google are never touched, and neither is anything not listed in FILES.
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const path = url.pathname === '/index.html' ? '/' : url.pathname;
  if (!Object.hasOwn(FILES, path)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(path, { ignoreVary: true })).then(r => r || fetch(e.request)));
  if (e.request.mode === 'navigate') e.waitUntil(stillWanted());
});

// If the site goes back to a version from before this file existed, step aside: the next visit is a normal one.
// The copy itself stays, because the page opening right now is still loading from it.
async function stillWanted() {
  try {
    const r = await fetch('/sw.js', { cache: 'no-store' });
    if (r.status === 404 || r.status === 410) await self.registration.unregister();
  } catch { /* no signal */ }
}
