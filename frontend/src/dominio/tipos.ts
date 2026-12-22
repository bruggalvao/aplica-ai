export const ETAPAS = ['enviada', 'triagem', 'tecnica', 'final', 'oferta', 'recusada'] as const
export type Etapa = (typeof ETAPAS)[number]

export const ETAPAS_FUNIL = ['enviada', 'triagem', 'tecnica', 'final', 'oferta'] as const satisfies readonly Etapa[]

export const NOME_ETAPA: Record<Etapa, string> = {
  enviada: 'Enviada',
  triagem: 'Triagem',
  tecnica: 'Técnica',
  final: 'Final',
  oferta: 'Oferta',
  recusada: 'Recusada',
}

export const COR_ETAPA: Record<Etapa, string> = {
  enviada: 'var(--apagado)',
  triagem: 'var(--azul)',
  tecnica: 'light-dark(#846400, #ffce00)',
  final: 'var(--tinta)',
  oferta: 'var(--folha)',
  recusada: 'var(--brasa)',
}

export const PLATAFORMAS = ['LinkedIn', 'Gupy', 'Ashby', 'Greenhouse', 'Lever'] as const
export type Plataforma = (typeof PLATAFORMAS)[number]

export type Passo = { etapa: Etapa; em: number }

export type Candidatura = {
  id: string
  empresa: string
  cargo: string
  plataforma: Plataforma
  etapa: Etapa
  aderencia: number
  salario: string | null
  palavras: string[]
  historico: Passo[]
  enviadaEm: number
  atualizadaEm: number
  peloRobo: boolean
  arquivada: boolean
  notas: string
}

export type Entrevista = {
  id: string
  candidaturaId: string
  titulo: string
  inicio: number
  minutos: number
}

export type Vaga = {
  id: string
  empresa: string
  cargo: string
  plataforma: Plataforma
  aderencia: number
  salario: string | null
  motivo: string
  palavras: string[]
}

export type Pendencia = {
  id: string
  empresa: string
  cargo: string
  plataforma: Plataforma
  respostas: number
}

export type Perfil = { nome: string; cargo: string; tex: string }
