import { useEffect, useRef } from 'react'
import { MorphDialog } from './fluid/morph-dialog/MorphDialog'
import { Marca } from './Marca'
import { MIOLO, MOLDURA, TITULO } from './Pergunta'
import { BotaoRedondo } from './ui/BotaoRedondo'

const PASSOS = ['Abra este site no Safari', 'Toque em Compartilhar', 'Escolha Adicionar à Tela de Início']

type Props = {
  aberto: boolean
  /** De onde a janela sai e para onde volta. */
  origem: HTMLElement | null
  aoFechar(): void
  aoFechado(): void
}

/** Como instalar no iPhone, onde o site não pode abrir a confirmação. */
export function PassosParaInstalar({ aberto, origem, aoFechar, aoFechado }: Props) {
  const fechar = useRef<HTMLButtonElement>(null)
  useEffect(() => fechar.current?.focus(), [])
  return (
    <MorphDialog open={aberto} onClose={aoFechar} onClosed={aoFechado} from={origem} labelledBy="titulo-de-instalar" className={MOLDURA}>
      <div className={MIOLO}>
        <div className="flex items-start justify-between">
          <Marca />
          <BotaoRedondo ref={fechar} acao="fechar" aria-label="Fechar" className="size-11" onClick={aoFechar} />
        </div>
        <div>
          <h2 id="titulo-de-instalar" className={TITULO}>
            AplicaAi na tela inicial
          </h2>
          <p className="mt-2 text-texto-apagado texto-corpo">Abre como um aplicativo, sem loja.</p>
        </div>
        <ol className="grid gap-3.5">
          {PASSOS.map((passo, i) => (
            <li key={passo} className="flex items-center gap-3.5 text-texto-principal texto-corpo">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-superficie-elevada texto-rotulo">
                {i + 1}
              </span>
              {passo}
            </li>
          ))}
        </ol>
      </div>
    </MorphDialog>
  )
}
