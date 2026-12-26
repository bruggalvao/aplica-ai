import type { MouseEvent } from 'react'
import { classeBotao } from '@/componentes/ui/Botao'
import type { Candidatura } from '@/estado/candidaturas'
import { virarEntrevista } from '@/estado/etapas'
import { desde, enviada } from '@/lib/candidatura'
import { cn } from '@/lib/cn'
import { engolirSegundoToque, useUmPorVez } from '@/lib/um-por-vez'

/** O cartão é colorido nos dois temas: o botão é preto nos dois. */
const PRETO = classeBotao('escuro', 'm', 'bg-texto-sobre-cor text-neutro-branco')

type Props = { candidatura: Candidatura; aoSair: (item: HTMLElement | null) => () => void; aoVoltar: (id: string) => void }

/** A área toda abre a vaga guardada, por um link só; "Virou entrevista" fica por cima, fora dele. */
export function Cartao({ candidatura, aoSair, aoVoltar }: Props) {
  const { id, cargo, empresa, etapa, enviadaEm, historico, vaga } = candidatura
  const [salvando, rodar] = useUmPorVez()
  const entrevista = etapa === 'entrevista'
  const nota = vaga?.nota ?? null

  function virar(clique: MouseEvent<HTMLElement>) {
    // O cartão sai do lugar: o segundo toque cairia no do próximo.
    engolirSegundoToque(clique)
    const opcoes = { focar: clique.detail === 0, aoSair: aoSair(clique.currentTarget.closest('li')), aoVoltar: () => aoVoltar(id) }
    void rodar(() => virarEntrevista(candidatura, opcoes))
  }

  return (
    <article className={cn('relative grid gap-3.5 rounded-bloco p-[18px] text-texto-sobre-cor', entrevista ? 'bg-etapa-final' : 'bg-etapa-enviada')}>
      <div>
        <h3 className="font-sans text-[17px] leading-[1.3] font-semibold wrap-anywhere">
          {vaga ? (
            <a
              href={`#candidaturas/${id}`}
              data-candidatura={id}
              className="outline-none after:absolute after:inset-0 after:rounded-bloco focus-visible:after:outline-2 focus-visible:after:-outline-offset-6 focus-visible:after:outline-texto-sobre-cor"
            >
              {cargo}
            </a>
          ) : (
            cargo
          )}
        </h3>
        {/* Com `opacity`, o texto ficaria por cima do link do cartão. */}
        <p className="text-sm text-texto-sobre-cor/75 wrap-anywhere">{empresa}</p>
      </div>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] leading-normal">
          {entrevista ? desde(historico.at(-1)?.em ?? enviadaEm) : enviada(enviadaEm)}
          {nota !== null && <span className="block">Sua nota {nota}</span>}
        </p>
        {!entrevista && (
          <button
            type="button"
            aria-label={salvando ? undefined : `Virou entrevista: ${cargo}, ${empresa}`}
            aria-busy={salvando}
            onClick={virar}
            className={cn(PRETO, 'relative z-10 focus-visible:outline-texto-sobre-cor!')}
          >
            {salvando ? 'Salvando…' : 'Virou entrevista'}
          </button>
        )}
        {entrevista && vaga && (
          <span aria-hidden className={PRETO}>
            Ver vaga
          </span>
        )}
      </div>
    </article>
  )
}
