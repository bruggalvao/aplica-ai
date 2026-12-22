import { type ComponentProps, useId } from 'react'
import { cn } from '@/lib/cn'

const CAIXA =
  'w-full rounded-controle bg-superficie-elevada px-4 text-texto-principal texto-corpo outline-none transition-shadow placeholder:text-texto-fraco focus-visible:shadow-[0_0_0_2px_var(--marca-ciano-claro)] aria-invalid:shadow-[0_0_0_2px_var(--status-coral)]'

type Base = { rotulo: string; erro?: string | null }

function Rotulo({ id, rotulo }: { id: string; rotulo: string }) {
  return (
    <label htmlFor={id} className="text-texto-apagado texto-detalhe">
      {rotulo}
    </label>
  )
}

function Erro({ id, erro }: { id: string; erro?: string | null }) {
  if (!erro) return null
  return (
    <p id={id} className="flex items-center gap-1.5 text-status-coral texto-detalhe-medio">
      <span aria-hidden className="font-semibold">
        !
      </span>
      {erro}
    </p>
  )
}

/** Campo: rótulo em cima, caixa sem borda e, se houver, o erro embaixo. */
export function Campo({ rotulo, erro, className, id, ...props }: ComponentProps<'input'> & Base) {
  const gerado = useId()
  const campo = id ?? gerado
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Rotulo id={campo} rotulo={rotulo} />
      <input
        id={campo}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${campo}-erro` : undefined}
        className={cn(CAIXA, 'h-[50px]')}
        {...props}
      />
      <Erro id={`${campo}-erro`} erro={erro} />
    </div>
  )
}

/** Área de texto: o mesmo campo, com várias linhas. */
export function AreaTexto({ rotulo, erro, className, id, ...props }: ComponentProps<'textarea'> & Base) {
  const gerado = useId()
  const campo = id ?? gerado
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Rotulo id={campo} rotulo={rotulo} />
      <textarea
        id={campo}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${campo}-erro` : undefined}
        className={cn(CAIXA, 'min-h-[104px] resize-y py-3.5')}
        {...props}
      />
      <Erro id={`${campo}-erro`} erro={erro} />
    </div>
  )
}
