import { pedir } from './acesso'
import { aguardar as aguardarCandidaturas } from './candidaturas'
import { corrigirMarca } from './correcao'
import { type Aviso, useLoja } from './loja'
import { comAMesmaConta, comASessao, useSessao } from './sessao'
import { aguardar, type Marcas, useVagas, type VagaCompleta } from './vagas'

type Marca = keyof Marcas
type Valor = Marcas[Marca]
/** Uma marca de uma vaga sendo gravada. A tela mostra o `desejado`; se falhar, volta ao `confirmado`. */
type Fila = { id: string; marca: Marca; confirmado: Valor; desejado: Valor; toques: number; fim: Promise<void>; aoGravar?: () => Aviso }

const ROTA: Record<Marca, string> = { favorita: 'favorite', nota: 'rating', descartada: 'discard' }
const FALHA: Record<Marca, (valor: Valor) => string> = {
  favorita: (valor) => (valor ? 'Não deu para favoritar.' : 'Não deu para tirar das favoritas.'),
  nota: () => 'Não deu para salvar a nota.',
  descartada: (valor) => (valor ? 'Não deu para descartar.' : 'Não deu para desfazer.'),
}

/** A conta entra na chave: a gravação de quem saiu não se mistura com a de quem entrou. */
const filas = new Map<string, Fila>()
const chaveDe = (id: string, marca: Marca) => `${useSessao.getState().conta?.id} ${id} ${marca}`

/** O último aviso daqui e a marca de que ele fala. */
let ultimo: { chave: string; aviso: Aviso } | null = null
function avisar(chave: string, aviso: Aviso) {
  ultimo = { chave, aviso }
  useLoja.getState().avisar(aviso)
}
/** O aviso desta marca, se ainda estiver na tela, já não diz a verdade. */
function tirarAviso(chave: string) {
  if (ultimo?.chave === chave && useLoja.getState().aviso === ultimo.aviso) useLoja.getState().avisar(null)
}

const enviar = ({ id, marca }: Fila, valor: Valor) => {
  const endereco = `/v1/jobs/${id}/${ROTA[marca]}`
  if (!valor) return pedir<null>('DELETE', endereco)
  return pedir<null>('PUT', endereco, marca === 'nota' ? { nota: valor } : undefined)
}
const pintar = ({ id, marca }: Fila, valor: Valor) => useVagas.getState().marcar(id, { [marca]: valor })

/** Um pedido por vez. Se a pessoa mudar de ideia no meio, o valor novo vai quando ele terminar. */
async function gravar(fila: Fila, chave: string) {
  const { id, marca, confirmado: inicio } = fila
  // Sem resposta, a API pode ter gravado ou não.
  let incerto = false
  while (incerto || fila.confirmado !== fila.desejado) {
    const alvo = fila.desejado
    const resposta = await comAMesmaConta(() => enviar(fila, alvo))
    if (!resposta) return
    if (resposta.tipo === 'ok') {
      fila.confirmado = alvo
      incerto = false
      continue
    }
    const status = resposta.tipo === 'recusa' ? resposta.status : null
    if (status === 404) {
      useVagas.getState().sumiu(id)
      return avisar(chave, { texto: 'Esta vaga não existe mais.', erro: true })
    }
    // Já é candidatura: não volta para a lista.
    if (status === 409 && marca === 'descartada') {
      useVagas.getState().marcar(id, { descartada: true })
      return avisar(chave, { texto: 'Esta vaga já está em Candidaturas.', erro: true })
    }
    incerto ||= status === null
    if (fila.desejado !== alvo) continue

    fila.desejado = fila.confirmado
    pintar(fila, fila.confirmado)
    // A sessão acabou: quem resolve é a sessão.
    if (status === 401) return
    avisarFalha(id, marca, alvo, `${FALHA[marca](alvo)} Tente de novo.`)
    if (!incerto) return
    const { toques } = fila
    const lida = await comAMesmaConta(() => pedir<VagaCompleta>('GET', `/v1/jobs/${id}`))
    if (!lida) return
    if (lida.tipo === 'ok') {
      incerto = false
      fila.confirmado = lida.dados[marca]
    }
    if (fila.toques !== toques) continue
    if (incerto) return
    fila.desejado = fila.confirmado
    pintar(fila, fila.confirmado)
    // Tinha gravado, e o aviso dizia que não.
    if (fila.confirmado === alvo) tirarAviso(chave)
  }
  if (fila.confirmado === inicio) return
  if (fila.confirmado && fila.aoGravar) avisar(chave, fila.aoGravar())
  const { itens, aberta } = useVagas.getState()
  const naLista = itens.some((vaga) => vaga.id === id)
  // Não há cartão para voltar ao lugar, ou não dá para acertar os números sem conhecer a vaga: a API responde.
  if (!naLista && (marca === 'descartada' ? !fila.confirmado : aberta?.vaga?.id !== id)) void comAMesmaConta(() => useVagas.getState().buscar())
}

/** "Desfazer" é o único caminho de volta da descartada: a falha dele oferece o botão de novo. */
function avisarFalha(id: string, marca: Marca, valor: Valor, texto: string) {
  const desfazer = marca === 'descartada' && !valor ? () => void devolver(id) : undefined
  avisar(chaveDe(id, marca), { texto, erro: true, desfazer })
}

/** Muda na tela na hora e grava depois. `false` sem internet: nada mudou e nenhum pedido saiu. */
function mudar(id: string, marca: Marca, valor: Valor, aoGravar?: () => Aviso): boolean {
  const chave = chaveDe(id, marca)
  if (!navigator.onLine) {
    avisarFalha(id, marca, valor, 'Você está sem internet. Nada mudou.')
    return false
  }
  tirarAviso(chave)
  const { itens, aberta, foraDaLista, marcar } = useVagas.getState()
  const vaga = (aberta?.id === id && aberta.vaga) || itens.find((outra) => outra.id === id)
  const antes = marca === 'descartada' ? foraDaLista.includes(id) : vaga ? vaga[marca] : !valor
  marcar(id, { [marca]: valor })
  const noAr = filas.get(chave)
  if (noAr) {
    Object.assign(noAr, { desejado: valor, toques: noAr.toques + 1, aoGravar })
    aguardar(id, noAr.fim)
    return true
  }
  const fila: Fila = { id, marca, confirmado: antes, desejado: valor, toques: 0, fim: Promise.resolve(), aoGravar }
  filas.set(chave, fila)
  fila.fim = gravar(fila, chave).finally(() => filas.delete(chave))
  aguardar(id, fila.fim)
  return true
}

export const favoritar = (id: string, valor: boolean) =>
  mudar(id, 'favorita', valor, () => ({ texto: 'Vaga favoritada', desfazer: () => void favoritar(id, false) }))
export const darNota = (id: string, nota: number | null) => mudar(id, 'nota', nota)
export const devolver = (id: string) => mudar(id, 'descartada', false)
/** `aoDesfazer` roda depois que o cartão volta. */
export const descartar = (id: string, { focar, aoDesfazer }: { focar?: boolean; aoDesfazer?: () => void } = {}) =>
  mudar(id, 'descartada', true, () => ({
    texto: 'Vaga descartada',
    focar,
    desfazer() {
      if (devolver(id)) aoDesfazer?.()
    },
  }))

/** Põe a vaga em Candidaturas. Devolve o que deu errado, `null` se marcou, ou `undefined` se a conta mudou ou a sessão acabou no meio. Quem avisa é a tela. */
export async function marcarCandidatura(id: string): Promise<string | null | undefined> {
  if (!navigator.onLine) return 'Você está sem internet. Nada mudou.'
  const gravacao = gravarCandidatura(id)
  aguardar(id, gravacao)
  aguardarCandidaturas(gravacao)
  return gravacao
}

async function gravarCandidatura(id: string) {
  const resposta = await comASessao(() => pedir<null>('PUT', `/v1/jobs/${id}/application`))
  if (!resposta) return undefined
  const { sumiu, marcar } = useVagas.getState()
  if (resposta.tipo === 'recusa') {
    if (resposta.status !== 404) return 'Não deu para salvar. Tente de novo.'
    sumiu(id)
    return 'Esta vaga não existe mais.'
  }
  if (resposta.tipo === 'sem-resposta') {
    // A API pode ter gravado ou não.
    const lida = await comASessao(() => pedir<VagaCompleta>('GET', `/v1/jobs/${id}`))
    if (!lida) return undefined
    if (lida.tipo !== 'ok' || !lida.dados.candidatura) return 'Não deu para confirmar. Tente de novo.'
  }
  marcar(id, { descartada: true })
  return null
}

type Avisar = { focar?: boolean; aoDesfazer?: () => void }
/** "Desfazer" passa pela mesma conferência da candidatura aberta: não existe outro caminho para apagar. */
export function avisarMarcada(id: string, { focar, aoDesfazer }: Avisar = {}) {
  useLoja.getState().avisar({ texto: 'Vaga em Candidaturas', focar, desfazer: () => void desfazerMarcada(id, aoDesfazer) })
}

async function desfazerMarcada(id: string, aoDesfazer?: () => void) {
  const falha = await corrigirMarca({ vaga: id }, { aoApagar: aoDesfazer })
  if (falha) useLoja.getState().avisar({ texto: falha, erro: true, desfazer: () => void desfazerMarcada(id, aoDesfazer) })
}
