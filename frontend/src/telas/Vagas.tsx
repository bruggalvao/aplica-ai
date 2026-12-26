import { type MouseEvent as Clique, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { Painel } from '@/componentes/ui/Bloco'
import { descartar } from '@/estado/marcas'
import { useVagaAberta } from '@/estado/rota'
import { useVagas, useVisiveis, visiveis } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { TOQUE_DUPLO, useUmPorVez } from '@/lib/um-por-vez'
import { Lista } from './vagas/Lista'
import { VagaAberta } from './vagas/VagaAberta'

/** Quanto o dedo sai do lugar entre dois toques seguidos, em pixels. */
const MESMO_LUGAR = 40

/** Depois do primeiro toque a tela já é outra: o segundo cairia no que apareceu embaixo do dedo. */
function engolirSegundoToque(primeiro: Clique) {
  const engolir = (evento: MouseEvent) => {
    const longe = Math.hypot(evento.clientX - primeiro.clientX, evento.clientY - primeiro.clientY) > MESMO_LUGAR
    // O teclado não tem lugar na tela, e outro ponto é outra intenção.
    if (evento.detail === 0 || longe) return
    evento.preventDefault()
    evento.stopPropagation()
  }
  addEventListener('click', engolir, true)
  setTimeout(() => removeEventListener('click', engolir, true), TOQUE_DUPLO)
}

/** A lista e a vaga aberta: lado a lado no computador, uma por cima da outra no celular. */
export default function Vagas() {
  const id = useVagaAberta()
  const temLista = useVisiveis().length > 0
  const carregando = useVagas((s) => s.situacao === 'carregando')
  const coluna = useRef<HTMLDivElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const anterior = useRef(id)
  /** O cartão que recebe o foco quando a vaga fecha, se não for o dela. */
  const vizinha = useRef<string>(undefined)
  // Aqui, e não na vaga aberta: no computador a próxima abre no lugar, com o botão embaixo do mesmo dedo.
  const [, rodar] = useUmPorVez()
  /** O que o botão de voltar faz: a vaga aberta pela lista tem a lista logo atrás no histórico; a do endereço direto, não. */
  const volta = useRef<'historico' | 'troca' | 'saindo'>('troca')

  useEffect(() => {
    const antes = anterior.current
    if (antes === id) return
    anterior.current = id
    volta.current = id && !antes ? 'historico' : 'troca'
    if (id) titulo.current?.focus({ preventScroll: true })
    else {
      const achar = (seletor: string) => coluna.current?.querySelector<HTMLElement>(seletor)
      const cartao = achar(`[data-vaga="${vizinha.current ?? antes}"]`)
      ;(cartao ?? achar('[role="radio"][aria-checked="true"]') ?? achar('button'))?.focus({ preventScroll: true })
    }
    vizinha.current = undefined
  }, [id])

  function voltar() {
    const como = volta.current
    // O endereço demora a mudar: um segundo toque voltaria duas telas.
    volta.current = 'saindo'
    if (como === 'historico') history.back()
    if (como === 'troca') location.replace('#vagas')
  }

  /** No computador abre a próxima, sem deixar a descartada no histórico; no celular volta à lista. */
  function aoDescartar(clique: Clique) {
    const alvo = id
    if (!alvo) return
    const lista = visiveis()
    const lugar = lista.findIndex((vaga) => vaga.id === alvo)
    const proxima = lugar < 0 ? undefined : lista[lugar + 1]?.id
    const focarCartao = () => {
      // O cartão acabou de voltar ao estado: precisa estar na tela para receber o foco.
      flushSync(() => {})
      document.querySelector<HTMLElement>(`[data-vaga="${alvo}"]`)?.focus()
    }
    if (!descartar(alvo, { focar: clique.detail === 0, aoDesfazer: focarCartao })) return
    engolirSegundoToque(clique)
    if (proxima && matchMedia('(min-width: 1024px)').matches) return location.replace(`#vagas/${proxima}`)
    vizinha.current = proxima ?? lista[lugar - 1]?.id
    voltar()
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
        <Lista vagaAberta={id} />
      </div>
      {id && <VagaAberta key={id} id={id} titulo={titulo} aoVoltar={voltar} aoDescartar={(clique) => void rodar(async () => aoDescartar(clique))} />}
      {!id && temLista && (
        <Painel className="hidden place-content-center text-center lg:grid">
          <p className="text-texto-apagado texto-corpo">Escolha uma vaga para ler.</p>
        </Painel>
      )}
    </div>
  )
}
