import { type Etapa as NomeEtapa, NOME_ETAPA } from '@/dominio/tipos'
import { cn } from '@/lib/cn'

/** Cor de cada etapa no design v2: a mesma no quadro, nos gráficos e na agenda. */
export const COR_DA_ETAPA: Record<NomeEtapa, string> = {
  enviada: 'var(--marca-ciano)',
  triagem: 'var(--marca-amarelo)',
  tecnica: 'var(--marca-violeta)',
  final: 'var(--marca-rosa)',
  oferta: 'var(--marca-lima)',
  recusada: 'var(--etapa-recusada)',
}

/** Fundo claro de cada etapa, usado no card de vaga. */
export const FUNDO_DA_ETAPA: Record<NomeEtapa, string> = {
  enviada: 'var(--etapa-enviada)',
  triagem: 'var(--etapa-triagem)',
  tecnica: 'var(--etapa-tecnica)',
  final: 'var(--etapa-final)',
  oferta: 'var(--etapa-oferta)',
  recusada: 'var(--etapa-recusada)',
}

/** Etapa: o ponto colorido sempre vem com o nome, para não depender só da cor. */
export function Etapa({ etapa, className }: { etapa: NomeEtapa; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-7 shrink-0 items-center gap-[7px] rounded-full bg-superficie-elevada pr-3 pl-2.5 whitespace-nowrap text-texto-principal texto-detalhe-forte',
        className,
      )}
    >
      <span aria-hidden className="size-2 rounded-full" style={{ background: COR_DA_ETAPA[etapa] }} />
      {NOME_ETAPA[etapa]}
    </span>
  )
}
