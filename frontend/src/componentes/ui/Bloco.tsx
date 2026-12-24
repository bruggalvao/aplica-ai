import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

/** Painel: o fundo de cartão de cada bloco da tela. Sem borda: o fundo separa. */
export function Painel({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('rounded-cartao bg-superficie-cartao p-6', className)} {...props} />
}
