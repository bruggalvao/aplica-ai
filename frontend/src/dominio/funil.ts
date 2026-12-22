import { DIA, diasEntre, inicioDoDia } from '@/lib/datas'
import { type Candidatura, ETAPAS_FUNIL, type Etapa, PLATAFORMAS } from './tipos'

export const DIAS_SEM_RESPOSTA = 30

export type Alcance = Record<(typeof ETAPAS_FUNIL)[number], number>

export function alcancePorEtapa(candidaturas: Candidatura[]): Alcance {
  const alcance: Alcance = { enviada: 0, triagem: 0, tecnica: 0, final: 0, oferta: 0 }
  for (const { historico } of candidaturas) {
    let maior = 0
    for (const passo of historico) maior = Math.max(maior, ETAPAS_FUNIL.indexOf(passo.etapa as keyof Alcance))
    for (let i = 0; i <= maior; i++) alcance[ETAPAS_FUNIL[i]]++
  }
  return alcance
}

export const avancou = (c: Candidatura) => c.historico.some((p) => p.etapa !== 'enviada' && p.etapa !== 'recusada')

export function semResposta(c: Candidatura, agora = Date.now()): boolean {
  return !c.arquivada && c.etapa === 'enviada' && diasEntre(c.enviadaEm, agora) > DIAS_SEM_RESPOSTA
}

export const enviadasNoDia = (candidaturas: Candidatura[], dia = Date.now()) => {
  const inicio = inicioDoDia(dia)
  let total = 0
  for (const c of candidaturas) if (inicioDoDia(c.enviadaEm) === inicio) total++
  return total
}

export function enviosPorDia(candidaturas: Candidatura[], semanas: number, agora = Date.now()): number[] {
  const hoje = new Date(inicioDoDia(agora))
  const diaDaSemana = (hoje.getDay() + 6) % 7
  const total = (semanas - 1) * 7 + diaDaSemana + 1
  const dias = new Array<number>(total).fill(0)
  for (const c of candidaturas) {
    const indice = total - 1 - diasEntre(c.enviadaEm, agora)
    if (indice >= 0 && indice < total) dias[indice]++
  }
  return dias
}

const parte = (um: number, total: number) => (total === 0 ? 0 : um / total)

export function taxaPorPlataforma(candidaturas: Candidatura[]) {
  return PLATAFORMAS.map((plataforma) => {
    const daqui = candidaturas.filter((c) => c.plataforma === plataforma)
    return { id: plataforma, label: plataforma, value: parte(daqui.filter(avancou).length, daqui.length) }
  })
}

export const FAIXAS = [
  { label: '4 a 5', de: 0, ate: 5 },
  { label: '6', de: 6, ate: 6 },
  { label: '7', de: 7, ate: 7 },
  { label: '8', de: 8, ate: 8 },
  { label: '9 a 10', de: 9, ate: 10 },
] as const

export function taxaPorAderencia(candidaturas: Candidatura[]) {
  return FAIXAS.map(({ label, de, ate }) => {
    const daqui = candidaturas.filter((c) => c.aderencia >= de && c.aderencia <= ate)
    return { label, value: parte(daqui.filter(avancou).length, daqui.length) }
  })
}

export function resumo(candidaturas: Candidatura[]) {
  let espera = 0
  let respostas = 0
  for (const c of candidaturas) {
    if (c.historico.length < 2) continue
    respostas++
    espera += (c.historico[1].em - c.historico[0].em) / DIA
  }
  const alcance = alcancePorEtapa(candidaturas)
  return {
    enviadas: candidaturas.length,
    taxaTriagem: parte(alcance.triagem, candidaturas.length),
    taxaTecnica: parte(alcance.tecnica, candidaturas.length),
    diasAteResposta: respostas === 0 ? 0 : Math.round(espera / respostas),
  }
}

export function agruparPorEtapa(candidaturas: Candidatura[]): Record<Etapa, Candidatura[]> {
  const grupos: Record<Etapa, Candidatura[]> = { enviada: [], triagem: [], tecnica: [], final: [], oferta: [], recusada: [] }
  for (const c of candidaturas) grupos[c.etapa].push(c)
  return grupos
}

export const normalizar = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export type Filtro = { busca: string; etapa: Etapa | 'todas'; plataforma: string }

export function filtrar(candidaturas: Candidatura[], { busca, etapa, plataforma }: Filtro): Candidatura[] {
  const termo = normalizar(busca.trim())
  return candidaturas.filter(
    (c) =>
      !c.arquivada &&
      (etapa === 'todas' || c.etapa === etapa) &&
      (plataforma === 'todas' || c.plataforma === plataforma) &&
      (termo === '' || normalizar(`${c.empresa} ${c.cargo}`).includes(termo)),
  )
}
