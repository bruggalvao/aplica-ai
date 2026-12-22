import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Item de menu: linha de 48 com o nome e, à direita, um detalhe opcional (atalho, contagem). */
export function ItemMenu({ detalhe, className, children, type = 'button', ...props }: ComponentProps<'button'> & { detalhe?: ReactNode }) {
  return (
    <button
      type={type}
      className={cn(
        'flex h-12 w-full items-center gap-3 rounded-controle px-3.5 text-left text-texto-principal texto-corpo-medio transition-colors hover:bg-marca-ciano-profundo focus-visible:bg-marca-ciano-profundo',
        className,
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {detalhe && <span className="shrink-0 text-texto-apagado texto-detalhe">{detalhe}</span>}
    </button>
  )
}
