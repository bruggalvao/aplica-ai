import { dataCurta, diasEntre, hora } from './datas'

const semana = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })

/** Duração de uma conversa: "45 min" ou "1 h". */
export const duracao = (minutos: number) => (minutos % 60 === 0 ? `${minutos / 60} h` : `${minutos} min`)

/** Dia curto de um compromisso: "Hoje", "Amanhã" ou "Qui, 17 dez". */
export function diaCurto(em: number, agora = Date.now()): string {
  const dias = diasEntre(agora, em)
  if (dias === 0) return 'Hoje'
  if (dias === 1) return 'Amanhã'
  const nome = semana.format(em).replace('.', '')
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)}, ${dataCurta(em)}`
}

/** Quando é um compromisso: "Amanhã, 15:00". */
export const quando = (em: number, agora = Date.now()) => `${diaCurto(em, agora)}, ${hora(em)}`
