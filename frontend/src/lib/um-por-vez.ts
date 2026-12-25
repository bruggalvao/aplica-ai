import { useRef, useState } from 'react'

/** Um pedido por vez: o segundo toque não espera a tela redesenhar para ser ignorado. */
export function useUmPorVez() {
  const ocupado = useRef(false)
  const [rodando, setRodando] = useState(false)
  async function rodar(acao: () => Promise<unknown>) {
    if (ocupado.current) return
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
