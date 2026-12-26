import { type MouseEvent, type Ref, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Alerta } from '@/componentes/Acesso'
import { Botao } from '@/componentes/ui/Botao'
import { Chip } from '@/componentes/ui/Chip'
import { type Candidatura, GRUPOS, useCandidaturas } from '@/estado/candidaturas'
import { corrigirMarca } from '@/estado/correcao'
import { voltarEtapa } from '@/estado/etapas'
import { comAMesmaConta } from '@/estado/sessao'
import { desde, enviada } from '@/lib/candidatura'
import { cn } from '@/lib/cn'
import { engolirSegundoToque, useUmPorVez } from '@/lib/um-por-vez'
import { lugar, nivel } from '@/lib/vaga'
import { LinkDaVaga } from '../vagas/Candidatar'
import { PE_FIXO, Situacao } from '../vagas/Situacao'
import { Descricao, Fatos, VagaInteira } from '../vagas/VagaInteira'

/** A marca de agora e como corrigi-la. É o único lugar para isso, fora o "Desfazer" do aviso. */
function Corrigir({ candidatura, aoApagar }: { candidatura: Candidatura; aoApagar: () => void }) {
  const { id, etapa, historico, enviadaEm, vaga } = candidatura
  // Os dois botões travam juntos: quando a etapa volta, o que apaga sobe para o lugar do outro.
  const [ocupado, rodar] = useUmPorVez()
  const [conferindo, setConferindo] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  const situacao = useRef<HTMLElement>(null)

  function voltar(clique: MouseEvent) {
    engolirSegundoToque(clique)
    setFalha(null)
    void rodar(async () => {
      if (!(await voltarEtapa(candidatura))) return
      // O botão sumiu. O foco não vai para o outro, que apaga.
      flushSync(() => {})
      situacao.current?.focus({ preventScroll: true })
    })
  }
  function apagar(clique: MouseEvent<HTMLElement>) {
    engolirSegundoToque(clique)
    const de = clique.currentTarget
    void rodar(async () => {
      setFalha(null)
      setConferindo(true)
      const erro = await corrigirMarca({ candidatura: id }, { de, aoApagar })
      setConferindo(false)
      setFalha(erro ?? null)
    })
  }

  const parado = cn('w-full px-4 lg:bg-superficie-cartao', ocupado && 'cursor-default text-texto-apagado hover:brightness-100 active:scale-100')
  return (
    <Situacao
      ref={situacao}
      etapa={etapa}
      texto={etapa === 'enviada' ? 'Esperando resposta' : desde(historico.at(-1)?.em ?? enviadaEm)}
      className="outline-none lg:bg-superficie-fundo"
    >
      <div className="grid gap-2.5 px-5 pt-3.5 pb-5">
        {vaga?.id ? (
          <>
            <p className="text-texto-apagado texto-legenda">Marcou por engano?</p>
            <div className="grid gap-2">
              {etapa === 'entrevista' && (
                <Botao tipo="escuro" aria-disabled={ocupado} className={parado} onClick={voltar}>
                  Ainda não é entrevista
                </Botao>
              )}
              <Botao tipo="escuro" aria-disabled={ocupado} aria-busy={conferindo} className={parado} onClick={apagar}>
                {conferindo ? 'Conferindo...' : 'Não me candidatei'}
              </Botao>
            </div>
            {falha && <Alerta>{falha}</Alerta>}
          </>
        ) : (
          <p className="text-sm text-texto-suave">A vaga original não existe mais, então não dá para corrigir a marca.</p>
        )}
      </div>
    </Situacao>
  )
}

function Guardada({ candidatura, aoApagar }: { candidatura: Candidatura; aoApagar: () => void }) {
  const { cargo, vaga, enviadaEm, plataforma } = candidatura
  const quando: [string, string] = ['Candidatura', `${enviada(enviadaEm)}, no ${plataforma}`]
  if (!vaga) return <Fatos fatos={[quando]} />
  return (
    <>
      <div className="grid content-start gap-3 lg:col-start-2! lg:row-span-3 lg:row-start-1">
        <Corrigir candidatura={candidatura} aoApagar={aoApagar} />
        <div className={cn('grid', PE_FIXO)}>
          <LinkDaVaga url={vaga.url} nome="Abrir vaga no site" rotulo={`Abrir vaga no site: ${cargo}, em outra aba`} tipo="escuro" tamanho="g" />
        </div>
      </div>
      <Fatos fatos={[['Onde', lugar(vaga)], ['Nível', vaga.nivel ? nivel(vaga) : 'Não informado'], ['Salário', vaga.salario || 'Não informado'], quando]} />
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
  const nota = (candidatura ?? cartao)?.vaga?.nota ?? null
  return (
    <VagaInteira
      titulo={titulo}
      situacao={aberta?.situacao ?? 'carregando'}
      naoExiste="Esta candidatura não existe."
      conhecida={candidatura ?? cartao}
      etiqueta={nota !== null && <Chip tipo="sucesso">Sua nota {nota}</Chip>}
      voltarPara="Candidaturas"
      aoVoltar={aoVoltar}
      aoTentar={() => void abrir()}
      sozinha
    >
      {candidatura && (
        <Guardada
          candidatura={candidatura}
          aoApagar={() => {
            // Quem já foi para outro lugar enquanto apagava fica lá.
            if (location.hash === `#candidaturas/${id}`) aoVoltar()
          }}
        />
      )}
    </VagaInteira>
  )
}
