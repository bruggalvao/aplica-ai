export type Cargo = {
  id: string
  nome: string
  area: 'desenvolvimento' | 'dados' | 'gestao'
  /** Os nomes que a busca procura. */
  nomes: string[]
}

// Os limites da API (backend/api/openapi.yaml).
export const MAXIMO_DE_CARGOS = 10
export const MAXIMO_DE_ESCRITOS = 5
export const TAMANHO_DO_CARGO = 60

export const AREAS = [
  { area: 'desenvolvimento', nome: 'Desenvolvimento' },
  { area: 'dados', nome: 'Dados' },
  { area: 'gestao', nome: 'Gestão e liderança' },
] as const satisfies { area: Cargo['area']; nome: string }[]

/** Como a API compara: sem acento, maiúscula, espaço e pontuação. `#` e `+` ficam, porque separam C, C# e C++. */
const simplificar = (texto: string) =>
  (
    texto
      .normalize('NFD')
      .toLowerCase()
      .match(/[\p{L}\p{N}#+]/gu) ?? []
  ).join('')

/** Onde o texto aparece no nome, como começo e fim para `slice`. */
export type Trecho = readonly [number, number]

export function achar(nome: string, texto: string): Trecho | null {
  const alvo = simplificar(texto)
  if (!alvo) return null
  let simples = ''
  // De que caractere do nome veio cada letra simplificada.
  const origem: Trecho[] = []
  let inicio = 0
  for (const caractere of nome) {
    const fim = inicio + caractere.length
    for (const letra of simplificar(caractere).split('')) {
      simples += letra
      origem.push([inicio, fim])
    }
    inicio = fim
  }
  const em = simples.indexOf(alvo)
  return em < 0 ? null : [origem[em][0], origem[em + alvo.length - 1][1]]
}

/** Sem espaço sobrando, como a API guarda. */
export const arrumarCargo = (texto: string) => texto.trim().replace(/\s+/g, ' ')

/** Pelo menos 2 caracteres, e algum deles letra ou número. */
export const serveComoCargo = (texto: string) => [...texto].length >= 2 && /[\p{L}\p{N}]/u.test(texto)
