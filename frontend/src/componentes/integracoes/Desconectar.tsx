import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'

const BOTAO = 'h-11 rounded-full px-[22px] texto-rotulo transition-transform active:scale-95'

/** Desconectar pede certeza antes (D04): explica o que acontece e deixa o "Deixar ligado" com o foco. */
export function Desconectar({ aviso, onConfirmar, className }: { aviso: string; onConfirmar(): void; className?: string }) {
  const [certeza, setCerteza] = useState(false)
  const ficar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (certeza) ficar.current?.focus()
  }, [certeza])
  if (!certeza)
    return (
      <button type="button" onClick={() => setCerteza(true)} className={cn(BOTAO, 'bg-neutro-branco text-texto-sobre-cor', className)}>
        Desconectar
      </button>
    )
  return (
    <div className="w-full rounded-bloco bg-texto-sobre-cor p-4 text-neutro-branco">
      <p className="mb-3 texto-legenda">{aviso}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onConfirmar} className={cn(BOTAO, 'bg-status-coral text-texto-sobre-cor')}>
          Desconectar
        </button>
        <button ref={ficar} type="button" onClick={() => setCerteza(false)} className={cn(BOTAO, 'bg-neutro-branco text-texto-sobre-cor')}>
          Deixar ligado
        </button>
      </div>
    </div>
  )
}
