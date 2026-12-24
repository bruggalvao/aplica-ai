import type { Candidatura, Etapa } from './tipos'

export const avancou = (c: Candidatura) => c.historico.some((p) => p.etapa !== 'enviada' && p.etapa !== 'recusada')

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
