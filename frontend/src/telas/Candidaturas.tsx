import { lazy, Suspense, useDeferredValue, useMemo, useState } from 'react'
import { Lista } from '@/componentes/Lista'
import { Icone, type NomeIcone } from '@/componentes/ui/Icone'
import { OpcaoSegmentada } from '@/componentes/ui/OpcaoSegmentada'
import { Seletor } from '@/componentes/ui/Seletor'
import { avancou, filtrar } from '@/dominio/funil'
import { ETAPAS, type Etapa, NOME_ETAPA, PLATAFORMAS } from '@/dominio/tipos'
import { useLoja } from '@/estado/loja'
import { useTela } from '@/estado/tela'

const Quadro = lazy(() => import('@/componentes/Quadro'))
const VISOES = [
  { valor: 'quadro', nome: 'Quadro' },
  { valor: 'lista', nome: 'Lista' },
] as const
type Visao = (typeof VISOES)[number]['valor']
const porcento = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 })

const TOM = {
  ciano: 'bg-marca-ciano-chip text-marca-ciano-claro',
  violeta: 'bg-marca-violeta-fundo text-marca-violeta',
  rosa: 'bg-marca-rosa-fundo text-marca-rosa',
  lima: 'bg-marca-lima-fundo text-marca-lima',
} as const

function Numero({ icone, tom, nome, valor }: { icone: NomeIcone; tom: keyof typeof TOM; nome: string; valor: string | number }) {
  return (
    <div className="flex flex-col rounded-cartao bg-superficie-cartao p-[18px]">
      <span aria-hidden className={`grid size-10 place-items-center rounded-full ${TOM[tom]}`}>
        <Icone nome={icone} />
      </span>
      <span className="mt-4 text-texto-apagado texto-detalhe">{nome}</span>
      <span className="text-texto-principal tabular-nums titulo-numero-medio">{valor}</span>
    </div>
  )
}

export default function Candidaturas() {
  const candidaturas = useLoja((s) => s.candidaturas)
  const entrevistas = useLoja((s) => s.entrevistas)
  const { etapa, filtrarEtapa } = useTela()
  const [visao, setVisao] = useState<Visao>(etapa === 'todas' ? 'quadro' : 'lista')
  const [busca, setBusca] = useState('')
  const [plataforma, setPlataforma] = useState('todas')
  const termo = useDeferredValue(busca)
  const filtradas = useMemo(
    () => filtrar(candidaturas, { busca: termo, etapa: visao === 'lista' ? etapa : 'todas', plataforma }),
    [candidaturas, termo, etapa, plataforma, visao],
  )
  const numeros = useMemo(() => {
    const vivas = candidaturas.filter((c) => !c.arquivada)
    const agora = Date.now()
    return {
      total: vivas.length,
      ativas: vivas.filter((c) => c.etapa !== 'recusada').length,
      entrevistas: entrevistas.filter((e) => e.inicio > agora).length,
      resposta: vivas.length === 0 ? 0 : vivas.filter(avancou).length / vivas.length,
    }
  }, [candidaturas, entrevistas])

  return (
    <div className="flex h-full min-h-[560px] flex-col px-4 lg:px-8">
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Numero icone="candidaturas" tom="ciano" nome="Candidaturas" valor={numeros.total} />
        <Numero icone="fila" tom="violeta" nome="Ativas" valor={numeros.ativas} />
        <Numero icone="agenda" tom="rosa" nome="Entrevistas" valor={numeros.entrevistas} />
        <Numero icone="analises" tom="lima" nome="Taxa de resposta" valor={porcento.format(numeros.resposta)} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <OpcaoSegmentada rotulo="Visão" opcoes={VISOES} valor={visao} aoMudar={setVisao} className="bg-superficie-cartao" />
        <label className="relative min-w-[200px] flex-1 max-sm:basis-full lg:max-w-[300px]">
          <span className="sr-only">Buscar empresa ou cargo</span>
          <span aria-hidden className="absolute top-1/2 left-4 size-3.5 -translate-y-1/2 rounded-full border-[1.5px] border-texto-apagado" />
          <input
            id="busca-candidaturas"
            type="search"
            className="h-11 w-full rounded-full bg-superficie-cartao pr-4 pl-10 text-texto-principal outline-none texto-campo placeholder:text-texto-apagado focus-visible:shadow-[0_0_0_2px_var(--marca-ciano-claro)]"
            placeholder="Empresa ou cargo"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        {visao === 'lista' && (
          <Seletor id="filtro-etapa" rotulo="Etapa" valor={etapa} aoMudar={(v) => filtrarEtapa(v as Etapa | 'todas')}>
            <option value="todas">Toda etapa</option>
            {ETAPAS.map((e) => (
              <option key={e} value={e}>
                {NOME_ETAPA[e]}
              </option>
            ))}
          </Seletor>
        )}
        <Seletor id="filtro-plataforma" rotulo="Plataforma" valor={plataforma} aoMudar={setPlataforma}>
          <option value="todas">Todo site</option>
          {PLATAFORMAS.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </Seletor>
        <span className="ml-auto text-texto-apagado tabular-nums texto-detalhe max-sm:w-full max-sm:text-right" aria-live="polite">
          {filtradas.length} {filtradas.length === 1 ? 'mostrada' : 'mostradas'}
        </span>
      </div>

      {filtradas.length === 0 ? (
        <div className="grid flex-1 place-content-center gap-2 rounded-cartao bg-superficie-cartao p-10 text-center mb-6">
          <p className="text-texto-principal titulo-card">Nada por aqui</p>
          <p className="text-texto-apagado texto-corpo">Tente outra palavra ou tire um filtro.</p>
        </div>
      ) : (
        <Suspense fallback={null}>{visao === 'quadro' ? <Quadro candidaturas={filtradas} /> : <Lista candidaturas={filtradas} />}</Suspense>
      )}
    </div>
  )
}
