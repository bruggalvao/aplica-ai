import { type ComponentProps, type ReactNode, useId, useState } from 'react'
import { cn } from '@/lib/cn'
import { Botao } from './Botao'

// 16px: com menos que isso, o iPhone dá zoom ao tocar no campo (docs/DESIGN.md).
const CAIXA =
  'w-full rounded-controle bg-superficie-elevada px-4 text-texto-principal texto-corpo text-[16px] outline-none transition-shadow placeholder:text-texto-fraco focus-visible:shadow-[0_0_0_2px_var(--marca-ciano-claro)] aria-invalid:shadow-[inset_0_0_0_2px_var(--texto-erro)]'

type Base = { rotulo: string; erro?: string | null }

function Rotulo({ id, rotulo }: { id: string; rotulo: string }) {
  return (
    <label htmlFor={id} className="text-texto-apagado texto-legenda">
      {rotulo}
    </label>
  )
}

/** O erro de um campo ou de um grupo de opções. */
export function Erro({ id, erro }: { id: string; erro?: string | null }) {
  if (!erro) return null
  return (
    <p id={id} role="alert" className="flex items-center gap-1.5 text-texto-erro texto-legenda-media">
      <span aria-hidden className="font-semibold">
        !
      </span>
      {erro}
    </p>
  )
}

function Cadeado() {
  return (
    <svg
      viewBox="0 0 18 18"
      className="pointer-events-none absolute top-4 right-[17px] size-[18px] text-texto-apagado"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.500 8h11v7.500h-11zM5.750 8V5.500a3.250 3.250 0 0 1 6.500 0V8" />
    </svg>
  )
}

type PropsDoCampo = ComponentProps<'input'> & Base & { dica?: string; acao?: ReactNode }

/**
 * Campo: rótulo em cima, caixa sem borda e, embaixo, o erro ou a dica.
 * Só de leitura fica travado, com o cadeado. `acao` é o botão dentro da caixa.
 */
export function Campo({ rotulo, erro, dica, acao, className, id, readOnly, ...props }: PropsDoCampo) {
  const gerado = useId()
  const campo = id ?? gerado
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Rotulo id={campo} rotulo={rotulo} />
      <div className="relative">
        <input
          id={campo}
          readOnly={readOnly}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${campo}-erro` : dica ? `${campo}-dica` : undefined}
          className={cn(CAIXA, 'h-[50px]', readOnly && 'bg-superficie-fundo pr-12', acao && 'pr-[104px]')}
          {...props}
        />
        {readOnly && <Cadeado />}
        {acao}
      </div>
      <Erro id={`${campo}-erro`} erro={erro} />
      {dica && !erro && (
        <p id={`${campo}-dica`} className="text-texto-apagado texto-legenda">
          {dica}
        </p>
      )}
    </div>
  )
}

/** Senha, com "Mostrar" dentro da caixa. */
export function CampoSenha(props: Omit<PropsDoCampo, 'type' | 'acao'>) {
  const [visivel, setVisivel] = useState(false)
  return (
    <Campo
      {...props}
      type={visivel ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      acao={
        <Botao
          tipo="fantasma"
          className="absolute top-[3px] right-[3px] px-4"
          aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'}
          onClick={() => setVisivel((v) => !v)}
        >
          {visivel ? 'Ocultar' : 'Mostrar'}
        </Botao>
      }
    />
  )
}

/** Lista: o select nativo do navegador, com a cara do campo e a setinha. */
export function CampoLista({ rotulo, erro, className, id, ...props }: ComponentProps<'select'> & Base & { id: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Rotulo id={id} rotulo={rotulo} />
      <div className="relative">
        <select
          id={id}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          className={cn(CAIXA, 'h-[50px] cursor-pointer appearance-none pr-10')}
          {...props}
        />
        <span aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[10px] text-texto-principal">
          ▼
        </span>
      </div>
      <Erro id={`${id}-erro`} erro={erro} />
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
