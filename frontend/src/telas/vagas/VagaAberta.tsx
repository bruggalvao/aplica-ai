import { type MouseEvent, type Ref, useEffect } from 'react'
import { Botao, classeBotao } from '@/componentes/ui/Botao'
import { devolver, favoritar } from '@/estado/marcas'
import { comAMesmaConta } from '@/estado/sessao'
import { useVagas, type VagaCompleta } from '@/estado/vagas'
import { nomeDaEtapa } from '@/lib/candidatura'
import { cn } from '@/lib/cn'
import { useUmPorVez } from '@/lib/um-por-vez'
import { encontrada, lugar, nivel } from '@/lib/vaga'
import { type AoCandidatar, Candidatar, LinkDaVaga } from './Candidatar'
import { Coracao } from './Marcas'
import { Nota } from './Nota'
import { PE_FIXO, Situacao } from './Situacao'
import { Descricao, Fatos, VagaInteira } from './VagaInteira'

type DaVaga = {
  marcando: boolean
  aoMarcar: (clique: MouseEvent) => void
  aoDescartar: (clique: MouseEvent) => void
}

/** Descartar, Me candidatei e Favoritar. A que já virou candidatura não se descarta nem se marca de novo. */
function Acoes({ vaga, marcando, aoMarcar, aoDescartar }: { vaga: VagaCompleta } & DaVaga) {
  const [, rodar] = useUmPorVez()
  // Os três cabem em uma linha a partir de 360 px.
  const naLargura = 'max-lg:flex-auto max-lg:px-2'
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
      {!vaga.candidatura && (
        <Botao tipo="escuro" aria-busy={marcando} className={naLargura} onClick={aoMarcar}>
          {marcando ? 'Salvando...' : 'Me candidatei'}
        </Botao>
      )}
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

/** A vaga já está em Candidaturas: é lá que se corrige a marca. */
function JaMarcada({ id, etapa }: NonNullable<VagaCompleta['candidatura']>) {
  return (
    <Situacao
      etapa={etapa}
      titulo="Esta vaga está em Candidaturas."
      texto={nomeDaEtapa(etapa)}
      className="lg:rounded-bloco"
      faixa="grid gap-3 xl:grid-cols-[1fr_auto] xl:items-center"
      acao={
        <a
          href={`#candidaturas/${id}`}
          className={classeBotao('escuro', 'm', 'bg-texto-sobre-cor text-neutro-branco focus-visible:outline-texto-sobre-cor! lg:justify-self-start')}
        >
          Ver em Candidaturas
        </a>
      }
    />
  )
}

type Props = { id: string; titulo: Ref<HTMLHeadingElement>; aoVoltar: () => void; aoCandidatar: AoCandidatar } & DaVaga

/** A vaga inteira: no celular, por cima da lista; no computador, na coluna ao lado. */
export function VagaAberta({ id, titulo, aoVoltar, aoCandidatar, ...acoes }: Props) {
  const abrir = () => comAMesmaConta(() => useVagas.getState().abrir(id))
  useEffect(() => {
    void comAMesmaConta(() => useVagas.getState().abrir(id))
    return () => useVagas.getState().fechar()
  }, [id])
  const aberta = useVagas((s) => s.aberta)
  const cartao = useVagas((s) => s.itens.find((vaga) => vaga.id === id))
  const vaga = aberta?.vaga

  return (
    <VagaInteira
      titulo={titulo}
      situacao={aberta?.situacao ?? 'carregando'}
      naoExiste="Esta vaga não existe."
      conhecida={vaga ?? cartao}
      voltarPara="Vagas"
      aoVoltar={aoVoltar}
      aoTentar={() => void abrir()}
    >
      {vaga && (
        <>
          {vaga.candidatura && <JaMarcada {...vaga.candidatura} />}
          <Fatos
            fatos={[
              ['Onde', lugar(vaga)],
              ['Nível', vaga.nivel ? nivel(vaga) : 'Não informado'],
              ['Salário', vaga.salario || 'Não informado'],
              ['Encontrada', encontrada(vaga)],
            ]}
          />
          <div className={cn('flex flex-wrap items-center gap-2 max-lg:flex-col max-lg:items-stretch', PE_FIXO)}>
            {vaga.candidatura ? (
              <LinkDaVaga url={vaga.url} nome="Abrir vaga no site" rotulo={`Abrir vaga no site: ${vaga.cargo}, em outra aba`} tipo="escuro" tamanho="g" />
            ) : (
              <Candidatar vaga={vaga} aoCandidatar={aoCandidatar} tipo="primario" tamanho="g" />
            )}
            <Acoes vaga={vaga} {...acoes} />
          </div>
          {/* No celular, depois da descrição. O espaço embaixo é o dos botões fixos. */}
          <Nota vaga={vaga} className="max-lg:order-last max-lg:pb-[198px]" />
          <Descricao texto={vaga.descricao} />
        </>
      )}
    </VagaInteira>
  )
}
