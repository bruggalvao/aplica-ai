import { decidirGesto, longeDaBorda } from '@/lib/gesto'

const solto = { velocidade: 0, cancelado: false }

describe('decidirGesto', () => {
  it.each([
    [110, 'favoritar'],
    [109, 'nada'],
    [-110, 'descartar'],
    [-109, 'nada'],
    [0, 'nada'],
  ])('devagar, %i px: %s', (deslocamento, esperado) => {
    expect(decidirGesto({ ...solto, deslocamento })).toBe(esperado)
  })
  it.each([
    [40, 500, 'favoritar'],
    [39, 500, 'nada'],
    [40, 499, 'nada'],
    [-40, -500, 'descartar'],
    [-39, -500, 'nada'],
    [-40, -499, 'nada'],
  ])('gesto rápido, %i px a %i px/s: %s', (deslocamento, velocidade, esperado) => {
    expect(decidirGesto({ deslocamento, velocidade, cancelado: false })).toBe(esperado)
  })
  it.each([
    [200, -500, 'nada'],
    [-200, 500, 'nada'],
    [200, -499, 'favoritar'],
    [-200, 499, 'descartar'],
    [60, -900, 'nada'],
  ])('quem volta depressa desistiu: %i px a %i px/s: %s', (deslocamento, velocidade, esperado) => {
    expect(decidirGesto({ deslocamento, velocidade, cancelado: false })).toBe(esperado)
  })
  it.each([200, -200])('o gesto que o navegador tomou para rolar nunca marca: %i px', (deslocamento) => {
    expect(decidirGesto({ deslocamento, velocidade: deslocamento * 10, cancelado: true })).toBe('nada')
  })
})

describe('longeDaBorda', () => {
  // A borda é do "voltar" do iPhone.
  it.each([
    [23, false],
    [24, true],
    [200, true],
    [366, true],
    [367, false],
  ])('em 390 px de tela, começar em %i: %s', (x, esperado) => {
    expect(longeDaBorda(x, 390)).toBe(esperado)
  })
})
