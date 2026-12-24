import { criarExemplo } from '@/dados/exemplo'
import { filtrar } from '@/dominio/funil'
import type { Candidatura, Etapa } from '@/dominio/tipos'
import { DIA } from '@/lib/datas'

const AGORA = new Date(2026, 11, 12, 15).getTime()
const criar = (id: string, etapas: Etapa[], diasAtras = 1, resto: Partial<Candidatura> = {}): Candidatura => {
  const em = AGORA - diasAtras * DIA
  return {
    id,
    empresa: 'Orbe',
    cargo: 'Dev',
    plataforma: 'Gupy',
    etapa: etapas[etapas.length - 1],
    salario: null,
    palavras: [],
    arquivada: false,
    notas: '',
    enviadaEm: em,
    atualizadaEm: em,
    historico: etapas.map((etapa) => ({ etapa, em })),
    ...resto,
  }
}

describe('funil', () => {
  it('busca sem acento e esconde arquivadas', () => {
    const lista = [criar('a', ['enviada'], 1, { empresa: 'Ipê Dados' }), criar('b', ['enviada'], 1, { empresa: 'Ipê', arquivada: true })]
    expect(filtrar(lista, { busca: ' IPE ', etapa: 'todas', plataforma: 'todas' }).map((c) => c.id)).toEqual(['a'])
  })
})

describe('dados de exemplo', () => {
  it('nunca têm passo no futuro nem entrevista no fim de semana', () => {
    const { candidaturas, entrevistas } = criarExemplo(AGORA)
    expect(candidaturas.every((c) => c.historico.every((p) => p.em <= AGORA))).toBe(true)
    expect(entrevistas.every((e) => ![0, 6].includes(new Date(e.inicio).getDay()) && e.inicio > AGORA)).toBe(true)
  })
})
