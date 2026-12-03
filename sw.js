// Ganti versi ini setiap kali ada file yang diubah, supaya cache lama dibuang.
// File baru (css/js) WAJIB ditambahkan ke ASSETS di bawah, kalau tidak app gagal jalan offline.
const CACHE = 'catatan-keuangan-v28';
// SDK Firebase (dari CDN, hanya dimuat kalau sinkron dipakai). URL-nya berversi, jadi cukup cache-first.
const SDK_CACHE = 'firebase-sdk-12.12.0';
const SDK_PREFIX = 'https://www.gstatic.com/firebasejs/';
// Mesin scan struk (Tesseract.js) + data bahasa: diunduh saat pertama dipakai, URL berversi -> cache-first.
const OCR_CACHE = 'ocr-tesseract-7.0.0-ind-1.0.0';
const OCR_PREFIXES = [
  'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/',
  'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0/',
  'https://cdn.jsdelivr.net/npm/@tesseract.js-data/ind@1.0.0/',
];
const VENDOR = [[SDK_CACHE, [SDK_PREFIX]], [OCR_CACHE, OCR_PREFIXES]];
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  // css
  './css/theme.css',
  './css/base.css',
  './css/summary.css',
  './css/settings.css',
  './css/wallets.css',
  './css/transactions.css',
  './css/stats.css',
  './css/receipts.css',
  './css/forecast.css',
  './css/sync.css',
  './css/reminder.css',
  './css/lock.css',
  './css/splash.css',
  './css/layout.css',
  // js: fondasi
  './js/main.js',
  './js/core/format.js',
  './js/core/dom.js',
  './js/core/toast.js',
  './js/core/render.js',
  './js/core/tooltip.js',
  './js/core/dialogs.js',
  './js/core/store.js',
  './js/core/ui-state.js',
  './js/core/photo-store.js',
  './js/core/layout.js',
  // js: fitur
  './js/features/wallets.js',
  './js/features/summary.js',
  './js/features/tabs.js',
  './js/features/transactions/list.js',
  './js/features/transactions/form.js',
  './js/features/receipts.js',
  './js/features/ocr.js',
  './js/features/ocr-parse.js',
  './js/features/stats.js',
  './js/features/forecast.js',
  './js/features/settings.js',
  './js/features/reset.js',
  './js/features/categories.js',
  './js/features/backup.js',
  './js/features/backup-reminder.js',
  './js/features/theme.js',
  './js/features/privacy.js',
  './js/features/pwa.js',
  './js/features/lock.js',
  './js/features/splash.js',
  './js/features/sync/engine.js',
  './js/features/sync/crypto.js',
  './js/features/sync/page.js',
  './js/firebase-config.js',
  // ikon
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' = ambil langsung dari server, jangan dari cache HTTP browser (bisa basi)
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && !VENDOR.some(([v]) => v === k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Stale-while-revalidate: tampilkan dari cache (cepat & offline), update di belakang layar.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const vendor = req.method === 'GET' && VENDOR.find(([, prefixes]) => prefixes.some((p) => req.url.startsWith(p)));
  if (vendor) {
    e.respondWith(caches.open(vendor[0]).then(async (cache) => {
      const hit = await cache.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    }));
    return;
  }
  // selain itu (termasuk Firestore & login Google): jangan disentuh
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = req.mode === 'navigate' ? './index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    const network = fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(key, res.clone());
        return res;
      })
      .catch(() => null);
    if (cached) { e.waitUntil(network); return cached; }
    return (await network) || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
