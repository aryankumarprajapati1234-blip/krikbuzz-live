const cacheName = 'krikbuzz-ui-2';
const files = [
  '/',
  '/index.html',
  '/app.js',
  '/device.js',
  '/style.css',
  '/manrope.woff2',
  '/barlow.woff2',
  '/logo.svg',
  '/icons.svg',
  '/india.svg',
  '/australia.svg',
  '/ground.svg',
  '/icon192.png',
  '/icon512.png',
  '/manifest.webmanifest',
];
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('krikbuzz-ui-') && key !== cacheName) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const u = new URL(event.request.url);
  if (event.request.method !== 'GET' || u.origin !== location.origin || !files.includes(u.pathname)) return;
  event.respondWith(
    (async () => {
      const c = await caches.open(cacheName);
      try {
        const res = await fetch(event.request);
        if (res.ok) await c.put(u.pathname, res.clone());
        return res;
      } catch {
        return (await c.match(u.pathname)) || Response.error();
      }
    })(),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/'));
});
