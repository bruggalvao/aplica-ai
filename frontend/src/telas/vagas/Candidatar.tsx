import { LinkBotao, type TamanhoBotao, type TipoBotao } from '@/componentes/ui/Botao'
import type { Vaga } from '@/estado/vagas'
import { enderecoSeguro } from '@/lib/endereco'

type Props = { vaga: Pick<Vaga, 'cargo' | 'url'>; tipo: TipoBotao; tamanho: TamanhoBotao; className?: string }

/** Abre o site da vaga em outra aba. O site não fica sabendo de onde a pessoa veio nem mexe nesta aba. */
export function Candidatar({ vaga, tipo, tamanho, className }: Props) {
  const endereco = enderecoSeguro(vaga.url)
  if (!endereco) return <p className="text-texto-apagado texto-legenda">O link desta vaga não é válido.</p>
  return (
    <LinkBotao
      href={endereco}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Candidatar: ${vaga.cargo}, abre o site da vaga`}
      tipo={tipo}
      tamanho={tamanho}
      className={className}
    >
      Candidatar
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
        <path d="M5 11 11 5M6 5h5v5" />
      </svg>
    </LinkBotao>
  )
}
