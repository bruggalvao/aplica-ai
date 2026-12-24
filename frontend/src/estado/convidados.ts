import { create } from 'zustand'
import { pedir, type Resposta } from './acesso'
import type { Conta } from './sessao'

/** Um convite que ainda vale. A lista nunca traz o link: ele só vem na resposta de quem o gerou. */
export type Convite = { id: string; email: string; criado_em: string; expira_em: string }
/** A resposta de quem acabou de gerar. O link não passa pela loja. */
export type ConviteNovo = Convite & { link: string }
export type Pessoa = Conta & { bloqueada: boolean }
type Lista = { pessoas: Pessoa[]; convites: Convite[] }

type Convidados = Lista & {
  situacao: 'carregando' | 'pronta' | 'erro'
  /** A lista anterior fica na tela enquanto a nova não chega. */
  buscar(): Promise<Resposta<Lista>>
  /** Zera tudo, inclusive o que ainda vai responder. */
  esquecer(): void
}

const VAZIA = { situacao: 'carregando', pessoas: [], convites: [] } satisfies Partial<Convidados>
/** Número do último pedido da lista. A resposta de um pedido antigo é descartada. */
let pedido = 0

export const useConvidados = create<Convidados>((set, get) => ({
  ...VAZIA,
  async buscar() {
    const este = ++pedido
    if (get().situacao === 'erro') set({ situacao: 'carregando' })
    const resposta = await pedir<Lista>('GET', '/v1/guests')
    if (este === pedido) set(resposta.tipo === 'ok' ? { situacao: 'pronta', ...resposta.dados } : { situacao: 'erro' })
    return resposta
  },
  esquecer() {
    pedido++
    set(VAZIA)
  },
}))
