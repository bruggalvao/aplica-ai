import { AnimatePresence } from 'motion/react'
import { type ReactNode, useEffect, useRef } from 'react'
import { Marca } from '@/componentes/Marca'
import { Botao, type TipoBotao } from '@/componentes/ui/Botao'
import { Painel } from '@/componentes/ui/Bloco'
import { Esqueleto } from '@/componentes/ui/Esqueleto'
import { OpcaoSegmentada } from '@/componentes/ui/OpcaoSegmentada'
import { irPara } from '@/estado/rota'
import { comAMesmaConta } from '@/estado/sessao'
import { FILTROS, type Filtro, useVagas, useVisiveis } from '@/estado/vagas'
import { Arrastavel } from './Arrastavel'
import type { AoCandidatar } from './Candidatar'
import { Cartao } from './Cartao'
import { Coracao } from './Marcas'

const NOME: Record<Filtro, string> = { novas: 'Novas', todas: 'Todas', favoritas: 'Favoritas', com_nota: 'Com nota' }
const VAZIO: Record<Exclude<Filtro, 'todas'>, string> = {
  novas: 'Nenhuma vaga nova.',
  favoritas: 'Nenhuma favorita ainda',
  com_nota: 'Nenhuma vaga com nota ainda',
}

const buscar = () => void comAMesmaConta(() => useVagas.getState().buscar())
const filtrar = (filtro: Filtro) => {
  if (filtro !== useVagas.getState().filtro) void comAMesmaConta(() => useVagas.getState().filtrar(filtro))
}

type PropsRecado = { titulo: string; texto?: ReactNode; icone?: ReactNode; acao: string; tipo?: TipoBotao; aoClicar: () => void }

/** A tela sem lista: o que houve e o que dá para fazer. */
export function Recado({ titulo, texto, icone = <Marca />, acao, tipo = 'escuro', aoClicar }: PropsRecado) {
  return (
    <Painel className="grid justify-items-center gap-3 py-10 text-center">
      {icone}
      <h2 className="text-texto-principal titulo-card">{titulo}</h2>
      {texto && <p className="text-texto-apagado texto-corpo">{texto}</p>}
      <Botao tipo={tipo} onClick={aoClicar}>
        {acao}
      </Botao>
    </Painel>
  )
}

/** A conexão que volta tenta sozinha. */
function Falha({ comVagaAberta }: { comVagaAberta: boolean }) {
  useEffect(() => {
    addEventListener('online', buscar)
    return () => removeEventListener('online', buscar)
  }, [])
  if (navigator.onLine) return <Recado titulo="Não consegui carregar suas vagas." acao="Tentar de novo" aoClicar={buscar} />
  return (
    <Recado
      titulo="Você está sem internet"
      texto="Suas vagas aparecem quando a conexão voltar."
      acao="Tentar de novo"
      // Um amarelo por tela: com uma vaga aberta ao lado, ele é do "Candidatar".
      tipo={comVagaAberta ? 'escuro' : 'primario'}
      aoClicar={buscar}
    />
  )
}

function Vazio({ filtro }: { filtro: Filtro }) {
  if (filtro === 'todas') return <Recado titulo="Ainda não há vagas." acao="Rever meu perfil" aoClicar={() => irPara('perfil')} />
  const coracao = (
    <span aria-hidden className="grid size-11 place-items-center rounded-full bg-superficie-elevada">
      <Coracao vazio className="size-5" />
    </span>
  )
  const comoFavoritar = (
    <>
      <span className="lg:hidden">Na lista, arraste uma vaga para a direita.</span>
      <span className="max-lg:hidden">Abra uma vaga e clique em Favoritar.</span>
    </>
  )
  return (
    <Recado
      titulo={VAZIO[filtro]}
      {...(filtro === 'favoritas' && { texto: comoFavoritar, icone: coracao })}
      acao="Ver todas as vagas"
      aoClicar={() => filtrar('todas')}
    />
  )
}

function Carregando() {
  return (
    <div className="grid gap-2">
      {[1, 2, 3, 4].map((n) => (
        <div key={n} aria-hidden className="flex gap-3.5 rounded-bloco bg-superficie-cartao p-4">
          <span className="size-11 shrink-0 rounded-full bg-superficie-elevada" />
          <div className="grid flex-1 gap-3">
            <Esqueleto className="w-4/5" />
            <Esqueleto className="w-2/5" />
            <Esqueleto className="h-7 w-3/5 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

type PropsMais = { mais: 'parado' | 'carregando' | 'erro'; oQue: string; aoClicar: () => void }

/** A próxima página. A falha não tira da tela o que já veio. */
export function MostrarMais({ mais, oQue, aoClicar }: PropsMais) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
      <Botao tipo="escuro" aria-busy={mais === 'carregando'} onClick={aoClicar}>
        {mais === 'carregando' ? 'Carregando…' : 'Mostrar mais'}
      </Botao>
      {mais === 'erro' && (
        <p role="alert" className="text-texto-erro texto-legenda-media">
          Não consegui carregar mais {oQue}.
        </p>
      )}
    </div>
  )
}

type PropsLista = {
  vagaAberta: string | null
  aoCandidatar: AoCandidatar /** Depois de "Desfazer" o descarte feito arrastando. */
  aoDevolver(id: string): void
}

function Cartoes({ vagaAberta, aoCandidatar, aoDevolver }: PropsLista) {
  const { temMais, mais } = useVagas()
  const itens = useVisiveis()
  const lista = useRef<HTMLUListElement>(null)
  async function mostrarMais() {
    const antes = itens.length
    await comAMesmaConta(() => useVagas.getState().mostrarMais())
    // Na última página o botão some: o foco vai para a primeira vaga que chegou, e não para o começo da tela.
    if (!useVagas.getState().temMais) lista.current?.children[antes]?.querySelector('a')?.focus({ preventScroll: true })
  }
  return (
    <>
      <ul ref={lista} className="grid gap-2">
        <AnimatePresence initial={false}>
          {itens.map((vaga) => (
            <Arrastavel key={vaga.id} vaga={vaga} aoDevolver={aoDevolver}>
              <Cartao vaga={vaga} aberta={vaga.id === vagaAberta} aoCandidatar={aoCandidatar} />
            </Arrastavel>
          ))}
        </AnimatePresence>
      </ul>
      {temMais && <MostrarMais mais={mais} oQue="vagas" aoClicar={() => void mostrarMais()} />}
    </>
  )
}

export function Lista({ vagaAberta, aoCandidatar, aoDevolver }: PropsLista) {
  const { filtro, situacao, temMais, totais } = useVagas()
  const temCartoes = useVisiveis().length > 0 || temMais
  useEffect(buscar, [])
  const vazia = situacao === 'pronta' && !temCartoes
  // Sem nenhuma vaga, ou antes de saber se há alguma, não há o que filtrar.
  const comFiltros = filtro !== 'todas' || (Boolean(totais.todas) && !vazia)

  return (
    <>
      {comFiltros && (
        <OpcaoSegmentada
          rotulo="Mostrar"
          valor={filtro}
          aoMudar={filtrar}
          opcoes={FILTROS.map((valor) => ({ valor, nome: totais[valor] === undefined ? NOME[valor] : `${NOME[valor]} ${totais[valor]}` }))}
          className="mb-3 flex bg-superficie-cartao"
        />
      )}
      <p role="status" className="sr-only">
        {situacao === 'carregando' && 'Carregando vagas'}
      </p>
      {situacao === 'carregando' && <Carregando />}
      {situacao === 'erro' && <Falha comVagaAberta={vagaAberta !== null} />}
      {vazia && <Vazio filtro={filtro} />}
      {temCartoes && <Cartoes vagaAberta={vagaAberta} aoCandidatar={aoCandidatar} aoDevolver={aoDevolver} />}
    </>
  )
}
