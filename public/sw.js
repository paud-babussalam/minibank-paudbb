/* Service worker Mini Bank PAUD Babussalam
   - Halaman: ambil dari jaringan dulu (selalu versi terbaru), cadangan dari cache bila offline.
   - Berkas aset (nama ber-hash): dari cache, diambil sekali.
   - Data Supabase & situs lain: TIDAK pernah disimpan (langsung ke jaringan). */
const CACHE = 'mbpb-v1';
const INTI = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(INTI)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const salin = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', salin)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))),
    );
    return;
  }

  if (url.pathname.includes('/assets/') || url.pathname.includes('/icons/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const salin = res.clone();
              caches.open(CACHE).then((c) => c.put(req, salin)).catch(() => undefined);
            }
            return res;
          }),
      ),
    );
  }
});
