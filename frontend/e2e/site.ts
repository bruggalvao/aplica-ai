import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize } from 'node:path'
import { test as base, expect } from '@playwright/test'
import { CARGOS, NUNCA_SALVO } from './api'
import { MONTADO } from './montar'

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

type Resposta = { status: number; json?: unknown }

/**
 * O site montado, com servidor próprio: o teste liga, desliga e publica outra versão.
 * A API é simulada aqui, e não com `page.route`: no WebKit, o pedido de uma página com service worker passa por fora da simulação.
 * Nunca use `vite preview`: ele repassa `/v1` para a porta 8080, onde pode haver uma API de verdade.
 */
async function abrirSite() {
  const site = {
    url: '',
    /** Só o caminho, sem a busca. O que faltar responde 404 e derruba o teste. */
    api: new Map<string, Resposta>([
      ['GET /v1/account', { status: 401, json: { status: 401, detail: 'Entre para continuar.', codigo: 'sem_sessao' } }],
      ['GET /v1/roles', { status: 200, json: { cargos: CARGOS } }],
      ['GET /v1/profile', { status: 200, json: NUNCA_SALVO }],
      ['GET /v1/jobs', { status: 200, json: { itens: [], total: 0, tem_mais: false } }],
      ['GET /v1/applications', { status: 200, json: { dados: [], pagina: 1, limite: 20, quantidade: 0, total: 0, totalPaginas: 0 } }],
      ['POST /v1/auth/logout', { status: 204 }],
    ]),
    /** Arquivos trocados por outro conteúdo, como em uma publicação nova. */
    trocados: new Map<string, string>(),
    /** Arquivos que não existem mais. */
    sumidos: null as RegExp | null,
    /** O que o servidor viu de cada pedido, menos o corpo: "GET /endereço" e os cabeçalhos. */
    pedidos: [] as { linha: string; cabecalhos: string }[],
    semSimulacao: [] as string[],
    quantos: (linha: string) => site.pedidos.filter((pedido) => pedido.linha === linha).length,
    ligar: () => new Promise<void>((pronto) => servidor.listen(porta, '127.0.0.1', pronto)),
    desligar: () =>
      new Promise<void>((pronto) => {
        servidor.close(() => pronto())
        servidor.closeAllConnections()
      }),
  }
  const servidor = createServer(async (pedido, resposta) => {
    const { pathname } = new URL(pedido.url ?? '/', 'http://site')
    site.pedidos.push({ linha: `${pedido.method} ${pedido.url}`, cabecalhos: JSON.stringify(pedido.headers) })
    if (pathname.startsWith('/v1/')) {
      const simulada = site.api.get(`${pedido.method} ${pathname}`)
      if (!simulada) site.semSimulacao.push(`${pedido.method} ${pathname}`)
      const { status, json } = simulada ?? { status: 404 }
      return resposta.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(json && JSON.stringify(json))
    }
    const arquivo = pathname === '/' ? '/index.html' : pathname
    const conteudo = site.sumidos?.test(arquivo) ? null : (site.trocados.get(arquivo) ?? (await readFile(join(MONTADO, normalize(arquivo))).catch(() => null)))
    if (conteudo === null) return resposta.writeHead(404).end()
    resposta
      .writeHead(200, { 'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream', 'cache-control': 'max-age=0, must-revalidate' })
      .end(conteudo)
  })
  // Na primeira vez, qualquer porta livre. Depois de desligar, a mesma.
  let porta = 0
  await site.ligar()
  porta = (servidor.address() as AddressInfo).port
  site.url = `http://127.0.0.1:${porta}`
  return site
}

export type Site = Awaited<ReturnType<typeof abrirSite>>

export const test = base.extend<{ site: Site }>({
  // biome-ignore lint/correctness/noEmptyPattern: o Playwright exige o primeiro parâmetro desmontado.
  site: async ({}, usar) => {
    const site = await abrirSite()
    await usar(site)
    await site.desligar()
    expect(site.semSimulacao, 'pedidos sem simulação').toEqual([])
  },
})

export { expect }
