import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
// Dentro do código, e não pelo endereço: no iPhone, sem internet, o navegador pediria a imagem de novo e o recado ficaria sem logo.
import logo from './logo.svg?inline'

/** Aos 2,4 s, a pose da animação é a mesma da logo parada. Depois disso, o desenho recomeçaria. */
const DURACAO = 2400

/** Vale até recarregar a página. Só vira no fim: quem já está na conta passa por "Carregando..." antes do portal. */
let terminou = false
let montagens = 0

/** A logo no bloco preto: 44 na lateral e no topo do mobile. Com `animada`, ela se mexe uma vez quando o app abre. */
export function Marca({ animada = false, className }: { animada?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn('relative block size-11 shrink-0', className)}>
      <img src={logo} alt="" className="size-full" />
      {animada && <Animacao />}
    </span>
  )
}

/** Fica por cima da logo parada e some no fim. */
function Animacao() {
  const [fase, setFase] = useState<'carregando' | 'tocando' | 'fim'>(terminou ? 'fim' : 'carregando')
  // Com o mesmo endereço, o Safari começaria a segunda no meio do movimento.
  const [endereco] = useState(() => `/assets/logo-animada.svg?${++montagens}`)

  useEffect(() => {
    if (fase === 'fim') terminou = true
    if (fase !== 'tocando') return
    const relogio = setTimeout(() => setFase('fim'), DURACAO)
    return () => clearTimeout(relogio)
  }, [fase])

  if (fase === 'fim') return null
  return (
    <span className={cn('absolute inset-0 rounded-[28.9%] bg-[#111] motion-reduce:hidden', fase === 'carregando' && 'invisible')}>
      {/* O arquivo animado não tem o bloco. Estas medidas põem a cabeça em cima da cabeça da logo parada. */}
      <img src={endereco} alt="" onLoad={() => setFase('tocando')} onError={() => setFase('fim')} className="absolute top-[3.5%] left-[7%] w-[81.2%]" />
    </span>
  )
}
