import { Chip } from '@/componentes/ui/Chip'
import type { Vaga } from '@/estado/vagas'

/** Cheio é o sinal de marcada; vazio, só o contorno. */
export function Coracao({ vazio, className }: { vazio?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill={vazio ? 'none' : 'currentColor'}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M10 17.2S2.2 12.7 2.2 7.3A4.2 4.2 0 0 1 10 5.1a4.2 4.2 0 0 1 7.8 2.2C17.8 12.7 10 17.2 10 17.2Z" />
    </svg>
  )
}

/** O que a pessoa já marcou nesta vaga. */
export function Marcas({ vaga }: { vaga: Pick<Vaga, 'favorita' | 'nota'> }) {
  return (
    <>
      {vaga.favorita && (
        <Chip className="gap-1.5 bg-marca-violeta pl-2.5 text-texto-sobre-cor">
          <Coracao className="size-3.5" />
          Favorita
        </Chip>
      )}
      {vaga.nota !== null && <Chip tipo="sucesso">Sua nota {vaga.nota}</Chip>}
    </>
  )
}
