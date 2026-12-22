import { create } from 'zustand'
import { type ContaDoRobo, type Contas, TETO_SEGURO } from '@/dominio/robo'
import { useLoja } from './loja'

export const LEMBRETES = ['10', '30', '60'] as const
export type Lembrete = (typeof LEMBRETES)[number]

type Google = { conectado: boolean; enviarEntrevistas: boolean; lerConvites: boolean; lembrete: Lembrete; sincronizadoEm: number | null }

type Integracoes = {
  roboConectado: boolean
  ultimoSinal: number
  contas: Contas
  google: Google
  conectarRobo(): void
  desconectarRobo(): void
  receberSinal(): void
  religarConta(conta: ContaDoRobo): void
  mudarTeto(conta: ContaDoRobo, teto: number): void
  conectarGoogle(): void
  desconectarGoogle(): void
  ajustarGoogle(mudanca: Partial<Pick<Google, 'enviarEntrevistas' | 'lerConvites' | 'lembrete'>>): void
  sincronizarGoogle(): void
}

const GOOGLE_DESLIGADO: Google = { conectado: false, enviarEntrevistas: true, lerConvites: false, lembrete: '30', sincronizadoEm: null }
const avisar = (texto: string) => useLoja.getState().avisar({ texto })

export const useIntegracoes = create<Integracoes>((set) => ({
  roboConectado: true,
  ultimoSinal: Date.now(),
  contas: { LinkedIn: { logada: true, teto: TETO_SEGURO }, Gupy: { logada: false, teto: TETO_SEGURO } },
  google: GOOGLE_DESLIGADO,

  conectarRobo() {
    set({ roboConectado: true, ultimoSinal: Date.now() })
    avisar('Robô conectado')
  },
  desconectarRobo() {
    set({ roboConectado: false })
    avisar('Robô desconectado')
  },
  receberSinal: () => set({ ultimoSinal: Date.now() }),
  religarConta(conta) {
    set(({ contas }) => ({ contas: { ...contas, [conta]: { ...contas[conta], logada: true } } }))
    avisar(`${conta} conectada de novo`)
  },
  mudarTeto: (conta, teto) => set(({ contas }) => ({ contas: { ...contas, [conta]: { ...contas[conta], teto: Math.min(TETO_SEGURO, Math.max(0, teto)) } } })),

  conectarGoogle() {
    set(({ google }) => ({ google: { ...google, conectado: true, sincronizadoEm: Date.now() } }))
    avisar('Google Agenda conectada')
  },
  desconectarGoogle() {
    set({ google: GOOGLE_DESLIGADO })
    avisar('Google Agenda desconectada')
  },
  ajustarGoogle: (mudanca) => set(({ google }) => ({ google: { ...google, ...mudanca } })),
  sincronizarGoogle: () => set(({ google }) => ({ google: { ...google, sincronizadoEm: Date.now() } })),
}))

export const useRoboAtivo = () => {
  const conectado = useIntegracoes((s) => s.roboConectado)
  const ligado = useLoja((s) => s.roboLigado)
  return conectado && ligado
}
