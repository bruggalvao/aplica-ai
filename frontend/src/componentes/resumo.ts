import { useMemo } from 'react'
import { enviadasNoDia, semResposta } from '@/dominio/funil'
import { CONTAS_DO_ROBO } from '@/dominio/robo'
import { useConvidados } from '@/estado/convidados'
import { useIntegracoes } from '@/estado/integracoes'
import { useLoja } from '@/estado/loja'
import type { Rota } from '@/estado/rota'
import { usePessoa } from './MenuConta'

export const plural = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`

export type EstadoRobo = { titulo: string; cor: string; conectado: boolean; ativo: boolean }

/** Robô ligado, pausado ou desconectado, com a cor do ponto que acompanha o texto. */
export function useEstadoRobo(): EstadoRobo {
  const ligado = useLoja((s) => s.roboLigado)
  const conectado = useIntegracoes((s) => s.roboConectado)
  if (!conectado) return { titulo: 'Robô desconectado', cor: 'var(--status-coral)', conectado, ativo: false }
  if (!ligado) return { titulo: 'Robô pausado', cor: 'var(--marca-amarelo)', conectado, ativo: false }
  return { titulo: 'Robô ligado', cor: 'var(--status-verde)', conectado, ativo: true }
}

export type Tarefa = { tipo: 'login'; conta: string } | { tipo: 'captcha'; total: number } | { tipo: 'parada'; ids: string[] }

/** O que precisa da pessoa: login vencido de uma conta do robô, vagas paradas no captcha e candidaturas sem resposta. */
export function useTarefas(): Tarefa[] {
  const candidaturas = useLoja((s) => s.candidaturas)
  const pendencias = useLoja((s) => s.pendencias.length)
  const contas = useIntegracoes((s) => s.contas)
  const conectado = useIntegracoes((s) => s.roboConectado)
  return useMemo(() => {
    const tarefas: Tarefa[] = []
    if (conectado) for (const conta of CONTAS_DO_ROBO) if (!contas[conta].logada) tarefas.push({ tipo: 'login', conta })
    if (pendencias > 0) tarefas.push({ tipo: 'captcha', total: pendencias })
    const paradas = candidaturas.filter((c) => semResposta(c)).map((c) => c.id)
    if (paradas.length > 0) tarefas.push({ tipo: 'parada', ids: paradas })
    return tarefas
  }, [candidaturas, pendencias, contas, conectado])
}

const MESES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

/** Título e linha de resumo de cada tela, mostrados no topo do painel. */
export function useCabecalho(rota: Rota): { titulo: string; resumo: string[]; cor?: string } {
  const robo = useEstadoRobo()
  const tarefas = useTarefas()
  const pessoa = usePessoa()
  const candidaturas = useLoja((s) => s.candidaturas)
  const fila = useLoja((s) => s.fila.length)
  const entrevistas = useLoja((s) => s.entrevistas)
  const google = useIntegracoes((s) => s.google.conectado)
  const listaPronta = useConvidados((s) => s.situacao === 'pronta')
  const pessoas = useConvidados((s) => s.pessoas.length)
  const convites = useConvidados((s) => s.convites.length)
  const enviadas = useMemo(() => enviadasNoDia(candidaturas), [candidaturas])
  const ativas = useMemo(() => candidaturas.filter((c) => !c.arquivada && c.etapa !== 'recusada'), [candidaturas])

  switch (rota) {
    case 'hoje': {
      const primeiro = pessoa.nome.trim().split(/\s+/)[0] || 'você'
      const esperam = tarefas.length === 0 ? 'nada espera por você' : `${plural(tarefas.length, 'coisa espera', 'coisas esperam')} por você`
      return {
        titulo: `Olá, ${primeiro}`,
        cor: robo.cor,
        resumo: [robo.titulo, robo.conectado ? `enviou ${plural(enviadas, 'vaga', 'vagas')} hoje e ${esperam}` : esperam],
      }
    }
    case 'candidaturas': {
      const etapas = new Set(ativas.map((c) => c.etapa)).size
      return { titulo: 'Candidaturas', resumo: [`${ativas.length} ativas em ${plural(etapas, 'etapa', 'etapas')}`, MESES.format(Date.now())] }
    }
    case 'fila':
      return { titulo: 'Fila do robô', resumo: [fila === 0 ? 'Nenhuma vaga esperando' : `${plural(fila, 'vaga esperando', 'vagas esperando')} sua decisão`] }
    case 'agenda': {
      const agora = Date.now()
      const futuras = entrevistas.filter((e) => e.inicio > agora).length
      return { titulo: 'Agenda', resumo: [futuras === 0 ? 'Nenhuma conversa marcada' : `${plural(futuras, 'conversa marcada', 'conversas marcadas')}`] }
    }
    case 'analises':
      return { titulo: 'Análises', resumo: ['O que funciona nas suas candidaturas'] }
    case 'mentor':
      return { titulo: 'Mentor IA', resumo: ['Versão de teste: respostas prontas, com os números do seu currículo'] }
    case 'integracoes':
      return { titulo: 'Integrações', cor: robo.cor, resumo: [robo.titulo, google ? 'agenda ligada' : 'falta ligar sua agenda'] }
    case 'convidados': {
      if (!listaPronta) return { titulo: 'Convidados', resumo: ['Quem pode entrar no app'] }
      const quantas = pessoas === 1 ? 'Só você' : `${pessoas} pessoas`
      const pendentes = convites > 0 ? `, ${plural(convites, 'convite pendente', 'convites pendentes')}` : ''
      return { titulo: 'Convidados', resumo: [quantas + pendentes] }
    }
    case 'perfil':
      return { titulo: 'Perfil', resumo: ['O que o robô usa para preencher as vagas'] }
  }
}
