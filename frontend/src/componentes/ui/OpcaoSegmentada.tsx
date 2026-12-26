import * as m from 'motion/react-m'
import { type KeyboardEvent, useId } from 'react'
import { cn } from '@/lib/cn'

type Props<T extends string> = {
  rotulo: string
  opcoes: readonly { valor: T; nome: string }[]
  valor: T
  aoMudar: (valor: T) => void
  className?: string
}

const PASSO: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** Opção segmentada: escolhe uma entre poucas opções. A ativa fica clara, as outras apagadas. Em tela estreita, rola para o lado. */
export function OpcaoSegmentada<T extends string>({ rotulo, opcoes, valor, aoMudar, className }: Props<T>) {
  const grupo = useId()
  /** Como em todo grupo de escolha única: o Tab para na ativa, e as setas trocam. */
  function andar(evento: KeyboardEvent<HTMLButtonElement>, de: number) {
    const passo = PASSO[evento.key]
    if (!passo) return
    evento.preventDefault()
    const para = (de + passo + opcoes.length) % opcoes.length
    aoMudar(opcoes[para].valor)
    evento.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role=radio]')[para]?.focus()
  }
  return (
    <div
      role="radiogroup"
      aria-label={rotulo}
      className={cn('inline-flex max-w-full overflow-x-auto rounded-full bg-superficie-elevada p-1 [scrollbar-width:none]', className)}
    >
      {opcoes.map((opcao, i) => {
        const ativa = opcao.valor === valor
        return (
          <button
            key={opcao.valor}
            type="button"
            role="radio"
            aria-checked={ativa}
            tabIndex={ativa ? 0 : -1}
            onClick={() => aoMudar(opcao.valor)}
            onKeyDown={(evento) => andar(evento, i)}
            className={cn(
              'relative h-11 flex-auto rounded-full px-2 whitespace-nowrap texto-botao transition-colors',
              // O contorno do foco vai por cima do fundo da ativa, que o esconderia.
              'outline-none after:absolute after:inset-0 after:rounded-full focus-visible:after:outline-2 focus-visible:after:-outline-offset-4 focus-visible:after:outline-texto-sobre-cor',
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
