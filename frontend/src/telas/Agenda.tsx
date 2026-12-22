import * as m from 'motion/react-m'
import { useMemo, useState } from 'react'
import { COR_GRAFICO } from '@/componentes/Graficos'
import { Painel } from '@/componentes/ui/Bloco'
import { Botao } from '@/componentes/ui/Botao'
import { Etapa } from '@/componentes/ui/Etapa'
import { type Candidatura, type Entrevista, type Etapa as NomeEtapa, NOME_ETAPA } from '@/dominio/tipos'
import { useIntegracoes } from '@/estado/integracoes'
import { useLoja } from '@/estado/loja'
import { irPara } from '@/estado/rota'
import { useTela } from '@/estado/tela'
import { cn } from '@/lib/cn'
import { hora, inicioDoDia } from '@/lib/datas'
import { diaCurto, duracao } from '@/lib/formato'

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const mesAno = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
const diaLongo = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

function Calendario({ marcados, dia, escolher }: { marcados: Map<number, NomeEtapa>; dia: number | null; escolher(dia: number | null): void }) {
  const [mes, setMes] = useState(() => {
    const hoje = new Date()
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  })
  const hoje = inicioDoDia(Date.now())
  const dias = useMemo(() => {
    const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate()
    return Array.from({ length: total }, (_, i) => new Date(mes.getFullYear(), mes.getMonth(), i + 1).getTime())
  }, [mes])
  const andar = (passo: number) => setMes((atual) => new Date(atual.getFullYear(), atual.getMonth() + passo, 1))
  const titulo = mesAno.format(mes)
  return (
    <Painel className="p-6">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-texto-principal titulo-card" aria-live="polite">
          {titulo.charAt(0).toUpperCase() + titulo.slice(1)}
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => andar(-1)}
            className="grid size-10 place-items-center rounded-full bg-superficie-elevada text-texto-principal"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Próximo mês"
            onClick={() => andar(1)}
            className="grid size-10 place-items-center rounded-full bg-superficie-elevada text-texto-principal"
          >
            ›
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        <div aria-hidden className="contents">
          {SEMANA.map((d) => (
            <span key={d} className="pb-2 text-texto-apagado texto-micro">
              {d}
            </span>
          ))}
        </div>
        <div className="contents">
          {dias.map((d, i) => {
            const etapa = marcados.get(d)
            const ativo = dia === d
            const eHoje = d === hoje
            return (
              <span key={d} className="grid justify-items-center" style={i === 0 ? { gridColumnStart: mes.getDay() + 1 } : undefined}>
                <button
                  type="button"
                  aria-pressed={ativo}
                  aria-label={`${diaLongo.format(d)}${etapa ? ', tem conversa' : ''}`}
                  onClick={() => escolher(ativo ? null : d)}
                  className={cn(
                    'relative grid size-10 place-items-center rounded-full tabular-nums transition-colors',
                    ativo
                      ? 'bg-marca-amarelo text-texto-sobre-cor texto-rotulo'
                      : eHoje
                        ? 'bg-neutro-claro text-texto-sobre-cor texto-rotulo'
                        : 'hover:bg-superficie-elevada',
                    !ativo && !eHoje && (etapa ? 'text-texto-principal texto-rotulo' : 'text-texto-apagado texto-legenda'),
                  )}
                >
                  {new Date(d).getDate()}
                </button>
                <span aria-hidden className="mt-0.5 size-1.5 rounded-full" style={{ background: etapa ? COR_GRAFICO[etapa] : 'transparent' }} />
              </span>
            )
          })}
        </div>
      </div>
      <ul className="mt-5 flex flex-wrap gap-4 text-texto-suave texto-detalhe">
        {(['triagem', 'tecnica', 'final'] as const).map((etapa) => (
          <li key={etapa} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full" style={{ background: COR_GRAFICO[etapa] }} />
            {NOME_ETAPA[etapa]}
          </li>
        ))}
      </ul>
    </Painel>
  )
}

function Destaque({ entrevista: e, candidatura: c }: { entrevista: Entrevista; candidatura: Candidatura }) {
  const abrir = useTela((s) => s.abrir)
  return (
    <m.li layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="rounded-cartao bg-marca-rosa p-6 text-texto-sobre-cor">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="texto-rotulo">
          {diaCurto(e.inicio)} · {hora(e.inicio)} · {duracao(e.minutos)}
        </p>
        <span className="inline-flex h-7 items-center gap-2 rounded-full bg-texto-sobre-cor px-3 text-neutro-branco texto-detalhe-forte">
          <span aria-hidden className="size-2 rounded-full" style={{ background: COR_GRAFICO[c.etapa] }} />
          {NOME_ETAPA[c.etapa]}
        </span>
      </div>
      <h3 className="mt-2 font-titulo text-[36px] leading-tight font-medium tracking-[-0.5px]">{c.empresa}</h3>
      <p className="mt-1 texto-legenda">
        {e.titulo} · {c.cargo}
      </p>
      <button
        type="button"
        onClick={(ev) => abrir({ tipo: 'candidatura', id: c.id }, ev.currentTarget)}
        className="mt-4 h-[38px] rounded-full bg-texto-sobre-cor px-5 text-neutro-branco transition-transform texto-botao active:scale-95"
      >
        Preparar<span className="sr-only"> a conversa com {c.empresa}</span>
      </button>
    </m.li>
  )
}

export default function Agenda() {
  const entrevistas = useLoja((s) => s.entrevistas)
  const candidaturas = useLoja((s) => s.candidaturas)
  const abrir = useTela((s) => s.abrir)
  const noGoogle = useIntegracoes((s) => s.google.conectado && s.google.enviarEntrevistas)
  const [dia, setDia] = useState<number | null>(null)
  const porId = useMemo(() => new Map(candidaturas.map((c) => [c.id, c])), [candidaturas])
  const marcados = useMemo(() => {
    const mapa = new Map<number, NomeEtapa>()
    for (const e of entrevistas) {
      const c = porId.get(e.candidaturaId)
      if (c) mapa.set(inicioDoDia(e.inicio), c.etapa)
    }
    return mapa
  }, [entrevistas, porId])
  const agora = Date.now()
  const futuras = entrevistas.filter((e) => e.inicio > agora)
  const mostradas = dia === null ? futuras : entrevistas.filter((e) => inicioDoDia(e.inicio) === dia)

  return (
    <div className="grid gap-3 px-4 pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,552px)] lg:px-8">
      <div className="grid content-start gap-3">
        <Calendario marcados={marcados} dia={dia} escolher={setDia} />
        <section className="rounded-cartao bg-marca-violeta p-7 text-texto-sobre-cor">
          <p className="texto-rotulo">Google Agenda</p>
          <h2 className="mt-2 font-titulo text-[34px] leading-tight font-medium tracking-[-0.5px]">Suas conversas no celular</h2>
          <p className="mt-2 max-w-[52ch] texto-corpo">
            {noGoogle
              ? 'Suas entrevistas já vão para o Google Agenda, com aviso antes de cada uma.'
              : 'Mande as entrevistas para o Google Agenda, com aviso antes de cada uma.'}
          </p>
          <button
            type="button"
            onClick={() => irPara('integracoes')}
            className="mt-6 h-11 rounded-full bg-texto-sobre-cor px-[22px] text-neutro-branco transition-transform texto-rotulo active:scale-95"
          >
            {noGoogle ? 'Ver ajustes da agenda' : 'Mandar para o Google Agenda'}
          </button>
        </section>
      </div>

      <section aria-labelledby="titulo-lista" className="grid content-start gap-3">
        <div className="flex items-center justify-between px-1 pt-1">
          <h2 id="titulo-lista" className="text-texto-principal titulo-card">
            {dia === null ? 'Próximas conversas' : diaCurto(dia)}
          </h2>
          {dia !== null && (
            <Botao tipo="fantasma" tamanho="p" onClick={() => setDia(null)}>
              Ver todos os dias
            </Botao>
          )}
        </div>
        <ol className="grid gap-3">
          {mostradas.length === 0 && (
            <li className="rounded-cartao bg-superficie-cartao p-10 text-center">
              <p className="text-texto-principal titulo-card">Dia livre</p>
              <p className="text-texto-apagado texto-corpo">Nenhuma conversa marcada.</p>
            </li>
          )}
          {mostradas.map((e, i) => {
            const c = porId.get(e.candidaturaId)
            if (!c) return null
            if (dia === null && i === 0) return <Destaque key={e.id} entrevista={e} candidatura={c} />
            return (
              <m.li key={e.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                <button
                  type="button"
                  onClick={(ev) => abrir({ tipo: 'candidatura', id: c.id }, ev.currentTarget)}
                  className="flex w-full items-center gap-5 rounded-cartao bg-superficie-cartao p-[22px] text-left transition-colors hover:bg-superficie-elevada"
                >
                  <span className="w-[76px] shrink-0">
                    <b className="block text-texto-principal tabular-nums titulo-hora">{hora(e.inicio)}</b>
                    <span className="text-texto-apagado texto-micro">{duracao(e.minutos)}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-texto-principal texto-rotulo">
                      {e.titulo} · {c.empresa}
                    </b>
                    <span className="block text-texto-apagado texto-detalhe">{diaCurto(e.inicio)}</span>
                  </span>
                  <Etapa etapa={c.etapa} className="max-sm:hidden" />
                </button>
              </m.li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
