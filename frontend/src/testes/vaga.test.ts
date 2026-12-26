import { encontrada, lugar, lugarNoCartao, nivel } from '@/lib/vaga'
import { vaga } from './dados-de-vagas'

describe('textos da vaga', () => {
  // [modalidade, cidade, exterior, na vaga aberta, no cartão quando é diferente]
  it.each([
    ['hibrido', 'São Paulo', false, 'Híbrido, São Paulo'],
    ['presencial', 'Recife', false, 'Presencial, Recife'],
    ['remoto', 'Campinas', false, 'Remoto, Campinas'],
    ['remoto', null, true, 'Remoto, exterior'],
    ['hibrido', 'Lisboa', true, 'Híbrido, Lisboa, exterior'],
    [null, 'Natal', false, 'Modalidade não informada, Natal'],
    ['presencial', null, false, 'Presencial, cidade não informada'],
    [null, null, false, 'Modalidade não informada, cidade não informada'],
    ['remoto', null, false, 'Remoto, cidade não informada', 'Remoto'],
    ['remoto', '', false, 'Remoto, cidade não informada', 'Remoto'],
  ] as const)('%s em %s (exterior: %s) é "%s"', (modalidade, cidade, exterior, texto, noCartao: string = texto) => {
    const uma = vaga(1, { modalidade, cidade, exterior })
    expect(lugar(uma)).toBe(texto)
    expect(lugarNoCartao(uma)).toBe(noCartao)
  })
  it.each([
    ['junior', 'Júnior'],
    ['pleno', 'Pleno'],
    ['senior', 'Sênior'],
    [null, 'Nível não informado'],
  ] as const)('o nível %s é "%s"', (valor, texto) => {
    expect(nivel(vaga(1, { nivel: valor }))).toBe(texto)
  })
  it.each([
    [new Date(2026, 11, 26, 0, 5), 'Hoje, no Gupy'],
    // Dez minutos antes da meia-noite já é outro dia, mesmo com menos de 24 horas.
    [new Date(2026, 11, 25, 23, 50), 'Ontem, no Gupy'],
    [new Date(2026, 11, 24, 23, 50), '24/12/2026, no Gupy'],
    // Relógio do aparelho atrasado.
    [new Date(2026, 11, 27, 1, 0), 'Hoje, no Gupy'],
  ])('encontrada em %s é "%s"', (em, texto) => {
    expect(encontrada(vaga(1, { encontrada_em: em.toISOString() }), new Date(2026, 11, 26, 0, 10).getTime())).toBe(texto)
  })
})
