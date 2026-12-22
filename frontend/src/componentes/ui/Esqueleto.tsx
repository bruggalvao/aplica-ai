import { cn } from '@/lib/cn'

/** Esqueleto: o lugar de um conteúdo que ainda está carregando. Dê a largura e a altura pela className. */
export function Esqueleto({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block h-3.5 w-[200px] animate-pulse rounded-[7px] bg-superficie-elevada motion-reduce:animate-none', className)} />
}
