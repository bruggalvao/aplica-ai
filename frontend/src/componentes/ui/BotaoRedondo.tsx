import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

const SIMBOLO = { fechar: '✕', voltar: '←' } as const

/** Botão fechar e Botão voltar: círculo de 40, sempre com um nome para leitor de tela. */
export function BotaoRedondo({ acao, className, type = 'button', ...props }: ComponentProps<'button'> & { acao: keyof typeof SIMBOLO; 'aria-label': string }) {
  return (
    <button
      type={type}
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full bg-superficie-elevada text-lg text-texto-principal transition-[filter] hover:brightness-110',
        className,
      )}
      {...props}
    >
      <span aria-hidden>{SIMBOLO[acao]}</span>
    </button>
  )
}
