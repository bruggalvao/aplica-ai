import { cn } from '@/lib/cn'

/** A inicial da empresa num círculo, como no design: sem cor solta, o nome sempre aparece ao lado. */
export function LogoEmpresa({ nome, className }: { nome: string; className?: string }) {
  return (
    <span aria-hidden className={cn('grid size-10 shrink-0 place-items-center rounded-full bg-superficie-elevada text-texto-principal texto-botao', className)}>
      {nome.charAt(0).toUpperCase()}
    </span>
  )
}
