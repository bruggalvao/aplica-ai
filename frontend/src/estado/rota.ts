import { useSyncExternalStore } from 'react'

export const ROTAS = ['hoje', 'candidaturas', 'fila', 'agenda', 'analises', 'mentor', 'integracoes', 'perfil'] as const
export type Rota = (typeof ROTAS)[number]

const assinar = (avisar: () => void) => {
  addEventListener('hashchange', avisar)
  return () => removeEventListener('hashchange', avisar)
}

const ler = (): Rota => {
  const nome = location.hash.slice(1)
  return ROTAS.find((rota) => rota === nome) ?? 'hoje'
}

export const useRota = () => useSyncExternalStore(assinar, ler)
export const irPara = (rota: Rota) => {
  location.hash = rota
}
