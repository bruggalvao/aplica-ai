/** O Perfil no aparelho, uma chave por conta. */
import { TEX_EXEMPLO } from '@/dados/curriculo-exemplo'
import type { Perfil } from '@/dominio/tipos'

/** O valor de antes de haver conta. Nunca é gravado nem apagado: o FastApply pode usar o mesmo armazenamento. */
const CHAVE_ANTIGA = 'fastapply:perfil'
/** A conta que recebeu o valor antigo. */
const CHAVE_HERDEIRO = 'aplicaai:perfil-antigo'
const chaveDe = (contaId: string) => `aplicaai:perfil:${contaId}`

export const PERFIL_EXEMPLO: Perfil = { nome: 'Alex Moreira', cargo: 'Software Engineer', tex: TEX_EXEMPLO }

/** `null` quando o texto não é um perfil. O campo que faltar vem do exemplo. */
function interpretar(guardado: string | null): Perfil | null {
  try {
    const salvo: unknown = JSON.parse(guardado ?? 'null')
    if (typeof salvo !== 'object' || salvo === null) return null
    const campos = salvo as Record<string, unknown>
    const texto = (campo: keyof Perfil) => (typeof campos[campo] === 'string' ? campos[campo] : PERFIL_EXEMPLO[campo])
    return { nome: texto('nome'), cargo: texto('cargo'), tex: texto('tex') }
  } catch {
    return null
  }
}

/** O perfil da conta que entrou. Nunca cai para o de outra conta. */
export function abrirPerfil({ id, dono }: { id: string; dono: boolean }): Perfil {
  try {
    const proprio = localStorage.getItem(chaveDe(id))
    if (proprio !== null) return interpretar(proprio) ?? PERFIL_EXEMPLO
    return (dono ? herdarAntigo(id) : null) ?? PERFIL_EXEMPLO
  } catch {
    return PERFIL_EXEMPLO
  }
}

/** O valor antigo passa para uma conta só, por cópia. */
function herdarAntigo(contaId: string): Perfil | null {
  const antigo = interpretar(localStorage.getItem(CHAVE_ANTIGA))
  const herdeiro = localStorage.getItem(CHAVE_HERDEIRO)
  if (!antigo || (herdeiro && herdeiro !== contaId)) return null
  // A marca vem primeiro: se ela não puder ser gravada, o valor não é mostrado.
  localStorage.setItem(CHAVE_HERDEIRO, contaId)
  // Se só a cópia falhar, o valor aparece e é copiado na próxima vez.
  gravarPerfil(contaId, antigo)
  return antigo
}

export function gravarPerfil(contaId: string, perfil: Perfil): boolean {
  try {
    localStorage.setItem(chaveDe(contaId), JSON.stringify(perfil))
    return true
  } catch {
    return false
  }
}
