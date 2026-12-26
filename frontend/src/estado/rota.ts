import { useEffect, useSyncExternalStore } from 'react'

export const ROTAS = ['vagas', 'candidaturas', 'perfil', 'convidados'] as const
export type Rota = (typeof ROTAS)[number]

/** Telas que só o dono do app vê. A API recusa de qualquer jeito: isto é o que a pessoa enxerga. */
export const podeVer = (rota: Rota, dono: boolean) => rota !== 'convidados' || dono

const assinar = (avisar: () => void) => {
  addEventListener('hashchange', avisar)
  return () => removeEventListener('hashchange', avisar)
}

const lerEndereco = () => location.hash

type Link = 'convite' | 'nova-senha'
/** Com qualquer outro símbolo, o link nem vai à API. */
export const CODIGO_VALIDO = /^[A-Za-z0-9_-]+$/

/** O código de `#convite/<código>` ou `#nova-senha/<código>`, ou `null` fora desse link. */
export const lerCodigo = (link: Link): string | null => {
  const [nome, ...resto] = location.hash.slice(1).split('/')
  return nome === link ? resto.join('/') : null
}

/** As telas em que se abre uma vaga: `#vagas/<id da vaga>` e `#candidaturas/<id da candidatura>`. */
type ComVaga = 'vagas' | 'candidaturas'
const VAGA_ABERTA = /^#(vagas|candidaturas)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/

/** O `id` do endereço de uma vaga aberta, ou `null` fora dele. Com `tela`, só vale o dela. */
const lerVagaAberta = (tela?: ComVaga) => {
  const [, de, id] = VAGA_ABERTA.exec(location.hash) ?? []
  return id && (!tela || tela === de) ? id : null
}

/** A tela do endereço. Vazio, antigo, desconhecido ou de tela que a pessoa não vê: vira `#vagas` (ou `#candidaturas`, se for de lá), sem ficar no histórico. */
export function useRota(dono: boolean): Rota {
  const endereco = useSyncExternalStore(assinar, lerEndereco)
  const nome = endereco.startsWith('#candidaturas/') ? 'candidaturas' : endereco.slice(1)
  const rota = ROTAS.find((r) => r === nome && podeVer(r, dono)) ?? 'vagas'
  useEffect(() => {
    if (endereco !== `#${rota}` && !VAGA_ABERTA.test(endereco)) location.replace(`#${rota}`)
  }, [endereco, rota])
  return rota
}
export const useCodigo = (link: Link) => useSyncExternalStore(assinar, () => lerCodigo(link))
export const useVagaAberta = (tela?: ComVaga) => useSyncExternalStore(assinar, () => lerVagaAberta(tela))
export const irPara = (rota: Rota) => {
  location.hash = rota
}
