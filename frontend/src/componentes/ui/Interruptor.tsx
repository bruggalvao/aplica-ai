import { cn } from '@/lib/cn'

/** Interruptor: liga e desliga uma opção só. A bolinha muda de lado, não só a cor. */
export function Interruptor({ rotulo, ligado, aoMudar }: { rotulo: string; ligado: boolean; aoMudar(ligado: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={() => aoMudar(!ligado)}
      className="flex min-h-14 w-full items-center gap-3 rounded-controle text-left text-texto-principal texto-corpo"
    >
      <span className="min-w-0 flex-1">{rotulo}</span>
      <span
        aria-hidden
        className={cn(
          'flex h-8 w-14 shrink-0 rounded-full p-1 transition-colors',
          ligado ? 'justify-end bg-marca-ciano' : 'bg-superficie-elevada shadow-[inset_0_0_0_2px_var(--texto-apagado)]',
        )}
      >
        <span className={cn('size-6 rounded-full', ligado ? 'bg-texto-sobre-cor' : 'scale-75 bg-texto-apagado')} />
      </span>
    </button>
  )
}
