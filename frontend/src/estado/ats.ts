import { useMemo } from 'react'
import { analisarAts, demandaDePalavras } from '@/dominio/ats'
import { useLoja } from './loja'

export function useDemanda() {
  const candidaturas = useLoja((s) => s.candidaturas)
  return useMemo(() => {
    const comPalavras = candidaturas.filter((c) => c.palavras.length > 0)
    return { demanda: demandaDePalavras(comPalavras), total: comPalavras.length }
  }, [candidaturas])
}

export function useAts(tex: string) {
  const { demanda } = useDemanda()
  return useMemo(() => analisarAts(tex, demanda), [tex, demanda])
}
