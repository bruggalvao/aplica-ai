import { useCandidaturas } from '@/estado/candidaturas'
import { useConvidados } from '@/estado/convidados'
import type { Rota } from '@/estado/rota'

const plural = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`

/** Título e linha de resumo de cada tela, mostrados no topo do painel. */
export function useCabecalho(rota: Rota): { titulo: string; resumo: string[] } {
  const listaPronta = useConvidados((s) => s.situacao === 'pronta')
  const pessoas = useConvidados((s) => s.pessoas.length)
  const convites = useConvidados((s) => s.convites.length)
  const emAndamento = useCandidaturas(({ enviada, entrevista }) =>
    enviada.situacao === 'pronta' && entrevista.situacao === 'pronta' ? enviada.total + entrevista.total : 0,
  )

  switch (rota) {
    case 'vagas':
      return { titulo: 'Vagas', resumo: [] }
    case 'candidaturas':
      return { titulo: 'Candidaturas', resumo: emAndamento > 0 ? [`${emAndamento} em andamento`] : [] }
    case 'convidados': {
      if (!listaPronta) return { titulo: 'Convidados', resumo: ['Quem pode entrar no app'] }
      const quantas = pessoas === 1 ? 'Só você' : `${pessoas} pessoas`
      const pendentes = convites > 0 ? `, ${plural(convites, 'convite pendente', 'convites pendentes')}` : ''
      return { titulo: 'Convidados', resumo: [quantas + pendentes] }
    }
    case 'perfil':
      return { titulo: 'Perfil', resumo: [] }
  }
}
