import { useEffect, useRef } from 'react'

/**
 * O botão de voltar da vaga aberta. A aberta pela lista tem a lista logo atrás no histórico; a do endereço direto, não.
 * `aoTrocar` roda quando a vaga aberta muda, com a de antes.
 */
export function useVolta(tela: 'vagas' | 'candidaturas', id: string | null, aoTrocar: (antes: string | null) => void) {
  const anterior = useRef(id)
  const volta = useRef<'historico' | 'troca' | 'saindo'>('troca')

  useEffect(() => {
    const antes = anterior.current
    if (antes === id) return
    anterior.current = id
    volta.current = id && !antes ? 'historico' : 'troca'
    aoTrocar(antes)
  }, [id, aoTrocar])

  return function voltar() {
    const como = volta.current
    // O endereço demora a mudar: um segundo toque voltaria duas telas.
    volta.current = 'saindo'
    if (como === 'historico') history.back()
    if (como === 'troca') location.replace(`#${tela}`)
  }
}
