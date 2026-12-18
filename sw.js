const CACHE_NAME = 'neraca-jihad-v29-neraca-pbi-pbi-buku-infaq-v2';
const CORE_ASSETS = [
  './images/qr-infaq-duitnow.jpg',
  './',
  './index.html',
  './styles.css',
  './app.js',
  './data.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './images/hero-bg.jpg',
  './images/hero-bg-dark.jpg',
  './images/infografik-01-risalah-jihad-8-bahagian.png',
  './images/infografik-02-intisari-al-jihad.png',
  './images/infografik-03-pandangan-fuqaha-mazhab.png',
  './images/infografik-04-keadilan-belas-ihsan.png',
  './images/infografik-05-slaid-fardu-ain-kifayah.png',
  './images/infografik-06-ringkasan-risalah-banna.png',
  './images/infografik-07-mawazin-10-prinsip-utama.png',
  './images/infografik-08-mawazin-10-kaedah-grid.png',
  './images/infografik-09-kepimpinan-individu-vs-kolektif.png',
  './fonts/amiri-arabic-400.woff2',
  './fonts/amiri-arabic-700.woff2',
  './fonts/amiri-latin-400.woff2',
  './fonts/amiri-latin-700.woff2',
  './audio/fetih-1453-soundtrack.mp3',
  './Gagasan_Ummah_Fadhilah_Kuasa_Nasional_dan_PBI.pdf',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.headers.has('range') || /\.mp3(\?|$)/i.test(event.request.url)) return;
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cached => {
      const networkFetch = fetch(event.request).then(resp => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return resp;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
