import { Animado } from '@/componentes/icones/Animado'
import { ArrowUpIcon } from '@/componentes/icones/arrow-up'
import * as m from 'motion/react-m'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Botao } from '@/componentes/ui/Botao'
import { Icone } from '@/componentes/ui/Icone'
import { taxaPorPlataforma } from '@/dominio/funil'
import { responderMentor, SUGESTOES } from '@/dominio/mentor'
import { useAts, useDemanda } from '@/estado/ats'
import { type Recado, useLoja } from '@/estado/loja'

const TEMPO_PENSANDO = 700
const TOP_GAPS = 6
const TAMANHO_MAXIMO = 500

export default function Mentor() {
  const { recados, adicionarRecado, candidaturas, perfil } = useLoja()
  const ats = useAts(perfil.tex)
  const { total } = useDemanda()
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const conversa = useRef<HTMLDivElement>(null)
  const campo = useRef<HTMLInputElement>(null)
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined)
  const taxas = useMemo(() => taxaPorPlataforma(candidaturas), [candidaturas])

  useEffect(() => () => clearTimeout(relogio.current), [])
  useEffect(() => {
    conversa.current?.scrollTo?.({ top: conversa.current.scrollHeight, behavior: 'smooth' })
  }, [recados, pensando])

  const perguntar = (pergunta: string) => {
    const limpa = pergunta.trim()
    if (limpa === '' || pensando) return
    adicionarRecado('pessoa', limpa)
    setTexto('')
    setPensando(true)
    relogio.current = setTimeout(() => {
      adicionarRecado('mentor', responderMentor(limpa, { ats, taxas, totalVagas: total }))
      setPensando(false)
    }, TEMPO_PENSANDO)
  }

  return (
    <div className="grid h-full gap-3 px-4 pb-6 lg:grid-cols-[minmax(0,1fr)_352px] lg:px-8">
      <section aria-label="Conversa com o mentor" className="flex min-h-[480px] flex-col rounded-cartao bg-superficie-cartao p-4 sm:p-7">
        <p className="sr-only" role="status">
          {pensando ? 'Comparando com suas vagas' : ''}
        </p>
        <div ref={conversa} role="log" aria-label="Conversa" className="-mx-2 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3">
          <Fala de="mentor">
            {total > 0
              ? `Comparei seu currículo com ${total} vagas. Posso falar dos seus gaps, da nota de ATS, do que estudar primeiro ou de uma tecnologia. Tente "e Kubernetes?".`
              : 'Posso falar dos seus gaps, da nota de ATS, do que estudar primeiro ou de uma tecnologia.'}
          </Fala>
          {recados.map((r) => (
            <Fala key={r.id} de={r.de}>
              {r.texto}
            </Fala>
          ))}
          {pensando && (
            <div className="flex items-start gap-3" aria-hidden>
              <RostoMentor />
              <div className="flex gap-1.5 rounded-[20px] bg-marca-violeta-fundo px-5 py-5">
                {[0, 1, 2].map((i) => (
                  <m.span
                    key={i}
                    className="size-2 rounded-full bg-marca-violeta"
                    animate={{ y: [0, -5, 0] }}
                    transition={{ duration: 0.7, repeat: Number.POSITIVE_INFINITY, delay: i * 0.12 }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
        <p className="mt-2 mb-2.5 text-texto-apagado texto-detalhe">Sugestões</p>
        <div className="mb-4 flex flex-wrap gap-2">
          {SUGESTOES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => perguntar(s)}
              className="h-10 rounded-full bg-superficie-elevada px-4 text-texto-principal transition-colors texto-botao hover:bg-marca-amarelo hover:text-texto-sobre-cor"
            >
              {s}
            </button>
          ))}
        </div>
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault()
            perguntar(texto)
          }}
        >
          <label htmlFor="pergunta" className="sr-only">
            Sua pergunta
          </label>
          <input
            id="pergunta"
            ref={campo}
            autoComplete="off"
            maxLength={TAMANHO_MAXIMO}
            className="h-[60px] w-full rounded-full bg-superficie-elevada pr-16 pl-6 text-texto-principal outline-none texto-corpo placeholder:text-texto-fraco focus-visible:shadow-[0_0_0_2px_var(--marca-ciano-claro)]"
            placeholder="Pergunte sobre seus gaps"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <button
            type="submit"
            aria-label="Enviar pergunta"
            disabled={texto.trim() === '' || pensando}
            className="absolute top-2 right-2 grid size-11 place-items-center rounded-full bg-marca-amarelo text-texto-sobre-cor transition-opacity disabled:opacity-40"
          >
            <Animado icone={ArrowUpIcon} className="size-5" />
          </button>
        </form>
      </section>

      <aside className="hidden flex-col self-start rounded-cartao bg-superficie-cartao p-6 lg:flex">
        <h2 className="text-texto-principal titulo-card">Seus gaps</h2>
        <p className="mt-2 mb-5 text-texto-apagado texto-detalhe">O que suas vagas pedem e não está no currículo. Toque para perguntar.</p>
        <ul className="grid gap-1">
          {ats.lacunas.slice(0, TOP_GAPS).map((l) => (
            <li key={l.palavra}>
              <button
                type="button"
                onClick={() => perguntar(`Preciso de ${l.palavra}?`)}
                className="-mx-3 block w-[calc(100%+24px)] rounded-[14px] px-3 py-2 text-left transition-colors hover:bg-superficie-elevada"
              >
                <span className="mb-2 flex justify-between">
                  <span className="text-texto-principal texto-rotulo">{l.palavra}</span>
                  <span className="text-texto-apagado tabular-nums texto-detalhe">{Math.round(l.parte * 100)}%</span>
                </span>
                <span className="block h-1.5 overflow-hidden rounded-full bg-superficie-elevada">
                  <m.span
                    className="block h-full origin-left rounded-full bg-marca-violeta"
                    style={{ width: `${l.parte * 100}%` }}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {ats.lacunas.length === 0 && <p className="text-texto-suave texto-corpo">Nenhum gap. Seu currículo cobre tudo.</p>}
        <Botao tipo="claro" className="mt-8 self-start" onClick={() => campo.current?.focus()}>
          Perguntar ao mentor
        </Botao>
      </aside>
    </div>
  )
}

function RostoMentor() {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-marca-violeta text-texto-sobre-cor">
      <Icone nome="mentor" />
    </span>
  )
}

function Fala({ de, children }: { de: Recado['de']; children: React.ReactNode }) {
  if (de === 'pessoa')
    return (
      <m.p
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="max-w-[min(85%,60ch)] self-end rounded-[20px] bg-marca-ciano px-5 py-3.5 whitespace-pre-line text-texto-sobre-cor texto-corpo"
      >
        <span className="sr-only">Você: </span>
        {children}
      </m.p>
    )
  return (
    <m.div initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="flex max-w-[min(90%,64ch)] items-start gap-3">
      <RostoMentor />
      <p className="rounded-[20px] bg-marca-violeta-fundo px-5 py-3.5 whitespace-pre-line text-texto-principal texto-corpo">
        <span className="mb-1 block text-[light-dark(#5b45c9,var(--marca-violeta))] texto-detalhe-forte">Mentor</span>
        {children}
      </p>
    </m.div>
  )
}
