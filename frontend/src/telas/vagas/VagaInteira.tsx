import type { ReactNode, Ref } from 'react'
import { Botao } from '@/componentes/ui/Botao'
import { BotaoRedondo } from '@/componentes/ui/BotaoRedondo'
import { Esqueleto } from '@/componentes/ui/Esqueleto'
import { cn } from '@/lib/cn'

export function Fatos({ fatos }: { fatos: [nome: string, valor: string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-4 xl:grid-cols-[repeat(4,auto)]">
      {fatos.map(([nome, valor]) => (
        <div key={nome} className="min-w-0">
          <dt className="text-texto-apagado texto-legenda">{nome}</dt>
          <dd className="mt-0.5 text-texto-principal texto-rotulo wrap-anywhere">{valor}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Descricao({ texto }: { texto: string }) {
  return (
    <div className="grid max-w-[68ch] content-start gap-2.5">
      <h3 className="font-sans text-texto-principal texto-corpo-forte">Sobre a vaga</h3>
      <p className="text-[15px] leading-[1.45] whitespace-pre-line text-texto-suave wrap-anywhere">{texto.trim() || 'A fonte não informou a descrição.'}</p>
    </div>
  )
}

type Props = {
  titulo: Ref<HTMLHeadingElement>
  situacao: 'carregando' | 'pronta' | 'erro' | 'nao-existe'
  naoExiste: string
  /** O que já se sabe da vaga: enquanto carrega, o cartão diz qual é. */
  conhecida?: { cargo: string; empresa: string }
  /** O que a pessoa marcou, embaixo da empresa. */
  etiqueta?: ReactNode
  voltarPara: 'Vagas' | 'Candidaturas'
  aoVoltar: () => void
  aoTentar: () => void
  /** No computador não há lista ao lado: a folha ocupa a tela, com o caminho de volta em cima e o que tiver `lg:col-start-2!` à direita. */
  sozinha?: boolean
  children: ReactNode
}

const FOLHA = 'lg:min-h-0 lg:rounded-cartao lg:bg-superficie-cartao lg:p-7'
/** Leitura à esquerda; à direita, a situação e o botão do site. */
const COLUNAS = 'lg:grid-cols-[minmax(0,1fr)_280px] lg:grid-rows-[auto_auto_1fr] lg:gap-x-8 lg:*:col-start-1 xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-x-12'

/**
 * A folha de uma vaga: título, empresa e o que vier dentro. No celular é uma camada por cima da lista, que não sai do lugar.
 * O que veio da fonte aparece sempre como texto.
 */
export function VagaInteira({ titulo, situacao, naoExiste, conhecida, etiqueta, voltarPara, aoVoltar, aoTentar, sozinha, children }: Props) {
  const falha = situacao === 'erro' ? 'Não consegui abrir esta vaga.' : situacao === 'nao-existe' ? naoExiste : null
  const vaga = falha ? undefined : conhecida
  const voltar = `Voltar para ${voltarPara}`
  return (
    <article
      aria-label="Vaga aberta"
      className={cn(
        'overflow-y-auto max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:bg-superficie-fundo max-lg:lados-5 max-lg:pb-[max(20px,env(safe-area-inset-bottom))]',
        // No celular, o espaço embaixo é o do botão fixo.
        sozinha ? 'max-lg:pb-[calc(94px+max(20px,env(safe-area-inset-bottom)))] lg:absolute lg:inset-0 lg:flex lg:flex-col lg:px-8 lg:pb-8' : FOLHA,
      )}
    >
      <p role="status" className="sr-only">
        {situacao === 'carregando' ? 'Carregando vaga' : falha}
      </p>
      <BotaoRedondo
        acao="voltar"
        aria-label={voltar}
        onClick={aoVoltar}
        className="-ml-1 size-11 bg-superficie-cartao max-lg:landscape:ml-0 max-lg:mt-[max(16px,env(safe-area-inset-top))] max-lg:mb-4 lg:hidden"
      />
      {sozinha && situacao !== 'nao-existe' && (
        <Botao tipo="fantasma" onClick={aoVoltar} className="-ml-3 mt-5 mb-3 self-start pr-4 pl-3 max-lg:hidden">
          <svg
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-[18px]"
            aria-hidden
          >
            <path d="M10 3 5 8l5 5" />
          </svg>
          {voltar}
        </Botao>
      )}
      <div className={cn('grid gap-6', sozinha && [FOLHA, 'lg:flex-1 lg:overflow-y-auto', COLUNAS, situacao === 'nao-existe' && 'lg:mt-5'])}>
        <div>
          <h2
            ref={titulo}
            tabIndex={-1}
            className="font-titulo text-[30px] leading-[1.15] font-medium tracking-[-0.6px] text-texto-principal outline-none wrap-anywhere"
          >
            {falha ?? vaga?.cargo ?? <Esqueleto className="h-8 w-3/4" />}
          </h2>
          {vaga && <p className="mt-1 text-texto-apagado texto-corpo wrap-anywhere">{vaga.empresa}</p>}
          {vaga && etiqueta && <div className="mt-3 lg:mt-6">{etiqueta}</div>}
        </div>
        {situacao === 'carregando' && (
          <div aria-hidden className="grid gap-3">
            <Esqueleto className="h-10 w-full" />
            <Esqueleto className="mt-3 w-full" />
            <Esqueleto className="w-full" />
            <Esqueleto className="w-2/3" />
          </div>
        )}
        {situacao === 'erro' && (
          <Botao tipo="escuro" className="justify-self-start" onClick={aoTentar}>
            Tentar de novo
          </Botao>
        )}
        {situacao === 'nao-existe' && (
          <Botao tipo="escuro" className="justify-self-start" onClick={aoVoltar}>
            {voltar}
          </Botao>
        )}
        {children}
      </div>
    </article>
  )
}
