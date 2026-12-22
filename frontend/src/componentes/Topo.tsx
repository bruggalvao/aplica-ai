import { Animado } from '@/componentes/icones/Animado'
import { PlusIcon } from '@/componentes/icones/plus'
import type { Rota } from '@/estado/rota'
import { useTela } from '@/estado/tela'
import { Busca } from './Busca'
import { Marca } from './Marca'
import { MenuConta, usePessoa } from './MenuConta'
import { useCabecalho } from './resumo'
import { Avatar } from './ui/Avatar'
import { Botao } from './ui/Botao'

const NOME: Record<Rota, string> = {
  hoje: 'Hoje',
  candidaturas: 'Candidaturas',
  fila: 'Fila do robô',
  agenda: 'Agenda',
  analises: 'Análises',
  mentor: 'Mentor IA',
  integracoes: 'Integrações',
  perfil: 'Perfil',
}

/** Topo do painel: onde a pessoa está, o título da tela com o resumo, a busca e a nova candidatura. */
export function Topo({ rota = 'hoje' }: { rota?: Rota }) {
  const abrir = useTela((s) => s.abrir)
  const pessoa = usePessoa()
  const { titulo, resumo, cor } = useCabecalho(rota)
  return (
    <header className="relative z-20 flex flex-wrap items-center gap-x-2.5 gap-y-4 px-4 pt-4 pb-4 lg:flex-nowrap lg:items-start lg:gap-x-4 lg:px-8 lg:pt-6 lg:pb-6">
      <a href="#hoje" aria-label="FastApply, ir para Hoje" className="lg:hidden">
        <Marca />
      </a>

      <div className="order-last w-full min-w-0 lg:order-none lg:w-auto lg:flex-1">
        <p className="hidden text-texto-apagado texto-micro lg:block">
          FastApply
          <span aria-hidden className="mx-2">
            ›
          </span>
          <span className="text-texto-suave">{NOME[rota]}</span>
        </p>
        <h1 className="mt-0.5 font-titulo text-[32px] leading-tight font-medium tracking-[-0.8px] text-texto-principal lg:titulo-tela lg:leading-[1.15]">
          {titulo}
        </h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-texto-apagado texto-legenda">
          <span aria-hidden className="mr-1 size-2 rounded-full" style={{ background: cor ?? 'var(--status-verde)' }} />
          {resumo.map((parte, i) => (
            <span key={parte}>
              {i > 0 && (
                <span aria-hidden className="mr-1.5">
                  ·
                </span>
              )}
              {parte}
            </span>
          ))}
        </p>
      </div>

      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2.5 lg:ml-0 lg:flex-none lg:pt-2">
        <span className="hidden text-texto-fraco texto-detalhe 2xl:block">Dados de exemplo</span>
        <Busca />
        <Botao onClick={(e) => abrir({ tipo: 'nova' }, e.currentTarget)} aria-label="Nova candidatura" className="max-lg:w-11 max-lg:px-0">
          <Animado icone={PlusIcon} className="size-[18px]" />
          <span className="hidden lg:inline">Nova candidatura</span>
        </Botao>
      </div>
      <MenuConta
        posicao="abaixo"
        className="lg:hidden"
        rotulo={`${pessoa.nome}, abrir menu da conta`}
        gatilho={() => <Avatar nome={pessoa.nome} foto={pessoa.foto} />}
      />
    </header>
  )
}
