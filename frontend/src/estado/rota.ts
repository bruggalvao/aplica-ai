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

const VAGA_ABERTA = /^#vagas\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/

/** O `id` de `#vagas/<id>`, ou `null` fora desse endereço. */
const lerVagaAberta = () => VAGA_ABERTA.exec(location.hash)?.[1] ?? null

/** A tela do endereço. Vazio, antigo, desconhecido ou de tela que a pessoa não vê: vira `#vagas`, sem ficar no histórico. */
export function useRota(dono: boolean): Rota {
  const endereco = useSyncExternalStore(assinar, lerEndereco)
  const rota = ROTAS.find((r) => r === endereco.slice(1) && podeVer(r, dono)) ?? 'vagas'
  useEffect(() => {
    if (endereco !== `#${rota}` && !VAGA_ABERTA.test(endereco)) location.replace(`#${rota}`)
  }, [endereco, rota])
  return rota
}
export const useCodigo = (link: Link) => useSyncExternalStore(assinar, () => lerCodigo(link))
export const useVagaAberta = () => useSyncExternalStore(assinar, lerVagaAberta)
export const irPara = (rota: Rota) => {
  location.hash = rota
}
