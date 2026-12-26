import { useRef, useState } from 'react'

/** Dois toques com menos que isto entre eles, em milissegundos, são um toque duplo. */
export const TOQUE_DUPLO = 500

/** Um pedido por vez. O segundo toque de um toque duplo é ignorado, mesmo que a resposta chegue antes dele. */
export function useUmPorVez() {
  const ocupado = useRef(false)
  const ultimo = useRef(-Infinity)
  const [rodando, setRodando] = useState(false)
  async function rodar(acao: () => Promise<unknown>) {
    const agora = performance.now()
    if (ocupado.current || agora - ultimo.current < TOQUE_DUPLO) return
    ultimo.current = agora
    ocupado.current = true
    setRodando(true)
    try {
      await acao()
    } finally {
      ocupado.current = false
      setRodando(false)
    }
  }
  return [rodando, rodar] as const
}
