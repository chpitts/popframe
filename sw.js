const CACHE_NAME = 'popframe-v5';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=5',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png',
  './js/app.js?v=5',
  './js/storage.js?v=5',
  './js/audio.js?v=5',
  './js/voice.js?v=5',
  './js/camera.js?v=5',
  './js/export.js?v=5',
  './js/qr.js?v=5',
  './js/gallery.js?v=5',
  './js/music.js?v=5',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache live gallery / username / rating API calls
  if (url.pathname.startsWith('/api/')) return;

  // Bypass browser HTTP cache on network-first checks so PWA updates apply immediately
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});
