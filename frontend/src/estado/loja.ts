import { create } from 'zustand'

export type Aviso = {
  texto: string
  desfazer?: () => void
  erro?: boolean
  /** Leva o foco ao "Desfazer": quem usa teclado não chegaria a ele a tempo. */
  focar?: boolean
}
type Loja = {
  aviso: Aviso | null
  /** Quantos avisos já houve: um aviso igual ao anterior também é novo. */
  numero: number
  avisar(aviso: Aviso | null): void
}

export const useLoja = create<Loja>((set) => ({
  aviso: null,
  numero: 0,

  avisar: (aviso) => set(({ numero }) => ({ aviso, numero: numero + 1 })),
}))
