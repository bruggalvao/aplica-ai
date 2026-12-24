const DIA = 86_400_000

export function inicioDoDia(em: number): number {
  const data = new Date(em)
  data.setHours(0, 0, 0, 0)
  return data.getTime()
}

export function diasEntre(de: number, ate: number): number {
  return Math.round((inicioDoDia(ate) - inicioDoDia(de)) / DIA)
}

const relogio = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

export const hora = (em: number) => relogio.format(em)
