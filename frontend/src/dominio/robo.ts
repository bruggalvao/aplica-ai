import { inicioDoDia } from '@/lib/datas'
import type { Candidatura, Plataforma, Vaga } from './tipos'

export const CONTAS_DO_ROBO = ['LinkedIn', 'Gupy'] as const satisfies readonly Plataforma[]
export type ContaDoRobo = (typeof CONTAS_DO_ROBO)[number]
export type Conta = { logada: boolean; teto: number }
export type Contas = Record<ContaDoRobo, Conta>

export const TETO_SEGURO = 15
export const VALIDADE_DO_CODIGO = 10 * 60_000

const LETRAS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'
const TAMANHO_DO_CODIGO = 8

export function gerarCodigo(): string {
  const limite = 256 - (256 % LETRAS.length)
  let codigo = ''
  while (codigo.length < TAMANHO_DO_CODIGO) {
    for (const byte of crypto.getRandomValues(new Uint8Array(TAMANHO_DO_CODIGO))) {
      if (byte < limite && codigo.length < TAMANHO_DO_CODIGO) codigo += LETRAS[byte % LETRAS.length]
    }
  }
  return `${codigo.slice(0, 4)}-${codigo.slice(4)}`
}

const ehConta = (plataforma: Plataforma): plataforma is ContaDoRobo => CONTAS_DO_ROBO.some((conta) => conta === plataforma)

export function enviadasHojePorPlataforma(candidaturas: Candidatura[], agora = Date.now()): Map<Plataforma, number> {
  const inicio = inicioDoDia(agora)
  const total = new Map<Plataforma, number>()
  for (const c of candidaturas) if (c.peloRobo && c.enviadaEm >= inicio) total.set(c.plataforma, (total.get(c.plataforma) ?? 0) + 1)
  return total
}

export function proximaVaga(fila: Vaga[], candidaturas: Candidatura[], contas: Contas, agora = Date.now()): Vaga | undefined {
  const enviadas = enviadasHojePorPlataforma(candidaturas, agora)
  return fila.find(({ plataforma }) => !ehConta(plataforma) || (contas[plataforma].logada && (enviadas.get(plataforma) ?? 0) < contas[plataforma].teto))
}
