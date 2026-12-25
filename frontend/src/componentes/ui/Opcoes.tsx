import { cn } from '@/lib/cn'
import { Erro } from './Campo'

type Props<T extends string> = {
  id: string
  rotulo: string
  opcoes: readonly { valor: T; nome: string }[]
  escolhidas: T[]
  /** Sempre na ordem em que as opções aparecem. */
  aoMudar(escolhidas: T[]): void
  erro?: string
}

/** Opções: uma ou mais ao mesmo tempo. A marcada tem ✓, não só cor. O botão de cada uma tem o id `<id>-<valor>`. */
export function Opcoes<T extends string>({ id, rotulo, opcoes, escolhidas, aoMudar, erro }: Props<T>) {
  const trocar = (alvo: T) =>
    aoMudar(opcoes.map(({ valor }) => valor).filter((valor) => (valor === alvo ? !escolhidas.includes(valor) : escolhidas.includes(valor))))
  return (
    <fieldset className="min-w-0" aria-describedby={erro ? `${id}-erro` : undefined}>
      <legend className="text-texto-apagado texto-legenda">{rotulo}</legend>
      <div className="my-2 flex flex-wrap gap-2">
        {opcoes.map(({ valor, nome }) => {
          const marcada = escolhidas.includes(valor)
          return (
            <button
              key={valor}
              id={`${id}-${valor}`}
              type="button"
              aria-pressed={marcada}
              onClick={() => trocar(valor)}
              className={cn(
                'inline-flex min-h-11 items-center gap-2 rounded-full px-4 transition-colors',
                marcada ? 'bg-marca-ciano text-texto-sobre-cor texto-rotulo' : 'bg-superficie-elevada text-texto-apagado texto-rotulo-medio',
              )}
            >
              {marcada && <span aria-hidden>✓</span>}
              {nome}
            </button>
          )
        })}
      </div>
      <Erro id={`${id}-erro`} erro={erro} />
    </fieldset>
  )
}
