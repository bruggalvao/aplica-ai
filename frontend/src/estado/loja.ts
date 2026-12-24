import { create } from 'zustand'
import type { Perfil } from '@/dominio/tipos'
import { gravarPerfil, PERFIL_EXEMPLO } from './perfil-salvo'

export type Aviso = { texto: string; desfazer?: () => void }
type Loja = {
  perfil: Perfil
  /** A conta dona do `perfil`. `null` sem conta: aí ele é o de exemplo e não é gravado. */
  contaId: string | null
  aviso: Aviso | null
  salvarPerfil(mudanca: Partial<Perfil>): void
  avisar(aviso: Aviso | null): void
}

export const useLoja = create<Loja>((set, get) => ({
  perfil: PERFIL_EXEMPLO,
  contaId: null,
  aviso: null,

  salvarPerfil(mudanca) {
    const { contaId, perfil: atual } = get()
    const perfil = { ...atual, ...mudanca }
    const salvou = contaId !== null && gravarPerfil(contaId, perfil)
    set({ perfil, aviso: { texto: salvou ? 'Perfil salvo' : 'Este navegador não deixou salvar' } })
  },

  avisar: (aviso) => set({ aviso }),
}))
