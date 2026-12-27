import { create } from 'zustand'

const CHAVE = 'aplicaai:tutorial-arrastar'

function ler() {
  try {
    return localStorage.getItem(CHAVE) === '1'
  } catch {
    return false
  }
}

/**
 * Se o tutorial de arrastar já foi visto neste aparelho. É do aparelho, como o tema: não diz nada da conta nem da pessoa.
 * Por isso fica fora de `esquecerDados()` de propósito, e sair ou trocar de conta não traz o tutorial de volta.
 */
export const useTutorial = create<{ visto: boolean; marcarVisto(): void }>((set) => ({
  visto: ler(),
  marcarVisto() {
    set({ visto: true })
    try {
      localStorage.setItem(CHAVE, '1')
    } catch {
      // Sem onde guardar, vale até recarregar.
      return
    }
  },
}))
