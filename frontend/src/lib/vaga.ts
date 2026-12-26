import type { Vaga } from '@/estado/vagas'
import { diasEntre } from './datas'

const MODALIDADE = { remoto: 'Remoto', hibrido: 'Híbrido', presencial: 'Presencial' } as const
const NIVEL = { junior: 'Júnior', pleno: 'Pleno', senior: 'Sênior' } as const

/** Modalidade e cidade, dizendo o que a fonte não informou. */
export function lugar({ modalidade, cidade, exterior }: Pick<Vaga, 'modalidade' | 'cidade' | 'exterior'>) {
  const partes = [modalidade ? MODALIDADE[modalidade] : 'Modalidade não informada']
  if (cidade) partes.push(cidade)
  if (exterior) partes.push('exterior')
  if (!cidade && !exterior) partes.push('cidade não informada')
  return partes.join(', ')
}

/** No cartão, remoto sem cidade é só "Remoto": ali a cidade não faz falta. */
export const lugarNoCartao = (vaga: Vaga) => (vaga.modalidade === 'remoto' && !vaga.cidade && !vaga.exterior ? MODALIDADE.remoto : lugar(vaga))

export const nivel = (vaga: Vaga) => (vaga.nivel ? NIVEL[vaga.nivel] : 'Nível não informado')

const dia = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' })

/** Quando a vaga chegou, no fuso do aparelho. */
export function encontrada({ encontrada_em, fonte }: Vaga, agora = Date.now()) {
  const em = Date.parse(encontrada_em)
  const dias = diasEntre(em, agora)
  // O relógio do aparelho pode estar atrasado: uma vaga nunca é de amanhã.
  const quando = dias <= 0 ? 'Hoje' : dias === 1 ? 'Ontem' : dia.format(em)
  return `${quando}, no ${fonte}`
}
