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

const cargo = (area: string, nome: string, ...parecidos: string[]) => ({
  id: nome.toLowerCase().replaceAll(' ', '-'),
  nome,
  area,
  nomes: [nome, ...parecidos],
})
/** Um pedaço da lista da API, comprido o bastante para rolar no painel. */
export const CARGOS = [
  cargo('desenvolvimento', 'Engenheiro de Software', 'Software Engineer'),
  ...['Backend', 'Frontend', 'Full Stack', 'Mobile', 'Android', 'iOS', 'Python', 'Java', 'React', 'PHP'].map((nome) =>
    cargo('desenvolvimento', `Desenvolvedor ${nome}`, `${nome} Developer`),
  ),
  cargo('dados', 'Engenheiro de Dados', 'Data Engineer'),
  cargo('dados', 'Cientista de Dados', 'Data Scientist'),
  cargo('dados', 'ML Engineer', 'Machine Learning Engineer'),
  cargo('gestao', 'Tech Lead', 'Líder Técnico'),
  cargo('gestao', 'Gerente de Projetos', 'Project Manager'),
  cargo('gestao', 'Diretor', 'CTO'),
]

/** O que a API responde a quem nunca salvou. */
export const NUNCA_SALVO = {
  cargos: [] as string[],
  cargos_proprios: [] as string[],
  niveis: [] as string[],
  modalidades: [] as string[],
  aceita_exterior: false,
  cidade: '',
  horarios: [8, 18],
  salvo_em: null as string | null,
}
export const SALVO = {
  cargos: ['engenheiro-de-dados', 'ml-engineer', 'tech-lead'],
  cargos_proprios: ['Analista de Fraude'],
  niveis: ['pleno', 'senior'],
  modalidades: ['remoto', 'hibrido'],
  aceita_exterior: true,
  cidade: 'São Paulo, SP',
  horarios: [8, 18],
  salvo_em: '2026-12-25T12:00:00Z',
}

/** Guarda o perfil como a API: o que chega no PUT é o que o GET devolve depois. `salvos` são os corpos do PUT. */
export async function simularPerfil(page: Page, inicial = NUNCA_SALVO) {
  const guardado = { perfil: inicial, salvos: [] as unknown[] }
  await simular(page, '/v1/roles', { status: 200, json: { cargos: CARGOS } })
  await page.route('**/v1/profile', async (rota) => {
    if (rota.request().method() === 'PUT') {
      // Demora um pouco, como de verdade: sem isso, a resposta às vezes chega entre os dois toques de um toque duplo.
      await new Promise((pronto) => setTimeout(pronto, 200))
      const corpo = rota.request().postDataJSON()
      guardado.salvos.push(corpo)
      guardado.perfil = { ...corpo, salvo_em: SALVO.salvo_em }
    }
    return rota.fulfill({ status: 200, json: guardado.perfil })
  })
  return guardado
}
