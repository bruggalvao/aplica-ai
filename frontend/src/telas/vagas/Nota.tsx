import { darNota } from '@/estado/marcas'
import type { Vaga } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { useUmPorVez } from '@/lib/um-por-vez'

const NOTAS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

/** A trava é de cada número: dois toques no 8 são um, e trocar rápido de 7 para 8 vale. */
function Numero({ n, id, escolhida }: { n: number; id: string; escolhida: boolean }) {
  const [, rodar] = useUmPorVez()
  return (
    <button
      type="button"
      aria-pressed={escolhida}
      onClick={() => void rodar(async () => darNota(id, escolhida ? null : n))}
      className={cn(
        'h-11 rounded-controle tabular-nums transition-colors texto-corpo-forte',
        escolhida ? 'bg-marca-ciano text-texto-sobre-cor' : 'bg-superficie-elevada text-texto-principal',
      )}
    >
      {n}
    </button>
  )
}

/** A nota da pessoa, de 1 a 10. São botões, e não rádios: rádio não se limpa e gravaria uma nota a cada seta. */
export function Nota({ vaga: { id, nota }, className }: { vaga: Pick<Vaga, 'id' | 'nota'>; className?: string }) {
  return (
    <fieldset className={cn('@container min-w-0', className)}>
      <legend className="text-texto-apagado texto-legenda">Sua nota, se quiser dar uma</legend>
      <div className="mt-2.5 grid grid-cols-5 gap-1.5 @[252px]:gap-2 @[494px]:grid-cols-10 @[494px]:gap-1.5">
        {NOTAS.map((n) => (
          <Numero key={n} n={n} id={id} escolhida={n === nota} />
        ))}
      </div>
      {nota !== null && (
        <p className="mt-2.5 text-texto-apagado texto-legenda">
          Sua nota é {nota}. Toque de novo no {nota} para limpar.
        </p>
      )}
    </fieldset>
  )
}
