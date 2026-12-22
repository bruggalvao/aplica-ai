import { useEffect, useMemo, useRef } from 'react'
import { useLoja } from '@/estado/loja'
import { IslandToast } from './fluid/island-toast/IslandToast'

const DURACAO_DO_AVISO = 4500

export function Avisos() {
  const aviso = useLoja((s) => s.aviso)
  const avisar = useLoja((s) => s.avisar)
  const camada = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aviso) return
    const el = camada.current
    if (el?.matches(':popover-open')) el.hidePopover()
    el?.showPopover()
    const relogio = setTimeout(() => avisar(null), DURACAO_DO_AVISO)
    return () => clearTimeout(relogio)
  }, [aviso, avisar])

  const acao = useMemo(() => {
    const desfazer = aviso?.desfazer
    if (!desfazer) return undefined
    return (
      <button
        type="button"
        className="-mr-3 min-h-9 rounded-full px-3 font-semibold underline underline-offset-4"
        onClick={() => {
          desfazer()
          avisar(null)
        }}
      >
        Desfazer
      </button>
    )
  }, [aviso, avisar])

  return (
    <div id="avisos" ref={camada} popover="manual">
      <IslandToast message={aviso?.texto ?? null} action={acao} />
    </div>
  )
}
