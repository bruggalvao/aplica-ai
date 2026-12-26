import { LinkBotao, type TamanhoBotao, type TipoBotao } from '@/componentes/ui/Botao'
import type { Vaga } from '@/estado/vagas'
import { enderecoSeguro } from '@/lib/endereco'

type Props = { url: string; nome: string; rotulo: string; tipo: TipoBotao; tamanho: TamanhoBotao; className?: string }

/** Abre o site da vaga em outra aba. O site não fica sabendo de onde a pessoa veio nem mexe nesta aba. */
export function LinkDaVaga({ url, nome, rotulo, tipo, tamanho, className }: Props) {
  const endereco = enderecoSeguro(url)
  if (!endereco) return <p className="text-texto-apagado texto-legenda">O link desta vaga não é válido.</p>
  return (
    <LinkBotao href={endereco} target="_blank" rel="noopener noreferrer" aria-label={rotulo} tipo={tipo} tamanho={tamanho} className={className}>
      {nome}
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
        <path d="M5 11 11 5M6 5h5v5" />
      </svg>
    </LinkBotao>
  )
}

type PropsCandidatar = { vaga: Pick<Vaga, 'cargo' | 'url'> } & Pick<Props, 'tipo' | 'tamanho' | 'className'>
export const Candidatar = ({ vaga, ...props }: PropsCandidatar) => (
  <LinkDaVaga url={vaga.url} nome="Candidatar" rotulo={`Candidatar: ${vaga.cargo}, abre o site da vaga`} {...props} />
)
