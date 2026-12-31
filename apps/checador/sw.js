// Service worker de Checa. Sube VERSION en cada cambio: los celulares la detectan
// solos (al abrir la app o cada 30 min), bajan los archivos nuevos y se recargan.
const VERSION = 'checa-1.0.0';
const ARCHIVOS = [
  './', 'index.html', 'app.js', 'kiosco.html', 'kiosco.js', 'panel.html', 'panel.js',
  'comun.js', 'config.js', 'estilos.css', 'manifest.webmanifest',
  'vendor/jsQR.js', 'vendor/qrcode.js', 'iconos/icono.svg', 'iconos/icono-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('checa-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Primero la red (siempre lo más nuevo); si no hay señal, lo guardado.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) { const c = await caches.open(VERSION); c.put(e.request, r.clone()); }
      return r;
    } catch {
      return (await caches.match(e.request, { ignoreSearch: true })) ||
             (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error());
    }
  })());
});
