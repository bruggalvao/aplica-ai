import { create } from 'zustand'
import { useLoja } from './loja'

export type Conta = { id: string; usuario: string; nome: string; foto_url: string | null; criada_em: string }

export const ENDERECO_DE_ENTRADA = '/v1/auth/discord'
const TEMPO_LIMITE = 10_000

type Sessao = {
  situacao: 'carregando' | 'dentro' | 'fora' | 'erro'
  conta: Conta | null
  carregar(): Promise<void>
  sair(): Promise<void>
}

export const useSessao = create<Sessao>((set) => ({
  situacao: 'carregando',
  conta: null,
  async carregar() {
    set({ situacao: 'carregando' })
    try {
      const resposta = await fetch('/v1/account', { signal: AbortSignal.timeout(TEMPO_LIMITE) })
      if (resposta.status === 401) return set({ situacao: 'fora', conta: null })
      if (!resposta.ok) return set({ situacao: 'erro' })
      set({ situacao: 'dentro', conta: (await resposta.json()) as Conta })
    } catch {
      set({ situacao: 'erro' })
    }
  },
  async sair() {
    const resposta = await fetch('/v1/auth/logout', { method: 'POST', signal: AbortSignal.timeout(TEMPO_LIMITE) }).catch(() => null)
    if (resposta?.ok || resposta?.status === 401) return set({ situacao: 'fora', conta: null })
    useLoja.getState().avisar({ texto: 'Não deu para sair. Tente de novo' })
  },
}))
