export const DIA = 86_400_000

export function inicioDoDia(em: number): number {
  const data = new Date(em)
  data.setHours(0, 0, 0, 0)
  return data.getTime()
}

export function diasEntre(de: number, ate: number): number {
  return Math.round((inicioDoDia(ate) - inicioDoDia(de)) / DIA)
}

const curta = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
const relogio = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

export const dataCurta = (em: number) => curta.format(em).replace('.', '')
export const hora = (em: number) => relogio.format(em)

export function haQuanto(em: number, agora = Date.now()): string {
  const dias = diasEntre(em, agora)
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'ontem'
  return `há ${dias} dias`
}
