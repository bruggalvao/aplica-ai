import { useEffect } from 'react'
import { enviadasNoDia } from '@/dominio/funil'
import { proximaVaga } from '@/dominio/robo'
import { useIntegracoes } from './integracoes'
import { TETO_DO_DIA, useLoja } from './loja'

const INTERVALO_DO_ROBO = 20_000

export function useRobo() {
  const conectado = useIntegracoes((s) => s.roboConectado)
  useEffect(() => {
    if (!conectado) return
    const relogio = setInterval(() => {
      if (document.hidden) return
      const { contas, receberSinal } = useIntegracoes.getState()
      receberSinal()
      const { fila, candidaturas, roboLigado, enviarVaga } = useLoja.getState()
      if (!roboLigado || enviadasNoDia(candidaturas) >= TETO_DO_DIA) return
      const vaga = proximaVaga(fila, candidaturas, contas)
      if (vaga) enviarVaga(vaga.id, true)
    }, INTERVALO_DO_ROBO)
    return () => clearInterval(relogio)
  }, [conectado])
}
