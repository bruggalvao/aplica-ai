// Só existe para mostrar uma tela própria sem internet. Guarda um arquivo, que não tem nada da conta.
// `request.url` traz o código dos links de convite e de senha: aqui só se lê o caminho dele, e nada é escrito em lugar nenhum.
// O endereço deste arquivo nunca muda. Para desligar, veja docs/app-instalavel.md: apagar não resolve.
const PAGINA = '/sem-internet.html'
// O fim é o começo do SHA-256 da página. Um teste recalcula.
const CACHE = 'aplicaai-c6b5af1c'

self.addEventListener('install', (evento) => {
  self.skipWaiting()
  evento.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(PAGINA, { cache: 'reload' }))))
})

self.addEventListener('activate', (evento) => {
  const apagarAntigos = async () => {
    for (const nome of await caches.keys()) if (nome.startsWith('aplicaai-') && nome !== CACHE) await caches.delete(nome)
    await self.clients.claim()
  }
  evento.waitUntil(apagarAntigos())
})

self.addEventListener('fetch', (evento) => {
  const { request } = evento
  // Só a abertura de página. O resto, e a API sempre, segue como se este arquivo não existisse.
  if (request.mode !== 'navigate' || new URL(request.url).pathname.startsWith('/v1/')) return
  evento.respondWith(fetch(request).catch(() => caches.match(PAGINA)))
})
