import * as m from 'motion/react-m'
import { useMemo } from 'react'
import { OndeEstao, Ritmo } from '@/componentes/Graficos'
import { plural, type Tarefa, useTarefas } from '@/componentes/resumo'
import { Botao } from '@/componentes/ui/Botao'
import { CartaoNumero, Painel } from '@/componentes/ui/Bloco'
import { Etapa } from '@/componentes/ui/Etapa'
import { avancou, DIAS_SEM_RESPOSTA, enviadasNoDia } from '@/dominio/funil'
import type { Candidatura, Entrevista } from '@/dominio/tipos'
import { META_DO_DIA, useLoja } from '@/estado/loja'
import { irPara } from '@/estado/rota'
import { useTela } from '@/estado/tela'
import { DIA } from '@/lib/datas'
import { duracao, quando } from '@/lib/formato'

const CONVERSAS = 4
const porcento = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 })

export default function Hoje() {
  const { candidaturas, entrevistas, fila } = useLoja()
  const enviadasHoje = useMemo(() => enviadasNoDia(candidaturas), [candidaturas])
  const ativas = useMemo(() => candidaturas.filter((c) => !c.arquivada && c.etapa !== 'recusada'), [candidaturas])
  const responderam = useMemo(() => {
    const vivas = candidaturas.filter((c) => !c.arquivada)
    return { total: vivas.length, sim: vivas.filter(avancou).length }
  }, [candidaturas])
  const porId = useMemo(() => new Map(candidaturas.map((c) => [c.id, c])), [candidaturas])
  const agora = Date.now()
  const futuras = entrevistas.filter((e) => e.inicio > agora)
  const naSemana = futuras.filter((e) => e.inicio < agora + 7 * DIA)
  const faltam = META_DO_DIA - enviadasHoje

  return (
    <div className="grid gap-3 px-4 pb-8 lg:px-8">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <CartaoNumero
          cor="ciano"
          titulo="Enviadas hoje"
          texto={faltam > 0 ? `Faltam ${faltam} para a meta` : 'Meta do dia batida'}
          valor={enviadasHoje}
          href="#candidaturas"
          className="max-xl:col-span-2"
        />
        <CartaoNumero
          cor="lima"
          titulo="Responderam"
          texto={`${responderam.sim} de ${responderam.total} candidaturas`}
          valor={porcento.format(responderam.total === 0 ? 0 : responderam.sim / responderam.total)}
          href="#analises"
        />
        <CartaoNumero cor="rosa" titulo="Entrevistas" texto="nos próximos 7 dias" valor={naSemana.length} href="#agenda" />
        <CartaoNumero cor="violeta" titulo="Na fila do robô" texto="esperando sua decisão" valor={fila.length} href="#fila" className="max-xl:col-span-2" />
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_372px]">
        <div className="grid min-w-0 gap-3">
          <Ritmo candidaturas={candidaturas} titulo="Seu ritmo" texto="Envios nos últimos 14 dias" total />
          <div className="grid gap-3 md:grid-cols-2">
            <PrecisaDeVoce />
            <OndeEstao candidaturas={candidaturas} texto={`${ativas.length} ativas`} />
          </div>
        </div>
        <Conversas entrevistas={futuras.slice(0, CONVERSAS)} porId={porId} />
      </div>
    </div>
  )
}

function PrecisaDeVoce() {
  const tarefas = useTarefas()
  const arquivar = useLoja((s) => s.arquivar)
  const acao = (t: Tarefa) => {
    if (t.tipo === 'login') return { titulo: `O login da ${t.conta} venceu`, texto: 'Robô parado por lá', botao: 'Arrumar', fazer: () => irPara('integracoes') }
    if (t.tipo === 'captcha')
      return {
        titulo: `${plural(t.total, 'vaga parou', 'vagas pararam')} no captcha`,
        texto: 'Só falta o teste',
        botao: 'Resolver',
        fazer: () => irPara('fila'),
      }
    return {
      titulo: `${t.ids.length} sem resposta`,
      texto: `Há mais de ${DIAS_SEM_RESPOSTA} dias`,
      botao: 'Arquivar',
      fazer: () => arquivar(t.ids),
    }
  }
  return (
    <Painel>
      <h2 className="text-texto-principal titulo-card">Precisa de você</h2>
      {tarefas.length === 0 ? (
        <p className="mt-4 text-texto-apagado texto-corpo">Nada esperando. O robô segue sozinho.</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {tarefas.map((t, i) => {
            const { titulo, texto, botao, fazer } = acao(t)
            return (
              <m.li key={titulo} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <b className="block text-texto-principal texto-rotulo">{titulo}</b>
                  <span className="block text-texto-apagado texto-detalhe">{texto}</span>
                </span>
                <Botao tipo={i === 0 ? 'claro' : 'escuro'} tamanho="p" onClick={fazer}>
                  {botao}
                </Botao>
              </m.li>
            )
          })}
        </ul>
      )}
    </Painel>
  )
}

function Conversas({ entrevistas, porId }: { entrevistas: Entrevista[]; porId: Map<string, Candidatura> }) {
  const abrir = useTela((s) => s.abrir)
  return (
    <section aria-labelledby="titulo-conversas" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between px-1 pt-1">
        <h2 id="titulo-conversas" className="text-texto-principal titulo-card">
          Próximas conversas
        </h2>
        <a href="#agenda" className="rounded-full px-3 py-1.5 text-texto-principal texto-botao hover:bg-superficie-cartao">
          Agenda
        </a>
      </div>
      {entrevistas.length === 0 && (
        <Painel>
          <p className="text-texto-apagado texto-corpo">Nenhuma conversa marcada.</p>
        </Painel>
      )}
      <ol className="grid gap-3">
        {entrevistas.map((e, i) => {
          const c = porId.get(e.candidaturaId)
          if (!c) return null
          const primeira = i === 0
          return (
            <m.li
              key={e.id}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.05 }}
              className="flex flex-col gap-2 rounded-[22px] bg-superficie-cartao p-[18px]"
            >
              <b className="text-texto-principal texto-corpo-forte">{c.empresa}</b>
              <Etapa etapa={c.etapa} className="self-start" />
              <div className="flex items-end justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-texto-apagado texto-detalhe">
                    {e.titulo} · {duracao(e.minutos)}
                  </span>
                  <span className={primeira ? 'text-marca-rosa texto-rotulo' : 'text-texto-principal texto-rotulo'}>{quando(e.inicio)}</span>
                </span>
                <Botao tipo={primeira ? 'primario' : 'claro'} tamanho="p" onClick={(ev) => abrir({ tipo: 'candidatura', id: c.id }, ev.currentTarget)}>
                  {primeira ? 'Preparar' : 'Ver'}
                  <span className="sr-only"> conversa com {c.empresa}</span>
                </Botao>
              </div>
            </m.li>
          )
        })}
      </ol>
    </section>
  )
}
