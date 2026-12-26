import type { Candidatura, ListaDeCandidaturas, VagaGuardada } from '@/estado/candidaturas'

/** O `id` que a API daria à candidatura de número `n`. */
export const idCand = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
export const BASE = Date.parse('2026-12-20T12:00:00Z')

export const guardada = (n: number, mais: Partial<VagaGuardada> = {}): VagaGuardada => ({
  id: null,
  url: `https://exemplo.com/vagas/${n}`,
  modalidade: 'remoto',
  cidade: null,
  exterior: false,
  nivel: 'pleno',
  salario: null,
  nota: null,
  ...mais,
})
/** Quanto maior o `n`, mais antiga. */
export const candidatura = (n: number, mais: Partial<Candidatura> = {}): Candidatura => {
  const enviadaEm = BASE - n * 60_000
  return {
    id: idCand(n),
    empresa: `Empresa ${n}`,
    cargo: `Cargo ${n}`,
    plataforma: 'Gupy',
    etapa: 'enviada',
    historico: [{ etapa: 'enviada', em: enviadaEm }],
    enviadaEm,
    atualizadaEm: enviadaEm,
    arquivada: false,
    notas: '',
    vaga: guardada(n),
    ...mais,
  }
}
export const EM = BASE + 1000
/** A mesma candidatura depois de virar entrevista. */
export const emEntrevista = (n: number, mais: Partial<Candidatura> = {}) => {
  const antes = candidatura(n)
  return { ...antes, etapa: 'entrevista' as const, historico: [...antes.historico, { etapa: 'entrevista' as const, em: EM }], atualizadaEm: EM, ...mais }
}
export const varias = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => candidatura(de + i))
export const pagina = (dados: Candidatura[], total = dados.length): ListaDeCandidaturas => ({ dados, total, totalPaginas: Math.ceil(total / 20) })
export const listar = (grupo: 'enviada' | 'entrevista', numero = 1) => `/v1/applications?etapa=${grupo}&limite=20&pagina=${numero}`

/** Os pedidos que a tela faz ao abrir, com a resposta de quem ainda não tem candidatura. */
export const SEM_CANDIDATURAS: [string, ListaDeCandidaturas][] = [
  [listar('enviada'), pagina([])],
  [listar('entrevista'), pagina([])],
]
