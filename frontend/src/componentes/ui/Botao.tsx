import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export type TipoBotao = 'primario' | 'claro' | 'escuro' | 'fantasma' | 'perigo'
export type TamanhoBotao = 'p' | 'm' | 'g'

const TIPO: Record<TipoBotao, string> = {
  primario: 'bg-marca-amarelo text-texto-sobre-cor hover:brightness-95',
  claro: 'bg-neutro-claro text-texto-sobre-cor hover:brightness-95',
  escuro: 'bg-superficie-elevada text-texto-principal hover:brightness-110',
  fantasma: 'text-texto-principal hover:bg-superficie-elevada',
  perigo: 'bg-status-coral text-texto-sobre-cor hover:brightness-95',
}

const TAMANHO: Record<TamanhoBotao, string> = {
  p: 'h-[34px] px-4 texto-botao',
  m: 'h-11 px-[22px] texto-rotulo',
  g: 'h-14 px-7 texto-botao-grande',
}

export const classeBotao = (tipo: TipoBotao = 'primario', tamanho: TamanhoBotao = 'm', className?: string) =>
  cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-full whitespace-nowrap transition-[filter,background-color,transform] active:scale-[0.97] disabled:cursor-default disabled:bg-superficie-elevada disabled:text-texto-apagado disabled:hover:brightness-100 disabled:active:scale-100 motion-reduce:active:scale-100',
    TIPO[tipo],
    TAMANHO[tamanho],
    className,
  )

type Props = ComponentProps<'button'> & { tipo?: TipoBotao; tamanho?: TamanhoBotao }

/** Botão do Design System: Tipo (Primário, Claro, Escuro, Fantasma, Perigo) e Tamanho (P 34, M 44, G 56). */
export function Botao({ tipo, tamanho, className, type = 'button', ...props }: Props) {
  return <button type={type} className={classeBotao(tipo, tamanho, className)} {...props} />
}

/** O mesmo visual do Botão, para um link. */
export function LinkBotao({ tipo, tamanho, className, ...props }: ComponentProps<'a'> & { tipo?: TipoBotao; tamanho?: TamanhoBotao }) {
  return <a className={classeBotao(tipo, tamanho, className)} {...props} />
}
