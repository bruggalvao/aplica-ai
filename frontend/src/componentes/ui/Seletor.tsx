import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Seletor em pílula: o select nativo do navegador, com a cara do design e a setinha. */
export function Seletor({
  id,
  rotulo,
  valor,
  aoMudar,
  children,
  className,
}: {
  id: string
  rotulo: string
  valor: string
  aoMudar: (valor: string) => void
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn('relative inline-flex max-sm:flex-1', className)}>
      <select
        id={id}
        aria-label={rotulo}
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        className="h-11 w-full cursor-pointer appearance-none rounded-full bg-superficie-cartao pr-10 pl-5 text-texto-principal outline-none texto-rotulo text-[16px] focus-visible:shadow-[0_0_0_2px_var(--marca-ciano-claro)]"
      >
        {children}
      </select>
      <span aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[10px] text-texto-principal">
        ▼
      </span>
    </span>
  )
}
