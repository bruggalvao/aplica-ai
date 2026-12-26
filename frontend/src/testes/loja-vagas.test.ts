import { type Conta, useSessao } from '@/estado/sessao'
import { useVagas } from '@/estado/vagas'
import { completa, idDe, lista, vaga } from './dados-de-vagas'

const ana: Conta = { id: '1', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }
const bia: Conta = { ...ana, id: '2', email: 'bia@exemplo.com' }

type Pendente = { pedido: string; responder(status: number, corpo?: unknown): Promise<void> }
let noAr: Pendente[] = []
const feitos: string[] = []

/** Todo pedido fica no ar até o teste responder: é a ordem das respostas que importa aqui. */
const buscar = vi.fn((url: string, opcoes?: RequestInit) => {
  const pedido = `${opcoes?.method} ${url}`
  feitos.push(pedido)
  return new Promise<Response>((resolver) => {
    noAr.push({
      pedido,
      async responder(status, corpo) {
        resolver(new Response(corpo === undefined ? null : JSON.stringify(corpo), { status }))
        await new Promise((pronto) => setTimeout(pronto))
      },
    })
  })
})
/** Responde o pedido mais antigo que está no ar. */
const responder = (pedido: string, status: number, corpo?: unknown) => {
  const qual = noAr.find((p) => p.pedido === pedido)
  if (!qual) throw new Error(`${pedido} não está no ar: ${noAr.map((p) => p.pedido).join(' | ')}`)
  noAr = noAr.filter((p) => p !== qual)
  return qual.responder(status, corpo)
}

const LISTA = 'GET /v1/jobs?filtro='
const loja = () => useVagas.getState()
const ids = () => loja().itens.map(({ id }) => id)
const abrirVaga = (n: number) => `GET /v1/jobs/${idDe(n)}`
const vista = (n: number) => `PUT /v1/jobs/${idDe(n)}/seen`
const vistasPedidas = () => feitos.filter((p) => p.startsWith('PUT'))

/** Entra em Vagas com a lista na tela e os quatro números. */
async function comLista(itens = [vaga(1, { nova: true }), vaga(2, { nova: true }), vaga(3)], tem_mais = false) {
  void loja().buscar()
  await responder(`${LISTA}todas`, 200, lista(itens, 23, tem_mais))
  await responder(`${LISTA}novas&limite=1`, 200, lista(itens.slice(0, 1), 6, true))
  await responder(`${LISTA}favoritas&limite=1`, 200, lista([], 3))
  await responder(`${LISTA}com_nota&limite=1`, 200, lista([], 4))
}

beforeEach(() => {
  loja().esquecer()
  noAr = []
  feitos.length = 0
  useSessao.setState({ situacao: 'dentro', conta: ana })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('lista e números', () => {
  it('começa em Todas e pede só o número dos outros filtros', async () => {
    await comLista()
    expect(feitos.toSorted()).toEqual([`${LISTA}todas`, `${LISTA}novas&limite=1`, `${LISTA}favoritas&limite=1`, `${LISTA}com_nota&limite=1`].toSorted())
    expect(loja()).toMatchObject({ filtro: 'todas', situacao: 'pronta', totais: { todas: 23, novas: 6, favoritas: 3, com_nota: 4 } })
    expect(ids()).toEqual([idDe(1), idDe(2), idDe(3)])
  })
  it('o número que falhou some, e os outros ficam', async () => {
    await comLista()
    void loja().buscar()
    await responder(`${LISTA}favoritas&limite=1`, 500)
    expect(loja().totais).toEqual({ todas: 23, novas: 6, favoritas: undefined, com_nota: 4 })
  })
  it('na recarga, a lista fica até a nova chegar', async () => {
    await comLista()
    void loja().buscar()
    expect(loja().situacao).toBe('pronta')
    expect(ids()).toHaveLength(3)
    await responder(`${LISTA}todas`, 200, lista([vaga(4)]))
    expect(ids()).toEqual([idDe(4)])
  })
  it('falhou: diz que falhou e não deixa vaga velha', async () => {
    await comLista()
    void loja().buscar()
    await responder(`${LISTA}todas`, 500)
    expect(loja()).toMatchObject({ situacao: 'erro', itens: [], temMais: false })
    void loja().buscar()
    expect(loja().situacao).toBe('carregando')
  })
  it('trocar de filtro descarta a lista que ainda ia chegar', async () => {
    await comLista()
    void loja().filtrar('favoritas')
    void loja().filtrar('com_nota')
    expect(loja()).toMatchObject({ situacao: 'carregando', itens: [] })
    await responder(`${LISTA}com_nota`, 200, lista([vaga(8)]))
    await responder(`${LISTA}favoritas`, 200, lista([vaga(9)]))
    expect(loja().filtro).toBe('com_nota')
    expect(ids()).toEqual([idDe(8)])
  })
})

describe('mostrar mais', () => {
  it('continua da última vaga recebida e não repete nenhuma', async () => {
    await comLista([vaga(1), vaga(2)], true)
    void loja().mostrarMais()
    expect(loja().mais).toBe('carregando')
    await responder(`${LISTA}todas&depois=${idDe(2)}`, 200, lista([vaga(3), vaga(2)], 24, true))
    expect(ids()).toEqual([idDe(1), idDe(2), idDe(3)])
    expect(loja()).toMatchObject({ mais: 'parado', temMais: true, totais: { todas: 24 } })
    // A última recebida foi a 2, que já estava na lista.
    void loja().mostrarMais()
    await responder(`${LISTA}todas&depois=${idDe(2)}`, 200, lista([vaga(5)], 24))
    expect(ids()).toEqual([idDe(1), idDe(2), idDe(3), idDe(5)])
    expect(loja().temMais).toBe(false)
  })
  it('dois toques fazem um pedido só', async () => {
    await comLista([vaga(1)], true)
    void loja().mostrarMais()
    void loja().mostrarMais()
    expect(feitos.filter((p) => p.includes('depois'))).toHaveLength(1)
  })
  it('a falha mantém a lista e o número, e dá para tentar de novo do mesmo ponto', async () => {
    await comLista([vaga(1)], true)
    void loja().mostrarMais()
    await responder(`${LISTA}todas&depois=${idDe(1)}`, 500)
    expect(loja()).toMatchObject({ situacao: 'pronta', mais: 'erro', temMais: true, totais: { todas: 23 } })
    void loja().mostrarMais()
    await responder(`${LISTA}todas&depois=${idDe(1)}`, 200, lista([vaga(2)]))
    expect(ids()).toEqual([idDe(1), idDe(2)])
  })
  it('a página que chega depois da troca de filtro não entra na lista nova', async () => {
    await comLista([vaga(1)], true)
    void loja().mostrarMais()
    void loja().filtrar('favoritas')
    await responder(`${LISTA}favoritas`, 200, lista([vaga(7)]))
    await responder(`${LISTA}todas&depois=${idDe(1)}`, 200, lista([vaga(2)]))
    expect(ids()).toEqual([idDe(7)])
    expect(loja().mais).toBe('parado')
  })
})

describe('abrir uma vaga', () => {
  it('só deixa de ser nova quando a API confirma, e continua na lista', async () => {
    await comLista()
    void loja().abrir(idDe(1))
    expect(vistasPedidas()).toEqual([])
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    expect(vistasPedidas()).toEqual([vista(1)])
    expect(loja().itens[0]?.nova).toBe(true)
    expect(loja().totais.novas).toBe(6)
    await responder(vista(1), 204)
    expect(loja().itens.map(({ nova }) => nova)).toEqual([false, true, false])
    expect(loja().aberta).toMatchObject({ situacao: 'pronta', vaga: { nova: false } })
    expect(loja().totais).toEqual({ todas: 23, novas: 5, favoritas: 3, com_nota: 4 })
  })
  it('a que já foi vista não gera pedido', async () => {
    await comLista()
    void loja().abrir(idDe(3))
    await responder(abrirVaga(3), 200, completa(3))
    expect(vistasPedidas()).toEqual([])
    expect(loja().totais.novas).toBe(6)
  })
  it('se a marca falha, continua nova, e a próxima abertura tenta de novo', async () => {
    await comLista()
    for (const [status, novas] of [
      [500, 6],
      [204, 5],
    ] as const) {
      void loja().abrir(idDe(1))
      await responder(abrirVaga(1), 200, completa(1, { nova: true }))
      await responder(vista(1), status)
      expect(loja().totais.novas).toBe(novas)
      expect(loja().itens[0]?.nova).toBe(novas === 6)
    }
  })
  it('aberta duas vezes antes da confirmação, desconta uma vez só', async () => {
    await comLista()
    for (const _ of [1, 2]) {
      void loja().abrir(idDe(1))
      await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    }
    await responder(vista(1), 204)
    await responder(vista(1), 204)
    expect(loja().totais.novas).toBe(5)
  })
  it('o número de novas nunca passa de zero para baixo', async () => {
    await comLista()
    useVagas.setState({ totais: { novas: 0 } })
    void loja().abrir(idDe(1))
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    await responder(vista(1), 204)
    expect(loja().totais.novas).toBe(0)
  })
  it('aberta direto pelo endereço, espera a lista para o número sair certo', async () => {
    void loja().buscar()
    void loja().abrir(idDe(1))
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    expect(vistasPedidas()).toEqual([])
    await responder(`${LISTA}todas`, 200, lista([vaga(1, { nova: true })]))
    await responder(`${LISTA}favoritas&limite=1`, 200, lista([]))
    await responder(`${LISTA}com_nota&limite=1`, 200, lista([]))
    await responder(`${LISTA}novas&limite=1`, 200, lista([vaga(1, { nova: true })], 6))
    await responder(vista(1), 204)
    expect(loja().totais.novas).toBe(5)
    expect(loja().itens[0]?.nova).toBe(false)
  })
  it('uma lista pedida com a marca no ar não estraga o número nem devolve a etiqueta', async () => {
    await comLista()
    void loja().abrir(idDe(1))
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    void loja().filtrar('novas')
    await responder(vista(1), 204)
    // A API leu a lista antes da marca, mas a resposta chegou depois.
    await responder(`${LISTA}novas`, 200, lista([vaga(1, { nova: true }), vaga(2, { nova: true })], 6))
    expect(loja().totais.novas).toBe(5)
    expect(loja().itens.map(({ nova }) => nova)).toEqual([false, true])
  })
  it('a resposta da vaga anterior não troca a que está na tela', async () => {
    await comLista()
    void loja().abrir(idDe(1))
    void loja().abrir(idDe(3))
    await responder(abrirVaga(3), 200, completa(3))
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    expect(loja().aberta?.vaga?.id).toBe(idDe(3))
    // Quem não chegou a ver a vaga 1 não a deixa como vista.
    expect(vistasPedidas()).toEqual([])
  })
  it('fechar antes da resposta não abre de novo', async () => {
    void loja().abrir(idDe(1))
    loja().fechar()
    await responder(abrirVaga(1), 200, completa(1))
    expect(loja().aberta).toBeNull()
  })
  it.each([
    [404, 'nao-existe'],
    [500, 'erro'],
  ] as const)('com %i fica %s', async (status, situacao) => {
    void loja().abrir(idDe(1))
    await responder(abrirVaga(1), status)
    expect(loja().aberta).toEqual({ id: idDe(1), situacao, vaga: null })
  })
})

describe('troca de conta', () => {
  const limpa = { filtro: 'todas', situacao: 'carregando', itens: [], temMais: false, mais: 'parado', totais: {}, aberta: null }

  it('nada da conta anterior fica na memória', async () => {
    await comLista([vaga(1)], true)
    void loja().filtrar('favoritas')
    void loja().abrir(idDe(1))
    await responder(abrirVaga(1), 200, completa(1))
    useSessao.setState({ conta: bia })
    expect(loja()).toMatchObject(limpa)
    expect(loja().totais).toEqual({})
  })
  it('o que a conta anterior pediu e chega depois é descartado', async () => {
    void loja().buscar()
    void loja().abrir(idDe(1))
    useSessao.setState({ conta: bia })
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    for (const filtro of ['todas', 'novas&limite=1', 'favoritas&limite=1']) await responder(LISTA + filtro, 200, lista([vaga(1)], 9))
    await responder(`${LISTA}com_nota&limite=1`, 500)
    expect(loja()).toMatchObject(limpa)
    expect(loja().totais).toEqual({})
    expect(vistasPedidas()).toEqual([])
  })
  it('a marca que esperava a lista da conta anterior não sai em nome da nova', async () => {
    void loja().buscar()
    void loja().abrir(idDe(1))
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    useSessao.setState({ conta: bia })
    for (const filtro of ['todas', 'novas&limite=1', 'favoritas&limite=1', 'com_nota&limite=1']) await responder(LISTA + filtro, 200, lista([]))
    expect(vistasPedidas()).toEqual([])
  })
  it('a marca da conta anterior que chega depois não mexe na nova', async () => {
    await comLista()
    void loja().abrir(idDe(1))
    await responder(abrirVaga(1), 200, completa(1, { nova: true }))
    useSessao.setState({ conta: bia })
    await comLista()
    await responder(vista(1), 204)
    expect(loja().totais.novas).toBe(6)
    expect(loja().itens[0]?.nova).toBe(true)
  })
})
