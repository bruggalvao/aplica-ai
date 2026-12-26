import { type Ref, useEffect } from 'react'
import { Botao } from '@/componentes/ui/Botao'
import { BotaoRedondo } from '@/componentes/ui/BotaoRedondo'
import { Esqueleto } from '@/componentes/ui/Esqueleto'
import { comAMesmaConta } from '@/estado/sessao'
import { useVagas, type VagaCompleta } from '@/estado/vagas'
import { encontrada, lugar, nivel } from '@/lib/vaga'
import { Candidatar } from './Candidatar'
import { Marcas } from './Marcas'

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

/**
 * A vaga inteira. No celular é uma camada por cima da lista, que não sai do lugar; no computador, a coluna ao lado.
 * O que veio da fonte aparece sempre como texto.
 */
export function VagaAberta({ id, titulo, aoVoltar }: { id: string; titulo: Ref<HTMLHeadingElement>; aoVoltar: () => void }) {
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
          {vaga && (vaga.favorita || vaga.nota !== null) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Marcas vaga={vaga} />
            </div>
          )}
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
            <div className="flex max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:rounded-t-cartao max-lg:bg-superficie-lateral max-lg:px-4 max-lg:pt-3.5 max-lg:pb-[max(20px,env(safe-area-inset-bottom))] max-lg:sombra-flutuante">
              <Candidatar vaga={vaga} tipo="primario" tamanho="g" className="max-lg:flex-1" />
            </div>
            <div className="grid max-w-[68ch] gap-2.5 max-lg:pb-[90px]">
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
