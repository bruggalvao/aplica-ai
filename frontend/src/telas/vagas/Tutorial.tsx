import { useEffect, useId, useRef, useState } from 'react'
import { MorphDialog } from '@/componentes/fluid/morph-dialog/MorphDialog'
import { MIOLO, MOLDURA, TITULO } from '@/componentes/Pergunta'
import { Botao } from '@/componentes/ui/Botao'
import { usePergunta } from '@/estado/pergunta'
import { useTutorial } from '@/estado/tutorial'
import { cn } from '@/lib/cn'
import { useConsulta, useTelaLarga } from '@/lib/tela'
import { engolirSegundoToque, TOQUE_DUPLO } from '@/lib/um-por-vez'
import { Xis } from './Arrastavel'
import { Coracao } from './Marcas'

/** Ensina a arrastar uma vez por aparelho, só onde o gesto existe. Com `livre` falso, espera a vez sem se gastar. */
export function Tutorial({ livre }: { livre: boolean }) {
  const larga = useTelaLarga()
  const comDedo = useConsulta('(any-pointer: coarse)')
  const semPergunta = usePergunta((s) => s.pergunta === null)
  const visto = useTutorial((s) => s.visto)
  /** Já conta como visto, e a janela ainda está saindo. */
  const [saindo, setSaindo] = useState(false)
  if (!livre || larga || !comDedo || !semPergunta || (visto && !saindo)) return null
  return (
    <Janela
      aberta={!saindo}
      aoFechar={() => {
        setSaindo(true)
        useTutorial.getState().marcarVisto()
      }}
      aoSair={() => setSaindo(false)}
    />
  )
}

type PropsJanela = { aberta: boolean; aoFechar(): void; aoSair(): void }

function Janela({ aberta, aoFechar, aoSair }: PropsJanela) {
  const id = useId()
  const entendi = useRef<HTMLButtonElement>(null)
  const desde = useRef(performance.now())
  useEffect(() => entendi.current?.focus(), [])

  function fechar() {
    // A janela pode surgir embaixo de um dedo que já ia tocar na lista.
    if (performance.now() - desde.current >= TOQUE_DUPLO) aoFechar()
  }
  return (
    <MorphDialog open={aberta} onClose={fechar} onClosed={aoSair} labelledBy={`${id}-titulo`} className={MOLDURA}>
      <div className={cn(MIOLO, 'gap-6')}>
        <h2 id={`${id}-titulo`} className={TITULO}>
          Arraste para escolher
        </h2>
        {/* Com o celular deitado, um embaixo do outro empurraria o título para fora da tela. */}
        <ul className="grid gap-5 landscape:grid-cols-2">
          <Exemplo para="direita" oQue="favorita a vaga" />
          <Exemplo para="esquerda" oQue="descarta a vaga" />
        </ul>
        <p className="text-texto-apagado texto-corpo">Há botões para isso dentro de cada vaga.</p>
        <Botao
          ref={entendi}
          tamanho="g"
          onClick={(clique) => {
            engolirSegundoToque(clique)
            fechar()
          }}
        >
          Entendi
        </Botao>
      </div>
    </MorphDialog>
  )
}

/** Um cartão de mentira, já arrastado. Ele chega lá uma vez, e com "reduzir movimento" não se mexe. */
function Exemplo({ para, oQue }: { para: 'direita' | 'esquerda'; oQue: string }) {
  const direita = para === 'direita'
  return (
    <li>
      <div
        aria-hidden
        className={cn(
          'relative h-[84px] overflow-hidden rounded-bloco',
          direita ? 'bg-marca-violeta text-texto-sobre-cor' : 'bg-texto-principal text-superficie-fundo',
        )}
      >
        <span className={cn('absolute inset-y-0 grid w-24 place-items-center', direita ? 'left-0' : 'right-0')}>
          {direita ? <Coracao className="size-7" /> : <Xis className="size-7" />}
        </span>
        <div
          className={cn(
            'relative flex h-full items-center gap-3 rounded-bloco bg-superficie-elevada px-[18px] text-texto-principal motion-safe:animate-[exemplo-de-arraste_600ms_ease-in-out_600ms_backwards]',
            direita ? 'ml-24' : 'mr-24',
          )}
        >
          <i className="size-9 shrink-0 rounded-full bg-texto-principal/15" />
          <span className="grid flex-1 gap-2">
            <i className="h-2.5 rounded-full bg-texto-principal/15" />
            <i className="h-2.5 w-3/5 rounded-full bg-texto-principal/15" />
          </span>
          <svg
            viewBox="0 0 44 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            className={cn('w-11 shrink-0', !direita && 'order-first rotate-180')}
          >
            <path d="M2 12h39M32 3l9 9-9 9" />
          </svg>
        </div>
      </div>
      <p className="mt-2.5 text-base text-texto-principal">
        <b className="font-semibold">Para a {para}</b>, {oQue}
      </p>
    </li>
  )
}
