import { create } from 'zustand'
import type { Etapa } from '@/dominio/tipos'

type Modal = { tipo: 'candidatura'; id: string }

type Tela = {
  modal: Modal | null
  aberto: boolean
  origem: HTMLElement | null
  etapa: Etapa | 'todas'
  abrir(modal: Modal, origem?: HTMLElement | null): void
  fechar(): void
  filtrarEtapa(etapa: Etapa | 'todas'): void
}

export const useTela = create<Tela>((set) => ({
  modal: null,
  aberto: false,
  origem: null,
  etapa: 'todas',
  abrir: (modal, origem = null) => set({ modal, origem, aberto: true }),
  fechar: () => set({ aberto: false }),
  filtrarEtapa: (etapa) => set({ etapa }),
}))
