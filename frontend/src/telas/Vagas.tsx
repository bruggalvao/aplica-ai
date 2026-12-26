import { useEffect, useRef } from 'react'
import { Painel } from '@/componentes/ui/Bloco'
import { useVagaAberta } from '@/estado/rota'
import { useVagas } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { Lista } from './vagas/Lista'
import { VagaAberta } from './vagas/VagaAberta'

/** A lista e a vaga aberta: lado a lado no computador, uma por cima da outra no celular. */
export default function Vagas() {
  const id = useVagaAberta()
  const temLista = useVagas((s) => s.itens.length > 0)
  const carregando = useVagas((s) => s.situacao === 'carregando')
  const coluna = useRef<HTMLDivElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const anterior = useRef(id)
  /** O que o botão de voltar faz: a vaga aberta pela lista tem a lista logo atrás no histórico; a do endereço direto, não. */
  const volta = useRef<'historico' | 'troca' | 'saindo'>('troca')

  useEffect(() => {
    const antes = anterior.current
    if (antes === id) return
    anterior.current = id
    volta.current = id && !antes ? 'historico' : 'troca'
    if (id) titulo.current?.focus({ preventScroll: true })
    else coluna.current?.querySelector<HTMLElement>(`[data-vaga="${antes}"]`)?.focus({ preventScroll: true })
  }, [id])

  function voltar() {
    const como = volta.current
    // O endereço demora a mudar: um segundo toque voltaria duas telas.
    volta.current = 'saindo'
    if (como === 'historico') history.back()
    if (como === 'troca') location.replace('#vagas')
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
      {id && <VagaAberta key={id} id={id} titulo={titulo} aoVoltar={voltar} />}
      {!id && temLista && (
        <Painel className="hidden place-content-center text-center lg:grid">
          <p className="text-texto-apagado texto-corpo">Escolha uma vaga para ler.</p>
        </Painel>
      )}
    </div>
  )
}
