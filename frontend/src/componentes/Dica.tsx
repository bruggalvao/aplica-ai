import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { useState } from 'react'
import { cn } from '@/lib/cn'

type Props = { id?: string; conteudo: React.ReactNode; desligada?: boolean; className?: string; classeDica?: string; children: React.ReactNode }

export function Dica({ id, conteudo, desligada = false, className, classeDica, children }: Props) {
  const [aberta, setAberta] = useState(false)
  return (
    <div
      className={cn('relative', className)}
      onPointerEnter={(e) => e.pointerType !== 'touch' && setAberta(true)}
      onPointerLeave={() => setAberta(false)}
      onFocus={(e) => e.target.matches(':focus-visible') && setAberta(true)}
      onBlur={() => setAberta(false)}
      onKeyDown={(e) => e.key === 'Escape' && setAberta(false)}
    >
      {children}
      <AnimatePresence>
        {aberta && !desligada && (
          <m.div
            id={id}
            role="tooltip"
            initial={{ opacity: 0, x: -8, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -4, transition: { duration: 0.1 } }}
            className={cn(
              'pointer-events-none absolute top-1/2 left-full z-40 ml-4 hidden origin-left -translate-y-1/2 rounded-xl border border-linha bg-cartao px-3 py-2 text-sm font-medium whitespace-nowrap text-tinta shadow-xl lg:block',
              classeDica,
            )}
          >
            {conteudo}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  )
}
