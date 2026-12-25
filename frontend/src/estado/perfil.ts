import { create } from 'zustand'
import type { Cargo } from '@/dominio/cargos'
import { pedir, type Resposta } from './acesso'

export type Nivel = 'junior' | 'pleno' | 'senior'
export type Modalidade = 'remoto' | 'hibrido' | 'presencial'
/** O que a pessoa procura. Salvar manda tudo de uma vez. */
export type DadosDoPerfil = {
  cargos: string[]
  cargos_proprios: string[]
  niveis: Nivel[]
  modalidades: Modalidade[]
  aceita_exterior: boolean
  cidade: string
  horarios: number[]
}
export type Perfil = DadosDoPerfil & { salvo_em: string | null }

type Loja = {
  situacao: 'carregando' | 'pronta' | 'erro'
  perfil: Perfil | null
  /** A lista pronta, igual para todos. */
  cargos: Cargo[]
  buscar(): Promise<Resposta<unknown>>
  salvar(dados: DadosDoPerfil): Promise<Resposta<Perfil>>
  /** Zera tudo, inclusive o que ainda vai responder. */
  esquecer(): void
}

const VAZIA = { situacao: 'carregando', perfil: null, cargos: [] } satisfies Partial<Loja>
/** Número do último pedido. A resposta de um pedido antigo é descartada. */
let pedido = 0
/** A gravação em andamento. Ler antes de ela terminar traria o perfil velho. */
let gravacao: Promise<unknown> = Promise.resolve()

export const usePerfil = create<Loja>((set) => ({
  ...VAZIA,
  async buscar() {
    const este = ++pedido
    set(VAZIA)
    await gravacao
    if (este !== pedido) return { tipo: 'sem-resposta' }
    const [perfil, lista] = await Promise.all([pedir<Perfil>('GET', '/v1/profile'), pedir<{ cargos: Cargo[] }>('GET', '/v1/roles')])
    const pronta = perfil.tipo === 'ok' && lista.tipo === 'ok'
    if (este === pedido) set(pronta ? { situacao: 'pronta', perfil: perfil.dados, cargos: lista.dados.cargos } : { situacao: 'erro' })
    return perfil.tipo === 'ok' ? lista : perfil
  },
  async salvar(dados) {
    const este = pedido
    const envio = pedir<Perfil>('PUT', '/v1/profile', dados, false)
    gravacao = envio
    const resposta = await envio
    if (este === pedido && resposta.tipo === 'ok') set({ perfil: resposta.dados })
    return resposta
  },
  esquecer() {
    pedido++
    gravacao = Promise.resolve()
    set(VAZIA)
  },
}))

export const precisaDeCidade = ({ modalidades }: DadosDoPerfil) => modalidades.some((m) => m !== 'remoto')

export type ErrosDoPerfil = Partial<Record<keyof DadosDoPerfil, string>>

/** O que falta para salvar, com os textos da API. */
export function oQueFalta(dados: DadosDoPerfil): ErrosDoPerfil {
  const erros: ErrosDoPerfil = {}
  if (dados.cargos.length + dados.cargos_proprios.length === 0) erros.cargos = 'Escolha ou escreva pelo menos um cargo.'
  if (dados.niveis.length === 0) erros.niveis = 'Escolha pelo menos um nível.'
  if (precisaDeCidade(dados) && !dados.cidade.trim()) erros.cidade = 'Diga a cidade para vagas híbridas ou presenciais.'
  if (dados.modalidades.length === 0) erros.modalidades = 'Escolha pelo menos uma modalidade.'
  if (dados.horarios[0] === dados.horarios[1]) erros.horarios = 'Os dois horários são iguais.'
  return erros
}

/**
 * Antes da API, o perfil ficava no aparelho, com nome e currículo. Sai o de todas as contas.
 * `fastapply:perfil` é do FastApply, que pode dividir o armazenamento: nunca é lido nem apagado.
 */
export function apagarPerfilDoAparelho() {
  try {
    for (const chave of Object.keys(localStorage)) if (chave.startsWith('aplicaai:perfil')) localStorage.removeItem(chave)
  } catch {
    // Armazenamento bloqueado: não há o que apagar.
  }
}
