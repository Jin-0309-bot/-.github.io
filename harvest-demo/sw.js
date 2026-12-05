// オフラインでも開けるように、アプリの部品を端末に保存しておく。
// 中身を更新したら VERSION を上げる。
const VERSION = 'harvest-demo-v3';
const FILES = [
  './', './index.html', './manifest.webmanifest',
  './js/demo-store.js', '../harvest/css/style.css', '../harvest/js/app.js', '../harvest/js/jp.js', '../harvest/js/ui.js', '../harvest/js/leaflet.js', '../harvest/css/leaflet.css',
  '../harvest/icons/icon-192.png', '../harvest/icons/icon-512.png', '../harvest/icons/apple-touch-icon.png',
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
