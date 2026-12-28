// Entrega ao emulador o zip que a pessoa escolheu, sem enviar nada a um servidor.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (new URL(e.request.url).pathname.endsWith('/data/outbound.zip')) {
    e.respondWith(caches.open('jogo')
      .then(c => c.match(e.request, { ignoreSearch: true }))
      .then(r => r || new Response('Escolha o zip primeiro', { status: 404 })));
  }
});
