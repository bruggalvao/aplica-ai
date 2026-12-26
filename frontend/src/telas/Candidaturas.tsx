import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Marca } from '@/componentes/Marca'
import { Painel } from '@/componentes/ui/Bloco'
import { Chip } from '@/componentes/ui/Chip'
import { Esqueleto } from '@/componentes/ui/Esqueleto'
import { OpcaoSegmentada } from '@/componentes/ui/OpcaoSegmentada'
import { GRUPOS, type Grupo, useCandidaturas } from '@/estado/candidaturas'
import { useVagaAberta } from '@/estado/rota'
import { comAMesmaConta } from '@/estado/sessao'
import { cn } from '@/lib/cn'
import { Cartao } from './candidaturas/Cartao'
import { VagaGuardada } from './candidaturas/VagaGuardada'
import { MostrarMais, Recado } from './vagas/Lista'
import { useVolta } from './vagas/useVolta'

const NOME: Record<Grupo, string> = { enviada: 'Me candidatei', entrevista: 'Entrevista' }

const buscar = (grupo: Grupo) => void comAMesmaConta(() => useCandidaturas.getState().buscar(grupo))
const buscarTudo = () => GRUPOS.forEach(buscar)

/** A conexão que volta tenta sozinha. */
function Falha({ aoTentar }: { aoTentar: () => void }) {
  useEffect(() => {
    addEventListener('online', aoTentar)
    return () => removeEventListener('online', aoTentar)
  }, [aoTentar])
  if (navigator.onLine) return <Recado titulo="Não consegui carregar suas candidaturas." acao="Tentar de novo" aoClicar={aoTentar} />
  return <Recado titulo="Você está sem internet" texto="Suas candidaturas aparecem quando a conexão voltar." acao="Tentar de novo" aoClicar={aoTentar} />
}

function Nenhuma() {
  return (
    <Painel className="grid justify-items-center gap-3 py-10 text-center">
      <Marca />
      <h2 className="text-texto-principal titulo-card">Nenhuma candidatura ainda.</h2>
      <p className="text-texto-apagado texto-corpo">As vagas em que você se candidatar vão aparecer aqui.</p>
    </Painel>
  )
}

function GrupoVazio({ grupo }: { grupo: Grupo }) {
  return (
    <Painel className="grid gap-2 py-10 text-center">
      <p className="text-texto-principal texto-corpo-forte">{grupo === 'enviada' ? 'Nenhuma esperando resposta.' : 'Nenhuma entrevista ainda.'}</p>
      {grupo === 'entrevista' && <p className="text-texto-apagado texto-corpo">Quando uma candidatura virar entrevista, marque no cartão dela.</p>}
    </Painel>
  )
}

function Carregando() {
  return (
    <div aria-hidden className="grid gap-3 lg:gap-2.5">
      {[1, 2, 3].map((n) => (
        <div key={n} className="grid gap-3.5 rounded-bloco bg-superficie-cartao p-[18px] lg:bg-superficie-fundo">
          <div className="grid gap-2.5">
            <Esqueleto className="w-3/5" />
            <Esqueleto className="w-2/5" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Esqueleto className="w-1/5" />
            <Esqueleto className="h-11 w-2/5 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** O título do grupo; no celular, onde ele não aparece, a opção marcada no alto. */
function focarGrupo(titulo?: HTMLElement | null) {
  titulo?.focus({ preventScroll: true })
  if (document.activeElement !== titulo) document.querySelector<HTMLElement>('main [role="radio"][aria-checked="true"]')?.focus({ preventScroll: true })
}

function Cartoes({ grupo }: { grupo: Grupo }) {
  const { itens, total, mais } = useCandidaturas((s) => s[grupo])
  const lista = useRef<HTMLUListElement>(null)
  async function mostrarMais() {
    const antes = new Set(itens.map(({ id }) => id))
    await comAMesmaConta(() => useCandidaturas.getState().mostrarMais(grupo))
    const depois = useCandidaturas.getState()[grupo]
    if (depois.itens.length < depois.total) return
    // Na última página o botão some: o foco vai para a primeira que chegou, e não para o começo da tela.
    flushSync(() => {})
    const primeira = depois.itens.findIndex(({ id }) => !antes.has(id))
    lista.current?.children[primeira]?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
  }
  /** O cartão que saiu leva o foco para o seguinte ou, sem outro, para o título do grupo. Quem já foi para outro lugar fica lá. */
  const aoSair = (item: HTMLElement | null) => {
    const vizinho = item?.nextElementSibling ?? item?.previousElementSibling
    const secao = item?.closest('section')
    return () => {
      const comFoco = document.activeElement
      if (comFoco !== document.body && !item?.contains(comFoco)) return
      flushSync(() => {})
      if (vizinho?.isConnected) return vizinho.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
      // Quem já saiu desta tela não perde o foco na outra.
      if (secao?.isConnected) focarGrupo(secao.querySelector('h2'))
    }
  }
  const aoVoltar = (id: string) => {
    flushSync(() => {})
    document.querySelector<HTMLElement>(`[data-candidatura="${id}"]`)?.focus()
  }
  return (
    <>
      <ul ref={lista} className="grid gap-3 lg:gap-2.5">
        {itens.map((candidatura) => (
          <li key={candidatura.id}>
            <Cartao candidatura={candidatura} aoSair={aoSair} aoVoltar={aoVoltar} />
          </li>
        ))}
      </ul>
      {itens.length < total && <MostrarMais mais={mais} oQue="candidaturas" aoClicar={() => void mostrarMais()} />}
    </>
  )
}

/** Uma coluna no computador; no celular, só o grupo escolhido aparece. */
function Coluna({ grupo, escolhido, esperando }: { grupo: Grupo; escolhido: boolean; esperando: boolean }) {
  const { situacao, total } = useCandidaturas((s) => s[grupo])
  const tentar = useRef(() => buscar(grupo)).current
  const carregando = esperando || situacao === 'carregando'
  return (
    <section
      aria-labelledby={`grupo-${grupo}`}
      className={cn('lg:min-h-0 lg:overflow-y-auto lg:rounded-cartao lg:bg-superficie-cartao lg:px-3 lg:pt-[18px] lg:pb-3', !escolhido && 'max-lg:hidden')}
    >
      <h2
        id={`grupo-${grupo}`}
        tabIndex={-1}
        className="mb-3 flex items-center gap-2 px-1.5 font-sans text-[15px] font-semibold text-texto-principal max-lg:hidden"
      >
        {NOME[grupo]} {!carregando && situacao === 'pronta' && <Chip className="tabular-nums">{total}</Chip>}
      </h2>
      {carregando && <Carregando />}
      {!carregando && situacao === 'erro' && <Falha aoTentar={tentar} />}
      {!carregando && situacao === 'pronta' && (total > 0 ? <Cartoes grupo={grupo} /> : <GrupoVazio grupo={grupo} />)}
    </section>
  )
}

function Grupos({ esperando }: { esperando: boolean }) {
  const [escolhido, setEscolhido] = useState<Grupo>('enviada')
  const { enviada, entrevista } = useCandidaturas()
  const nomeDe = (grupo: Grupo) => {
    const { situacao, total } = { enviada, entrevista }[grupo]
    return situacao === 'pronta' ? `${NOME[grupo]} ${total}` : NOME[grupo]
  }
  return (
    <>
      {!esperando && (
        <OpcaoSegmentada
          rotulo="Mostrar"
          valor={escolhido}
          aoMudar={setEscolhido}
          opcoes={GRUPOS.map((valor) => ({ valor, nome: nomeDe(valor) }))}
          className="mb-3 flex bg-superficie-cartao lg:hidden"
        />
      )}
      <div className="lg:grid lg:h-full lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)] lg:gap-3">
        {GRUPOS.map((grupo) => (
          <Coluna key={grupo} grupo={grupo} escolhido={grupo === escolhido} esperando={esperando} />
        ))}
      </div>
    </>
  )
}

/** Os dois grupos e, por cima deles, a vaga guardada: os grupos ficam onde estavam. */
export default function Candidaturas() {
  const id = useVagaAberta('candidaturas')
  const { enviada, entrevista } = useCandidaturas()
  const grupos = [enviada, entrevista]
  const todos = (situacao: string) => grupos.every((grupo) => grupo.situacao === situacao)
  // Antes de saber se há alguma, a tela não mostra grupo vazio nem número.
  const esperando = grupos.some(({ situacao }) => situacao === 'carregando') && !grupos.some(({ total }) => total > 0)
  const nenhuma = todos('pronta') && enviada.total + entrevista.total === 0
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(buscarTudo, [])
  const voltar = useVolta('candidaturas', id, (antes) => {
    if (id) return titulo.current?.focus({ preventScroll: true })
    const cartao = document.querySelector<HTMLElement>(`[data-candidatura="${antes}"]`)
    if (cartao) cartao.focus({ preventScroll: true })
    else focarGrupo(document.querySelector<HTMLElement>('main section h2'))
  })
  return (
    // Embaixo cabe o aviso com "Desfazer", sem tapar o último botão.
    <div className="px-4 pb-16 lg:relative lg:h-full lg:px-8 lg:pb-8 [&_:focus-visible]:outline-foco">
      <p role="status" className="sr-only">
        {grupos.some(({ situacao }) => situacao === 'carregando') && 'Carregando candidaturas'}
      </p>
      {/* Com a vaga aberta o título da tela sai: mais baixos, os grupos não perdem a rolagem. */}
      <div className={cn('lg:h-full', id && 'invisible lg:h-[calc(100%-160px)]')}>
        {todos('erro') && <Falha aoTentar={buscarTudo} />}
        {nenhuma && <Nenhuma />}
        {!todos('erro') && !nenhuma && <Grupos esperando={esperando} />}
      </div>
      {id && <VagaGuardada key={id} id={id} titulo={titulo} aoVoltar={voltar} />}
    </div>
  )
}
