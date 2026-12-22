import { create } from 'zustand'
import { useIntegracoes } from './integracoes'
import { lerPerfil, useLoja } from './loja'
import { useTela } from './tela'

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

/** As lojas de dados voltam ao começo. O perfil é relido do aparelho, onde continua salvo. */
function esquecerDados() {
  useLoja.setState({ ...useLoja.getInitialState(), perfil: lerPerfil() }, true)
  useIntegracoes.setState({ ...useIntegracoes.getInitialState(), ultimoSinal: Date.now() }, true)
  useTela.setState(useTela.getInitialState(), true)
}

// Outra conta, ou nenhuma: o que a anterior deixou na memória sai junto, por qualquer caminho.
useSessao.subscribe(({ conta }, antes) => {
  if (antes.conta && conta?.id !== antes.conta.id) esquecerDados()
})
