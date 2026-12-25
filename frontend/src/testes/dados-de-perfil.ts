import type { Cargo } from '@/dominio/cargos'
import type { Perfil } from '@/estado/perfil'

/** Um pedaço da lista da API, na ordem dela. */
export const CARGOS: Cargo[] = [
  { id: 'desenvolvedor-backend', nome: 'Desenvolvedor Backend', area: 'desenvolvimento', nomes: ['Desenvolvedor Backend', 'Backend Engineer'] },
  { id: 'desenvolvedor-net', nome: 'Desenvolvedor .NET', area: 'desenvolvimento', nomes: ['Desenvolvedor .NET', 'Desenvolvedor C#'] },
  { id: 'engenheiro-de-dados', nome: 'Engenheiro de Dados', area: 'dados', nomes: ['Engenheiro de Dados', 'Data Engineer'] },
  { id: 'ml-engineer', nome: 'ML Engineer', area: 'dados', nomes: ['ML Engineer', 'Machine Learning Engineer'] },
  { id: 'lider-de-time', nome: 'Líder de Time', area: 'gestao', nomes: ['Líder de Time', 'Team Lead'] },
  ...['Diretor', 'Tech Lead', 'Scrum Master', 'Product Owner', 'Product Manager', 'Gerente de Projetos'].map(
    (nome): Cargo => ({ id: nome.toLowerCase().replaceAll(' ', '-'), nome, area: 'gestao', nomes: [nome] }),
  ),
]

/** O que a API responde a quem nunca salvou. */
export const NUNCA_SALVO: Perfil = {
  cargos: [],
  cargos_proprios: [],
  niveis: [],
  modalidades: [],
  aceita_exterior: false,
  cidade: '',
  horarios: [8, 18],
  salvo_em: null,
}

export const SALVO: Perfil = {
  cargos: ['engenheiro-de-dados', 'ml-engineer'],
  cargos_proprios: ['Analista de Fraude'],
  niveis: ['pleno', 'senior'],
  modalidades: ['remoto', 'hibrido'],
  aceita_exterior: true,
  cidade: 'São Paulo, SP',
  horarios: [7, 19],
  salvo_em: '2026-12-25T12:00:00Z',
}
