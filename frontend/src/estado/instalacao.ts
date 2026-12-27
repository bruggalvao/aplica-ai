import { create } from 'zustand'
import { useConsulta } from '@/lib/tela'

/** O `beforeinstallprompt`: o navegador deixa instalar, e cada evento abre a confirmação uma vez só. */
type Pedido = Event & { prompt(): Promise<unknown>; userChoice: Promise<unknown> }

type Instalacao = {
  pedido: Pedido | null
  /** Abre a confirmação do navegador e espera a resposta. */
  instalar(): Promise<void>
}

let usado: Pedido | null = null

/**
 * Se dá para instalar o app neste aparelho. É do aparelho, não da conta: fica fora de `esquecerDados()` de propósito,
 * porque o navegador não repete o aviso para quem entra depois. Nada disto é gravado.
 */
export const useInstalacao = create<Instalacao>((set, get) => ({
  pedido: null,
  async instalar() {
    const { pedido } = get()
    if (!pedido || pedido === usado) return
    usado = pedido
    try {
      await pedido.prompt()
      await pedido.userChoice
    } catch {
      // O navegador não abriu a confirmação: este evento não serve mais.
    }
    // Um evento novo pode ter chegado enquanto a pessoa decidia.
    if (get().pedido === pedido) set({ pedido: null })
  },
}))

/** Chamado uma vez, antes de o React montar. */
export function ouvirInstalacao() {
  addEventListener('beforeinstallprompt', (evento) => {
    // Sem isto, o Chrome mostra o próprio convite por cima da tela.
    evento.preventDefault()
    useInstalacao.setState({ pedido: evento as Pedido })
  })
  addEventListener('appinstalled', () => useInstalacao.setState({ pedido: null }))
}

/** `navegador`: a confirmação dele. `passos`: iPhone e iPad, onde só a pessoa instala. `null`: já é o app, ou não dá. */
export function useComoInstalar(): 'navegador' | 'passos' | null {
  const comoApp = useConsulta('(display-mode: standalone)')
  const pedido = useInstalacao((s) => s.pedido)
  // Só existe no iPhone e no iPad.
  const { standalone } = navigator as Navigator & { standalone?: boolean }
  if (comoApp || standalone) return null
  if (pedido) return 'navegador'
  return standalone === undefined ? null : 'passos'
}
