import { create } from 'zustand'

export type Conta = { id: string; usuario: string; nome: string; foto_url: string | null; criada_em: string; email: string | null; dono: boolean }

export const TEMPO_LIMITE = 10_000
export const FALHA_AO_SAIR = 'Não deu para sair. Tente de novo'

type Sessao = {
  situacao: 'carregando' | 'dentro' | 'fora' | 'erro'
  conta: Conta | null
  carregar(): Promise<void>
  /** A conta que acabou de entrar ou de ser criada: a API já mandou o cookie. */
  definirConta(conta: Conta): void
  /** `false` quando a API não confirmou a saída. */
  sair(): Promise<boolean>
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
  definirConta(conta) {
    set({ situacao: 'dentro', conta })
  },
  async sair() {
    const resposta = await fetch('/v1/auth/logout', { method: 'POST', signal: AbortSignal.timeout(TEMPO_LIMITE) }).catch(() => null)
    const saiu = resposta?.ok === true || resposta?.status === 401
    if (saiu) set({ situacao: 'fora', conta: null })
    return saiu
  },
}))
