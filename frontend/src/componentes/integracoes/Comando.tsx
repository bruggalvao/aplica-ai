import { Check } from 'lucide-react'
import { Animado } from '@/componentes/icones/Animado'
import { CopyIcon } from '@/componentes/icones/copy'
import { useEffect, useState } from 'react'

const TEMPO_COPIADO = 1800
const ROTULO = { parado: 'Copiar', copiado: 'Copiado', falhou: 'Não deu' } as const

export function Comando({ texto }: { texto: string }) {
  const [estado, setEstado] = useState<keyof typeof ROTULO>('parado')
  useEffect(() => {
    if (estado === 'parado') return
    const relogio = setTimeout(() => setEstado('parado'), TEMPO_COPIADO)
    return () => clearTimeout(relogio)
  }, [estado])
  const copiar = () =>
    navigator.clipboard.writeText(texto).then(
      () => setEstado('copiado'),
      () => setEstado('falhou'),
    )
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-noite py-1.5 pr-1.5 pl-4 text-[#f5f5f5]">
      <code className="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-[13px] whitespace-nowrap">{texto}</code>
      <button
        type="button"
        onClick={copiar}
        className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-white/12 px-3 text-sm font-semibold hover:bg-white/20"
      >
        {estado === 'copiado' ? <Check className="size-4" aria-hidden /> : <Animado icone={CopyIcon} className="size-4" />}
        <span role="status">{ROTULO[estado]}</span>
      </button>
    </div>
  )
}
