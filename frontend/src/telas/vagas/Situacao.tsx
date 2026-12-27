import type { ReactNode, Ref } from 'react'
import type { Etapa } from '@/estado/candidaturas'
import { nomeDaEtapa } from '@/lib/candidatura'
import { cn } from '@/lib/cn'

/** Embaixo no celular, sempre à mão, e no lugar dele no computador. */
export const PE_FIXO =
  'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:rounded-t-cartao max-lg:bg-superficie-lateral max-lg:lados-4 max-lg:pt-3.5 max-lg:pb-[max(20px,env(safe-area-inset-bottom))] max-lg:sombra-flutuante'

type Props = {
  etapa: Etapa
  titulo?: string
  texto?: string
  ref?: Ref<HTMLElement>
  className?: string
  faixa?: string
  acao?: ReactNode
  children?: ReactNode
}

/** Em que etapa a candidatura está, com a cor do cartão dela. `acao` fica dentro da faixa; `children`, embaixo dela. */
export function Situacao({ etapa, titulo = nomeDaEtapa(etapa), texto, ref, className, faixa, acao, children }: Props) {
  return (
    <section ref={ref} tabIndex={-1} aria-label="Situação" className={cn('overflow-hidden rounded-cartao bg-superficie-cartao', className)}>
      <div className={cn('px-5 py-4 text-texto-sobre-cor', etapa === 'enviada' ? 'bg-etapa-enviada' : 'bg-etapa-final', faixa)}>
        <div>
          <p className="text-[17px] leading-[1.3] font-semibold">{titulo}</p>
          <p className="mt-0.5 text-sm text-texto-sobre-cor/75">{texto}</p>
        </div>
        {acao}
      </div>
      {children}
    </section>
  )
}
