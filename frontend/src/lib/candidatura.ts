import { diasEntre } from './datas'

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
