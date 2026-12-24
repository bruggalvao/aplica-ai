import { test as base, expect, type Page } from '@playwright/test'

/**
 * Nenhum pedido sai para uma API de verdade: o que o teste não simular é recusado e derruba o teste.
 * Sem isso, o Vite repassa o pedido para a porta 8080, onde pode haver outra API ligada.
 */
export const test = base.extend<{ semApiDeVerdade: undefined }>({
  semApiDeVerdade: [
    async ({ context }, usar) => {
      const semSimulacao: string[] = []
      // No contexto, para valer também para uma segunda aba. As rotas do teste são da página e têm prioridade sobre esta.
      await context.route(
        (url) => url.pathname.startsWith('/v1/'),
        (rota) => {
          semSimulacao.push(`${rota.request().method()} ${new URL(rota.request().url()).pathname}`)
          return rota.abort()
        },
      )
      await usar(undefined)
      expect(semSimulacao, 'pedidos sem simulação').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

type Simulada = { status: number; json?: unknown; cabecalhos?: Record<string, string> }

/** Responde a rota em ordem; a última resposta se repete. Devolve os corpos que chegaram. */
export async function simular(page: Page, endereco: string, ...respostas: Simulada[]) {
  const corpos: unknown[] = []
  await page.route(`**${endereco}`, (rota) => {
    corpos.push(rota.request().postDataJSON())
    const { status, json, cabecalhos } = (respostas.length > 1 ? respostas.shift() : respostas[0]) as Simulada
    return rota.fulfill({ status, json, headers: cabecalhos })
  })
  return corpos
}

export const problema = (status: number, detail: string, codigo?: string): Simulada => ({
  status,
  json: { type: 'about:blank', title: 'Erro', status, detail, codigo },
})
