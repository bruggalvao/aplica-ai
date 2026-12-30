import { type FocusEvent, type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { type Aviso, useLoja } from '@/estado/loja'
import { useVagaAberta } from '@/estado/rota'
import { IslandToast } from './fluid/island-toast/IslandToast'

const DURACAO_DO_AVISO = 4500
const DURACAO_COM_DESFAZER = 8000

export function Avisos() {
  const aviso = useLoja((s) => s.aviso)
  const numero = useLoja((s) => s.numero)
  const avisar = useLoja((s) => s.avisar)
  // A vaga aberta tem botões fixos embaixo; a candidatura aberta, um só.
  const vagaAberta = useVagaAberta('vagas') !== null
  const candidaturaAberta = useVagaAberta('candidaturas') !== null
  const lugar = vagaAberta ? 'vaga' : candidaturaAberta ? 'candidatura' : 'lista'
  const camada = useRef<HTMLDivElement>(null)
  const comDesfazer = aviso?.desfazer ? aviso : null

  // Antes dos efeitos: o IslandToast mede o texto em um deles, e fechado mediria zero e cortaria o aviso.
  useLayoutEffect(() => {
    if (!aviso) return
    const el = camada.current
    if (el?.matches(':popover-open')) el.hidePopover()
    el?.showPopover()
    if (aviso.focar) el?.querySelector('button')?.focus()
    if (aviso.desfazer) return
    const relogio = setTimeout(() => avisar(null), DURACAO_DO_AVISO)
    return () => clearTimeout(relogio)
  }, [aviso, avisar])

  return (
    <div id="avisos" ref={camada} popover="manual" data-embaixo={comDesfazer ? lugar : undefined}>
      {comDesfazer ? <ComDesfazer key={numero} aviso={comDesfazer} /> : <IslandToast message={aviso?.texto ?? null} icon={aviso?.erro ? '!' : undefined} />}
    </div>
  )
}

/** O aviso com "Desfazer". Para de contar com o mouse em cima ou o foco dentro, e continua de onde parou. */
function ComDesfazer({ aviso }: { aviso: Aviso }) {
  const avisar = useLoja((s) => s.avisar)
  const [mouse, setMouse] = useState(false)
  const [foco, setFoco] = useState(false)
  const resta = useRef(DURACAO_COM_DESFAZER)
  /** Onde o foco estava antes de vir para cá. */
  const origem = useRef<Element | null>(null)
  const parado = mouse || foco

  useEffect(() => {
    if (parado) return
    const inicio = performance.now()
    const relogio = setTimeout(() => avisar(null), resta.current)
    return () => {
      clearTimeout(relogio)
      resta.current -= performance.now() - inicio
    }
  }, [parado, avisar])

  const devolverFoco = () => origem.current instanceof HTMLElement && origem.current.focus({ preventScroll: true })
  function aoFocar({ relatedTarget }: FocusEvent) {
    origem.current = relatedTarget
    setFoco(true)
  }
  function aoTeclar(evento: KeyboardEvent<HTMLElement>) {
    // O aviso é o último da página: sem isto, o Tab sairia do app.
    if (evento.key !== 'Escape' && evento.key !== 'Tab') return
    if (origem.current?.isConnected) {
      evento.preventDefault()
      devolverFoco()
    } else if (evento.key === 'Escape') evento.currentTarget.blur()
  }
  function desfazer() {
    // O aviso sai antes: o que `desfazer` avisar fica, e o foco já pode ir para outro lugar.
    flushSync(() => avisar(null))
    aviso.desfazer?.()
    if (document.activeElement === document.body) devolverFoco()
  }

  return (
    <div
      role={aviso.erro ? 'alert' : 'status'}
      onPointerEnter={() => setMouse(true)}
      onPointerLeave={() => setMouse(false)}
      className="flex min-h-14 items-center justify-between gap-3 rounded-[28px] bg-texto-principal py-1.5 pr-1.5 pl-[22px] text-superficie-fundo texto-rotulo-medio"
    >
      <span>{aviso.texto}</span>
      <button
        type="button"
        onClick={desfazer}
        onFocus={aoFocar}
        onBlur={() => setFoco(false)}
        onKeyDown={aoTeclar}
        className="min-h-11 shrink-0 rounded-full bg-[light-dark(#333333,#dcdcdc)] px-[18px] texto-rotulo focus-visible:outline-current"
      >
        Desfazer
      </button>
    </div>
  )
}
