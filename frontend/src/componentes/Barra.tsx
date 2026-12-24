import * as m from 'motion/react-m'
import { podeVer, type Rota } from '@/estado/rota'
import { useDono } from '@/estado/sessao'
import { cn } from '@/lib/cn'
import { Marca } from './Marca'
import { MenuConta, usePessoa } from './MenuConta'
import { Avatar } from './ui/Avatar'
import { Icone } from './ui/Icone'

/** As telas, na ordem do menu e das abas. O ícone de cada uma tem o nome da rota. */
const ITENS = [
  { rota: 'vagas', nome: 'Vagas' },
  { rota: 'candidaturas', nome: 'Candidaturas' },
  { rota: 'perfil', nome: 'Perfil' },
  { rota: 'convidados', nome: 'Convidados' },
] as const

function Conta() {
  const pessoa = usePessoa()
  return (
    <MenuConta
      posicao="acima"
      rotulo={`${pessoa.nome}, abrir menu da conta`}
      gatilho={(aberto) => (
        <span
          className={cn(
            'flex items-center gap-2.5 rounded-[18px] p-2.5 transition-colors',
            aberto ? 'bg-superficie-elevada' : 'bg-superficie-cartao hover:bg-superficie-elevada',
          )}
        >
          <Avatar nome={pessoa.nome} />
          <span className="min-w-0">
            <span className="block truncate text-texto-principal texto-rotulo">{pessoa.nome}</span>
          </span>
        </span>
      )}
    />
  )
}

/** Lateral expandida (desktop) e barra de abas (mobile). */
export function Barra({ rota }: { rota: Rota }) {
  const dono = useDono()
  const itens = ITENS.filter((item) => podeVer(item.rota, dono))
  return (
    <>
      <aside className="hidden w-[248px] shrink-0 flex-col gap-0.5 px-4 pt-6 pb-4 lg:flex">
        <a href="#vagas" aria-label="AplicaAi, ir para Vagas" className="mb-0 flex items-center gap-3 px-2 pb-5">
          <Marca />
          <span className="text-texto-principal titulo-marca">AplicaAi</span>
        </a>
        <nav aria-label="Principal" className="-mx-1 flex min-h-0 flex-col gap-0.5 overflow-y-auto px-1">
          {itens.map((item) => {
            const ativa = item.rota === rota
            return (
              <a
                key={item.rota}
                href={`#${item.rota}`}
                aria-current={ativa ? 'page' : undefined}
                className={cn(
                  'relative flex h-11 shrink-0 items-center gap-3 rounded-controle px-3 transition-colors',
                  ativa ? 'text-texto-principal texto-rotulo' : 'text-texto-apagado texto-rotulo-medio hover:text-texto-principal',
                )}
              >
                {ativa && <m.span layoutId="lateral-ativa" className="absolute inset-0 rounded-controle bg-superficie-cartao" />}
                <Icone nome={item.rota} className="relative" />
                <span className="relative min-w-0 flex-1 truncate">{item.nome}</span>
              </a>
            )
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-2 pt-6">
          <Conta />
        </div>
      </aside>

      <nav
        aria-label="Abas"
        className="fixed inset-x-4 bottom-[max(16px,env(safe-area-inset-bottom))] z-30 flex h-[76px] items-center justify-between rounded-[30px] bg-superficie-lateral px-1.5 py-2.5 sombra-flutuante lg:hidden"
      >
        {itens.map((item) => {
          const ativa = item.rota === rota
          return (
            <a
              key={item.rota}
              href={`#${item.rota}`}
              aria-current={ativa ? 'page' : undefined}
              className={cn(
                'relative flex h-14 flex-1 flex-col items-center justify-center gap-1.5 rounded-[22px] transition-colors',
                ativa ? 'text-texto-principal texto-micro-forte' : 'text-texto-fraco texto-micro',
              )}
            >
              <Icone nome={item.rota} className={ativa ? 'text-texto-principal' : 'text-texto-apagado'} />
              {item.nome}
            </a>
          )
        })}
      </nav>
    </>
  )
}
