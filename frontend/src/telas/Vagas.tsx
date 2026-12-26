import { type MouseEvent as Clique, useRef } from 'react'
import { flushSync } from 'react-dom'
import { Painel } from '@/componentes/ui/Bloco'
import { descartar } from '@/estado/marcas'
import { useVagaAberta } from '@/estado/rota'
import { useVagas, useVisiveis, visiveis } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { engolirSegundoToque, useUmPorVez } from '@/lib/um-por-vez'
import { Lista } from './vagas/Lista'
import { useVolta } from './vagas/useVolta'
import { VagaAberta } from './vagas/VagaAberta'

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
  const [, rodar] = useUmPorVez()
  const voltar = useVolta('vagas', id, (antes) => {
    if (id) titulo.current?.focus({ preventScroll: true })
    else {
      const achar = (seletor: string) => coluna.current?.querySelector<HTMLElement>(seletor)
      const cartao = achar(`[data-vaga="${vizinha.current ?? antes}"]`)
      ;(cartao ?? achar('[role="radio"][aria-checked="true"]') ?? achar('button'))?.focus({ preventScroll: true })
    }
    vizinha.current = undefined
  })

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
