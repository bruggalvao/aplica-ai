import { create } from 'zustand'

export type Aviso = { texto: string; desfazer?: () => void }
type Loja = {
  aviso: Aviso | null
  avisar(aviso: Aviso | null): void
}

export const useLoja = create<Loja>((set) => ({
  aviso: null,

  avisar: (aviso) => set({ aviso }),
}))
