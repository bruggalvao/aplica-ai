import { useEffect, useState } from 'react'

/** Quanto o teclado do celular cobre da página. Ele não muda o tamanho dela, só o da área visível. */
export function useTeclado() {
  const [altura, setAltura] = useState(0)
  useEffect(() => {
    const visivel = window.visualViewport
    if (!visivel) return
    const medir = () => {
      // Com zoom de pinça a área visível também encolhe, e não há teclado.
      const coberto = visivel.scale > 1 ? 0 : document.documentElement.clientHeight - visivel.height - visivel.offsetTop
      setAltura(Math.max(0, Math.round(coberto)))
    }
    medir()
    visivel.addEventListener('resize', medir)
    visivel.addEventListener('scroll', medir)
    return () => {
      visivel.removeEventListener('resize', medir)
      visivel.removeEventListener('scroll', medir)
    }
  }, [])
  return altura
}
