import { TEX_EXEMPLO } from '@/dados/curriculo-exemplo'
import { criarExemplo } from '@/dados/exemplo'
import { analisarAts, contemPalavra, demandaDePalavras, texParaTexto } from '@/dominio/ats'
import { alcancePorEtapa, enviosPorDia, filtrar, semResposta } from '@/dominio/funil'
import { responderMentor } from '@/dominio/mentor'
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
    aderencia: 7,
    salario: null,
    palavras: [],
    peloRobo: true,
    arquivada: false,
    notas: '',
    enviadaEm: em,
    atualizadaEm: em,
    historico: etapas.map((etapa) => ({ etapa, em })),
    ...resto,
  }
}
const demanda = demandaDePalavras([{ palavras: ['Python', 'Java'] }, { palavras: ['Python', 'C#'] }])

describe('funil', () => {
  it('conta até onde cada uma chegou, mesmo recusada depois', () => {
    const alcance = alcancePorEtapa([criar('a', ['enviada']), criar('b', ['enviada', 'triagem', 'tecnica', 'recusada']), criar('c', ['enviada', 'oferta'])])
    expect(alcance).toEqual({ enviada: 3, triagem: 2, tecnica: 2, final: 1, oferta: 1 })
  })
  it('separa as que ficaram sem resposta', () => {
    expect(semResposta(criar('a', ['enviada'], 31), AGORA)).toBe(true)
    expect(semResposta(criar('a', ['enviada'], 30), AGORA)).toBe(false)
    expect(semResposta(criar('a', ['enviada', 'triagem'], 60), AGORA)).toBe(false)
    expect(semResposta(criar('a', ['enviada'], 60, { arquivada: true }), AGORA)).toBe(false)
  })
  it('busca sem acento e esconde arquivadas', () => {
    const lista = [criar('a', ['enviada'], 1, { empresa: 'Ipê Dados' }), criar('b', ['enviada'], 1, { empresa: 'Ipê', arquivada: true })]
    expect(filtrar(lista, { busca: ' IPE ', etapa: 'todas', plataforma: 'todas' }).map((c) => c.id)).toEqual(['a'])
  })
  it('termina a grade no dia de hoje', () => {
    const envios = enviosPorDia([criar('a', ['enviada'], 0), criar('b', ['enviada'], 1), criar('c', ['enviada'], 900)], 2, AGORA)
    expect(envios.at(-1)).toBe(1)
    expect(envios.at(-2)).toBe(1)
    expect(envios.reduce((a, b) => a + b, 0)).toBe(2)
  })
})

describe('dados de exemplo', () => {
  it('nunca têm passo no futuro nem entrevista no fim de semana', () => {
    const { candidaturas, entrevistas } = criarExemplo(AGORA)
    expect(candidaturas.every((c) => c.historico.every((p) => p.em <= AGORA))).toBe(true)
    expect(entrevistas.every((e) => ![0, 6].includes(new Date(e.inicio).getDay()) && e.inicio > AGORA)).toBe(true)
  })
})

describe('ATS', () => {
  it('lê o texto e ignora comando e comentário', () => {
    expect(texParaTexto('\\begin{document}\n\\textbf{Oi} 62\\% % segredo\n\\end{document}')).toBe('Oi 62%')
  })
  it('não confunde Java com JavaScript', () => {
    expect(contemPalavra('javascript e c#', 'Java')).toBe(false)
    expect(contemPalavra('javascript e c#', 'C#')).toBe(true)
    expect(contemPalavra('apis em .net e c', 'C#')).toBe(false)
    expect(contemPalavra('apis em .net.', '.NET')).toBe(true)
  })
  it('ordena as lacunas e soma a nota', () => {
    const ats = analisarAts(TEX_EXEMPLO, demanda)
    expect(ats.presentes.map((l) => l.palavra)).toEqual(['Python', 'C#'])
    expect(ats.lacunas).toEqual([{ palavra: 'Java', vagas: 1, parte: 0.5 }])
    expect(ats.nota).toBe(ats.criterios.reduce((soma, c) => soma + c.pontos, 0))
    expect(ats.criterios.reduce((soma, c) => soma + c.maximo, 0)).toBe(100)
  })
  it('aceita vazio e texto quebrado', () => {
    expect(analisarAts('  ', demanda)).toMatchObject({ nota: 0, vazio: true })
    const quebrado = analisarAts('\\item{ \\section{', demanda)
    expect(quebrado.nota).toBeGreaterThanOrEqual(0)
    expect(quebrado.nota).toBeLessThanOrEqual(100)
  })
})

describe('mentor', () => {
  const contexto = {
    ats: analisarAts(TEX_EXEMPLO, demanda),
    taxas: [
      { label: 'Gupy', value: 0.2 },
      { label: 'Lever', value: 0.1 },
    ],
    totalVagas: 2,
  }
  it.each([
    ['Quais são meus maiores gaps?', 'Java: pedida em 50%'],
    ['Como subo minha nota de ATS?', 'Sua nota é'],
    ['Onde respondem mais?', 'Gupy responde mais: 20%'],
    ['e Python?', 'Já está no seu currículo'],
    ['qual o sentido da vida', 'Essa eu ainda não sei'],
  ])('%s', (pergunta, trecho) => expect(responderMentor(pergunta, contexto)).toContain(trecho))
  it('pede o currículo quando não há', () => {
    expect(responderMentor('gaps', { ...contexto, ats: analisarAts('', demanda) })).toContain('tela Perfil')
  })
})
