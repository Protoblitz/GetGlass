// The off switch: built in place of scripts/sw.js when OFFLINE=off. Removes the saved copy of the site
// from each device on its next visit, and then itself. Nobody's study data is touched.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('site-')) await caches.delete(k);
  await self.registration.unregister();
})()));
