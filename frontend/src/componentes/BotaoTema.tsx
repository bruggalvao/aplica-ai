import * as m from 'motion/react-m'
import { useAparencia, useTema } from '@/estado/aparencia'
import { cn } from '@/lib/cn'
import { Animado } from './icones/Animado'
import { MoonIcon } from './icones/moon'
import { SunIcon } from './icones/sun'

export function BotaoTema({ className }: { className?: string }) {
  const escuro = useTema() === 'dark'
  const mudar = useAparencia((s) => s.mudarTema)
  return (
    <button
      type="button"
      aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'}
      onClick={() => mudar(escuro ? 'light' : 'dark')}
      className={cn('grid size-11 shrink-0 place-items-center rounded-2xl text-apagado transition-colors hover:bg-suave hover:text-tinta', className)}
    >
      <m.span key={String(escuro)} className="grid" initial={{ rotate: -90, scale: 0.4, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }}>
        <Animado icone={escuro ? SunIcon : MoonIcon} />
      </m.span>
    </button>
  )
}
