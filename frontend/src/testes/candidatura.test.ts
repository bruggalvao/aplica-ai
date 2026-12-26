import { type Candidatura, type Etapa, encaixar, paginaAPedir } from '@/estado/candidaturas'
import { desde, enviada, oQueSePerde } from '@/lib/candidatura'
import { candidatura, emEntrevista, guardada, varias } from './dados-de-candidaturas'

const em = (dia: number, hora: number, minuto = 0) => new Date(2026, 11, dia, hora, minuto).getTime()

describe('há quanto tempo', () => {
  it.each([
    ['no mesmo dia', em(20, 0), em(20, 23, 59), 'Hoje', 'Desde hoje'],
    ['dois minutos depois, do outro lado da meia-noite', em(19, 23, 59), em(20, 0, 1), 'Ontem', 'Desde ontem'],
    ['quase dois dias, mas uma virada só', em(19, 0), em(20, 23, 59), 'Ontem', 'Desde ontem'],
    ['quatro viradas', em(16, 23), em(20, 1), 'Há 4 dias', 'Há 4 dias'],
    ['com o relógio do aparelho atrasado', em(21, 1), em(20, 23), 'Hoje', 'Desde hoje'],
  ])('%s', (_, de, agora, textoEnviada, textoDesde) => {
    expect(enviada(de, agora)).toBe(textoEnviada)
    expect(desde(de, agora)).toBe(textoDesde)
  })
})

describe('o que se perde ao apagar a candidatura', () => {
  const etapas = (...nomes: Etapa[]) => ({ historico: nomes.map((etapa, i) => ({ etapa, em: i })), etapa: nomes.at(-1) ?? 'enviada' })
  it.each<[string, Partial<Candidatura>, number, string[]]>([
    ['recém-marcada, nada', {}, 0, []],
    ['em entrevista', etapas('enviada', 'entrevista'), 0, ['A marca de entrevista']],
    ['voltou para enviada, com histórico maior', etapas('enviada', 'entrevista', 'enviada'), 0, ['A marca de entrevista']],
    ['só a etapa diz, sem histórico', { historico: [], etapa: 'entrevista' }, 0, ['A marca de entrevista']],
    ['etapa que a v1 não mostra', etapas('enviada', 'tecnica'), 0, ['As etapas marcadas']],
    ['entrevista e outra', etapas('enviada', 'entrevista', 'oferta'), 0, ['As etapas marcadas']],
    ['duas vezes enviada', etapas('enviada', 'enviada'), 0, ['As etapas marcadas']],
    ['com anotação', { notas: 'Falar com a Lia' }, 0, ['Suas anotações']],
    ['anotação só com espaços', { notas: ' \n\t ' }, 0, []],
    ['uma entrevista', {}, 1, ['1 entrevista marcada']],
    ['duas entrevistas', {}, 2, ['2 entrevistas marcadas']],
    ['tudo junto', { ...etapas('enviada', 'entrevista'), notas: 'x' }, 2, ['A marca de entrevista', 'Suas anotações', '2 entrevistas marcadas']],
  ])('%s', (_, mais, quantas, esperado) => {
    expect(oQueSePerde(candidatura(1, mais), Array(quantas).fill({}))).toEqual(esperado)
  })
  it('a cancelada conta: a API também a apaga', () => {
    expect(oQueSePerde(candidatura(1), [{ cancelada: true }])).toEqual(['1 entrevista marcada'])
  })
  it('a nota não entra: ela fica na vaga', () => {
    expect(oQueSePerde(candidatura(1, { vaga: guardada(1, { nota: 9 }) }), [])).toEqual([])
    expect(oQueSePerde(emEntrevista(1), [])).toHaveLength(1)
  })
})

describe('a página a pedir sai do que está na tela', () => {
  it.each([
    [20, 45, 0, 2],
    [40, 45, 0, 3],
    // Um cartão mudou de grupo: a primeira página agora traz um que ainda não veio.
    [19, 44, 0, 1],
    [0, 25, 0, 1],
    [21, 45, 0, 2],
    // Sem novidade na página, a seguinte; depois da última, a primeira.
    [40, 45, 1, 1],
    [20, 45, 1, 3],
  ])('com %i de %i na tela, no passo %i, a página %i', (naTela, total, passo, esperada) => {
    expect(paginaAPedir(naTela, total, passo)).toBe(esperada)
  })
})

describe('o lugar no grupo é o da data de envio', () => {
  const nomes = (itens: { cargo: string }[]) => itens.map(({ cargo }) => cargo)
  it('entre a mais nova e a mais antiga', () => {
    expect(nomes(encaixar([candidatura(1), candidatura(3)], candidatura(2), 3))).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
  })
  it('no fim, quando todas já estão na tela', () => {
    expect(nomes(encaixar([candidatura(1)], candidatura(2), 2))).toEqual(['Cargo 1', 'Cargo 2'])
    expect(nomes(encaixar([], candidatura(2), 1))).toEqual(['Cargo 2'])
  })
  it('depois do que está carregado, fica para o "Mostrar mais": no fim, pularia as do meio', () => {
    expect(encaixar(varias(1, 20), candidatura(50), 40)).toHaveLength(20)
  })
})
