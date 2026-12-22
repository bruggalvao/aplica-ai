import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type CorBloco = 'ciano' | 'lima' | 'rosa' | 'violeta' | 'amarelo' | 'lima-claro'

export const FUNDO_COR: Record<CorBloco, string> = {
  ciano: 'bg-marca-ciano',
  lima: 'bg-marca-lima',
  rosa: 'bg-marca-rosa',
  violeta: 'bg-marca-violeta',
  amarelo: 'bg-marca-amarelo',
  'lima-claro': 'bg-[color-mix(in_srgb,var(--marca-lima)_70%,#fff)]',
}

/** Painel: o fundo de cartão de cada bloco da tela. Sem borda: o fundo separa. */
export function Painel({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('rounded-cartao bg-superficie-cartao p-6', className)} {...props} />
}

/** A seta de canto que diz "abre em outro lugar". */
export function SetaCanto({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('grid size-10 shrink-0 place-items-center rounded-full bg-texto-sobre-cor text-neutro-branco', className)}>
      <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 11 11 5M6 5h5v5" />
      </svg>
    </span>
  )
}

/** Número em destaque sobre cor: título, uma linha de contexto, o número e a seta que leva para a tela. */
export function CartaoNumero({
  cor,
  titulo,
  texto,
  valor,
  href,
  className,
}: {
  cor: CorBloco
  titulo: string
  texto: string
  valor: ReactNode
  href: string
  className?: string
}) {
  return (
    <a
      href={href}
      className={cn(
        'group flex min-h-[150px] flex-col rounded-cartao p-5 text-texto-sobre-cor transition-transform hover:-translate-y-0.5 motion-reduce:transition-none',
        FUNDO_COR[cor],
        className,
      )}
    >
      <span className="texto-rotulo">{titulo}</span>
      <span className="mt-1 texto-detalhe">{texto}</span>
      <span className="mt-auto flex items-end justify-between gap-3 pt-4">
        <span className="leading-none tabular-nums titulo-numero">{valor}</span>
        <SetaCanto className="transition-transform group-hover:rotate-45 motion-reduce:transition-none" />
      </span>
    </a>
  )
}
