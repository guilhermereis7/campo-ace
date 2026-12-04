// Troque a versão a cada publicação para forçar todos os arquivos novos.
const V = 'campo-ace-v8';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'modelo.js', 'registro.js', 'db.js', 'mapa.js',
  'quarteirao.js', 'ficha.js', 'endereco.js', 'bairros/index.json', 'vendor/leaflet.js', 'vendor/leaflet.css',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png',
  'assets/fonts/barlow-semi-condensed-400-latin.woff2', 'assets/fonts/barlow-semi-condensed-500-latin.woff2', 'assets/fonts/barlow-semi-condensed-700-latin.woff2'];

self.addEventListener('install', e => {
  // cache: 'reload' evita copiar arquivos velhos do cache HTTP do navegador logo após uma publicação
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'tiles').map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const u = new URL(req.url);
  if (u.hostname === 'tile.openstreetmap.org') {
    // pedaços do mapa: cache primeiro (funciona sem sinal), guarda os que forem vistos online
    e.respondWith(caches.open('tiles').then(async c => (await c.match(req)) ||
      fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  if (req.method !== 'GET' || u.origin !== location.origin) return;
  // app: responde do cache na hora e atualiza em segundo plano (vale na próxima abertura)
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    e.waitUntil(net.catch(() => {}));
    return hit || net;
  }));
});
