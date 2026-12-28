/* MXInsta — service worker kill switch.
 *
 * Earlier deployments left a stale service worker registered in some browsers.
 * Because /sw.js was missing, the SPA fallback served index.html (text/html,
 * HTTP 200) in its place, so the browser executed HTML as JavaScript and every
 * client fetch() failed with "TypeError: Failed to fetch".
 *
 * This file replaces any previously installed worker, clears the caches it
 * owned, unregisters itself, and reloads open tabs so they reconnect cleanly.
 * Push notifications are handled without a persistent SW until a real one ships.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch (_) {
        /* ignore cache API failures */
      }
      try {
        await self.registration.unregister();
      } catch (_) {
        /* ignore */
      }
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        try {
          client.navigate(client.url);
        } catch (_) {
          /* ignore */
        }
      }
    })(),
  );
});

self.addEventListener('fetch', () => {
  // No-op: let the browser handle every request normally.
});
