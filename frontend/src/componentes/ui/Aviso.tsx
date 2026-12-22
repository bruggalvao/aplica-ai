import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Aviso: a confirmação curta de uma ação, com o "Desfazer" quando dá para voltar atrás. */
export function Aviso({ texto, acao, className }: { texto: ReactNode; acao?: { nome: string; aoClicar: () => void }; className?: string }) {
  return (
    <div
      role="status"
      className={cn('flex h-[52px] w-fit max-w-full items-center gap-3.5 rounded-full bg-superficie-elevada px-2 sombra-flutuante', !acao && 'pr-5', className)}
    >
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-status-verde-fundo text-sm font-semibold text-status-verde">
        ✓
      </span>
      <span className="min-w-0 truncate text-texto-principal texto-rotulo-medio">{texto}</span>
      {acao && (
        <button
          type="button"
          onClick={acao.aoClicar}
          className="h-9 shrink-0 rounded-full bg-superficie-cartao px-4 text-marca-ciano-claro texto-botao transition-[filter] hover:brightness-110"
        >
          {acao.nome}
        </button>
      )}
    </div>
  )
}
