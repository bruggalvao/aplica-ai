import { create } from 'zustand'

/** A confirmação antes de apagar uma candidatura que já avançou. */
export type Pergunta = {
  cargo: string
  empresa: string
  /** O que some para sempre, lido da API agora. */
  itens: string[]
  /** O botão que abriu a pergunta: recebe o foco de volta. */
  de?: HTMLElement | null
  /** Devolve o que deu errado, `null` se apagou, ou `undefined` se a conta mudou no meio. */
  apagar(): Promise<string | null | undefined>
  /** Depois de apagar e de a janela fechar: antes disso o foco não sai dela. */
  concluir(): void
}

/** Só em memória. Zera quando a conta muda. */
export const usePergunta = create<{ pergunta: Pergunta | null }>(() => ({ pergunta: null }))
