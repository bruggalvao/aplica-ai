import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as base, expect } from '@playwright/test'

/** O site como vai para o ar. Só ele tem o service worker. */
export const MONTADO = fileURLToPath(new URL('../node_modules/.site-montado', import.meta.url))

const TIPOS: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
}
export const tipoDe = (arquivo: string) => TIPOS[extname(arquivo)] ?? 'application/octet-stream'

export const lerMontado = (arquivo: string) => readFile(join(MONTADO, normalize(arquivo))).catch(() => null)

type Regra = { source: string; headers: { key: string; value: string }[] }
const regras: Regra[] = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')).headers

/** Os cabeçalhos que o `vercel.json` manda para o endereço. */
export const cabecalhosDe = (endereco: string) =>
  Object.fromEntries(
    regras
      .filter(({ source }) => new RegExp(`^${source}$`).test(endereco))
      .flatMap(({ headers }) => headers.map(({ key, value }) => [key.toLowerCase(), value])),
  )

/**
 * Serve o site montado com os cabeçalhos da publicação. A API não existe aqui: cada teste simula a sua.
 * Nunca use `vite preview`: ele repassa `/v1` para a porta 8080, onde pode haver uma API de verdade.
 */
export async function servirMontado(porta: number) {
  const servidor = createServer(async (pedido, resposta) => {
    const { pathname } = new URL(pedido.url ?? '/', 'http://site')
    const arquivo = pathname === '/' ? '/index.html' : pathname
    const conteudo = await lerMontado(arquivo)
    if (conteudo === null) return resposta.writeHead(404, cabecalhosDe(pathname)).end()
    resposta.writeHead(200, { ...cabecalhosDe(pathname), 'content-type': tipoDe(arquivo) }).end(conteudo)
  })
  await new Promise<void>((pronto, falhou) => servidor.once('error', falhou).listen(porta, 'localhost', pronto))
  return () => {
    servidor.closeAllConnections()
    servidor.close()
  }
}

/** O que a CSP bloquear aparece no console do navegador e derruba o teste, em qualquer aba. */
export const test = base.extend<{ bloqueios: string[] }>({
  bloqueios: [
    async ({ context }, usar) => {
      const bloqueios: string[] = []
      context.on('console', (mensagem) => {
        if (/content.security.policy/i.test(mensagem.text())) bloqueios.push(mensagem.text())
      })
      await usar(bloqueios)
      expect(bloqueios, 'bloqueado pela CSP').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
