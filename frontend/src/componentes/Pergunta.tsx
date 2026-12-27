import { type MouseEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { engolirSegundoToque, TOQUE_DUPLO, useUmPorVez } from '@/lib/um-por-vez'
import { Alerta } from './Acesso'
import { MorphDialog } from './fluid/morph-dialog/MorphDialog'
import { Botao } from './ui/Botao'

/** A moldura das janelas do portal: painel embaixo no celular, janela no centro no computador. */
export const MOLDURA =
  '-mb-4 w-[calc(100%+32px)]! self-end rounded-[28px]! rounded-b-none! bg-superficie-cartao! lg:mb-0 lg:w-[460px]! lg:self-center lg:rounded-[32px]!'
export const MIOLO = 'grid gap-5 lados-5 pt-8 [&_:focus-visible]:outline-foco pb-[max(28px,env(safe-area-inset-bottom))] lg:p-9'
export const TITULO = 'font-titulo text-[30px] leading-[1.15] font-medium tracking-[-0.6px] text-texto-principal'

type Props = {
  titulo: string
  texto: string
  children?: ReactNode
  sim: { nome: string; fazendo: string; tipo: 'primario' | 'perigo' }
  /** O que não muda nada. O foco começa aqui. */
  nao: string
  /** De onde a janela sai. */
  de?: HTMLElement | null
  /** Devolve o que deu errado, que aparece na janela, ou `null` se deu certo. Com `undefined` a conta mudou, e não há mais o que dizer. */
  aoConfirmar(): Promise<string | null | undefined>
  /** Depois que a janela fecha de vez: só então o foco pode sair dela. */
  aoFechar(resposta: { confirmou: boolean; porTeclado: boolean }): void
}

/** Uma pergunta com duas respostas: painel embaixo no celular, janela no centro no computador. Fica aberta enquanto salva. */
export function Pergunta({ titulo, texto, children, sim, nao, de, aoConfirmar, aoFechar }: Props) {
  const id = useId()
  const [aberta, setAberta] = useState(true)
  const [falha, setFalha] = useState<string | null>(null)
  const [salvando, rodar] = useUmPorVez()
  const cancelar = useRef<HTMLButtonElement>(null)
  const resposta = useRef({ confirmou: false, porTeclado: false })
  const desde = useRef(performance.now())

  useEffect(() => cancelar.current?.focus(), [])

  function fechar() {
    if (!salvando) setAberta(false)
  }
  function confirmar(clique: MouseEvent) {
    // A janela pode aparecer embaixo do dedo: o segundo toque de quem a abriu não é uma resposta.
    if (!aberta || performance.now() - desde.current < TOQUE_DUPLO) return
    engolirSegundoToque(clique)
    void rodar(async () => {
      setFalha(null)
      const erro = await aoConfirmar()
      if (erro) {
        // O que está escrito mudou: outro toque só vale depois de dar tempo de ler.
        desde.current = performance.now()
        return setFalha(erro)
      }
      if (erro === undefined) return
      resposta.current = { confirmou: true, porTeclado: clique.detail === 0 }
      setAberta(false)
    })
  }

  // `disabled` tiraria o foco de dentro da janela.
  const parado = salvando ? 'cursor-default bg-superficie-elevada text-texto-apagado hover:brightness-100 active:scale-100' : undefined
  return (
    <MorphDialog
      open={aberta}
      onClose={fechar}
      onClosed={() => aoFechar(resposta.current)}
      from={de}
      labelledBy={`${id}-titulo`}
      describedBy={`${id}-texto`}
      className={MOLDURA}
    >
      <div className={MIOLO}>
        <div>
          <h2 id={`${id}-titulo`} className={TITULO}>
            {titulo}
          </h2>
          <div id={`${id}-texto`}>
            <p className="mt-2 text-texto-apagado texto-corpo wrap-anywhere">{texto}</p>
            {children}
          </div>
        </div>
        {falha && <Alerta>{falha}</Alerta>}
        <div className="grid gap-2">
          <Botao tipo={sim.tipo} tamanho="g" aria-busy={salvando} aria-disabled={salvando} className={parado} onClick={confirmar}>
            {salvando ? sim.fazendo : sim.nome}
          </Botao>
          <Botao
            ref={cancelar}
            tipo="escuro"
            tamanho="g"
            aria-disabled={salvando}
            className={parado}
            onClick={(clique) => {
              engolirSegundoToque(clique)
              fechar()
            }}
          >
            {nao}
          </Botao>
        </div>
      </div>
    </MorphDialog>
  )
}
