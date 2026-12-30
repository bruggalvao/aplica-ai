import type { Page } from '@playwright/test'
import { expect, test as publicado } from './publicado'

/**
 * Nenhum pedido sai para uma API de verdade: o que o teste não simular é recusado e derruba o teste.
 * Sem isso, com `E2E_URL`, o pedido chegaria à API daquele endereço.
 */
export const test = publicado.extend<{ semApiDeVerdade: undefined }>({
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

type Vaga = {
  id: string
  cargo: string
  empresa: string
  fonte: string
  modalidade: string | null
  cidade: string | null
  exterior: boolean
  nivel: string | null
  url: string
  nova: boolean
  favorita: boolean
  nota: number | null
  encontrada_em: string
  descricao: string
  salario: string | null
  publicada_em: string | null
  descartada: boolean
  candidatura: object | null
}

export const idDaVaga = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const vaga = (n: number, mais: Partial<Vaga> = {}): Vaga => ({
  id: idDaVaga(n),
  cargo: `Cargo ${n}`,
  empresa: `Empresa ${n}`,
  fonte: 'Gupy',
  modalidade: 'remoto',
  cidade: null,
  exterior: false,
  nivel: 'pleno',
  url: `https://site-da-vaga.exemplo/vagas/${n}`,
  nova: false,
  favorita: false,
  nota: null,
  encontrada_em: '2026-12-20T12:00:00Z',
  descricao: `Descrição ${n}`,
  salario: null,
  publicada_em: null,
  descartada: false,
  candidatura: null,
  ...mais,
})

/** Lista, abre e guarda as marcas, como a API. `falhas` recusa a marca (`favorite`, `rating` ou `discard`) enquanto estiver lá.
 * Todo mundo que entra no portal faz estes pedidos, por causa do número no menu. */
export async function simularVagas(page: Page, vagas: Vaga[] = []) {
  const guardado = { vagas: vagas.map((v) => ({ ...v })), vistas: [] as string[], marcas: [] as string[], falhas: new Map<string, number>() }
  const serve: Record<string, (v: Vaga) => boolean> = {
    todas: () => true,
    novas: (v) => v.nova,
    favoritas: (v) => v.favorita,
    com_nota: (v) => v.nota !== null,
  }
  await page.route(
    (url) => url.pathname === '/v1/jobs',
    (rota) => {
      const busca = new URL(rota.request().url()).searchParams
      const serveNoFiltro = serve[busca.get('filtro') ?? 'todas'] as (v: Vaga) => boolean
      const doFiltro = guardado.vagas.filter((v) => !v.descartada && !v.candidatura && serveNoFiltro(v))
      // A última recebida pode ter sido descartada depois.
      const ultima = guardado.vagas.findIndex((v) => v.id === busca.get('depois'))
      const inicio = doFiltro.filter((v) => guardado.vagas.indexOf(v) <= ultima).length
      const fim = inicio + Number(busca.get('limite') ?? 20)
      // A descrição e o que vem junto só saem na vaga aberta.
      const itens = doFiltro.slice(inicio, fim).map(({ descricao, salario, publicada_em, descartada, candidatura, ...resumo }) => resumo)
      return rota.fulfill({ status: 200, json: { itens, total: doFiltro.length, tem_mais: fim < doFiltro.length } })
    },
  )
  await page.route('**/v1/jobs/*', (rota) => {
    const achada = guardado.vagas.find((v) => rota.request().url().endsWith(v.id))
    return rota.fulfill(achada ? { status: 200, json: achada } : problema(404, 'Esta vaga não existe.'))
  })
  await page.route('**/v1/jobs/*/seen', (rota) => {
    const id = new URL(rota.request().url()).pathname.split('/')[3] as string
    guardado.vistas.push(id)
    for (const v of guardado.vagas) if (v.id === id) v.nova = false
    return rota.fulfill({ status: 204 })
  })
  await page.route(/\/v1\/jobs\/[^/]+\/(favorite|rating|discard)$/, async (rota) => {
    // Demora um pouco, como de verdade: sem isso, a resposta às vezes chega entre os dois toques de um toque duplo.
    await new Promise((pronto) => setTimeout(pronto, 200))
    const [id, marca] = new URL(rota.request().url()).pathname.split('/').slice(3) as [string, string]
    const metodo = rota.request().method()
    const corpo = rota.request().postDataJSON() as { nota: number } | null
    guardado.marcas.push(`${metodo} ${marca} ${Number(id.slice(-12))}${corpo ? ` ${corpo.nota}` : ''}`)
    const falha = guardado.falhas.get(marca)
    if (falha) return rota.fulfill(problema(falha, 'Não deu.'))
    const achada = guardado.vagas.find((v) => v.id === id)
    if (!achada) return rota.fulfill(problema(404, 'Esta vaga não existe.'))
    if (marca === 'favorite') achada.favorita = metodo === 'PUT'
    if (marca === 'discard') achada.descartada = metodo === 'PUT'
    if (marca === 'rating') achada.nota = corpo?.nota ?? null
    return rota.fulfill({ status: 204 })
  })
  return guardado
}

/** Quem já viu o tutorial de arrastar neste aparelho. Sem isto ele abre no celular quando há vaga na lista, de propósito. */
export const tutorialVisto = (page: Page) => page.addInitScript(() => localStorage.setItem('aplicaai:tutorial-arrastar', '1'))

type VagaGuardada = Pick<Vaga, 'modalidade' | 'cidade' | 'exterior' | 'nivel' | 'url' | 'nota' | 'descricao' | 'salario'> & { id: string | null }
type Candidatura = {
  id: string
  empresa: string
  cargo: string
  plataforma: string
  etapa: string
  historico: { etapa: string; em: number }[]
  enviadaEm: number
  atualizadaEm: number
  arquivada: boolean
  notas: string
  vaga: VagaGuardada | null
}

const DIA = 86_400_000
export const idDaCandidatura = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
/** Enviada há `n` dias. */
export const candidatura = (n: number, mais: Partial<Omit<Candidatura, 'vaga'>> = {}, daVaga: Partial<VagaGuardada> = {}): Candidatura => {
  const { modalidade, cidade, exterior, nivel, url, nota, descricao, salario } = vaga(n)
  const enviadaEm = Date.now() - n * DIA
  return {
    id: idDaCandidatura(n),
    empresa: `Empresa ${n}`,
    cargo: `Cargo ${n}`,
    plataforma: 'Gupy',
    etapa: 'enviada',
    historico: [{ etapa: 'enviada', em: enviadaEm }],
    enviadaEm,
    atualizadaEm: enviadaEm,
    arquivada: false,
    notas: '',
    vaga: { id: null, modalidade, cidade, exterior, nivel, url, nota, descricao, salario, ...daVaga },
    ...mais,
  }
}
/** A mesma, em entrevista desde ontem. */
export const emEntrevista = (n: number, daVaga: Partial<VagaGuardada> = {}) => {
  const base = candidatura(n, {}, daVaga)
  const em = Date.now() - DIA
  return { ...base, etapa: 'entrevista', atualizadaEm: em, historico: [...base.historico, { etapa: 'entrevista', em }] }
}

/** Lista, abre e muda a etapa, como a API. `falhas` recusa o `PATCH` ou o `DELETE` enquanto estiver lá.
 * Só existe a volta da etapa: sem `simularMarcas`, apagar a candidatura não tem simulação e derruba o teste. */
export async function simularCandidaturas(page: Page, candidaturas: Candidatura[] = []) {
  const guardado = { candidaturas: structuredClone(candidaturas), mudancas: [] as string[], falhas: new Map<string, number>() }
  const achar = (url: string) => guardado.candidaturas.find((c) => c.id === new URL(url).pathname.split('/')[3])
  await page.route(
    (url) => url.pathname === '/v1/applications',
    (rota) => {
      const busca = new URL(rota.request().url()).searchParams
      const [pagina, limite] = [Number(busca.get('pagina') ?? 1), Number(busca.get('limite') ?? 20)]
      const doGrupo = guardado.candidaturas.filter((c) => c.etapa === busca.get('etapa')).toSorted((a, b) => b.enviadaEm - a.enviadaEm)
      const dados = doGrupo.slice((pagina - 1) * limite, pagina * limite).map((c) => ({ ...c, vaga: c.vaga && { ...c.vaga, descricao: undefined } }))
      const total = doGrupo.length
      return rota.fulfill({ status: 200, json: { dados, pagina, limite, quantidade: dados.length, total, totalPaginas: Math.ceil(total / limite) } })
    },
  )
  await page.route('**/v1/applications/*', (rota) => {
    // Só a leitura: qualquer outro método aqui apagaria ou trocaria a candidatura.
    if (rota.request().method() !== 'GET') return rota.fallback()
    const achada = achar(rota.request().url())
    return rota.fulfill(achada ? { status: 200, json: achada } : problema(404, 'Esta candidatura não existe.'))
  })
  await page.route(/\/v1\/applications\/[^/]+\/(stage|stages\/\d+)$/, async (rota) => {
    // Demora um pouco, como de verdade: sem isso, a resposta às vezes chega entre os dois toques de um toque duplo.
    await new Promise((pronto) => setTimeout(pronto, 200))
    const metodo = rota.request().method()
    const achada = achar(rota.request().url())
    if (!achada) return rota.fulfill(problema(404, 'Esta candidatura não existe.'))
    guardado.mudancas.push(`${metodo} ${Number(achada.id.slice(-12))}`)
    const falha = guardado.falhas.get(metodo)
    if (falha) return rota.fulfill(problema(falha, 'Não deu.'))
    if (metodo === 'PATCH') {
      const { etapa, atualizadaEm } = rota.request().postDataJSON() as { etapa: string; atualizadaEm: number }
      if (atualizadaEm !== achada.atualizadaEm) return rota.fulfill(problema(409, 'Mudou em outro lugar.'))
      achada.historico.push({ etapa, em: Date.now() })
    } else {
      if (
        !rota
          .request()
          .url()
          .endsWith(`/${achada.historico.at(-1)?.em}`)
      )
        return rota.fulfill(problema(409, 'Não é a última.'))
      achada.historico.pop()
    }
    achada.etapa = achada.historico.at(-1)?.etapa ?? 'enviada'
    achada.atualizadaEm = Date.now()
    return rota.fulfill({ status: 200, json: achada })
  })
  return guardado
}

/**
 * Vagas e Candidaturas com o mesmo estado, como na API: marcar tira a vaga de uma e põe na outra, e corrigir faz o contrário.
 * `pedidos` são os que marcam ou apagam. `falhas` recusa o `PUT`, o `DELETE` ou a leitura das `interviews` enquanto estiver lá.
 */
export async function simularMarcas(page: Page, vagas: Vaga[] = [], candidaturas: Candidatura[] = []) {
  const deVagas = await simularVagas(page, vagas)
  const deCandidaturas = await simularCandidaturas(page, candidaturas)
  for (const c of deCandidaturas.candidaturas) {
    const dela = deVagas.vagas.find((v) => v.id === c.vaga?.id)
    if (dela) dela.candidatura = { id: c.id, etapa: c.etapa }
  }
  const guardado = { vagas: deVagas.vagas, deCandidaturas, entrevistas: [] as object[], pedidos: [] as string[], falhas: new Map<string, number>() }
  await page.route('**/v1/jobs/*/application', async (rota) => {
    // Demora um pouco, como de verdade: sem isso, a resposta às vezes chega entre os dois toques de um toque duplo.
    await new Promise((pronto) => setTimeout(pronto, 200))
    const metodo = rota.request().method()
    const n = Number(new URL(rota.request().url()).pathname.split('/')[3]?.slice(-12))
    guardado.pedidos.push(`${metodo} ${n}`)
    const falha = guardado.falhas.get(metodo)
    if (falha) return rota.fulfill(problema(falha, 'Não deu.'))
    const achada = guardado.vagas.find((v) => v.id === idDaVaga(n))
    if (!achada) return rota.fulfill(problema(404, 'Esta vaga não existe.'))
    const outras = deCandidaturas.candidaturas.filter((c) => c.vaga?.id !== achada.id)
    if (metodo === 'PUT') {
      const nova = candidatura(n, { enviadaEm: Date.now(), historico: [{ etapa: 'enviada', em: Date.now() }] }, { id: achada.id, nota: achada.nota })
      outras.push(nova)
      Object.assign(achada, { candidatura: { id: nova.id, etapa: 'enviada' }, descartada: false })
    } else achada.candidatura = null
    deCandidaturas.candidaturas = outras
    return rota.fulfill({ status: 204 })
  })
  await page.route('**/v1/applications/*/interviews', (rota) => {
    const falha = guardado.falhas.get('interviews')
    return rota.fulfill(falha ? problema(falha, 'Não deu.') : { status: 200, json: guardado.entrevistas })
  })
  return guardado
}
