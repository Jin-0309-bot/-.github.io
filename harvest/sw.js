// オフラインでも開けるように、アプリの部品を端末に保存しておく。
// 中身を更新したら VERSION を上げる。
const VERSION = 'harvest-v0.4';
const FILES = [
  './', './index.html', './manifest.webmanifest',
  './css/style.css', './js/app.js', './js/jp.js', './js/store.js', './js/ui.js', './js/fb.js', './js/leaflet.js', './css/leaflet.css', './js/firebase-config.js', './firestore.rules',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// まずネットから新しいものを取り、つながらないときは保存したものを使う
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
