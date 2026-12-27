import { type MouseEvent as Clique, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Pergunta } from '@/componentes/Pergunta'
import { Painel } from '@/componentes/ui/Bloco'
import { useLoja } from '@/estado/loja'
import { avisarMarcada, descartar, marcarCandidatura } from '@/estado/marcas'
import { useVagaAberta } from '@/estado/rota'
import { useVagas, useVisiveis, type Vaga } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { engolirSegundoToque, useUmPorVez } from '@/lib/um-por-vez'
import { Lista } from './vagas/Lista'
import { Tutorial } from './vagas/Tutorial'
import { useVolta } from './vagas/useVolta'
import { VagaAberta } from './vagas/VagaAberta'

const avisarFalha = (texto: string) => useLoja.getState().avisar({ texto, erro: true })

/** As vagas na tela em volta desta, que pode já ter saído da lista. */
function vizinhasDe(id: string) {
  const { itens, foraDaLista } = useVagas.getState()
  const lugar = itens.findIndex((vaga) => vaga.id === id)
  const naTela = (vaga: Vaga) => !foraDaLista.includes(vaga.id)
  return { proxima: lugar < 0 ? undefined : itens.slice(lugar + 1).find(naTela)?.id, anterior: itens.slice(0, Math.max(0, lugar)).findLast(naTela)?.id }
}

/** Leva o foco ao cartão que acabou de voltar à lista. */
function focarCartao(id: string) {
  // Precisa estar na tela para receber o foco.
  flushSync(() => {})
  document.querySelector<HTMLElement>(`[data-vaga="${id}"]`)?.focus()
}

/** A lista e a vaga aberta: lado a lado no computador, uma por cima da outra no celular. */
export default function Vagas() {
  const id = useVagaAberta('vagas')
  const temLista = useVisiveis().length > 0
  const carregando = useVagas((s) => s.situacao === 'carregando')
  const coluna = useRef<HTMLDivElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  /** O cartão que recebe o foco quando a vaga fecha, se não for o dela. */
  const vizinha = useRef<string>(undefined)
  // Aqui, e não na vaga aberta: no computador a próxima abre no lugar, com o botão embaixo do mesmo dedo.
  const [rodando, rodar] = useUmPorVez()
  /** O que fazer depois que a vaga aberta mudar e o foco chegar à nova. */
  const aoChegar = useRef<() => void>(undefined)
  /** A vaga de "Você se candidatou?". Só em memória: a pergunta some com a tela. */
  const [pergunta, setPergunta] = useState<{ vaga: Vaga; de: HTMLElement } | null>(null)
  const naTela = useRef(true)
  useEffect(() => {
    naTela.current = true
    return () => {
      naTela.current = false
    }
  }, [])
  /** O foco vai para este cartão ou, sem ele, para o que houver na lista. */
  function focarLista(cartao?: string | null) {
    const achar = (seletor: string) => coluna.current?.querySelector<HTMLElement>(seletor)
    ;(achar(`[data-vaga="${cartao}"]`) ?? achar('[role="radio"][aria-checked="true"]') ?? achar('button'))?.focus({ preventScroll: true })
  }
  const voltar = useVolta('vagas', id, (antes) => {
    if (id) titulo.current?.focus({ preventScroll: true })
    else focarLista(vizinha.current ?? antes)
    vizinha.current = undefined
    aoChegar.current?.()
    aoChegar.current = undefined
  })

  /** A vaga aberta saiu da lista. No computador abre a próxima, sem deixar esta no histórico; no celular volta à lista. */
  function seguir(alvo: string) {
    const { proxima, anterior } = vizinhasDe(alvo)
    if (proxima && matchMedia('(min-width: 1024px)').matches) return location.replace(`#vagas/${proxima}`)
    vizinha.current = proxima ?? anterior
    voltar()
  }

  function aoDescartar(clique: Clique) {
    const alvo = id
    if (!alvo) return
    if (!descartar(alvo, { focar: clique.detail === 0, aoDesfazer: () => focarCartao(alvo) })) return
    engolirSegundoToque(clique)
    seguir(alvo)
  }

  /** Quem se move é a vaga, não a pessoa: ela continua em Vagas. O aviso vem depois do foco, que pode ir para o "Desfazer". */
  function depoisDeMarcar(alvo: string, focar: boolean) {
    const avisar = () => avisarMarcada(alvo, { focar, aoDesfazer: () => focarCartao(alvo) })
    if (location.hash === `#vagas/${alvo}`) {
      aoChegar.current = avisar
      return seguir(alvo)
    }
    // Quem já está lendo outra vaga, ou escolheu outro lugar, fica lá.
    const { proxima, anterior } = vizinhasDe(alvo)
    const comFoco = document.activeElement
    if (comFoco === document.body || comFoco?.closest('dialog')) focarLista(proxima ?? anterior)
    avisar()
  }

  async function aoMarcar(clique: Clique) {
    const alvo = id
    if (!alvo) return
    engolirSegundoToque(clique)
    const falha = await marcarCandidatura(alvo)
    if (falha) avisarFalha(falha)
    if (falha !== null) return
    if (naTela.current) depoisDeMarcar(alvo, clique.detail === 0)
    else avisarMarcada(alvo)
  }

  async function responderSim(alvo: string) {
    const falha = await marcarCandidatura(alvo)
    // Saiu de Vagas, e a janela foi junto: o aviso conta o que houve.
    if (!naTela.current) {
      if (falha) avisarFalha(falha)
      if (falha === null) avisarMarcada(alvo)
    }
    return falha
  }

  // Ao trocar de filtro as colunas ficam no lugar.
  const duasColunas = temLista || carregando || id !== null
  return (
    <div
      className={cn(
        'px-4 pb-6 lg:px-8 lg:pb-8 [&_:focus-visible]:outline-foco',
        duasColunas && 'lg:grid lg:h-full lg:grid-cols-[384px_minmax(0,1fr)] lg:gap-3',
      )}
    >
      <div ref={coluna} className={cn(duasColunas && 'lg:min-h-0 lg:overflow-y-auto', id && 'max-lg:invisible')}>
        <Lista vagaAberta={id} aoCandidatar={(vaga, de) => setPergunta({ vaga, de })} aoDevolver={focarCartao} />
      </div>
      {id && (
        <VagaAberta
          key={id}
          id={id}
          titulo={titulo}
          marcando={rodando}
          aoVoltar={voltar}
          aoCandidatar={(vaga, de) => setPergunta({ vaga, de })}
          aoMarcar={(clique) => void rodar(() => aoMarcar(clique))}
          aoDescartar={(clique) => void rodar(async () => aoDescartar(clique))}
        />
      )}
      {!id && temLista && (
        <Painel className="hidden place-content-center text-center lg:grid">
          <p className="text-texto-apagado texto-corpo">Escolha uma vaga para ler.</p>
        </Painel>
      )}
      <Tutorial livre={temLista && !id && !pergunta} />
      {pergunta && (
        <Pergunta
          titulo="Você se candidatou?"
          texto={`${pergunta.vaga.cargo}, em ${pergunta.vaga.empresa}. A candidatura é feita no site da vaga.`}
          sim={{ nome: 'Sim, me candidatei', fazendo: 'Salvando...', tipo: 'primario' }}
          nao="Ainda não"
          de={pergunta.de}
          aoConfirmar={() => responderSim(pergunta.vaga.id)}
          aoFechar={({ confirmou, porTeclado }) => {
            setPergunta(null)
            if (confirmou) depoisDeMarcar(pergunta.vaga.id, porTeclado)
            else pergunta.de.focus({ preventScroll: true })
          }}
        />
      )}
    </div>
  )
}
