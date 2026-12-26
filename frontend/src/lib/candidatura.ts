import type { Candidatura, Etapa } from '@/estado/candidaturas'
import { diasEntre } from './datas'

const NOME: Partial<Record<Etapa, string>> = { enviada: 'Me candidatei', entrevista: 'Entrevista' }
/** As outras etapas só existem na API. */
export const nomeDaEtapa = (etapa: Etapa) => NOME[etapa] ?? 'Em outra etapa'

/** O que some para sempre junto com a candidatura, para a pessoa confirmar antes. Vazio: não há nada a perder. As entrevistas canceladas contam. */
export function oQueSePerde({ historico, etapa, notas }: Pick<Candidatura, 'historico' | 'etapa' | 'notas'>, entrevistas: readonly unknown[]) {
  const itens: string[] = []
  if (historico.length > 1 || etapa !== 'enviada') {
    const avancos = [...historico.map((h) => h.etapa), etapa].filter((e) => e !== 'enviada')
    itens.push(avancos.length && avancos.every((e) => e === 'entrevista') ? 'A marca de entrevista' : 'As etapas marcadas')
  }
  if (notas.trim()) itens.push('Suas anotações')
  if (entrevistas.length) itens.push(entrevistas.length === 1 ? '1 entrevista marcada' : `${entrevistas.length} entrevistas marcadas`)
  return itens
}

/** Há quanto tempo a pessoa se candidatou, no fuso do aparelho. O relógio dele pode estar atrasado: nunca é amanhã. */
export function enviada(em: number, agora = Date.now()) {
  const dias = diasEntre(em, agora)
  return dias <= 0 ? 'Hoje' : dias === 1 ? 'Ontem' : `Há ${dias} dias`
}

/** Desde quando a candidatura está na etapa. */
export function desde(em: number, agora = Date.now()) {
  const dias = diasEntre(em, agora)
  return dias <= 0 ? 'Desde hoje' : dias === 1 ? 'Desde ontem' : `Há ${dias} dias`
}
