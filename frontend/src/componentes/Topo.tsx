import type { Rota } from '@/estado/rota'
import { Marca } from './Marca'
import { MenuConta, usePessoa } from './MenuConta'
import { useCabecalho } from './resumo'
import { Avatar } from './ui/Avatar'

const NOME: Record<Rota, string> = {
  hoje: 'Hoje',
  candidaturas: 'Candidaturas',
  fila: 'Fila do robô',
  agenda: 'Agenda',
  analises: 'Análises',
  mentor: 'Mentor IA',
  integracoes: 'Integrações',
  convidados: 'Convidados',
  perfil: 'Perfil',
}

/** Topo do painel: onde a pessoa está, o título da tela com o resumo e, no celular, a conta. */
export function Topo({ rota = 'hoje' }: { rota?: Rota }) {
  const pessoa = usePessoa()
  const { titulo, resumo, cor } = useCabecalho(rota)
  return (
    <header className="relative z-20 flex items-center gap-x-2.5 px-4 pt-4 pb-4 lg:items-start lg:gap-x-4 lg:px-8 lg:pt-6 lg:pb-6">
      <a href="#hoje" aria-label="FastApply, ir para Hoje" className="lg:hidden">
        <Marca />
      </a>

      <div className="min-w-0 flex-1">
        <p className="hidden text-texto-apagado texto-micro lg:block">
          FastApply
          <span aria-hidden className="mx-2">
            ›
          </span>
          <span className="text-texto-suave">{NOME[rota]}</span>
        </p>
        <h1 className="mt-0.5 font-titulo text-[28px] leading-tight font-medium tracking-[-0.8px] text-texto-principal max-lg:truncate lg:titulo-tela lg:leading-[1.15]">
          {titulo}
        </h1>
        <p className="mt-1.5 flex items-start gap-x-1.5 text-texto-apagado texto-legenda">
          {/* Fica na altura da primeira linha, mesmo quando o texto quebra. */}
          <span aria-hidden className="mt-[calc(0.5lh-4px)] mr-1 size-2 shrink-0 rounded-full" style={{ background: cor ?? 'var(--status-verde)' }} />
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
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
          </span>
        </p>
      </div>

      <span className="hidden shrink-0 self-center text-texto-fraco texto-detalhe 2xl:block">Dados de exemplo</span>
      <MenuConta
        posicao="abaixo"
        className="lg:hidden"
        rotulo={`${pessoa.nome}, abrir menu da conta`}
        gatilho={() => <Avatar nome={pessoa.nome} className="size-11" />}
      />
    </header>
  )
}
