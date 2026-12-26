import { oQueSePerde } from '@/lib/candidatura'
import { pedir } from './acesso'
import { aguardar as aguardarCandidaturas, type Candidatura, useCandidaturas } from './candidaturas'
import { useLoja } from './loja'
import { usePergunta } from './pergunta'
import { comAMesmaConta, comASessao } from './sessao'
import { aguardar, useVagas, type VagaCompleta } from './vagas'

const SEM_INTERNET = 'Você está sem internet. Nada mudou.'
const NAO_CONFERIU = 'Não deu para conferir esta candidatura. Nada mudou.'
const MUDOU = 'Esta candidatura mudou. Confira a lista de novo.'
const NAO_CORRIGIU = 'Não deu para corrigir. Tente de novo.'

/** Pela candidatura aberta ou, no "Desfazer", pela vaga. */
type Alvo = { candidatura: string } | { vaga: string }
type Opcoes = {
  de?: HTMLElement | null
  /** Roda depois que a vaga volta para Vagas, já sem janela na tela. */
  aoApagar?: () => void
}
/** O que deu errado, `null` se não há o que avisar, ou `undefined` se a conta mudou ou a sessão acabou no meio. */
type Falha = string | null | undefined

/** A vaga volta ao lugar dela em Vagas, com a favorita e a nota. */
function devolverVaga(id: string, pedirNumeros: boolean) {
  const { itens, aberta, marcar, buscar, abrir } = useVagas.getState()
  marcar(id, { descartada: false })
  // Sem o cartão aqui, só a API sabe o lugar dela.
  if (pedirNumeros || !itens.some((vaga) => vaga.id === id)) void comAMesmaConta(buscar)
  if (aberta?.id === id) void comAMesmaConta(() => abrir(id))
}

/** Apaga a candidatura com as etapas, as anotações e as entrevistas, sem volta. Só `corrigirMarca` chega aqui, depois de conferir. */
async function apagar({ id, etapa }: Candidatura, vaga: string, pedirNumeros: boolean): Promise<Falha> {
  const resposta = await comASessao(() => pedir<null>('DELETE', `/v1/jobs/${vaga}/application`))
  if (!resposta) return undefined
  if (resposta.tipo === 'recusa') return NAO_CORRIGIU
  if (resposta.tipo === 'sem-resposta') {
    // A API pode ter apagado ou não.
    const lida = await comASessao(() => pedir<VagaCompleta>('GET', `/v1/jobs/${vaga}`))
    if (!lida) return undefined
    if (lida.tipo !== 'ok' || lida.dados.candidatura) return NAO_CORRIGIU
  }
  useCandidaturas.getState().sumiu(id, etapa)
  devolverVaga(vaga, pedirNumeros)
  return null
}

/** Lê a candidatura e as entrevistas como estão agora, e o que se perde se ela for apagada. */
async function conferir(id: string): Promise<{ candidatura: Candidatura; vaga: string; itens: string[] } | Falha> {
  const [lida, entrevistas] = await Promise.all([
    comASessao(() => pedir<Candidatura>('GET', `/v1/applications/${id}`)),
    comASessao(() => pedir<unknown[]>('GET', `/v1/applications/${id}/interviews`)),
  ])
  if (!lida || !entrevistas) return undefined
  if (lida.tipo === 'recusa' && lida.status === 404) {
    useCandidaturas.getState().sumiu(id)
    return 'Esta candidatura não existe mais.'
  }
  if (lida.tipo !== 'ok' || entrevistas.tipo !== 'ok' || !Array.isArray(entrevistas.dados)) return NAO_CONFERIU

  const candidatura = lida.dados
  useCandidaturas.getState().colocar(candidatura, candidatura.etapa)
  const vaga = candidatura.vaga?.id
  if (!vaga) return 'A vaga original não existe mais, então não dá para corrigir a marca.'
  return { candidatura, vaga, itens: oQueSePerde(candidatura, entrevistas.dados) }
}

/**
 * O único caminho para apagar uma candidatura marcada por engano. Lê de novo o que existe agora, e não o que estava na tela:
 * sem nada a perder, apaga; com algo, pergunta antes; se não deu para ler, não apaga. A pergunta pode ficar aberta por minutos,
 * então a confirmação lê outra vez, e o que apareceu nesse tempo é perguntado de novo.
 */
export async function corrigirMarca(alvo: Alvo, { de, aoApagar }: Opcoes = {}): Promise<Falha> {
  if (!navigator.onLine) return SEM_INTERNET
  const concluir = () => {
    useLoja.getState().avisar({ texto: 'A vaga voltou para Vagas' })
    aoApagar?.()
  }

  let id: string
  if ('vaga' in alvo) {
    const lida = await comASessao(() => pedir<VagaCompleta>('GET', `/v1/jobs/${alvo.vaga}`))
    if (!lida) return undefined
    if (lida.tipo !== 'ok') return NAO_CONFERIU
    if (!lida.dados.candidatura) {
      // Já corrigida em outro aparelho.
      devolverVaga(alvo.vaga, false)
      concluir()
      return null
    }
    id = lida.dados.candidatura.id
  } else id = alvo.candidatura

  const conferida = await conferir(id)
  if (typeof conferida !== 'object' || !conferida) return conferida
  const apagarEsta = ({ candidatura, vaga }: typeof conferida) => {
    const gravacao = apagar(candidatura, vaga, 'candidatura' in alvo)
    aguardar(vaga, gravacao)
    aguardarCandidaturas(gravacao)
    return gravacao
  }
  if (conferida.itens.length) {
    const { cargo, empresa } = conferida.candidatura
    let { itens } = conferida
    const confirmar = async () => {
      if (!navigator.onLine) return SEM_INTERNET
      const agora = await conferir(id)
      if (typeof agora !== 'object' || !agora) return agora
      const mudou = agora.itens.some((item) => !itens.includes(item))
      if (!mudou) return apagarEsta(agora)
      itens = agora.itens
      usePergunta.setState(({ pergunta }) => ({ pergunta: pergunta && { ...pergunta, itens } }))
      return MUDOU
    }
    usePergunta.setState({ pergunta: { cargo, empresa, itens, de, apagar: confirmar, concluir } })
    return null
  }
  const falha = await apagarEsta(conferida)
  if (falha === null) concluir()
  return falha
}
