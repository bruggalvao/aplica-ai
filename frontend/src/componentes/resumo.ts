import { useMemo } from 'react'
import { useConvidados } from '@/estado/convidados'
import { useLoja } from '@/estado/loja'
import { PERFIL_EXEMPLO } from '@/estado/perfil-salvo'
import type { Rota } from '@/estado/rota'

const plural = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`

const MESES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

/** Vai no resumo da tela que mostra dados inventados. */
const EXEMPLO = 'Dados de exemplo'

/** Título e linha de resumo de cada tela, mostrados no topo do painel. */
export function useCabecalho(rota: Rota): { titulo: string; resumo: string[] } {
  const candidaturas = useLoja((s) => s.candidaturas)
  const perfilDeExemplo = useLoja(
    ({ perfil }) => perfil.nome === PERFIL_EXEMPLO.nome && perfil.cargo === PERFIL_EXEMPLO.cargo && perfil.tex === PERFIL_EXEMPLO.tex,
  )
  const listaPronta = useConvidados((s) => s.situacao === 'pronta')
  const pessoas = useConvidados((s) => s.pessoas.length)
  const convites = useConvidados((s) => s.convites.length)
  const ativas = useMemo(() => candidaturas.filter((c) => !c.arquivada && c.etapa !== 'recusada'), [candidaturas])

  switch (rota) {
    case 'vagas':
      return { titulo: 'Vagas', resumo: [] }
    case 'candidaturas': {
      const etapas = new Set(ativas.map((c) => c.etapa)).size
      return {
        titulo: 'Candidaturas',
        resumo: [`${ativas.length} ativas em ${plural(etapas, 'etapa', 'etapas')}`, MESES.format(Date.now()), EXEMPLO],
      }
    }
    case 'convidados': {
      if (!listaPronta) return { titulo: 'Convidados', resumo: ['Quem pode entrar no app'] }
      const quantas = pessoas === 1 ? 'Só você' : `${pessoas} pessoas`
      const pendentes = convites > 0 ? `, ${plural(convites, 'convite pendente', 'convites pendentes')}` : ''
      return { titulo: 'Convidados', resumo: [quantas + pendentes] }
    }
    case 'perfil':
      return { titulo: 'Perfil', resumo: ['Seus dados e seu currículo', ...(perfilDeExemplo ? [EXEMPLO] : [])] }
  }
}
