import { useVirtualizer } from '@tanstack/react-virtual'
import { memo, useRef } from 'react'
import type { Candidatura } from '@/dominio/tipos'
import { useTela } from '@/estado/tela'
import { haQuanto } from '@/lib/datas'
import { LogoEmpresa } from './Empresa'
import { Etapa } from './ui/Etapa'

const ALTURA_LINHA = 68

const Linha = memo(function Linha({ candidatura: c }: { candidatura: Candidatura }) {
  const abrir = useTela((s) => s.abrir)
  return (
    <button
      type="button"
      onClick={(e) => abrir({ tipo: 'candidatura', id: c.id }, e.currentTarget)}
      className="flex h-[62px] w-full items-center gap-4 rounded-[18px] bg-superficie-cartao px-3 text-left transition-colors hover:bg-superficie-elevada sm:px-4"
    >
      <LogoEmpresa nome={c.empresa} />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-texto-principal texto-rotulo">{c.empresa}</b>
        <span className="block truncate text-texto-apagado texto-detalhe">{c.cargo}</span>
      </span>
      <span className="hidden w-24 text-texto-apagado texto-legenda md:block">{c.plataforma}</span>
      <span className="hidden w-20 text-texto-principal tabular-nums texto-detalhe-forte md:block">Nota {c.aderencia}/10</span>
      <span className="hidden w-24 text-texto-apagado texto-legenda sm:block">{haQuanto(c.enviadaEm)}</span>
      <span className="flex justify-end sm:w-24">
        <Etapa etapa={c.etapa} />
      </span>
    </button>
  )
})

export function Lista({ candidaturas }: { candidaturas: Candidatura[] }) {
  const rolagem = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: candidaturas.length,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_LINHA,
    overscan: 8,
    getItemKey: (i) => candidaturas[i].id,
  })
  return (
    <div ref={rolagem} className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-6">
      <ul className="relative" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((item) => (
          <li key={item.key} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${item.start}px)` }}>
            <Linha candidatura={candidaturas[item.index]} />
          </li>
        ))}
      </ul>
    </div>
  )
}
