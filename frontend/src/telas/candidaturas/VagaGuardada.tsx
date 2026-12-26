import { type Ref, useEffect } from 'react'
import { type Candidatura, GRUPOS, useCandidaturas } from '@/estado/candidaturas'
import { comAMesmaConta } from '@/estado/sessao'
import { diaEFonte, lugar, nivel } from '@/lib/vaga'
import { LinkDaVaga } from '../vagas/Candidatar'
import { Descricao, Fatos, VagaInteira } from '../vagas/VagaInteira'

function Guardada({ candidatura: { cargo, vaga, enviadaEm, plataforma } }: { candidatura: Candidatura }) {
  const candidatura: [string, string] = ['Candidatura', diaEFonte(enviadaEm, plataforma)]
  if (!vaga) return <Fatos fatos={[candidatura]} />
  return (
    <>
      <Fatos
        fatos={[['Onde', lugar(vaga)], ['Nível', vaga.nivel ? nivel(vaga) : 'Não informado'], ['Salário', vaga.salario || 'Não informado'], candidatura]}
      />
      <div>
        <LinkDaVaga url={vaga.url} nome="Abrir vaga no site" rotulo={`Abrir vaga no site: ${cargo}, em outra aba`} tipo="escuro" tamanho="m" />
      </div>
      <Descricao texto={vaga.descricao ?? ''} />
    </>
  )
}

type Props = { id: string; titulo: Ref<HTMLHeadingElement>; aoVoltar: () => void }

/** A cópia da vaga, como era quando a pessoa se candidatou: vem da candidatura, e não da vaga, que pode ter mudado ou saído do banco. */
export function VagaGuardada({ id, titulo, aoVoltar }: Props) {
  const abrir = () => comAMesmaConta(() => useCandidaturas.getState().abrir(id))
  useEffect(() => {
    void comAMesmaConta(() => useCandidaturas.getState().abrir(id))
    return () => useCandidaturas.getState().fechar()
  }, [id])
  const aberta = useCandidaturas((s) => s.aberta)
  const cartao = useCandidaturas((s) => GRUPOS.flatMap((grupo) => s[grupo].itens).find((c) => c.id === id))
  const candidatura = aberta?.candidatura
  return (
    <VagaInteira
      titulo={titulo}
      situacao={aberta?.situacao ?? 'carregando'}
      naoExiste="Esta candidatura não existe."
      conhecida={candidatura ?? cartao}
      voltarPara="Candidaturas"
      aoVoltar={aoVoltar}
      aoTentar={() => void abrir()}
      sozinha
      className="lg:absolute lg:inset-x-8 lg:top-0 lg:bottom-8"
    >
      {candidatura && <Guardada candidatura={candidatura} />}
    </VagaInteira>
  )
}
