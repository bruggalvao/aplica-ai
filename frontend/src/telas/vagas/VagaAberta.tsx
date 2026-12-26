import { type MouseEvent, type Ref, useEffect } from 'react'
import { Botao } from '@/componentes/ui/Botao'
import { devolver, favoritar } from '@/estado/marcas'
import { comAMesmaConta } from '@/estado/sessao'
import { useVagas, type VagaCompleta } from '@/estado/vagas'
import { cn } from '@/lib/cn'
import { useUmPorVez } from '@/lib/um-por-vez'
import { encontrada, lugar, nivel } from '@/lib/vaga'
import { Candidatar } from './Candidatar'
import { Coracao } from './Marcas'
import { Nota } from './Nota'
import { Descricao, Fatos, VagaInteira } from './VagaInteira'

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

/** A vaga inteira: no celular, por cima da lista; no computador, na coluna ao lado. */
export function VagaAberta({ id, titulo, aoVoltar, aoDescartar }: Props) {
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
          <Fatos
            fatos={[
              ['Onde', lugar(vaga)],
              ['Nível', vaga.nivel ? nivel(vaga) : 'Não informado'],
              ['Salário', vaga.salario || 'Não informado'],
              ['Encontrada', encontrada(vaga)],
            ]}
          />
          <div className="flex flex-wrap items-center gap-2 max-lg:fixed max-lg:flex-col max-lg:items-stretch max-lg:inset-x-0 max-lg:bottom-0 max-lg:rounded-t-cartao max-lg:bg-superficie-lateral max-lg:px-4 max-lg:pt-3.5 max-lg:pb-[max(20px,env(safe-area-inset-bottom))] max-lg:sombra-flutuante">
            <Candidatar vaga={vaga} tipo="primario" tamanho="g" />
            <Acoes vaga={vaga} aoDescartar={aoDescartar} />
          </div>
          {/* No celular, depois da descrição. O espaço embaixo é o dos botões fixos. */}
          <Nota vaga={vaga} className="max-lg:order-last max-lg:pb-[198px]" />
          <Descricao texto={vaga.descricao} />
        </>
      )}
    </VagaInteira>
  )
}
