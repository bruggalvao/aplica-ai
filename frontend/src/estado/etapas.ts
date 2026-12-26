import { pedir, type Resposta } from './acesso'
import { aguardar, type Candidatura, type Etapa, useCandidaturas } from './candidaturas'
import { useLoja } from './loja'
import { comAMesmaConta } from './sessao'

type Troca = {
  candidatura: Candidatura
  para: Etapa
  pedido: () => Promise<Resposta<Candidatura>>
  falha: string
  /** O caminho de volta, quando o aviso é o único lugar dele. */
  desfazer?: () => void
}

/** Muda a etapa na API e só depois na tela. Devolve a candidatura como ficou, ou `null` se não mudou: aí o aviso já saiu. */
async function trocar({ candidatura, para, pedido, falha, desfazer }: Troca): Promise<Candidatura | null> {
  const { id, etapa: de } = candidatura
  const { colocar, sumiu } = useCandidaturas.getState()
  const avisar = (texto: string, volta?: () => void) => useLoja.getState().avisar({ texto, erro: true, desfazer: volta })
  const naoExiste = () => {
    sumiu(id, de)
    avisar('Esta candidatura não existe mais.')
    return null
  }
  if (!navigator.onLine) {
    avisar('Você está sem internet. Nada mudou.', desfazer)
    return null
  }

  const resposta = await comAMesmaConta(pedido)
  if (!resposta) return null
  if (resposta.tipo === 'ok') {
    colocar(resposta.dados, de)
    return resposta.dados
  }
  const status = resposta.tipo === 'recusa' ? resposta.status : null
  // A sessão acabou: quem resolve é a sessão.
  if (status === 401) return null
  // Ao voltar a etapa, o 404 também é o da que já foi desfeita: só a leitura diz qual dos dois é.
  if (status === 404 && para === 'entrevista') return naoExiste()
  if (status !== null && status !== 404 && status !== 409) {
    avisar(falha, desfazer)
    return null
  }

  const lida = await comAMesmaConta(() => pedir<Candidatura>('GET', `/v1/applications/${id}`))
  if (!lida) return null
  if (lida.tipo === 'recusa' && lida.status === 401) return null
  if (lida.tipo === 'recusa' && lida.status === 404) return naoExiste()
  if (lida.tipo === 'ok') {
    colocar(lida.dados, de)
    if (lida.dados.etapa === para && !lida.dados.arquivada) return lida.dados
    if (status !== null || lida.dados.etapa !== de || lida.dados.arquivada) {
      avisar('Esta candidatura mudou em outro lugar. Confira e tente de novo.')
      return null
    }
  }
  avisar('Não deu para confirmar. Tente de novo.', desfazer)
  return null
}

function gravar(troca: Troca) {
  const gravacao = trocar(troca)
  aguardar(gravacao)
  return gravacao
}

/** Só tira a última etapa: as anotações e as entrevistas ficam. `aoVoltar` roda depois que o cartão volta. */
async function desfazer(candidatura: Candidatura, em: number, aoVoltar?: () => void) {
  const voltou = await gravar({
    candidatura,
    para: 'enviada',
    pedido: () => pedir('DELETE', `/v1/applications/${candidatura.id}/stages/${em}`, undefined, false),
    falha: 'Não deu para desfazer. Tente de novo.',
    desfazer: () => void desfazer(candidatura, em, aoVoltar),
  })
  if (voltou) aoVoltar?.()
}

/** "Ainda não é entrevista", na candidatura aberta: o mesmo que "Desfazer", com o botão ainda na tela para tentar de novo. */
export async function voltarEtapa(candidatura: Candidatura): Promise<boolean> {
  const { id, historico } = candidatura
  const voltou = await gravar({
    candidatura,
    para: historico.at(-2)?.etapa ?? 'enviada',
    pedido: () => pedir('DELETE', `/v1/applications/${id}/stages/${historico.at(-1)?.em}`, undefined, false),
    falha: 'Não deu para corrigir. Tente de novo.',
  })
  return voltou !== null
}

type Opcoes = {
  /** Leva o foco ao "Desfazer". */
  focar?: boolean
  /** Roda depois que o cartão sai do grupo, por qualquer motivo, e antes do aviso com "Desfazer". */
  aoSair?: () => void
  aoVoltar?: () => void
}

export async function virarEntrevista(candidatura: Candidatura, { focar, aoSair, aoVoltar }: Opcoes = {}) {
  const { id, atualizadaEm } = candidatura
  const mudou = await gravar({
    candidatura,
    para: 'entrevista',
    pedido: () => pedir('PATCH', `/v1/applications/${id}/stage`, { etapa: 'entrevista', atualizadaEm }),
    falha: 'Não deu para marcar a entrevista. Tente de novo.',
  })
  if (!useCandidaturas.getState().enviada.itens.some((c) => c.id === id)) aoSair?.()
  const etapa = mudou?.historico.at(-1)
  if (mudou && etapa) useLoja.getState().avisar({ texto: 'Virou entrevista', focar, desfazer: () => void desfazer(mudou, etapa.em, aoVoltar) })
}
