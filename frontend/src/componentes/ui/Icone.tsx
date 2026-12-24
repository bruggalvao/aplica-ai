import { cn } from '@/lib/cn'

/** Traços dos ícones do Design System, num quadro de 20 por 20. A cor vem do texto (currentColor). */
const TRACOS = {
  vagas: 'M0 5H20V19H0V5ZM6 5V1H14V5M0 11H20',
  candidaturas: 'M0 15L10 20L20 15M0 10L10 15L20 10M10 0L0 5L10 10L20 5L10 0Z',
  fila: 'M2 4.5L15 4.5M2 10L15 10M2 15.5L9 15.5M13 13L16 15.5L13 18',
  agenda: 'M14.444 0L14.444 4.444M5.556 0L5.556 4.444M0 7.778L20 7.778M0 2.222L20 2.222L20 20L0 20L0 2.222Z',
  analises: 'M0 0L0 20L20 20M5.556 15.556L5.556 11.111M11.111 15.556L11.111 6.667M16.667 15.556L16.667 2.222',
  convidados:
    'M13 20V17.5C13 15.3 11.2 13.5 9 13.5H4C1.8 13.5 0 15.3 0 17.5V20M6.5 9.5C8.7 9.5 10.5 7.7 10.5 5.5S8.7 1.5 6.5 1.5S2.5 3.3 2.5 5.5S4.3 9.5 6.5 9.5ZM17 6V12M14 9H20',
  perfil:
    'M20 20L20 17.778C20 15.323 17.442 13.333 14.286 13.333L5.714 13.333C2.558 13.333 0 15.323 0 17.778L0 20M10 8.889C13.156 8.889 15.714 6.899 15.714 4.444C15.714 1.99 13.156 0 10 0C6.844 0 4.286 1.99 4.286 4.444C4.286 6.899 6.844 8.889 10 8.889Z',
} as const

export type NomeIcone = keyof typeof TRACOS

/** Ícone do Design System, 20 por 20 e traço de 1,75. Decorativo: o nome do item aparece ao lado. */
export function Icone({ nome, className }: { nome: NomeIcone; className?: string }) {
  const classe = cn('size-5 shrink-0', className)
  return (
    <svg
      viewBox="-1 -1 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap={nome === 'fila' ? 'round' : undefined}
      strokeLinejoin={nome === 'fila' ? 'round' : undefined}
      className={classe}
      aria-hidden
    >
      <path d={TRACOS[nome]} />
    </svg>
  )
}
