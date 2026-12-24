import { create } from 'zustand'
import { criarExemplo } from '@/dados/exemplo'
import { type Candidatura, type Entrevista, type Etapa, NOME_ETAPA, type Perfil } from '@/dominio/tipos'
import { gravarPerfil, PERFIL_EXEMPLO } from './perfil-salvo'

export type Aviso = { texto: string; desfazer?: () => void }
type Loja = {
  candidaturas: Candidatura[]
  entrevistas: Entrevista[]
  perfil: Perfil
  /** A conta dona do `perfil`. `null` sem conta: aí ele é o de exemplo e não é gravado. */
  contaId: string | null
  aviso: Aviso | null
  mover(id: string, etapa: Etapa): void
  anotar(id: string, notas: string): void
  arquivar(ids: string[]): void
  salvarPerfil(mudanca: Partial<Perfil>): void
  avisar(aviso: Aviso | null): void
}

export const useLoja = create<Loja>((set, get) => ({
  ...criarExemplo(),
  perfil: PERFIL_EXEMPLO,
  contaId: null,
  aviso: null,

  mover(id, etapa) {
    const antes = get().candidaturas.find((c) => c.id === id)
    if (!antes || antes.etapa === etapa) return
    const agora = Date.now()
    const trocar = (nova: Candidatura) => set(({ candidaturas }) => ({ candidaturas: candidaturas.map((c) => (c.id === id ? nova : c)) }))
    trocar({ ...antes, etapa, atualizadaEm: agora, historico: [...antes.historico, { etapa, em: agora }] })
    set({ aviso: { texto: `${antes.empresa}: ${NOME_ETAPA[etapa]}`, desfazer: () => trocar(antes) } })
  },

  anotar: (id, notas) => set(({ candidaturas }) => ({ candidaturas: candidaturas.map((c) => (c.id === id ? { ...c, notas } : c)) })),

  arquivar(ids) {
    const alvo = new Set(ids)
    const marcar = (arquivada: boolean) => set(({ candidaturas }) => ({ candidaturas: candidaturas.map((c) => (alvo.has(c.id) ? { ...c, arquivada } : c)) }))
    marcar(true)
    set({ aviso: { texto: ids.length === 1 ? 'Candidatura arquivada' : `${ids.length} arquivadas`, desfazer: () => marcar(false) } })
  },

  salvarPerfil(mudanca) {
    const { contaId, perfil: atual } = get()
    const perfil = { ...atual, ...mudanca }
    const salvou = contaId !== null && gravarPerfil(contaId, perfil)
    set({ perfil, aviso: { texto: salvou ? 'Perfil salvo' : 'Este navegador não deixou salvar' } })
  },

  avisar: (aviso) => set({ aviso }),
}))
