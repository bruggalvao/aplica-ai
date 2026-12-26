import type { MouseEvent } from 'react'
import { LinkBotao, type TamanhoBotao, type TipoBotao } from '@/componentes/ui/Botao'
import type { Vaga } from '@/estado/vagas'
import { enderecoSeguro } from '@/lib/endereco'
import { engolirSegundoToque } from '@/lib/um-por-vez'

type Clique = MouseEvent<HTMLAnchorElement>
type Props = {
  url: string
  nome: string
  rotulo: string
  tipo: TipoBotao
  tamanho: TamanhoBotao
  className?: string
  aoClicar?: (clique: Clique) => void
}

/** Abre o site da vaga em outra aba. O site não fica sabendo de onde a pessoa veio nem mexe nesta aba. */
export function LinkDaVaga({ url, nome, rotulo, tipo, tamanho, className, aoClicar }: Props) {
  const endereco = enderecoSeguro(url)
  if (!endereco) return <p className="text-texto-apagado texto-legenda">O link desta vaga não é válido.</p>
  return (
    <LinkBotao
      href={endereco}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={rotulo}
      onClick={aoClicar}
      tipo={tipo}
      tamanho={tamanho}
      className={className}
    >
      {nome}
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
        <path d="M5 11 11 5M6 5h5v5" />
      </svg>
    </LinkBotao>
  )
}

/** Pergunta "Você se candidatou?" sobre a vaga. `de` é o link em que a pessoa tocou. */
export type AoCandidatar = (vaga: Vaga, de: HTMLElement) => void
type PropsCandidatar = { vaga: Vaga; aoCandidatar: AoCandidatar } & Pick<Props, 'tipo' | 'tamanho' | 'className'>

/** Abre o site e deixa a pergunta aqui, para quem voltar. Quem abre a aba é o link: o clique só anota de qual vaga se trata. */
export function Candidatar({ vaga, aoCandidatar, ...props }: PropsCandidatar) {
  function perguntar(clique: Clique) {
    // O segundo toque abriria outra aba.
    engolirSegundoToque(clique)
    aoCandidatar(vaga, clique.currentTarget)
  }
  return <LinkDaVaga url={vaga.url} nome="Candidatar" rotulo={`Candidatar: ${vaga.cargo}, abre o site da vaga`} aoClicar={perguntar} {...props} />
}
