import { useDragControls, useIsPresent, useMotionValue, useReducedMotionConfig, useTransform } from 'motion/react'
import * as m from 'motion/react-m'
import { type MouseEvent, type PointerEvent, type ReactNode, useEffect, useRef } from 'react'
import { descartar, favoritar } from '@/estado/marcas'
import type { Vaga } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { ARRASTOU, decidirGesto, longeDaBorda } from '@/lib/gesto'
import { useTelaLarga } from '@/lib/tela'
import { Coracao } from './Marcas'

/** O dedo que ficou parado este tempo antes de soltar, em milissegundos, já não está num gesto rápido. */
const PAROU = 100
const FAIXA = 'absolute inset-0 flex items-center px-[26px] text-[13px] font-semibold'
const ROTULO = 'grid justify-items-center gap-1.5'

export function Xis({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" className={className} aria-hidden>
      <path d="m4.5 4.5 11 11M15.5 4.5l-11 11" />
    </svg>
  )
}

type Props = { vaga: Vaga /** Depois de "Desfazer" o descarte. */; aoDevolver(id: string): void; children: ReactNode }

/** O cartão na lista. No celular o dedo o arrasta: para a direita favorita, para a esquerda descarta. Os botões da vaga aberta fazem o mesmo. */
export function Arrastavel({ vaga, aoDevolver, children }: Props) {
  const celular = !useTelaLarga()
  const semMovimento = useReducedMotionConfig()
  const naLista = useIsPresent()
  const controles = useDragControls()
  const x = useMotionValue(0)
  const direita = useTransform(x, (valor) => (valor > 0 ? 'visible' : 'hidden'))
  const esquerda = useTransform(x, (valor) => (valor < 0 ? 'visible' : 'hidden'))

  /** O dedo que está no cartão. */
  const dedo = useRef({ id: -1, inicio: 0, mexeuEm: 0 })
  const eixo = useRef<'x' | 'y'>(undefined)
  const barrarClique = useRef(false)
  /** Quem saiu pelo gesto desliza; os outros somem na hora. */
  const saiuPeloGesto = useRef(false)
  // O arraste sobrevive ao cartão: sem isto, soltar o dedo depois de a conta mudar descartaria na conta nova.
  const naTela = useRef(true)
  useEffect(() => {
    naTela.current = true
    return () => {
      naTela.current = false
    }
  }, [])
  useEffect(() => {
    if (naLista) saiuPeloGesto.current = false
  }, [naLista])

  function aoEncostar(evento: PointerEvent) {
    // Um segundo dedo concluiria o gesto do primeiro.
    if (!evento.isPrimary) return
    barrarClique.current = false
    dedo.current.id = -1
    if (!celular || evento.pointerType !== 'touch' || !longeDaBorda(evento.clientX, innerWidth)) return
    dedo.current = { id: evento.pointerId, inicio: evento.clientX, mexeuEm: evento.timeStamp }
    eixo.current = undefined
    controles.start(evento)
  }
  function aoMexer({ pointerId, clientX, timeStamp }: PointerEvent) {
    if (pointerId !== dedo.current.id) return
    dedo.current.mexeuEm = timeStamp
    // Antes disso é um toque de quem tem a mão trêmula, e ele abre a vaga.
    if (Math.abs(clientX - dedo.current.inicio) >= ARRASTOU) barrarClique.current = true
  }
  function aoClicar(clique: MouseEvent) {
    // O teclado e o leitor de tela não arrastam.
    if (!barrarClique.current || clique.detail === 0) return
    barrarClique.current = false
    clique.preventDefault()
    clique.stopPropagation()
  }
  /** Grava agora, e não depois da animação: até lá a tela ou a conta podem ter mudado. */
  function aoSoltar(evento: Event, deslocamento: number, velocidade: number) {
    if (!naTela.current) return
    const gesto = decidirGesto({
      deslocamento,
      velocidade: evento.timeStamp - dedo.current.mexeuEm > PAROU ? 0 : velocidade,
      // `pointercancel` é o navegador rolando a tela, e na vertical o cartão nem saiu do lugar.
      cancelado: evento.type !== 'pointerup' || eixo.current !== 'x',
    })
    if (gesto === 'favoritar' && !vaga.favorita) favoritar(vaga.id, true)
    if (gesto === 'descartar') saiuPeloGesto.current = descartar(vaga.id, { aoDesfazer: () => aoDevolver(vaga.id) })
  }

  const saida = { duration: semMovimento ? 0 : 0.2, ease: 'easeOut' } as const
  return (
    <m.li
      initial={false}
      animate="parada"
      exit="fora"
      variants={{
        parada: { height: 'auto', marginBottom: 0 },
        // O espaço entre os cartões, de 8 px, fecha junto.
        fora: () => (saiuPeloGesto.current ? { height: 0, marginBottom: -8, transition: saida } : {}),
      }}
      inert={!naLista}
      className="relative overflow-hidden rounded-bloco"
      onPointerDownCapture={aoEncostar}
      onPointerMoveCapture={aoMexer}
      onClickCapture={aoClicar}
    >
      <m.div aria-hidden style={{ visibility: direita }} className={cn(FAIXA, 'bg-marca-violeta text-texto-sobre-cor')}>
        <span className={ROTULO}>
          <Coracao className="size-7" />
          {vaga.favorita ? 'Favorita' : 'Favoritar'}
        </span>
      </m.div>
      <m.div aria-hidden style={{ visibility: esquerda }} className={cn(FAIXA, 'justify-end bg-texto-principal text-superficie-fundo')}>
        <span className={ROTULO}>
          <Xis className="size-7" />
          Descartar
        </span>
      </m.div>
      <m.div
        drag={celular && 'x'}
        dragControls={controles}
        dragListener={false}
        dragDirectionLock
        dragMomentum={false}
        dragSnapToOrigin
        dragTransition={semMovimento ? { bounceStiffness: 1_000_000, bounceDamping: 10_000_000 } : { bounceStiffness: 420, bounceDamping: 36 }}
        onDirectionLock={(qual) => {
          eixo.current = qual
        }}
        onDragEnd={(evento, { offset, velocity }) => aoSoltar(evento, offset.x, velocity.x)}
        variants={{ parada: { x: 0 }, fora: () => (saiuPeloGesto.current ? { x: -innerWidth, transition: saida } : {}) }}
        style={{ x }}
        className="relative max-lg:touch-pan-y max-lg:touch-pinch-zoom max-lg:select-none"
      >
        {children}
      </m.div>
    </m.li>
  )
}
