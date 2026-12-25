import { useSyncExternalStore } from 'react'
import { create } from 'zustand'

export type Tema = 'light' | 'dark'
type Preferencias = { tema: Tema | null; recolhida: boolean }
type Aparencia = Preferencias & { /** `null` segue o aparelho. */ mudarTema(tema: Tema | null): void; alternarBarra(): void }

const CHAVE = 'fastapply:aparencia'
const SISTEMA_ESCURO = '(prefers-color-scheme: dark)'
const MENOS_MOVIMENTO = '(prefers-reduced-motion: reduce)'

function ler(): Preferencias {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<Record<keyof Preferencias, unknown>> | null
    return { tema: salvo?.tema === 'light' || salvo?.tema === 'dark' ? salvo.tema : null, recolhida: salvo?.recolhida === true }
  } catch {
    return { tema: null, recolhida: false }
  }
}

function gravar({ tema, recolhida }: Preferencias) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ tema, recolhida }))
  } catch {
    return
  }
}

export const useAparencia = create<Aparencia>((set, get) => ({
  ...ler(),
  mudarTema(tema) {
    const aplicar = () => {
      if (tema) document.documentElement.dataset.theme = tema
      else delete document.documentElement.dataset.theme
      set({ tema })
    }
    if ('startViewTransition' in document && !matchMedia(MENOS_MOVIMENTO).matches) document.startViewTransition(aplicar)
    else aplicar()
    gravar({ ...get(), tema })
  },
  alternarBarra() {
    set({ recolhida: !get().recolhida })
    gravar(get())
  },
}))

function ouvirSistema(avisar: () => void) {
  const consulta = matchMedia(SISTEMA_ESCURO)
  consulta.addEventListener('change', avisar)
  return () => consulta.removeEventListener('change', avisar)
}

export function useTema(): Tema {
  const escolhido = useAparencia((s) => s.tema)
  const escuro = useSyncExternalStore(ouvirSistema, () => matchMedia(SISTEMA_ESCURO).matches)
  return escolhido ?? (escuro ? 'dark' : 'light')
}
