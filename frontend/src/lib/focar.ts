/** Só a tela nova recebe o foco: a função é sempre a mesma, então o React chama uma vez por elemento. */
export const focar = (elemento: HTMLElement | null) => elemento?.focus()
