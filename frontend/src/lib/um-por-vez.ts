import { type MouseEvent as Clique, useRef, useState } from 'react'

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

/** Quanto o dedo sai do lugar entre dois toques seguidos, em pixels. */
const MESMO_LUGAR = 40

/** Depois do primeiro toque a tela já é outra: o segundo cairia no que apareceu embaixo do dedo. */
export function engolirSegundoToque(primeiro: Clique) {
  const engolir = (evento: MouseEvent) => {
    const longe = Math.hypot(evento.clientX - primeiro.clientX, evento.clientY - primeiro.clientY) > MESMO_LUGAR
    // O teclado não tem lugar na tela, e outro ponto é outra intenção.
    if (evento.detail === 0 || longe) return
    evento.preventDefault()
    evento.stopPropagation()
  }
  addEventListener('click', engolir, true)
  setTimeout(() => removeEventListener('click', engolir, true), TOQUE_DUPLO)
}
