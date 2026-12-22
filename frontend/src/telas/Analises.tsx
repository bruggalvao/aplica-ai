import { useMemo, useState } from 'react'
import { BarrasDeitadas, Colunas, OndeEstao, Ritmo } from '@/componentes/Graficos'
import { CartaoNumero } from '@/componentes/ui/Bloco'
import { OpcaoSegmentada } from '@/componentes/ui/OpcaoSegmentada'
import { resumo, taxaPorAderencia, taxaPorPlataforma } from '@/dominio/funil'
import { useLoja } from '@/estado/loja'
import { diasEntre } from '@/lib/datas'

const PERIODOS = [
  { valor: '30', nome: '30 dias' },
  { valor: '60', nome: '60 dias' },
  { valor: 'tudo', nome: 'Tudo' },
] as const
type Periodo = (typeof PERIODOS)[number]['valor']
const porcento = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 })

export default function Analises() {
  const candidaturas = useLoja((s) => s.candidaturas)
  const [periodo, setPeriodo] = useState<Periodo>('tudo')
  const recorte = useMemo(
    () => (periodo === 'tudo' ? candidaturas : candidaturas.filter((c) => diasEntre(c.enviadaEm, Date.now()) < Number(periodo))),
    [candidaturas, periodo],
  )
  const numeros = useMemo(() => resumo(recorte), [recorte])
  const plataformas = useMemo(() => taxaPorPlataforma(recorte), [recorte])
  const aderencias = useMemo(() => taxaPorAderencia(recorte), [recorte])
  const melhorFaixa = aderencias.reduce((a, b) => (b.value > a.value ? b : a))
  const quando = periodo === 'tudo' ? 'Desde o começo' : `Nos últimos ${periodo} dias`

  return (
    <div className="grid gap-3 px-4 pb-8 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-texto-apagado texto-legenda">{quando}</p>
        <OpcaoSegmentada rotulo="Período" opcoes={PERIODOS} valor={periodo} aoMudar={setPeriodo} className="bg-superficie-cartao" />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <CartaoNumero cor="ciano" titulo="Enviadas" texto={quando} valor={numeros.enviadas} href="#candidaturas" />
        <CartaoNumero cor="lima" titulo="Viram triagem" texto="Alguém respondeu" valor={porcento.format(numeros.taxaTriagem)} href="#candidaturas" />
        <CartaoNumero
          cor="rosa"
          titulo="Viram técnica"
          texto="Chegaram na conversa técnica"
          valor={porcento.format(numeros.taxaTecnica)}
          href="#candidaturas"
        />
        <CartaoNumero cor="lima-claro" titulo="Dias até responder" texto="Média até o primeiro retorno" valor={numeros.diasAteResposta} href="#candidaturas" />
      </div>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_372px]">
        <Ritmo candidaturas={candidaturas} titulo="Seu ritmo de envio" texto="Por dia, nos últimos 14 dias" />
        <OndeEstao candidaturas={candidaturas} comRecusadas texto={`${candidaturas.filter((c) => !c.arquivada).length} no total`} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <BarrasDeitadas titulo="Quem mais chama para triagem" itens={plataformas} />
        <Colunas
          titulo="Chance de triagem pela nota da vaga"
          texto={melhorFaixa.value > 0 ? `Nota ${melhorFaixa.label} chama ${porcento.format(melhorFaixa.value)}` : 'Ainda sem respostas neste período'}
          itens={aderencias}
        />
      </div>
    </div>
  )
}
