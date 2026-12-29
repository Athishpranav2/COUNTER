// Keeps the BDM app itself on the phone. Network first, so an update always wins when there is signal.
// API answers are not cached here: app.js decides what is safe to show from storage.
const CACHE = 'counter-v1';
const SHELL = ['/', '/app.js', '/ui.js', '/style.css'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !SHELL.includes(url.pathname)) return;
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    if (res.ok) e.waitUntil(caches.open(CACHE).then((c) => c.put(url.pathname, copy)));
    return res;
  }).catch(() => caches.match(url.pathname)));
});
