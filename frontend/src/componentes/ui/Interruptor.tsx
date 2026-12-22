import * as m from 'motion/react-m'
import { cn } from '@/lib/cn'

/** Interruptor liga e desliga. Em cima de cor, o trilho é escuro; no cartão, usa o ciano. */
export function Interruptor({
  rotulo,
  ligado,
  aoMudar,
  sobreCor = false,
  className,
}: {
  rotulo: string
  ligado: boolean
  aoMudar: (ligado: boolean) => void
  sobreCor?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      onClick={() => aoMudar(!ligado)}
      className={cn(
        'flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors',
        ligado
          ? sobreCor
            ? 'justify-end bg-texto-sobre-cor'
            : 'justify-end bg-marca-ciano'
          : sobreCor
            ? 'justify-start bg-neutro-branco/45'
            : 'justify-start bg-superficie-elevada',
        className,
      )}
    >
      <m.span layout transition={{ type: 'spring', stiffness: 500, damping: 32 }} className="block size-6 rounded-full bg-neutro-branco shadow-sm" />
    </button>
  )
}
