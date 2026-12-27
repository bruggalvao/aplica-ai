// Desliga o service worker em quem já tem o app. Uso: copiar por cima de public/sw.js e publicar (docs/app-instalavel.md).
// Não recarrega a página: quem está escrevendo continua.
self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (evento) => {
  const desligar = async () => {
    for (const nome of await caches.keys()) if (nome.startsWith('aplicaai-')) await caches.delete(nome)
    await self.registration.unregister()
  }
  evento.waitUntil(desligar())
})
