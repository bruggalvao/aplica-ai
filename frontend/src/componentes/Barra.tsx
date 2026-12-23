import * as m from 'motion/react-m'
import { useMemo } from 'react'
import { enviadasNoDia } from '@/dominio/funil'
import { useIntegracoes } from '@/estado/integracoes'
import { META_DO_DIA, useLoja } from '@/estado/loja'
import { podeVer, type Rota } from '@/estado/rota'
import { useDono } from '@/estado/sessao'
import { cn } from '@/lib/cn'
import { Marca } from './Marca'
import { MenuConta, usePessoa } from './MenuConta'
import { Avatar } from './ui/Avatar'
import { Icone, type NomeIcone } from './ui/Icone'

type Item = { rota: Rota; nome: string; icone: NomeIcone }

const SECOES: { titulo: string; itens: Item[] }[] = [
  {
    titulo: 'Trabalho',
    itens: [
      { rota: 'hoje', nome: 'Hoje', icone: 'inicio' },
      { rota: 'candidaturas', nome: 'Candidaturas', icone: 'candidaturas' },
      { rota: 'fila', nome: 'Fila do robô', icone: 'fila' },
      { rota: 'agenda', nome: 'Agenda', icone: 'agenda' },
    ],
  },
  {
    titulo: 'Crescer',
    itens: [
      { rota: 'analises', nome: 'Análises', icone: 'analises' },
      { rota: 'mentor', nome: 'Mentor IA', icone: 'mentor' },
    ],
  },
  {
    titulo: 'Conta',
    itens: [
      { rota: 'integracoes', nome: 'Integrações', icone: 'integracoes' },
      { rota: 'perfil', nome: 'Perfil', icone: 'perfil' },
      { rota: 'convidados', nome: 'Convidados', icone: 'convidados' },
    ],
  },
]

/** No mobile, as telas que não têm aba abrem a partir do Perfil, então a aba Perfil fica marcada nelas. */
const ABAS: (Item & { tambem?: Rota[] })[] = [
  { rota: 'hoje', nome: 'Hoje', icone: 'inicio' },
  { rota: 'candidaturas', nome: 'Quadro', icone: 'candidaturas' },
  { rota: 'fila', nome: 'Fila', icone: 'fila' },
  { rota: 'agenda', nome: 'Agenda', icone: 'agenda' },
  { rota: 'perfil', nome: 'Perfil', icone: 'perfil', tambem: ['analises', 'mentor', 'integracoes', 'convidados'] },
]

/** Os números ao lado de cada tela. Integrações conta o que precisa de você: conta sem login ou robô desconectado. */
function useContagens(): Partial<Record<Rota, { valor: number; alerta?: boolean }>> {
  const candidaturas = useLoja((s) => s.candidaturas.length)
  const fila = useLoja((s) => s.fila.length)
  const entrevistas = useLoja((s) => s.entrevistas)
  const contas = useIntegracoes((s) => s.contas)
  const conectado = useIntegracoes((s) => s.roboConectado)
  const proximas = useMemo(() => {
    const agora = Date.now()
    return entrevistas.filter((e) => e.inicio >= agora).length
  }, [entrevistas])
  const problemas = Object.values(contas).filter((c) => !c.logada).length + (conectado ? 0 : 1)
  return {
    candidaturas: { valor: candidaturas },
    fila: { valor: fila },
    agenda: { valor: proximas },
    integracoes: { valor: problemas, alerta: true },
  }
}

function Contador({ valor, alerta, rotulo }: { valor: number; alerta?: boolean; rotulo: string }) {
  if (valor === 0) return null
  return (
    <span
      className={cn(
        'ml-auto grid h-[22px] min-w-[22px] place-items-center rounded-full px-2 tabular-nums texto-micro-forte',
        alerta ? 'bg-status-coral text-texto-sobre-cor' : 'bg-superficie-elevada text-texto-suave',
      )}
    >
      <span aria-hidden>{valor}</span>
      <span className="sr-only">, {rotulo}</span>
    </span>
  )
}

const DESCRICAO: Partial<Record<Rota, (n: number) => string>> = {
  candidaturas: (n) => `${n} candidaturas`,
  fila: (n) => `${n} vagas esperando`,
  agenda: (n) => `${n} conversas marcadas`,
  integracoes: (n) => `${n} ${n === 1 ? 'coisa precisa' : 'coisas precisam'} de você`,
}

/** O cartão do robô no pé da lateral: estado e quanto já foi enviado hoje. Leva para Integrações. */
function Robo() {
  const ligado = useLoja((s) => s.roboLigado)
  const candidaturas = useLoja((s) => s.candidaturas)
  const conectado = useIntegracoes((s) => s.roboConectado)
  const enviadas = useMemo(() => enviadasNoDia(candidaturas), [candidaturas])
  const ativo = conectado && ligado
  const titulo = !conectado ? 'Robô desconectado' : ligado ? 'Robô ligado' : 'Robô pausado'
  return (
    <a
      href="#integracoes"
      className={cn(
        'flex flex-col gap-1.5 rounded-[20px] p-4 transition-[filter] hover:brightness-95',
        ativo ? 'bg-marca-amarelo text-texto-sobre-cor' : 'bg-superficie-cartao text-texto-principal',
      )}
    >
      <span className="flex items-center gap-2 texto-rotulo">
        <Icone nome="fila" />
        {titulo}
      </span>
      <span className={cn('texto-legenda', ativo ? 'text-texto-sobre-cor-suave' : 'text-texto-apagado')}>
        {conectado ? `${enviadas} de ${META_DO_DIA} enviadas hoje` : 'Conecte para voltar a enviar'}
      </span>
      {conectado && (
        <span aria-hidden className={cn('mt-1 h-1.5 overflow-hidden rounded-full', ativo ? 'bg-neutro-branco' : 'bg-superficie-elevada')}>
          <span
            className={cn('block h-full rounded-full', ativo ? 'bg-texto-sobre-cor' : 'bg-texto-apagado')}
            style={{ width: `${Math.min(100, (enviadas / META_DO_DIA) * 100)}%` }}
          />
        </span>
      )}
    </a>
  )
}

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
  const contagens = useContagens()
  const dono = useDono()
  return (
    <>
      <aside className="hidden w-[248px] shrink-0 flex-col gap-0.5 px-4 pt-6 pb-4 lg:flex">
        <a href="#hoje" aria-label="FastApply, ir para Hoje" className="mb-0 flex items-center gap-3 px-2 pb-5">
          <Marca />
          <span className="text-texto-principal titulo-marca">FastApply</span>
        </a>
        <nav aria-label="Principal" className="-mx-1 flex min-h-0 flex-col gap-0.5 overflow-y-auto px-1">
          {SECOES.map((secao) => (
            <div key={secao.titulo} className="flex flex-col gap-0.5">
              <p className="px-3 pt-4 pb-2 text-texto-fraco uppercase texto-selo">{secao.titulo}</p>
              {secao.itens
                .filter((item) => podeVer(item.rota, dono))
                .map((item) => {
                  const ativa = item.rota === rota
                  const contagem = contagens[item.rota]
                  return (
                    <a
                      key={item.rota}
                      href={`#${item.rota}`}
                      aria-current={ativa ? 'page' : undefined}
                      className={cn(
                        'relative flex h-11 items-center gap-3 rounded-controle px-3 transition-colors',
                        ativa ? 'text-texto-principal texto-rotulo' : 'text-texto-apagado texto-rotulo-medio hover:text-texto-principal',
                      )}
                    >
                      {ativa && <m.span layoutId="lateral-ativa" className="absolute inset-0 rounded-controle bg-superficie-cartao" />}
                      <Icone nome={item.icone} className="relative" />
                      <span className="relative min-w-0 flex-1 truncate">{item.nome}</span>
                      {contagem && (
                        <span className="relative">
                          <Contador valor={contagem.valor} alerta={contagem.alerta} rotulo={DESCRICAO[item.rota]?.(contagem.valor) ?? String(contagem.valor)} />
                        </span>
                      )}
                    </a>
                  )
                })}
            </div>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 pt-6">
          <Robo />
          <Conta />
        </div>
      </aside>

      <nav
        aria-label="Abas"
        className="fixed inset-x-4 bottom-[max(16px,env(safe-area-inset-bottom))] z-30 flex h-[76px] items-center justify-between rounded-[30px] bg-superficie-lateral px-1.5 py-2.5 sombra-flutuante lg:hidden"
      >
        {ABAS.map((aba) => {
          const ativa = aba.rota === rota || (aba.tambem?.includes(rota) ?? false)
          const fila = aba.rota === 'fila' ? (contagens.fila?.valor ?? 0) : 0
          return (
            <a
              key={aba.rota}
              href={`#${aba.rota}`}
              aria-current={ativa ? 'page' : undefined}
              className={cn(
                'relative flex h-14 flex-1 flex-col items-center justify-center gap-1.5 rounded-[22px] transition-colors',
                ativa ? 'text-texto-principal texto-micro-forte' : 'text-texto-fraco texto-micro',
              )}
            >
              <span className="relative">
                <Icone nome={aba.icone} className={ativa ? 'text-texto-principal' : 'text-texto-apagado'} />
                {fila > 0 && (
                  <span className="absolute -top-2 left-3.5 rounded-full bg-marca-rosa px-1.5 py-0.5 text-texto-sobre-cor tabular-nums texto-selo">
                    <span aria-hidden>{fila}</span>
                    <span className="sr-only">, {fila} vagas esperando</span>
                  </span>
                )}
              </span>
              {aba.nome}
            </a>
          )
        })}
      </nav>
    </>
  )
}
