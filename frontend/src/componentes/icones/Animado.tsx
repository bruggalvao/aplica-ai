import { type ComponentType, type RefAttributes, useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'

type Controle = { startAnimation(): void; stopAnimation(): void }
export type IconeAnimado = ComponentType<{ className?: string } & RefAttributes<Controle>>

const ALVO = 'a, button, [data-animar]'

export function Animado({ icone: Icone, className }: { icone: IconeAnimado; className?: string }) {
  const caixa = useRef<HTMLSpanElement>(null)
  const controle = useRef<Controle>(null)

  useEffect(() => {
    const alvo = caixa.current?.closest(ALVO) ?? caixa.current
    if (!alvo) return
    const iniciar = () => controle.current?.startAnimation()
    const parar = () => controle.current?.stopAnimation()
    alvo.addEventListener('pointerenter', iniciar)
    alvo.addEventListener('pointerleave', parar)
    return () => {
      alvo.removeEventListener('pointerenter', iniciar)
      alvo.removeEventListener('pointerleave', parar)
    }
  }, [])

  return (
    <span ref={caixa} aria-hidden className={cn('inline-flex size-5 shrink-0 [&_svg]:size-full', className)}>
      <Icone ref={controle} className="contents" />
    </span>
  )
}
