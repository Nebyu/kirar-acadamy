const cacheName = 'krar-academy-v4';
const shell = ['/', '/app.css', '/app.mjs', '/catalog.mjs', '/sound.mjs', '/manifest.webmanifest', '/fonts/noto-serif-ethiopic.woff2', '/img/cross.svg', '/img/tibeb.svg', '/img/app-icon.svg', '/img/icon-192.png', '/img/icon-512.png', '/img/krar-hero-fallback.webp'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell.map((path) => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith('krar-academy-') && name !== cacheName).map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || (!shell.includes(url.pathname) && !url.pathname.startsWith('/.netlify/images'))) return;
  event.respondWith(fetch(event.request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(cacheName).then((cache) => cache.put(event.request, copy)).catch(() => {});
    }
    return response;
  }).catch(async () => (await caches.match(event.request)) || (url.pathname === '/.netlify/images' ? await caches.match('/img/krar-hero-fallback.webp') : null) || Response.error()));
});
