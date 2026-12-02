/* Avance PWA: network-first for navigations only; never cache dynamic apps, scripts or authentication. */
const OFFLINE='/avance-offline.html';
self.addEventListener('install', event => {
  event.waitUntil(caches.open('avance-offline-v1').then(cache => cache.add(OFFLINE)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('avance-') && k !== 'avance-offline-v1').map(k=>caches.delete(k)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin || url.pathname.startsWith('/api/'))return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});
