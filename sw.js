// Abre sem internet: responde do que está guardado. A cada abertura busca o conjunto inteiro de novo
// e só troca se todos os arquivos vieram, para nunca misturar versão nova com antiga. A versão nova aparece na abertura seguinte.
const CACHE = 'beref-v1';
const ARQUIVOS = ['./', 'index.html', 'app.css', 'app.js', 'dados.js', 'logica.js', 'manifest.webmanifest', 'icone.svg', 'icone-180.png', 'icone-192.png', 'icone-512.png', 'perfil.jpg'];
async function atualizar() {
  const rs = await Promise.all(ARQUIVOS.map(a => fetch(a, { cache: 'no-cache' })));
  if (!rs.every(r => r.ok)) return;
  const c = await caches.open(CACHE);
  await Promise.all(rs.map((r, i) => c.put(ARQUIVOS[i], r)));
}
self.addEventListener('install', e => e.waitUntil(atualizar().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
  if (e.request.mode === 'navigate') e.waitUntil(atualizar().catch(() => {}));
});
