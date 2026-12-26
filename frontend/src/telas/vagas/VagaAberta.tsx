import { type MouseEvent, type Ref, useEffect } from 'react'
import { Botao } from '@/componentes/ui/Botao'
import { BotaoRedondo } from '@/componentes/ui/BotaoRedondo'
import { Esqueleto } from '@/componentes/ui/Esqueleto'
import { devolver, favoritar } from '@/estado/marcas'
import { comAMesmaConta } from '@/estado/sessao'
import { useVagas, type VagaCompleta } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { useUmPorVez } from '@/lib/um-por-vez'
import { encontrada, lugar, nivel } from '@/lib/vaga'
import { Candidatar } from './Candidatar'
import { Coracao } from './Marcas'
import { Nota } from './Nota'

const FALHA = { erro: 'Não consegui abrir esta vaga.', 'nao-existe': 'Esta vaga não existe.' } as const

function Fatos({ vaga }: { vaga: VagaCompleta }) {
  const fatos = [
    ['Onde', lugar(vaga)],
    ['Nível', vaga.nivel ? nivel(vaga) : 'Não informado'],
    ['Salário', vaga.salario || 'Não informado'],
    ['Encontrada', encontrada(vaga)],
  ]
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

/** Descartar e Favoritar. A que já virou candidatura não se descarta. */
function Acoes({ vaga, aoDescartar }: { vaga: VagaCompleta; aoDescartar: (clique: MouseEvent) => void }) {
  const [, rodar] = useUmPorVez()
  const naLargura = 'max-lg:flex-1'
  return (
    <div className="flex flex-wrap gap-2">
      {!vaga.candidatura &&
        (vaga.descartada ? (
          <Botao tipo="escuro" className={naLargura} onClick={() => devolver(vaga.id)}>
            Desfazer descarte
          </Botao>
        ) : (
          <Botao tipo="escuro" className={naLargura} onClick={aoDescartar}>
            Descartar
          </Botao>
        ))}
      <Botao
        tipo="escuro"
        aria-pressed={vaga.favorita}
        className={cn(naLargura, vaga.favorita && 'bg-marca-violeta text-texto-sobre-cor')}
        onClick={() => void rodar(async () => favoritar(vaga.id, !vaga.favorita))}
      >
        <Coracao vazio={!vaga.favorita} className="size-[18px]" />
        Favoritar
      </Botao>
    </div>
  )
}

type Props = { id: string; titulo: Ref<HTMLHeadingElement>; aoVoltar: () => void; aoDescartar: (clique: MouseEvent) => void }

/**
 * A vaga inteira. No celular é uma camada por cima da lista, que não sai do lugar; no computador, a coluna ao lado.
 * O que veio da fonte aparece sempre como texto.
 */
export function VagaAberta({ id, titulo, aoVoltar, aoDescartar }: Props) {
  const abrir = () => comAMesmaConta(() => useVagas.getState().abrir(id))
  useEffect(() => {
    void comAMesmaConta(() => useVagas.getState().abrir(id))
    return () => useVagas.getState().fechar()
  }, [id])
  const aberta = useVagas((s) => s.aberta)
  const cartao = useVagas((s) => s.itens.find((vaga) => vaga.id === id))
  const situacao = aberta?.situacao ?? 'carregando'
  const vaga = aberta?.vaga
  const falha = situacao === 'erro' || situacao === 'nao-existe' ? FALHA[situacao] : null
  // Enquanto carrega, o cartão já diz qual é a vaga.
  const conhecida = falha ? undefined : (vaga ?? cartao)

  return (
    <article
      aria-label="Vaga aberta"
      className="overflow-y-auto max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:bg-superficie-fundo max-lg:px-5 max-lg:pb-[max(20px,env(safe-area-inset-bottom))] lg:min-h-0 lg:rounded-cartao lg:bg-superficie-cartao lg:p-7"
    >
      <p role="status" className="sr-only">
        {situacao === 'carregando' ? 'Carregando vaga' : falha}
      </p>
      <BotaoRedondo
        acao="voltar"
        aria-label="Voltar para Vagas"
        onClick={aoVoltar}
        className="-ml-1 size-11 bg-superficie-cartao max-lg:mt-[max(16px,env(safe-area-inset-top))] max-lg:mb-4 lg:hidden"
      />
      <div className="grid gap-6">
        <div>
          <h2
            ref={titulo}
            tabIndex={-1}
            className="font-titulo text-[30px] leading-[1.15] font-medium tracking-[-0.6px] text-texto-principal outline-none wrap-anywhere"
          >
            {falha ?? conhecida?.cargo ?? <Esqueleto className="h-8 w-3/4" />}
          </h2>
          {conhecida && <p className="mt-1 text-texto-apagado texto-corpo wrap-anywhere">{conhecida.empresa}</p>}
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
          <Botao tipo="escuro" className="justify-self-start" onClick={() => void abrir()}>
            Tentar de novo
          </Botao>
        )}
        {situacao === 'nao-existe' && (
          <Botao tipo="escuro" className="justify-self-start" onClick={aoVoltar}>
            Voltar para Vagas
          </Botao>
        )}
        {vaga && (
          <>
            <Fatos vaga={vaga} />
            <div className="flex flex-wrap items-center gap-2 max-lg:fixed max-lg:flex-col max-lg:items-stretch max-lg:inset-x-0 max-lg:bottom-0 max-lg:rounded-t-cartao max-lg:bg-superficie-lateral max-lg:px-4 max-lg:pt-3.5 max-lg:pb-[max(20px,env(safe-area-inset-bottom))] max-lg:sombra-flutuante">
              <Candidatar vaga={vaga} tipo="primario" tamanho="g" />
              <Acoes vaga={vaga} aoDescartar={aoDescartar} />
            </div>
            {/* No celular, depois da descrição. O espaço embaixo é o dos botões fixos. */}
            <Nota vaga={vaga} className="max-lg:order-last max-lg:pb-[198px]" />
            <div className="grid max-w-[68ch] gap-2.5">
              <h3 className="font-sans text-texto-principal texto-corpo-forte">Sobre a vaga</h3>
              <p className="text-[15px] leading-[1.45] whitespace-pre-line text-texto-suave wrap-anywhere">
                {vaga.descricao.trim() || 'A fonte não informou a descrição.'}
              </p>
            </div>
          </>
        )}
      </div>
    </article>
  )
}
