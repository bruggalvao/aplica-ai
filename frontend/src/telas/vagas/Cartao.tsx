import { Avatar } from '@/componentes/ui/Avatar'
import { Chip } from '@/componentes/ui/Chip'
import type { Vaga } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { lugarNoCartao, nivel } from '@/lib/vaga'
import { type AoCandidatar, Candidatar } from './Candidatar'
import { Marcas } from './Marcas'

/** O texto da fonte pode ser comprido: a etiqueta quebra a linha em vez de passar da borda. */
const DA_FONTE = 'h-auto min-h-7 max-w-full shrink py-1 whitespace-normal wrap-anywhere'

/** A área toda abre a vaga; o "Candidatar" fica por cima, fora desse link. */
export function Cartao({ vaga, aberta, aoCandidatar }: { vaga: Vaga; aberta: boolean; aoCandidatar: AoCandidatar }) {
  return (
    <article className={cn('relative flex flex-col gap-3 rounded-bloco bg-superficie-cartao p-4', aberta && 'lg:inset-ring-2 lg:inset-ring-foco')}>
      <div className="flex gap-3.5">
        <Avatar nome={vaga.empresa.trim().split(/\s+/)[0]} className="size-11" />
        <div className="min-w-0 flex-1">
          <h2 className="font-sans text-base leading-[1.3] font-semibold text-texto-principal wrap-anywhere">
            <a
              href={`#vagas/${vaga.id}`}
              data-vaga={vaga.id}
              aria-current={aberta || undefined}
              className="outline-none after:absolute after:inset-0 after:rounded-bloco focus-visible:after:outline-2 focus-visible:after:-outline-offset-6 focus-visible:after:outline-foco"
            >
              {vaga.cargo}
            </a>
          </h2>
          <p className="mt-0.5 mb-2.5 text-sm text-texto-apagado wrap-anywhere">
            {vaga.empresa}, no {vaga.fonte}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Marcas vaga={vaga} />
            {vaga.nova && <Chip tipo="info">Nova</Chip>}
            <Chip className={DA_FONTE}>{lugarNoCartao(vaga)}</Chip>
            <Chip>{nivel(vaga)}</Chip>
          </div>
        </div>
      </div>
      <Candidatar vaga={vaga} aoCandidatar={aoCandidatar} tipo="escuro" tamanho="m" className="relative z-10" />
    </article>
  )
}
