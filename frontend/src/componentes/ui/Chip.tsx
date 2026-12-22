import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export type TipoChip = 'neutro' | 'destaque' | 'info' | 'sucesso' | 'alerta' | 'contador'

const TIPO: Record<TipoChip, string> = {
  neutro: 'h-7 px-3 bg-superficie-elevada text-texto-principal texto-detalhe-forte',
  destaque: 'h-7 px-3 bg-marca-ciano text-texto-sobre-cor texto-detalhe-forte',
  info: 'h-7 px-3 bg-marca-ciano-chip text-marca-ciano-claro texto-detalhe-forte',
  sucesso: 'h-7 px-3 bg-status-verde-fundo text-status-verde texto-detalhe-forte',
  alerta: 'h-[22px] px-3 bg-texto-sobre-cor text-neutro-branco texto-micro-forte',
  contador: 'h-[22px] min-w-[22px] px-[9px] bg-superficie-elevada text-texto-apagado texto-detalhe-forte tabular-nums',
}

/** Chip do Design System. Texto curto, nunca a única forma de dar uma informação. */
export function Chip({ tipo = 'neutro', className, ...props }: ComponentProps<'span'> & { tipo?: TipoChip }) {
  return <span className={cn('inline-flex shrink-0 items-center justify-center rounded-full whitespace-nowrap', TIPO[tipo], className)} {...props} />
}
