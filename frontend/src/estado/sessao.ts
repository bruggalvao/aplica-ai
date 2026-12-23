import { create } from 'zustand'
import { TEMPO_LIMITE } from './acesso'
import { useConvidados } from './convidados'
import { useIntegracoes } from './integracoes'
import { useLoja } from './loja'
import { abrirPerfil } from './perfil-salvo'
import { useTela } from './tela'

export type Conta = { id: string; email: string; dono: boolean; criada_em: string }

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

// As abas do mesmo navegador dividem o cookie: quem entra ou sai avisa as outras. Navegador antigo pode não ter o canal.
const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('aplicaai:conta')
/** Número do último pedido de conta. A resposta de um pedido antigo é descartada. */
let pedido = 0

export const useSessao = create<Sessao>((set) => ({
  situacao: 'carregando',
  conta: null,
  async carregar() {
    const este = ++pedido
    set({ situacao: 'carregando' })
    try {
      const resposta = await fetch('/v1/account', { signal: AbortSignal.timeout(TEMPO_LIMITE) })
      const conta = resposta.ok ? ((await resposta.json()) as Conta) : null
      if (este !== pedido) return
      if (conta) return set({ situacao: 'dentro', conta })
      set(resposta.status === 401 ? { situacao: 'fora', conta: null } : { situacao: 'erro' })
    } catch {
      if (este === pedido) set({ situacao: 'erro' })
    }
  },
  definirConta(conta) {
    pedido++
    set({ situacao: 'dentro', conta })
    canal?.postMessage(conta.id)
  },
  async sair() {
    const resposta = await fetch('/v1/auth/logout', { method: 'POST', signal: AbortSignal.timeout(TEMPO_LIMITE) }).catch(() => null)
    const saiu = resposta?.ok === true || resposta?.status === 401
    if (saiu) {
      pedido++
      set({ situacao: 'fora', conta: null })
      canal?.postMessage(null)
    }
    return saiu
  },
}))

/** Sem conta aberta, ninguém é dono. */
export const useDono = () => useSessao((s) => s.conta?.dono === true)

/** As lojas de dados voltam ao começo. O perfil salvo continua no aparelho, na chave da conta. */
function esquecerDados() {
  useLoja.setState(useLoja.getInitialState(), true)
  useIntegracoes.setState({ ...useIntegracoes.getInitialState(), ultimoSinal: Date.now() }, true)
  useTela.setState(useTela.getInitialState(), true)
  useConvidados.getState().esquecer()
}

// Outra conta, ou nenhuma: o que a anterior deixou na memória sai junto, por qualquer caminho.
useSessao.subscribe(({ conta }, antes) => {
  if (conta?.id === antes.conta?.id) return
  if (antes.conta) esquecerDados()
  if (conta) useLoja.setState({ contaId: conta.id, perfil: abrirPerfil(conta) })
})

// O aviso nunca diz quem está dentro: os dados saem na hora e a API responde.
if (canal)
  canal.onmessage = ({ data }) => {
    const { situacao, conta, carregar } = useSessao.getState()
    if (situacao !== 'carregando' && data === (conta?.id ?? null)) return
    useSessao.setState({ situacao: 'carregando', conta: null })
    void carregar()
  }
