import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useAparencia, useTema } from '@/estado/aparencia'
import { irPara } from '@/estado/rota'
import { sairOuAvisar, useSessao } from '@/estado/sessao'
import { cn } from '@/lib/cn'
import { Avatar } from './ui/Avatar'
import { ItemMenu } from './ui/ItemMenu'

/** Como chamar quem está dentro: o e-mail da conta. */
export function usePessoa() {
  return { nome: useSessao((s) => s.conta?.email ?? '') }
}

type Props = { posicao: 'acima' | 'abaixo'; className?: string; gatilho: (aberto: boolean) => ReactNode; rotulo: string }

/** Menu da conta (D09): ver o perfil, trocar o tema e sair. */
export function MenuConta({ posicao, className, gatilho, rotulo }: Props) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const menu = useId()
  const pessoa = usePessoa()
  const escuro = useTema() === 'dark'
  const mudarTema = useAparencia((s) => s.mudarTema)

  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAberto(false)
      caixa.current?.querySelector<HTMLButtonElement>('button')?.focus()
    }
    addEventListener('pointerdown', fora)
    addEventListener('keydown', tecla)
    return () => {
      removeEventListener('pointerdown', fora)
      removeEventListener('keydown', tecla)
    }
  }, [aberto])

  const escolher = (acao: () => void) => () => {
    setAberto(false)
    acao()
  }

  return (
    <div ref={caixa} className={cn('relative', className)}>
      <button
        type="button"
        aria-label={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={menu}
        onClick={() => setAberto((a) => !a)}
        className="block w-full rounded-[18px] text-left"
      >
        {gatilho(aberto)}
      </button>
      <AnimatePresence>
        {aberto && (
          <m.div
            id={menu}
            role="menu"
            aria-label="Conta"
            className={cn(
              'absolute z-40 flex w-[300px] flex-col gap-0.5 rounded-[20px] bg-superficie-elevada p-2 sombra-flutuante',
              posicao === 'acima' ? 'bottom-full left-0 mb-2 origin-bottom-left' : 'top-full right-0 mt-2 origin-top-right',
            )}
            initial={{ opacity: 0, scale: 0.96, y: posicao === 'acima' ? 6 : -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
          >
            <div className="flex items-center gap-3 px-3 pt-2.5 pb-3">
              <Avatar nome={pessoa.nome} className="bg-superficie-cartao" />
              <div className="min-w-0">
                <p className="truncate text-texto-principal texto-corpo-forte">{pessoa.nome}</p>
              </div>
            </div>
            <ItemMenu role="menuitem" onClick={escolher(() => irPara('perfil'))}>
              Ver perfil
            </ItemMenu>
            <ItemMenu role="menuitem" onClick={escolher(() => mudarTema(escuro ? 'light' : 'dark'))}>
              {escuro ? 'Usar tema claro' : 'Usar tema escuro'}
            </ItemMenu>
            <div aria-hidden className="py-1.5">
              <div className="h-px bg-superficie-divisor" />
            </div>
            <ItemMenu role="menuitem" onClick={escolher(() => void sairOuAvisar())}>
              Sair
            </ItemMenu>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  )
}
