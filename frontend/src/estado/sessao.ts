import { create } from 'zustand'
import { type Resposta, TEMPO_LIMITE } from './acesso'
import { useCandidaturas } from './candidaturas'
import { useConvidados } from './convidados'
import { useLoja } from './loja'
import { apagarPerfilDoAparelho, usePerfil } from './perfil'
import { usePergunta } from './pergunta'
import { useVagas } from './vagas'

export type Conta = { id: string; email: string; dono: boolean; criada_em: string }

export const FALHA_AO_SAIR = 'Não deu para sair. Tente de novo'

type Sessao = {
  situacao: 'carregando' | 'dentro' | 'fora' | 'erro'
  conta: Conta | null
  /** A senha acabou de ser trocada por um link. Fica aqui porque as outras lojas zeram com a conta; some ao entrar. */
  senhaSalva: boolean
  /** A conta acabou de ser excluída nesta aba. Segue a regra de `senhaSalva`. */
  contaExcluida: boolean
  carregar(): Promise<void>
  /** A conta que acabou de entrar ou de ser criada: a API já mandou o cookie. */
  definirConta(conta: Conta): void
  /** `false` quando a API não confirmou a saída. */
  sair(): Promise<boolean>
  /** A API confirmou a exclusão, e a sessão acabou junto. */
  sairExcluida(): void
}

// As abas do mesmo navegador dividem o cookie: quem entra ou sai avisa as outras. Navegador antigo pode não ter o canal.
const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('aplicaai:conta')
/** Número do último pedido de conta. A resposta de um pedido antigo é descartada. */
let pedido = 0

export const useSessao = create<Sessao>((set, get) => ({
  situacao: 'carregando',
  conta: null,
  senhaSalva: false,
  contaExcluida: false,
  async carregar() {
    const este = ++pedido
    set({ situacao: 'carregando' })
    try {
      const resposta = await fetch('/v1/account', { signal: AbortSignal.timeout(TEMPO_LIMITE) })
      const conta = resposta.ok ? ((await resposta.json()) as Conta) : null
      if (este !== pedido) return
      if (conta) {
        // A troca encerra as sessões da conta do link: quem continua dentro está em outra.
        const { senhaSalva } = get()
        set({ situacao: 'dentro', conta, senhaSalva: false, contaExcluida: false })
        if (senhaSalva) useLoja.getState().avisar({ texto: 'Senha nova salva. Você continua em outra conta.' })
        return
      }
      set(resposta.status === 401 ? { situacao: 'fora', conta: null } : { situacao: 'erro' })
    } catch {
      if (este === pedido) set({ situacao: 'erro' })
    }
  },
  definirConta(conta) {
    pedido++
    set({ situacao: 'dentro', conta, senhaSalva: false, contaExcluida: false })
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
  sairExcluida() {
    pedido++
    set({ situacao: 'fora', conta: null, senhaSalva: false, contaExcluida: true })
    apagarPerfilDoAparelho()
    canal?.postMessage(null)
  },
}))

/** Sem conta aberta, ninguém é dono. */
export const useDono = () => useSessao((s) => s.conta?.dono === true)

/** Sai da conta e avisa quando não deu. */
export async function sairOuAvisar() {
  if (!(await useSessao.getState().sair())) useLoja.getState().avisar({ texto: FALHA_AO_SAIR })
}

/**
 * Faz um pedido em nome de quem está na tela. `null` quando a conta mudou no meio: a resposta não vale mais.
 * Sessão que acabou quem resolve é a sessão.
 */
export async function comAMesmaConta<T>(pedido: () => Promise<Resposta<T>>): Promise<Resposta<T> | null> {
  const conta = useSessao.getState().conta?.id
  const resposta = await pedido()
  if (useSessao.getState().conta?.id !== conta) return null
  if (resposta.tipo === 'recusa' && resposta.status === 401) void useSessao.getState().carregar()
  return resposta
}

/** Como `comAMesmaConta`, mas a sessão que acabou também é `null`: a tela não diz nada, e a sessão leva à entrada. */
export async function comASessao<T>(pedido: () => Promise<Resposta<T>>): Promise<Resposta<T> | null> {
  const resposta = await comAMesmaConta(pedido)
  return resposta?.tipo === 'recusa' && resposta.status === 401 ? null : resposta
}

/** As lojas de dados voltam ao começo. */
function esquecerDados() {
  useLoja.setState(useLoja.getInitialState(), true)
  useConvidados.getState().esquecer()
  usePerfil.getState().esquecer()
  useVagas.getState().esquecer()
  useCandidaturas.getState().esquecer()
  usePergunta.setState({ pergunta: null })
}

// Outra conta, ou nenhuma: o que a anterior deixou na memória sai junto, por qualquer caminho.
useSessao.subscribe(({ conta }, antes) => {
  if (conta?.id === antes.conta?.id) return
  if (antes.conta) esquecerDados()
  if (conta) apagarPerfilDoAparelho()
})

// O aviso nunca diz quem está dentro: os dados saem na hora e a API responde.
if (canal)
  canal.onmessage = ({ data }) => {
    const { situacao, conta, carregar } = useSessao.getState()
    if (situacao !== 'carregando' && data === (conta?.id ?? null)) return
    useSessao.setState({ situacao: 'carregando', conta: null })
    // Entraram por outra aba: não há mais o que avisar aqui.
    if (data) useSessao.setState({ senhaSalva: false, contaExcluida: false })
    void carregar()
  }
