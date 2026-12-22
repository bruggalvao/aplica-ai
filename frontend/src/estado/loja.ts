import { create } from 'zustand'
import { TEX_EXEMPLO } from '@/dados/curriculo-exemplo'
import { criarExemplo } from '@/dados/exemplo'
import { type Candidatura, type Entrevista, type Etapa, NOME_ETAPA, type Pendencia, type Perfil, type Plataforma, type Vaga } from '@/dominio/tipos'

export const META_DO_DIA = 20
export const TETO_DO_DIA = 30
const CHAVE_PERFIL = 'fastapply:perfil'

export type Aviso = { texto: string; desfazer?: () => void }
export type Recado = { id: number; de: 'pessoa' | 'mentor'; texto: string }
export type NovaCandidatura = { empresa: string; cargo: string; plataforma: Plataforma }

type Loja = {
  candidaturas: Candidatura[]
  entrevistas: Entrevista[]
  fila: Vaga[]
  pendencias: Pendencia[]
  perfil: Perfil
  recados: Recado[]
  roboLigado: boolean
  aviso: Aviso | null
  mover(id: string, etapa: Etapa): void
  anotar(id: string, notas: string): void
  adicionar(nova: NovaCandidatura): void
  arquivar(ids: string[]): void
  enviarVaga(id: string, peloRobo?: boolean): void
  pularVaga(id: string): void
  concluirPendencia(id: string): void
  alternarRobo(ligado: boolean): void
  salvarPerfil(mudanca: Partial<Perfil>): void
  adicionarRecado(de: Recado['de'], texto: string): void
  avisar(aviso: Aviso | null): void
}

const PERFIL_EXEMPLO: Perfil = { nome: 'Alex Moreira', cargo: 'Software Engineer', tex: TEX_EXEMPLO }

export function lerPerfil(): Perfil {
  try {
    const salvo: unknown = JSON.parse(localStorage.getItem(CHAVE_PERFIL) ?? 'null')
    if (typeof salvo !== 'object' || salvo === null) return PERFIL_EXEMPLO
    const campos = salvo as Record<string, unknown>
    const texto = (campo: keyof Perfil) => (typeof campos[campo] === 'string' ? campos[campo] : PERFIL_EXEMPLO[campo])
    return { nome: texto('nome'), cargo: texto('cargo'), tex: texto('tex') }
  } catch {
    return PERFIL_EXEMPLO
  }
}

function gravarPerfil(perfil: Perfil): boolean {
  try {
    localStorage.setItem(CHAVE_PERFIL, JSON.stringify(perfil))
    return true
  } catch {
    return false
  }
}

let sequencia = 0
const novoId = (prefixo: string) => `${prefixo}-${Date.now()}-${sequencia++}`

function novaCandidatura(dados: NovaCandidatura & Partial<Candidatura>): Candidatura {
  const agora = Date.now()
  return {
    aderencia: 7,
    salario: null,
    palavras: [],
    peloRobo: false,
    arquivada: false,
    notas: '',
    ...dados,
    id: novoId('c'),
    etapa: 'enviada',
    enviadaEm: agora,
    atualizadaEm: agora,
    historico: [{ etapa: 'enviada', em: agora }],
  }
}

export const useLoja = create<Loja>((set, get) => ({
  ...criarExemplo(),
  perfil: lerPerfil(),
  recados: [],
  roboLigado: true,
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

  adicionar(nova) {
    set(({ candidaturas }) => ({ candidaturas: [novaCandidatura(nova), ...candidaturas], aviso: { texto: `${nova.empresa} adicionada` } }))
  },

  arquivar(ids) {
    const alvo = new Set(ids)
    const marcar = (arquivada: boolean) => set(({ candidaturas }) => ({ candidaturas: candidaturas.map((c) => (alvo.has(c.id) ? { ...c, arquivada } : c)) }))
    marcar(true)
    set({ aviso: { texto: ids.length === 1 ? 'Candidatura arquivada' : `${ids.length} arquivadas`, desfazer: () => marcar(false) } })
  },

  enviarVaga(id, peloRobo = false) {
    const vaga = get().fila.find((v) => v.id === id)
    if (!vaga) return
    const { motivo: _motivo, ...dados } = vaga
    set(({ fila, candidaturas }) => ({
      fila: fila.filter((v) => v.id !== id),
      candidaturas: [novaCandidatura({ ...dados, peloRobo: true }), ...candidaturas],
      aviso: { texto: peloRobo ? `Robô enviou: ${vaga.empresa}` : `Enviada: ${vaga.empresa}` },
    }))
  },

  pularVaga(id) {
    const { fila } = get()
    const indice = fila.findIndex((v) => v.id === id)
    if (indice < 0) return
    const vaga = fila[indice]
    set({
      fila: fila.filter((v) => v.id !== id),
      aviso: {
        texto: `${vaga.empresa} pulada`,
        desfazer: () => set(({ fila: atual }) => ({ fila: atual.toSpliced(Math.min(indice, atual.length), 0, vaga) })),
      },
    })
  },

  concluirPendencia(id) {
    const pendencia = get().pendencias.find((p) => p.id === id)
    if (!pendencia) return
    const { empresa, cargo, plataforma } = pendencia
    set(({ pendencias, candidaturas }) => ({
      pendencias: pendencias.filter((p) => p.id !== id),
      candidaturas: [novaCandidatura({ empresa, cargo, plataforma }), ...candidaturas],
      aviso: { texto: `${empresa} concluída` },
    }))
  },

  alternarRobo: (roboLigado) => set({ roboLigado }),

  salvarPerfil(mudanca) {
    const perfil = { ...get().perfil, ...mudanca }
    set({ perfil, aviso: { texto: gravarPerfil(perfil) ? 'Perfil salvo' : 'Este navegador não deixou salvar' } })
  },

  adicionarRecado: (de, texto) => set(({ recados }) => ({ recados: [...recados, { id: sequencia++, de, texto }] })),
  avisar: (aviso) => set({ aviso }),
}))
