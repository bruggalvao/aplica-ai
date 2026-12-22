import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  type CollisionDetection,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { useVirtualizer } from '@tanstack/react-virtual'
import * as m from 'motion/react-m'
import { memo, useMemo, useRef, useState } from 'react'
import { agruparPorEtapa } from '@/dominio/funil'
import { type Candidatura, ETAPAS, ETAPAS_FUNIL, type Etapa, NOME_ETAPA } from '@/dominio/tipos'
import { useLoja } from '@/estado/loja'
import { useTela } from '@/estado/tela'
import { cn } from '@/lib/cn'
import { haQuanto } from '@/lib/datas'
import { Chip } from './ui/Chip'
import { COR_DA_ETAPA, FUNDO_DA_ETAPA } from './ui/Etapa'

const ALTURA_CARTAO = 206
const PASSOS = ETAPAS_FUNIL.length

const acharColuna: CollisionDetection = (args) => {
  const sobOPonteiro = pointerWithin(args)
  return sobOPonteiro.length > 0 ? sobOPonteiro : rectIntersection(args)
}

function Miolo({ candidatura: c }: { candidatura: Candidatura }) {
  const passo = (ETAPAS_FUNIL as readonly Etapa[]).indexOf(c.etapa) + 1
  return (
    <>
      <span className="flex items-center justify-between texto-detalhe">
        <span className="truncate">{c.empresa}</span>
        <SetaPequena />
      </span>
      <b className="mt-2.5 block truncate texto-corpo-forte">{c.cargo}</b>
      <span className="block truncate text-texto-sobre-cor-suave texto-legenda">{c.salario ?? 'Salário não informado'}</span>
      <span className="mt-3 flex items-center justify-between">
        <span className="rounded-full bg-texto-sobre-cor px-2.5 py-1 text-neutro-branco tabular-nums texto-detalhe-forte">Nota {c.aderencia}/10</span>
        <span className="tabular-nums texto-detalhe">{passo > 0 ? `${passo} de ${PASSOS}` : 'Encerrada'}</span>
      </span>
      <span aria-hidden className="mt-3 block h-1 overflow-hidden rounded-full bg-neutro-branco/70">
        <span className="block h-full rounded-full bg-texto-sobre-cor" style={{ width: `${(Math.max(passo, 1) / PASSOS) * 100}%` }} />
      </span>
      <span className="mt-auto flex items-center justify-between gap-2 pt-3 texto-detalhe">
        <span className="truncate">
          {c.plataforma} · {haQuanto(c.atualizadaEm)}
        </span>
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-texto-sobre-cor text-neutro-branco texto-micro-forte">
          {c.empresa.charAt(0).toUpperCase()}
        </span>
      </span>
    </>
  )
}

function SetaPequena() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 11 11 5M6 5h5v5" />
    </svg>
  )
}

/** Recusada usa o cinza claro nos dois temas, para o texto escuro do cartão manter o contraste. */
const FUNDO_CARTAO: Record<Etapa, string> = { ...FUNDO_DA_ETAPA, recusada: '#bdbdbd' }

const CLASSE_CARTAO = 'flex h-[196px] w-full flex-col rounded-[20px] p-4 text-left text-texto-sobre-cor'

const Cartao = memo(function Cartao({ candidatura }: { candidatura: Candidatura }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: candidatura.id })
  const abrir = useTela((s) => s.abrir)
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      aria-roledescription="cartão que arrasta"
      aria-label={`${candidatura.empresa}, ${candidatura.cargo}, nota ${candidatura.aderencia} de 10`}
      onClick={(e) => abrir({ tipo: 'candidatura', id: candidatura.id }, e.currentTarget)}
      className={cn(CLASSE_CARTAO, 'transition-[opacity,filter] hover:brightness-[1.04]', isDragging && 'opacity-30')}
      style={{ background: FUNDO_CARTAO[candidatura.etapa] }}
    >
      <Miolo candidatura={candidatura} />
    </button>
  )
})

function Coluna({ etapa, candidaturas }: { etapa: Etapa; candidaturas: Candidatura[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: etapa })
  const rolagem = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: candidaturas.length,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_CARTAO,
    overscan: 3,
    getItemKey: (i) => candidaturas[i].id,
  })
  return (
    <section
      ref={setNodeRef}
      aria-label={NOME_ETAPA[etapa]}
      className={cn(
        'flex w-[268px] shrink-0 flex-col rounded-cartao bg-superficie-cartao transition-shadow',
        isOver && 'shadow-[inset_0_0_0_3px_var(--marca-amarelo)]',
      )}
    >
      <h2 className="flex items-center gap-2 px-[18px] pt-4 pb-3 text-texto-principal texto-rotulo">
        <span className="size-2 rounded-full" style={{ background: COR_DA_ETAPA[etapa] }} aria-hidden />
        {NOME_ETAPA[etapa]}
        <m.span key={candidaturas.length} initial={{ scale: 1.3 }} animate={{ scale: 1 }}>
          <Chip tipo="contador">{candidaturas.length}</Chip>
        </m.span>
      </h2>
      <div ref={rolagem} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {candidaturas.length === 0 && <p className="px-4 py-8 text-center text-texto-apagado texto-legenda">Arraste um cartão para cá</p>}
        <ul className="relative" style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map((item) => (
            <li key={item.key} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${item.start}px)` }}>
              <Cartao candidatura={candidaturas[item.index]} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default function Quadro({ candidaturas }: { candidaturas: Candidatura[] }) {
  const mover = useLoja((s) => s.mover)
  const [arrastada, setArrastada] = useState<Candidatura | null>(null)
  const grupos = useMemo(() => agruparPorEtapa(candidaturas), [candidaturas])
  const sensores = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  )
  const soltar = ({ active, over }: DragEndEvent) => {
    setArrastada(null)
    const destino = ETAPAS.find((etapa) => etapa === over?.id)
    if (destino) mover(String(active.id), destino)
  }
  return (
    <DndContext
      sensors={sensores}
      collisionDetection={acharColuna}
      onDragStart={({ active }) => setArrastada(candidaturas.find((c) => c.id === active.id) ?? null)}
      onDragCancel={() => setArrastada(null)}
      onDragEnd={soltar}
    >
      <div className="-mx-4 flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-6 lg:-mx-8 lg:px-8">
        {ETAPAS.map((etapa) => (
          <Coluna key={etapa} etapa={etapa} candidaturas={grupos[etapa]} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {arrastada && (
          <m.div
            initial={{ rotate: 0, scale: 1 }}
            animate={{ rotate: 3, scale: 1.04 }}
            className={cn(CLASSE_CARTAO, 'cursor-grabbing sombra-flutuante')}
            style={{ background: FUNDO_CARTAO[arrastada.etapa] }}
          >
            <Miolo candidatura={arrastada} />
          </m.div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
