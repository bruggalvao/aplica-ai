import { cn } from '@/lib/cn'

const TAMANHO = { p: 'size-8 texto-micro-forte', m: 'size-10 texto-botao', g: 'size-[72px] titulo-card' } as const

/** Iniciais do primeiro e do último nome. */
export function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const ultima = partes.length > 1 ? partes[partes.length - 1] : ''
  return `${partes[0].charAt(0)}${ultima.charAt(0)}`.toUpperCase()
}

/** Avatar: foto quando existe, senão as iniciais. É decorativo: o nome aparece ao lado. */
export function Avatar({ nome, foto, tamanho = 'm', className }: { nome: string; foto?: string | null; tamanho?: keyof typeof TAMANHO; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center overflow-hidden rounded-full bg-superficie-elevada text-texto-principal', TAMANHO[tamanho], className)}
    >
      {foto ? <img src={foto} alt="" className="size-full object-cover" /> : iniciais(nome)}
    </span>
  )
}
