import * as m from 'motion/react-m'
import { useMemo, useState } from 'react'
import { agruparPorEtapa, enviosPorDia } from '@/dominio/funil'
import { type Candidatura, ETAPAS, type Etapa, NOME_ETAPA } from '@/dominio/tipos'
import { useTela } from '@/estado/tela'
import { cn } from '@/lib/cn'
import { DIA, dataCurta } from '@/lib/datas'
import { OpcaoSegmentada } from './ui/OpcaoSegmentada'

/** Cor de cada etapa nos gráficos: o ciano claro para enviada, e o resto como no quadro. */
export const COR_GRAFICO: Record<Etapa, string> = {
  enviada: 'var(--etapa-enviada)',
  triagem: 'var(--marca-amarelo)',
  tecnica: 'var(--marca-violeta)',
  final: 'var(--marca-rosa)',
  oferta: 'var(--marca-lima)',
  recusada: 'var(--etapa-recusada)',
}

const DIAS = 14
const SEMANAS = 12
const VISOES = [
  { valor: 'dia', nome: 'Dia' },
  { valor: 'semana', nome: 'Semana' },
] as const
type Visao = (typeof VISOES)[number]['valor']

type Barra = { rotulo: string; valor: number }

function useRitmo(candidaturas: Candidatura[], visao: Visao): Barra[] {
  return useMemo(() => {
    const agora = Date.now()
    if (visao === 'dia') {
      const dias = enviosPorDia(candidaturas, 3, agora).slice(-DIAS)
      return dias.map((valor, i) => ({ valor, rotulo: i === dias.length - 1 ? 'hoje' : dataCurta(agora - (dias.length - 1 - i) * DIA) }))
    }
    const dias = enviosPorDia(candidaturas, SEMANAS, agora)
    const semanas: Barra[] = []
    for (let fim = dias.length; fim > 0; fim -= 7) {
      const inicio = Math.max(0, fim - 7)
      const valor = dias.slice(inicio, fim).reduce((soma, n) => soma + n, 0)
      const atras = dias.length - fim
      semanas.unshift({ valor, rotulo: atras === 0 ? 'esta semana' : `semana de ${dataCurta(agora - (atras + (fim - inicio) - 1) * DIA)}` })
    }
    return semanas
  }, [candidaturas, visao])
}

/** Ritmo de envio: barras por dia ou por semana. A última barra é a de agora e ganha a cor clara. */
export function Ritmo({ candidaturas, titulo, texto, total = false }: { candidaturas: Candidatura[]; titulo: string; texto: string; total?: boolean }) {
  const [visao, setVisao] = useState<Visao>('dia')
  const barras = useRitmo(candidaturas, visao)
  const maior = Math.max(1, ...barras.map((b) => b.valor))
  const soma = barras.reduce((s, b) => s + b.valor, 0)
  const meio = Math.floor((barras.length - 1) / 2)
  return (
    <section className="flex min-h-[320px] flex-col rounded-cartao bg-superficie-cartao p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-texto-principal titulo-card">{titulo}</h2>
          <p className="mt-1 text-texto-apagado texto-detalhe">{visao === 'dia' ? texto : `Por semana, nas últimas ${SEMANAS} semanas`}</p>
        </div>
        <OpcaoSegmentada rotulo="Ver por" opcoes={VISOES} valor={visao} aoMudar={setVisao} />
      </div>
      {total && <p className="mt-3 text-texto-principal tabular-nums titulo-numero-medio">{soma}</p>}
      <ol aria-label={`${titulo}, ${visao === 'dia' ? 'por dia' : 'por semana'}`} className="mt-4 flex min-h-[140px] flex-1 items-end gap-1.5 sm:gap-2">
        {barras.map((barra, i) => {
          const ultima = i === barras.length - 1
          return (
            <li key={barra.rotulo} className="group relative flex h-full flex-1 flex-col justify-end">
              <span className="sr-only">
                {barra.rotulo}: {barra.valor} {barra.valor === 1 ? 'envio' : 'envios'}
              </span>
              <span
                aria-hidden
                className={cn(
                  'pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full bg-neutro-claro px-2.5 py-1 whitespace-nowrap text-texto-sobre-cor tabular-nums texto-micro-forte transition-opacity',
                  ultima ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                )}
                style={{ bottom: `calc(${(barra.valor / maior) * 100}% + 8px)` }}
              >
                {barra.valor} {ultima ? (visao === 'dia' ? 'hoje' : 'agora') : ''}
              </span>
              <m.span
                aria-hidden
                className={cn('block w-full origin-bottom rounded-[10px]', ultima ? 'bg-marca-ciano-claro' : 'bg-marca-ciano-medio group-hover:brightness-125')}
                style={{ height: `${Math.max(3, (barra.valor / maior) * 100)}%` }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 26, delay: i * 0.02 }}
              />
            </li>
          )
        })}
      </ol>
      <div aria-hidden className="mt-3 flex justify-between text-texto-apagado texto-micro">
        <span>{barras[0]?.rotulo}</span>
        <span>{barras[meio]?.rotulo}</span>
        <span className="text-texto-principal">{barras.at(-1)?.rotulo}</span>
      </div>
    </section>
  )
}

/** Onde estão agora: quantas candidaturas em cada etapa. A barra divide o total e cada linha abre a etapa. */
export function OndeEstao({ candidaturas, comRecusadas = false, texto }: { candidaturas: Candidatura[]; comRecusadas?: boolean; texto: string }) {
  const verEtapa = useTela((s) => s.verEtapa)
  const grupos = useMemo(() => agruparPorEtapa(candidaturas.filter((c) => !c.arquivada)), [candidaturas])
  const etapas = ETAPAS.filter((e) => comRecusadas || e !== 'recusada')
  const total = etapas.reduce((s, e) => s + grupos[e].length, 0)
  return (
    <section className="flex flex-col rounded-cartao bg-superficie-cartao p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-texto-principal titulo-card">Onde estão agora</h2>
        <p className="text-texto-apagado texto-detalhe">{texto}</p>
      </div>
      <div aria-hidden className="mt-6 flex h-3.5 gap-[3px]">
        {etapas.map((etapa) =>
          grupos[etapa].length === 0 ? null : (
            <m.span
              key={etapa}
              className="block h-full min-w-3.5 rounded-full"
              style={{ background: COR_GRAFICO[etapa], flexGrow: grupos[etapa].length }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ type: 'spring', stiffness: 220, damping: 28 }}
            />
          ),
        )}
        {total === 0 && <span className="block h-full flex-1 rounded-full bg-superficie-elevada" />}
      </div>
      <ul className="mt-5 grid gap-0.5">
        {etapas.map((etapa) => (
          <li key={etapa}>
            <button
              type="button"
              onClick={() => verEtapa(etapa)}
              className="-mx-2 flex h-8 w-[calc(100%+16px)] items-center gap-2.5 rounded-[10px] px-2 text-left transition-colors hover:bg-superficie-elevada"
            >
              <span aria-hidden className="size-2 rounded-full" style={{ background: COR_GRAFICO[etapa] }} />
              <span className="flex-1 text-texto-suave texto-legenda">{NOME_ETAPA[etapa]}</span>
              <span className="text-texto-principal tabular-nums texto-rotulo">{grupos[etapa].length}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

type Taxa = { label: string; value: number }
const porcento = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 })

/** Barras deitadas: uma taxa por linha. A maior ganha o lima. */
export function BarrasDeitadas({ titulo, itens }: { titulo: string; itens: Taxa[] }) {
  const ordenados = [...itens].sort((a, b) => b.value - a.value)
  const maior = Math.max(...ordenados.map((i) => i.value), 0)
  return (
    <section className="rounded-cartao bg-superficie-cartao p-6">
      <h2 className="text-texto-principal titulo-card">{titulo}</h2>
      <ul className="mt-5 grid gap-3">
        {ordenados.map((item, i) => (
          <li key={item.label} className="grid grid-cols-[88px_minmax(0,1fr)_44px] items-center gap-3">
            <span className="truncate text-texto-suave texto-legenda">{item.label}</span>
            <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-superficie-elevada">
              <m.span
                className={cn('block h-full origin-left rounded-full', item.value === maior && maior > 0 ? 'bg-marca-lima' : 'bg-marca-ciano-medio')}
                style={{ width: `${item.value * 100}%` }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 26, delay: i * 0.04 }}
              />
            </span>
            <span className="text-right text-texto-principal tabular-nums texto-rotulo">{porcento.format(item.value)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Colunas por faixa: a mais alta ganha o lima. O valor aparece ao passar o mouse e para leitores de tela. */
export function Colunas({ titulo, texto, itens }: { titulo: string; texto?: string; itens: Taxa[] }) {
  const maior = Math.max(...itens.map((i) => i.value), 0)
  return (
    <section className="flex flex-col rounded-cartao bg-superficie-cartao p-6">
      <h2 className="text-texto-principal titulo-card">{titulo}</h2>
      {texto && <p className="mt-1 text-texto-apagado texto-detalhe">{texto}</p>}
      <ol className="mt-5 flex min-h-[120px] flex-1 items-end gap-4">
        {itens.map((item, i) => (
          <li key={item.label} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
            <span className="text-texto-principal tabular-nums opacity-0 transition-opacity texto-micro-forte group-hover:opacity-100">
              {porcento.format(item.value)}
            </span>
            <span className="flex w-full flex-1 items-end">
              <m.span
                aria-hidden
                className={cn('block w-full origin-bottom rounded-[14px]', item.value === maior && maior > 0 ? 'bg-marca-lima' : 'bg-marca-ciano-medio')}
                style={{ height: `${Math.max(6, (maior === 0 ? 0 : item.value / maior) * 100)}%` }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ type: 'spring', stiffness: 240, damping: 24, delay: i * 0.05 }}
              />
            </span>
            <span className="text-texto-apagado texto-micro">
              <span className="sr-only">Nota </span>
              {item.label}
              <span className="sr-only">: {porcento.format(item.value)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
