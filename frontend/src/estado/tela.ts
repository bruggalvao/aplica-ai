import { create } from 'zustand'
import type { Etapa } from '@/dominio/tipos'
import { irPara } from './rota'

type Modal = { tipo: 'candidatura'; id: string } | { tipo: 'nova' }

type Tela = {
  modal: Modal | null
  aberto: boolean
  origem: HTMLElement | null
  etapa: Etapa | 'todas'
  abrir(modal: Modal, origem?: HTMLElement | null): void
  fechar(): void
  filtrarEtapa(etapa: Etapa | 'todas'): void
  verEtapa(etapa: Etapa): void
}

export const useTela = create<Tela>((set) => ({
  modal: null,
  aberto: false,
  origem: null,
  etapa: 'todas',
  abrir: (modal, origem = null) => set({ modal, origem, aberto: true }),
  fechar: () => set({ aberto: false }),
  filtrarEtapa: (etapa) => set({ etapa }),
  verEtapa(etapa) {
    set({ etapa })
    irPara('candidaturas')
  },
}))
