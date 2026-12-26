import type { ListaDeVagas, Vaga, VagaCompleta } from '@/estado/vagas'

/** O `id` que a API daria à vaga de número `n`. */
export const idDe = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const vaga = (n: number, mais: Partial<Vaga> = {}): Vaga => ({
  id: idDe(n),
  cargo: `Cargo ${n}`,
  empresa: `Empresa ${n}`,
  fonte: 'Gupy',
  modalidade: 'remoto',
  cidade: null,
  exterior: false,
  nivel: 'pleno',
  url: `https://exemplo.com/vagas/${n}`,
  nova: false,
  favorita: false,
  nota: null,
  encontrada_em: '2026-12-20T12:00:00Z',
  ...mais,
})
export const completa = (n: number, mais: Partial<VagaCompleta> = {}): VagaCompleta => ({
  ...vaga(n),
  descricao: `Descrição ${n}`,
  salario: null,
  descartada: false,
  candidatura: null,
  ...mais,
})
export const lista = (itens: Vaga[], total = itens.length, tem_mais = false): ListaDeVagas => ({ itens, total, tem_mais })

/** O endereço de cada pedido que o portal faz ao entrar, com a resposta de quem ainda não tem vaga. */
export const SEM_VAGAS: [string, ListaDeVagas][] = ['todas', 'novas&limite=1', 'favoritas&limite=1', 'com_nota&limite=1'].map((filtro) => [
  `/v1/jobs?filtro=${filtro}`,
  lista([]),
])
