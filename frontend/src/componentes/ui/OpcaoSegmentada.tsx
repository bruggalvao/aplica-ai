import * as m from 'motion/react-m'
import { useId } from 'react'
import { cn } from '@/lib/cn'

type Props<T extends string> = {
  rotulo: string
  opcoes: readonly { valor: T; nome: string }[]
  valor: T
  aoMudar: (valor: T) => void
  className?: string
}

/** Opção segmentada: escolhe uma entre poucas opções. A ativa fica clara, as outras apagadas. */
export function OpcaoSegmentada<T extends string>({ rotulo, opcoes, valor, aoMudar, className }: Props<T>) {
  const grupo = useId()
  return (
    <div role="radiogroup" aria-label={rotulo} className={cn('inline-flex flex-wrap rounded-full bg-superficie-elevada p-1', className)}>
      {opcoes.map((opcao) => {
        const ativa = opcao.valor === valor
        return (
          <button
            key={opcao.valor}
            type="button"
            role="radio"
            aria-checked={ativa}
            onClick={() => aoMudar(opcao.valor)}
            className={cn(
              'relative h-9 rounded-full px-4 texto-botao transition-colors',
              ativa ? 'text-texto-sobre-cor' : 'text-texto-apagado hover:text-texto-principal',
            )}
          >
            {ativa && <m.span layoutId={`opcao-${grupo}`} className="absolute inset-0 rounded-full bg-neutro-claro" />}
            <span className="relative">{opcao.nome}</span>
          </button>
        )
      })}
    </div>
  )
}
