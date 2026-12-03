// Offline cache for the static app. Works on any static host (Cloudflare Pages,
// Netlify, GitHub Pages). Network first for shell files so updates arrive promptly;
// cached copies are used when offline.
const cacheName = 'krar-academy-v16';
const shell = ['/', '/index.html', '/app.css', '/app.mjs', '/catalog.mjs', '/sound.mjs', '/store.mjs', '/melody.mjs', '/mezmur.mjs', '/lesson-links.mjs', '/tuner.mjs', '/pauses.mjs', '/evaluate.mjs', '/playalong.mjs', '/lyric-lines.mjs', '/sing-along.mjs', '/data/mezmur-library.json', '/manifest.webmanifest', '/fonts/noto-serif-ethiopic.woff2', '/img/cross.svg', '/img/tibeb.svg', '/img/app-icon.svg', '/img/icon-192.png', '/img/icon-512.png', '/img/krar-hero-720.webp', '/img/krar-hero-1240.webp', '/img/krar-hero-fallback.webp'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => Promise.all(shell.map((path) => cache.add(new Request(path, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith('krar-academy-') && name !== cacheName).map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const navigation = event.request.mode === 'navigate';
  if (!navigation && !shell.includes(url.pathname)) return;
  event.respondWith(fetch(event.request).then((response) => {
    if (response.ok && !navigation) {
      const copy = response.clone();
      caches.open(cacheName).then((cache) => cache.put(event.request, copy)).catch(() => {});
    }
    return response;
  }).catch(async () => (await caches.match(navigation ? '/' : event.request, { ignoreSearch: navigation })) || (navigation ? await caches.match('/index.html') : null) || Response.error()));
});
