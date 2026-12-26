import { useCallback, useSyncExternalStore } from 'react'

/** Uma consulta de tela, ouvida ao vivo. */
export function useConsulta(media: string) {
  const ouvir = useCallback(
    (avisar: () => void) => {
      const consulta = matchMedia(media)
      consulta.addEventListener('change', avisar)
      return () => consulta.removeEventListener('change', avisar)
    },
    [media],
  )
  return useSyncExternalStore(ouvir, () => matchMedia(media).matches)
}

/** Lista e vaga lado a lado, sem arrastar. É a mesma medida do `lg:` das classes. */
export const useTelaLarga = () => useConsulta('(min-width: 1024px)')
