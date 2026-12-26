import { create } from 'zustand'
import { pedir, type Resposta } from './acesso'
import type { Vaga } from './vagas'

export type Etapa = 'enviada' | 'entrevista' | 'triagem' | 'tecnica' | 'final' | 'oferta' | 'recusada'
/** A cópia da vaga, como ela era quando a pessoa se candidatou. Só a nota é a de agora. */
export type VagaGuardada = Pick<Vaga, 'url' | 'modalidade' | 'cidade' | 'exterior' | 'nivel' | 'nota'> & {
  /** `null` quando a vaga já saiu do banco. */
  id: string | null
  salario: string | null
  /** Só vem com a candidatura aberta. */
  descricao?: string
}
export type Candidatura = {
  id: string
  empresa: string
  cargo: string
  plataforma: string
  etapa: Etapa
  historico: { etapa: Etapa; em: number }[]
  enviadaEm: number
  atualizadaEm: number
  arquivada: boolean
  notas: string
  /** `null` na candidatura criada à mão, pela API. */
  vaga: VagaGuardada | null
}
export type ListaDeCandidaturas = { dados: Candidatura[]; total: number; totalPaginas: number }

export const GRUPOS = ['enviada', 'entrevista'] as const
export type Grupo = (typeof GRUPOS)[number]
export type DoGrupo = {
  situacao: 'carregando' | 'pronta' | 'erro'
  itens: Candidatura[]
  total: number
  /** O "Mostrar mais", que falha sem tirar o grupo da tela. */
  mais: 'parado' | 'carregando' | 'erro'
}
type Aberta = { id: string; situacao: 'carregando' | 'pronta' | 'erro' | 'nao-existe'; candidatura: Candidatura | null }

type Candidaturas = Record<Grupo, DoGrupo> & {
  aberta: Aberta | null
  /** O começo de um grupo. O que já está na tela fica até a resposta chegar. */
  buscar(grupo: Grupo): Promise<Resposta<unknown>>
  mostrarMais(grupo: Grupo): Promise<Resposta<unknown>>
  abrir(id: string): Promise<Resposta<unknown>>
  fechar(): void
  /** Põe a candidatura no grupo da etapa dela, acerta os números e atualiza a aberta. `de` é a etapa em que a tela a tinha. */
  colocar(candidatura: Candidatura, de: Etapa): void
  /** A API disse que a candidatura não existe mais. */
  sumiu(id: string, de?: Etapa): void
  /** Zera tudo, inclusive o que ainda vai responder. */
  esquecer(): void
}

const POR_PAGINA = 20
const VAZIO: DoGrupo = { situacao: 'carregando', itens: [], total: 0, mais: 'parado' }

/**
 * A página que tem a próxima candidatura do grupo, com `naTela` já carregadas. Um cartão que muda de grupo desloca as páginas:
 * por isso a conta sai do que está na tela. Cada `passo` vai uma adiante e, depois da última, recomeça da primeira.
 */
export const paginaAPedir = (naTela: number, total: number, passo = 0) =>
  ((Math.floor(naTela / POR_PAGINA) + passo) % Math.max(1, Math.ceil(total / POR_PAGINA))) + 1

/** Da enviada mais nova para a mais antiga, como na API. */
const maisNova = (a: Candidatura, b: Candidatura) => b.enviadaEm - a.enviadaEm

/** O grupo com a candidatura no lugar dela. Se o lugar for depois do que está carregado, ela vem com o "Mostrar mais". */
export function encaixar(itens: Candidatura[], nova: Candidatura, total: number) {
  const lugar = itens.findIndex((outra) => maisNova(nova, outra) <= 0)
  if (lugar >= 0) return itens.toSpliced(lugar, 0, nova)
  return itens.length + 1 < total ? itens : [...itens, nova]
}

/** Sobe a cada conta esquecida. A resposta pedida antes disso é descartada. */
let geracao = 0
/** Números do último pedido de cada grupo e da candidatura aberta. A resposta de um pedido antigo é descartada. */
const pedidos: Record<Grupo, number> = { enviada: 0, entrevista: 0 }
let pedidoDaAberta = 0
/** As mudanças de etapa no ar, e quantas já houve. */
const gravando = new Set<Promise<unknown>>()
let mudancas = 0

/** Avisa que os grupos só estão certos na API quando `gravacao` terminar. */
export function aguardar(gravacao: Promise<unknown>) {
  mudancas++
  gravando.add(gravacao)
  void gravacao.then(() => gravando.delete(gravacao))
}

/** Lê com as etapas já gravadas e lê de novo se uma mudou no meio: uma resposta antiga nunca devolve o cartão ao grupo de antes. */
async function lerPagina(grupo: Grupo, pagina: () => number): Promise<Resposta<ListaDeCandidaturas>> {
  const desta = geracao
  for (;;) {
    while (gravando.size) await Promise.all(gravando)
    if (desta !== geracao) return { tipo: 'sem-resposta' }
    const antes = mudancas
    const resposta = await pedir<ListaDeCandidaturas>('GET', `/v1/applications?etapa=${grupo}&limite=${POR_PAGINA}&pagina=${pagina()}`)
    if (resposta.tipo !== 'ok' || desta !== geracao || antes === mudancas) return resposta
  }
}

export const useCandidaturas = create<Candidaturas>((set, get) => {
  const mudarGrupo = (grupo: Grupo, mudanca: Partial<DoGrupo>) => set((s) => ({ [grupo]: { ...s[grupo], ...mudanca } }))

  /** Tira do grupo em que estava e, com `candidatura`, põe no da etapa dela. */
  function mover(id: string, candidatura: Candidatura | null, de?: Etapa) {
    set((s) => {
      // Fora da tela, só pode estar no que ainda não foi carregado: com o grupo inteiro na tela, ela já tinha saído do número.
      const falta = (grupo: Grupo) => grupo === de && s[grupo].itens.length < s[grupo].total
      const onde = GRUPOS.find((grupo) => s[grupo].itens.some((c) => c.id === id)) ?? GRUPOS.find(falta)
      const ajustar = (grupo: Grupo): DoGrupo => {
        const antes = s[grupo]
        if (antes.situacao !== 'pronta') return antes
        const entra = candidatura?.etapa === grupo && !candidatura.arquivada
        const total = Math.max(0, antes.total - Number(grupo === onde)) + Number(entra)
        const itens = antes.itens.filter((c) => c.id !== id)
        return { ...antes, total, itens: entra ? encaixar(itens, candidatura, total) : itens }
      }
      return { enviada: ajustar('enviada'), entrevista: ajustar('entrevista') }
    })
  }

  return {
    enviada: VAZIO,
    entrevista: VAZIO,
    aberta: null,
    async buscar(grupo) {
      const este = ++pedidos[grupo]
      mudarGrupo(grupo, { mais: 'parado', ...(get()[grupo].situacao === 'erro' && { situacao: 'carregando' }) })
      const resposta = await lerPagina(grupo, () => 1)
      if (este !== pedidos[grupo]) return resposta
      if (resposta.tipo === 'ok') mudarGrupo(grupo, { situacao: 'pronta', itens: resposta.dados.dados, total: resposta.dados.total })
      else mudarGrupo(grupo, { ...VAZIO, situacao: 'erro' })
      return resposta
    },
    async mostrarMais(grupo) {
      const este = pedidos[grupo]
      if (get()[grupo].mais === 'carregando') return { tipo: 'sem-resposta' }
      mudarGrupo(grupo, { mais: 'carregando' })
      for (let passo = 0; ; passo++) {
        const resposta = await lerPagina(grupo, () => paginaAPedir(get()[grupo].itens.length, get()[grupo].total, passo))
        if (este !== pedidos[grupo]) return resposta
        if (resposta.tipo !== 'ok') {
          mudarGrupo(grupo, { mais: 'erro' })
          return resposta
        }
        const { dados, total, totalPaginas } = resposta.dados
        const { itens } = get()[grupo]
        const jaVieram = new Set(itens.map(({ id }) => id))
        const novas = dados.filter(({ id }) => !jaVieram.has(id))
        // Mudaram em outro aparelho: a que falta está em outra página.
        if (!novas.length && itens.length < total && passo < totalPaginas) {
          mudarGrupo(grupo, { total })
          continue
        }
        // Olhou todas e não achou: não há mais o que mostrar.
        mudarGrupo(grupo, { mais: 'parado', itens: [...itens, ...novas].sort(maisNova), total: novas.length ? total : itens.length })
        return resposta
      }
    },
    async abrir(id) {
      const este = ++pedidoDaAberta
      set({ aberta: { id, situacao: 'carregando', candidatura: null } })
      const resposta = await pedir<Candidatura>('GET', `/v1/applications/${id}`)
      if (este !== pedidoDaAberta) return resposta
      const naoExiste = resposta.tipo === 'recusa' && resposta.status === 404
      if (naoExiste) mover(id, null)
      set({
        aberta:
          resposta.tipo === 'ok'
            ? { id, situacao: 'pronta', candidatura: resposta.dados }
            : { id, situacao: naoExiste ? 'nao-existe' : 'erro', candidatura: null },
      })
      return resposta
    },
    fechar() {
      pedidoDaAberta++
      set({ aberta: null })
    },
    colocar(candidatura, de) {
      mover(candidatura.id, candidatura, de)
      set(({ aberta }) => {
        if (aberta?.candidatura?.id !== candidatura.id) return {}
        // Só a leitura da aberta traz a descrição.
        const vaga = candidatura.vaga && { ...aberta.candidatura.vaga, ...candidatura.vaga }
        return { aberta: { ...aberta, candidatura: { ...candidatura, vaga } } }
      })
    },
    sumiu: (id, de) => mover(id, null, de),
    esquecer() {
      geracao++
      for (const grupo of GRUPOS) pedidos[grupo]++
      pedidoDaAberta++
      gravando.clear()
      set({ enviada: VAZIO, entrevista: VAZIO, aberta: null })
    },
  }
})
