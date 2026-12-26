import { create } from 'zustand'
import { pedir, type Resposta } from './acesso'

export type Vaga = {
  id: string
  cargo: string
  empresa: string
  fonte: string
  modalidade: 'remoto' | 'hibrido' | 'presencial' | null
  cidade: string | null
  exterior: boolean
  nivel: 'junior' | 'pleno' | 'senior' | null
  url: string
  nova: boolean
  favorita: boolean
  nota: number | null
  encontrada_em: string
}
export type VagaCompleta = Vaga & { descricao: string; salario: string | null }
export type ListaDeVagas = { itens: Vaga[]; total: number; tem_mais: boolean }

export const FILTROS = ['novas', 'todas', 'favoritas', 'com_nota'] as const
export type Filtro = (typeof FILTROS)[number]

type Aberta = { id: string; situacao: 'carregando' | 'pronta' | 'erro' | 'nao-existe'; vaga: VagaCompleta | null }

type Vagas = {
  filtro: Filtro
  situacao: 'carregando' | 'pronta' | 'erro'
  itens: Vaga[]
  temMais: boolean
  /** O "Mostrar mais", que falha sem tirar a lista da tela. */
  mais: 'parado' | 'carregando' | 'erro'
  /** Quantas vagas cada filtro tem. O que falhou ou ainda não veio fica de fora. */
  totais: Partial<Record<Filtro, number>>
  aberta: Aberta | null
  /** A lista do filtro atual e o número dos outros. A lista anterior fica na tela enquanto a nova não chega. */
  buscar(): Promise<Resposta<unknown>>
  filtrar(filtro: Filtro): Promise<Resposta<unknown>>
  mostrarMais(): Promise<Resposta<unknown>>
  /** Só o número de novas, para o menu. */
  contarNovas(): Promise<Resposta<unknown>>
  /** Abre a vaga e, se era nova, conta à API que a pessoa a viu. */
  abrir(id: string): Promise<Resposta<unknown>>
  fechar(): void
  /** Zera tudo, inclusive o que ainda vai responder. */
  esquecer(): void
}

const VAZIA = {
  filtro: 'todas',
  situacao: 'carregando',
  itens: [],
  temMais: false,
  mais: 'parado',
  totais: {},
  aberta: null,
} satisfies Partial<Vagas>

/** Sobe a cada conta esquecida. A resposta pedida antes disso é descartada. */
let geracao = 0
/** Números do último pedido da lista e da vaga aberta. A resposta de um pedido antigo é descartada. */
let pedidoDaLista = 0
let pedidoDaVaga = 0
/** Onde a próxima página começa: a última vaga que a API mandou, mesmo repetida. */
let ultima: string | undefined
/** As leituras da lista e as marcas de vista que estão no ar. */
const lendo = new Set<Promise<unknown>>()
let marcando = 0
/** O que a API já confirmou como visto: uma resposta atrasada não devolve a etiqueta "Nova". */
const vistas = new Set<string>()

const semNova = <T extends Vaga>(vaga: T): T => (vaga.nova && vistas.has(vaga.id) ? { ...vaga, nova: false } : vaga)

export const useVagas = create<Vagas>((set, get) => {
  const guardarTotal = (filtro: Filtro, total: number | undefined) => set(({ totais }) => ({ totais: { ...totais, [filtro]: total } }))

  async function ler(filtro: Filtro, mais = '') {
    // Com uma marca no ar, não dá para saber se o número de novas já conta com ela: vale o que está na tela.
    const incerto = filtro === 'novas' && marcando > 0
    const desta = geracao
    const leitura = pedir<ListaDeVagas>('GET', `/v1/jobs?filtro=${filtro}${mais}`)
    lendo.add(leitura)
    const resposta = await leitura
    lendo.delete(leitura)
    if (resposta.tipo === 'ok' && desta === geracao && !incerto) guardarTotal(filtro, resposta.dados.total)
    return resposta
  }

  async function contar(filtro: Filtro) {
    const desta = geracao
    const resposta = await ler(filtro, '&limite=1')
    if (resposta.tipo !== 'ok' && desta === geracao) guardarTotal(filtro, undefined)
    return resposta
  }

  async function lerLista() {
    const este = ++pedidoDaLista
    const { filtro, situacao } = get()
    set({ mais: 'parado', ...(situacao === 'erro' && { situacao: 'carregando' }) })
    const resposta = await ler(filtro)
    if (este !== pedidoDaLista) return resposta
    if (resposta.tipo === 'ok') {
      const { itens, tem_mais } = resposta.dados
      ultima = itens.at(-1)?.id
      set({ situacao: 'pronta', itens: itens.map(semNova), temMais: tem_mais })
    } else {
      guardarTotal(filtro, undefined)
      set({ situacao: 'erro', itens: [], temMais: false })
    }
    return resposta
  }

  async function marcarVista(id: string): Promise<Resposta<unknown>> {
    const desta = geracao
    // Depois das leituras: assim o número de novas que elas trazem ainda conta esta vaga, e tirar 1 dá certo.
    while (lendo.size) await Promise.all(lendo)
    if (desta !== geracao) return { tipo: 'sem-resposta' }
    marcando++
    const resposta = await pedir<null>('PUT', `/v1/jobs/${id}/seen`)
    if (desta !== geracao) return resposta
    marcando--
    if (resposta.tipo !== 'ok' || vistas.has(id)) return resposta
    vistas.add(id)
    set(({ itens, aberta, totais }) => ({
      itens: itens.map(semNova),
      aberta: aberta?.vaga ? { ...aberta, vaga: semNova(aberta.vaga) } : aberta,
      totais: { ...totais, novas: totais.novas && totais.novas - 1 },
    }))
    return resposta
  }

  return {
    ...VAZIA,
    async buscar() {
      const { filtro } = get()
      for (const outro of FILTROS) if (outro !== filtro) void contar(outro)
      return lerLista()
    },
    async filtrar(filtro) {
      set({ filtro, situacao: 'carregando', itens: [], temMais: false })
      return lerLista()
    },
    async mostrarMais() {
      const este = pedidoDaLista
      const { filtro, mais } = get()
      if (mais === 'carregando') return { tipo: 'sem-resposta' }
      set({ mais: 'carregando' })
      const resposta = await ler(filtro, `&depois=${ultima}`)
      if (este !== pedidoDaLista) return resposta
      if (resposta.tipo !== 'ok') {
        set({ mais: 'erro' })
        return resposta
      }
      const { itens, tem_mais } = resposta.dados
      ultima = itens.at(-1)?.id ?? ultima
      set((antes) => {
        const jaVieram = new Set(antes.itens.map(({ id }) => id))
        return { mais: 'parado', temMais: tem_mais, itens: [...antes.itens, ...itens.filter(({ id }) => !jaVieram.has(id)).map(semNova)] }
      })
      return resposta
    },
    contarNovas: () => contar('novas'),
    async abrir(id) {
      const este = ++pedidoDaVaga
      set({ aberta: { id, situacao: 'carregando', vaga: null } })
      const resposta = await pedir<VagaCompleta>('GET', `/v1/jobs/${id}`)
      if (este !== pedidoDaVaga) return resposta
      if (resposta.tipo !== 'ok') {
        const naoExiste = resposta.tipo === 'recusa' && resposta.status === 404
        set({ aberta: { id, situacao: naoExiste ? 'nao-existe' : 'erro', vaga: null } })
        return resposta
      }
      const vaga = semNova(resposta.dados)
      set({ aberta: { id, situacao: 'pronta', vaga } })
      return vaga.nova ? marcarVista(id) : resposta
    },
    fechar() {
      pedidoDaVaga++
      set({ aberta: null })
    },
    esquecer() {
      geracao++
      pedidoDaLista++
      pedidoDaVaga++
      ultima = undefined
      lendo.clear()
      marcando = 0
      vistas.clear()
      set(VAZIA)
    },
  }
})
