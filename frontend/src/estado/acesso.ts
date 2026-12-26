import type { Conta } from './sessao'

export const TEMPO_LIMITE = 10_000

export type CampoRecusado = { campo: string; mensagem: string }
export type Recusa = { tipo: 'recusa'; status: number; detalhe: string | null; codigo: string | null; campos: CampoRecusado[]; espera: number }
export type Resposta<T> = { tipo: 'ok'; dados: T } | Recusa | { tipo: 'sem-resposta' }
export type DadosDoConvite = { email: string; primeiro_acesso: boolean }

type Problema = { detail?: string; codigo?: string; campos?: CampoRecusado[] }

/** O código do link e a senha vão sempre no corpo, nunca no endereço. */
export async function pedir<T>(
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  endereco: string,
  corpo?: object,
  aceita204 = metodo === 'PUT' || metodo === 'DELETE',
): Promise<Resposta<T>> {
  try {
    const resposta = await fetch(endereco, {
      method: metodo,
      ...(corpo && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }),
      signal: AbortSignal.timeout(TEMPO_LIMITE),
    })
    const dados: unknown = await resposta.json().catch(() => null)
    // Só o PUT, o DELETE, a troca de senha e a exclusão da conta respondem sem corpo. Nos outros, um sucesso que não dá para ler não vale como sucesso.
    const semCorpo = aceita204 && resposta.status === 204
    if (resposta.ok) return dados || semCorpo ? { tipo: 'ok', dados: dados as T } : { tipo: 'sem-resposta' }
    const problema = (dados ?? {}) as Problema
    const espera = Number(resposta.headers.get('Retry-After'))
    return {
      tipo: 'recusa',
      status: resposta.status,
      detalhe: problema.detail ?? null,
      codigo: problema.codigo ?? null,
      campos: problema.campos ?? [],
      espera: Number.isInteger(espera) && espera > 0 ? espera : 0,
    }
  } catch {
    return { tipo: 'sem-resposta' }
  }
}

export const conferirConvite = (convite: string) => pedir<DadosDoConvite>('POST', '/v1/invites/check', { convite })
export const criarConta = (convite: string, senha: string) => pedir<Conta>('POST', '/v1/accounts', { convite, senha })
export const entrar = (email: string, senha: string) => pedir<Conta>('POST', '/v1/auth/login', { email, senha })
export const excluirConta = (senha: string) => pedir<null>('POST', '/v1/account/delete', { senha }, true)
export const trocarSenha = (link: string, senha: string) => pedir<null>('POST', '/v1/auth/password', { link, senha }, true)
