import { type Conta, TEMPO_LIMITE } from './sessao'

export type CampoRecusado = { campo: string; mensagem: string }
export type Recusa = { tipo: 'recusa'; status: number; detalhe: string | null; campos: CampoRecusado[]; espera: number }
export type Resposta<T> = { tipo: 'ok'; dados: T } | Recusa | { tipo: 'sem-resposta' }
export type DadosDoConvite = { email: string; primeiro_acesso: boolean }

type Problema = { detail?: string; campos?: CampoRecusado[] }

/** O código do convite e a senha vão sempre no corpo, nunca no endereço. */
async function enviar<T>(endereco: string, corpo: object): Promise<Resposta<T>> {
  try {
    const resposta = await fetch(endereco, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE),
    })
    const dados: unknown = await resposta.json().catch(() => null)
    if (resposta.ok) return dados ? { tipo: 'ok', dados: dados as T } : { tipo: 'sem-resposta' }
    const problema = (dados ?? {}) as Problema
    const espera = Number(resposta.headers.get('Retry-After'))
    return {
      tipo: 'recusa',
      status: resposta.status,
      detalhe: problema.detail ?? null,
      campos: problema.campos ?? [],
      espera: Number.isInteger(espera) && espera > 0 ? espera : 0,
    }
  } catch {
    return { tipo: 'sem-resposta' }
  }
}

export const conferirConvite = (convite: string) => enviar<DadosDoConvite>('/v1/invites/check', { convite })
export const criarConta = (convite: string, senha: string) => enviar<Conta>('/v1/accounts', { convite, senha })
export const entrar = (email: string, senha: string) => enviar<Conta>('/v1/auth/login', { email, senha })
