import { useLoja } from '@/estado/loja'
import { darNota, descartar, devolver, favoritar } from '@/estado/marcas'
import { comAMesmaConta, type Conta, useSessao } from '@/estado/sessao'
import { filtrosDa, useVagas, visiveis } from '@/estado/vagas'
import { completa, idDe, lista, vaga } from './dados-de-vagas'

// Um pedido que ficou no ar em um teste não pode segurar a mesma marca no seguinte: cada teste é de outra conta.
let conta = 0
const modelo: Conta = { id: '', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }
const bia: Conta = { ...modelo, id: 'bia', email: 'bia@exemplo.com' }

type Pendente = { pedido: string; responder(resposta: Response | Error): Promise<void> }
let noAr: Pendente[] = []
const feitos: string[] = []

/** Todo pedido fica no ar até o teste responder: é a ordem das respostas que importa aqui. */
const buscar = vi.fn((url: string, opcoes?: RequestInit) => {
  const pedido = `${opcoes?.method ?? 'GET'} ${url}${opcoes?.body ? ` ${opcoes.body}` : ''}`
  feitos.push(pedido)
  return new Promise<Response>((resolver, recusar) => {
    noAr.push({
      pedido,
      async responder(resposta) {
        if (resposta instanceof Error) recusar(resposta)
        else resolver(resposta)
        await new Promise((pronto) => setTimeout(pronto))
      },
    })
  })
})
const tirar = (pedido: string) => {
  const qual = noAr.find((p) => p.pedido === pedido)
  if (!qual) throw new Error(`${pedido} não está no ar: ${noAr.map((p) => p.pedido).join(' | ')}`)
  noAr = noAr.filter((p) => p !== qual)
  return qual
}
/** Responde o pedido mais antigo que está no ar. */
const responder = (pedido: string, status: number, corpo?: unknown) =>
  tirar(pedido).responder(new Response(corpo === undefined ? null : JSON.stringify(corpo), { status }))
const semResposta = (pedido: string) => tirar(pedido).responder(new TypeError('rede'))

const LISTA = 'GET /v1/jobs?filtro='
const ver = (n: number) => `GET /v1/jobs/${idDe(n)}`
const favorita = (n: number) => `PUT /v1/jobs/${idDe(n)}/favorite`
const desfavorita = (n: number) => `DELETE /v1/jobs/${idDe(n)}/favorite`
const descarta = (n: number) => `PUT /v1/jobs/${idDe(n)}/discard`
const devolve = (n: number) => `DELETE /v1/jobs/${idDe(n)}/discard`
const nota = (n: number, valor: number) => `PUT /v1/jobs/${idDe(n)}/rating {"nota":${valor}}`
const limpa = (n: number) => `DELETE /v1/jobs/${idDe(n)}/rating`

const loja = () => useVagas.getState()
const item = (n: number) => loja().itens.find(({ id }) => id === idDe(n))
const aberta = () => loja().aberta?.vaga
const naTela = () => visiveis().map(({ id }) => id)
const aviso = () => useLoja.getState().aviso
const gravacoes = () => feitos.filter((p) => !p.startsWith('GET'))
const TOTAIS = { todas: 23, novas: 6, favoritas: 3, com_nota: 4 }

/** A lista com três vagas, os quatro números, e a vaga 1 aberta. */
async function comVagaAberta(mais: Parameters<typeof completa>[1] = {}) {
  const { descricao, salario, descartada, candidatura, ...resumo } = completa(1, mais)
  void loja().buscar()
  await responder(`${LISTA}todas`, 200, lista([resumo, vaga(2), vaga(3)], 23, true))
  await responder(`${LISTA}novas&limite=1`, 200, lista([], 6))
  await responder(`${LISTA}favoritas&limite=1`, 200, lista([], 3))
  await responder(`${LISTA}com_nota&limite=1`, 200, lista([], 4))
  void loja().abrir(idDe(1))
  await responder(ver(1), 200, completa(1, mais))
  feitos.length = 0
}

beforeEach(() => {
  useSessao.setState({ situacao: 'dentro', conta: null })
  loja().esquecer()
  useLoja.setState(useLoja.getInitialState(), true)
  noAr = []
  feitos.length = 0
  useSessao.setState({ situacao: 'dentro', conta: { ...modelo, id: String(++conta) } })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('em quais filtros a vaga conta', () => {
  it.each([
    [{}, ['todas']],
    [{ nova: true }, ['novas', 'todas']],
    [{ favorita: true }, ['todas', 'favoritas']],
    [{ nota: 1 }, ['todas', 'com_nota']],
    [{ nova: true, favorita: true, nota: 10 }, ['novas', 'todas', 'favoritas', 'com_nota']],
  ])('%o conta em %o', (mais, filtros) => {
    expect(filtrosDa(vaga(1, mais), false)).toEqual(filtros)
    expect(filtrosDa(vaga(1, mais), true)).toEqual([])
  })
})

describe('favoritar', () => {
  it('muda na hora no cartão, na vaga aberta e no número; o aviso só vem quando a API confirma', async () => {
    await comVagaAberta()
    expect(favoritar(idDe(1), true)).toBe(true)
    expect(item(1)?.favorita).toBe(true)
    expect(aberta()?.favorita).toBe(true)
    expect(loja().totais).toEqual({ ...TOTAIS, favoritas: 4 })
    expect(aviso()).toBeNull()
    await responder(favorita(1), 204)
    expect(aviso()?.texto).toBe('Vaga favoritada')
    aviso()?.desfazer?.()
    expect(item(1)?.favorita).toBe(false)
    await responder(desfavorita(1), 204)
    expect(loja().totais).toEqual(TOTAIS)
    expect(gravacoes()).toEqual([favorita(1), desfavorita(1)])
  })
  it('desfavoritar não avisa e tira o aviso que oferecia desfazer', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    await responder(favorita(1), 204)
    favoritar(idDe(1), false)
    expect(aviso()).toBeNull()
    await responder(desfavorita(1), 204)
    expect(aviso()).toBeNull()
  })
  it('desfavoritar no filtro Favoritas deixa o cartão até recarregar', async () => {
    await comVagaAberta({ favorita: true })
    void loja().filtrar('favoritas')
    await responder(`${LISTA}favoritas`, 200, lista([vaga(1, { favorita: true })], 3))
    favoritar(idDe(1), false)
    await responder(desfavorita(1), 204)
    expect(naTela()).toEqual([idDe(1)])
    expect(loja().totais.favoritas).toBe(2)
  })
  it.each([
    [true, favorita(1), 'Não deu para favoritar. Tente de novo.'],
    [false, desfavorita(1), 'Não deu para tirar das favoritas. Tente de novo.'],
  ])('a recusa volta ao que estava e avisa (%s)', async (valor, pedido, texto) => {
    await comVagaAberta({ favorita: !valor })
    favoritar(idDe(1), valor)
    await responder(pedido, 500)
    expect(item(1)?.favorita).toBe(!valor)
    expect(aberta()?.favorita).toBe(!valor)
    expect(loja().totais).toEqual(TOTAIS)
    expect(aviso()).toMatchObject({ texto, erro: true })
    expect(aviso()?.desfazer).toBeUndefined()
    expect(noAr).toEqual([])
  })
  it('sem internet, nada muda e nenhum pedido sai', async () => {
    await comVagaAberta()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(favoritar(idDe(1), true)).toBe(false)
    expect(item(1)?.favorita).toBe(false)
    expect(loja().totais).toEqual(TOTAIS)
    expect(feitos).toEqual([])
    expect(aviso()).toMatchObject({ texto: 'Você está sem internet. Nada mudou.', erro: true })
  })
  it('a vaga que não existe mais sai da lista e fecha', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    await responder(favorita(1), 404)
    expect(naTela()).toEqual([idDe(2), idDe(3)])
    expect(loja().totais).toEqual({ ...TOTAIS, todas: 22 })
    expect(loja().aberta).toMatchObject({ situacao: 'nao-existe', vaga: null })
    expect(aviso()?.texto).toBe('Esta vaga não existe mais.')
  })
  it('número desconhecido continua sem número, e nenhum fica abaixo de zero', async () => {
    await comVagaAberta({ favorita: true, nota: 3 })
    useVagas.setState({ totais: { todas: 1, favoritas: 0 } })
    favoritar(idDe(1), false)
    darNota(idDe(1), null)
    expect(loja().totais).toEqual({ todas: 1, favoritas: 0 })
  })
})

describe('vale a última intenção', () => {
  it('um pedido por vez: o valor novo espera o que está no ar', async () => {
    await comVagaAberta()
    darNota(idDe(1), 7)
    darNota(idDe(1), 8)
    darNota(idDe(1), 9)
    expect(gravacoes()).toEqual([nota(1, 7)])
    expect(item(1)?.nota).toBe(9)
    await responder(nota(1, 7), 204)
    // O 8 já não importa.
    expect(gravacoes()).toEqual([nota(1, 7), nota(1, 9)])
    await responder(nota(1, 9), 204)
    expect(item(1)?.nota).toBe(9)
    expect(loja().totais.com_nota).toBe(5)
  })
  it('favoritou e desistiu com o pedido no ar: os dois vão, e não há o que desfazer', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    favoritar(idDe(1), false)
    await responder(favorita(1), 204)
    await responder(desfavorita(1), 204)
    expect(item(1)?.favorita).toBe(false)
    expect(aviso()).toBeNull()
  })
  it('desmarcou e marcou de novo com o pedido no ar: já era favorita, então não avisa', async () => {
    await comVagaAberta({ favorita: true })
    favoritar(idDe(1), false)
    favoritar(idDe(1), true)
    await responder(desfavorita(1), 204)
    await responder(favorita(1), 204)
    expect(item(1)?.favorita).toBe(true)
    expect(aviso()).toBeNull()
    expect(loja().totais).toEqual(TOTAIS)
  })
  it('se o primeiro é recusado, o valor novo ainda vai; se ele também falha, volta ao que a API tem', async () => {
    await comVagaAberta({ nota: 2 })
    darNota(idDe(1), 7)
    darNota(idDe(1), 8)
    await responder(nota(1, 7), 500)
    expect(aviso()).toBeNull()
    expect(item(1)?.nota).toBe(8)
    await responder(nota(1, 8), 500)
    expect(item(1)?.nota).toBe(2)
    expect(aviso()?.texto).toBe('Não deu para salvar a nota. Tente de novo.')
  })
  it('sem resposta, voltar ao valor de antes ainda precisa ir: a API pode ter gravado', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    favoritar(idDe(1), false)
    await semResposta(favorita(1))
    expect(gravacoes()).toEqual([favorita(1), desfavorita(1)])
    await responder(desfavorita(1), 204)
    expect(noAr).toEqual([])
  })
  it('marcas diferentes e vagas diferentes não esperam uma pela outra', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    darNota(idDe(1), 5)
    favoritar(idDe(2), true)
    expect(gravacoes()).toEqual([favorita(1), nota(1, 5), favorita(2)])
  })
})

describe('sem resposta', () => {
  it('volta, avisa e lê a vaga: se tinha gravado, vale o gravado e o aviso sai', async () => {
    await comVagaAberta({ nota: 4 })
    darNota(idDe(1), null)
    await semResposta(limpa(1))
    expect(item(1)?.nota).toBe(4)
    expect(aviso()?.texto).toBe('Não deu para salvar a nota. Tente de novo.')
    await responder(ver(1), 200, completa(1, { nota: null }))
    expect(item(1)?.nota).toBeNull()
    expect(loja().totais.com_nota).toBe(3)
    expect(aviso()).toBeNull()
  })
  it('não tinha gravado: fica como estava, com o aviso', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    await semResposta(favorita(1))
    await responder(ver(1), 200, completa(1))
    expect(item(1)?.favorita).toBe(false)
    expect(aviso()?.texto).toBe('Não deu para favoritar. Tente de novo.')
    expect(noAr).toEqual([])
  })
  it('a leitura também falhou: lê uma vez só', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    await semResposta(favorita(1))
    await semResposta(ver(1))
    expect(item(1)?.favorita).toBe(false)
    expect(noAr).toEqual([])
  })
  it('a pessoa tentou de novo durante a leitura: vale o toque dela', async () => {
    await comVagaAberta()
    darNota(idDe(1), 8)
    await semResposta(nota(1, 8))
    darNota(idDe(1), 9)
    await responder(ver(1), 200, completa(1, { nota: 8 }))
    expect(item(1)?.nota).toBe(9)
    await responder(nota(1, 9), 204)
    expect(item(1)?.nota).toBe(9)
  })
})

describe('descartar', () => {
  it('some dos quatro números e da tela, e desfazer devolve ao mesmo lugar', async () => {
    await comVagaAberta({ favorita: true, nota: 8 })
    const aoDesfazer = vi.fn()
    descartar(idDe(1), { focar: true, aoDesfazer })
    expect(naTela()).toEqual([idDe(2), idDe(3)])
    expect(loja().totais).toEqual({ todas: 22, novas: 6, favoritas: 2, com_nota: 3 })
    expect(aviso()).toBeNull()
    await responder(descarta(1), 204)
    expect(aviso()).toMatchObject({ texto: 'Vaga descartada', focar: true })
    aviso()?.desfazer?.()
    expect(aoDesfazer).toHaveBeenCalledOnce()
    expect(naTela()).toEqual([idDe(1), idDe(2), idDe(3)])
    await responder(devolve(1), 204)
    expect(loja().totais).toEqual(TOTAIS)
    expect(noAr).toEqual([])
  })
  it('"Mostrar mais" continua da última recebida, mesmo descartada', async () => {
    await comVagaAberta()
    descartar(idDe(3))
    await responder(descarta(3), 204)
    void loja().mostrarMais()
    await responder(`${LISTA}todas&depois=${idDe(3)}`, 200, lista([vaga(4)], 22))
    expect(naTela()).toEqual([idDe(1), idDe(2), idDe(4)])
    devolver(idDe(3))
    expect(naTela()).toEqual([idDe(1), idDe(2), idDe(3), idDe(4)])
  })
  it('falhou: o cartão volta e avisa', async () => {
    await comVagaAberta()
    descartar(idDe(1))
    await responder(descarta(1), 500)
    expect(naTela()).toEqual([idDe(1), idDe(2), idDe(3)])
    expect(loja().totais).toEqual(TOTAIS)
    expect(aviso()).toMatchObject({ texto: 'Não deu para descartar. Tente de novo.', erro: true })
    expect(aviso()?.desfazer).toBeUndefined()
  })
  it('a que já é candidatura não volta para a lista', async () => {
    await comVagaAberta()
    descartar(idDe(1))
    await responder(descarta(1), 409)
    expect(naTela()).toEqual([idDe(2), idDe(3)])
    expect(aviso()).toMatchObject({ texto: 'Esta vaga já está em Candidaturas.', erro: true })
  })
  it('desfazer que falha, ou sem internet, oferece o botão de novo: não há outro caminho até a vaga', async () => {
    await comVagaAberta()
    descartar(idDe(1))
    await responder(descarta(1), 204)
    const naRede = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    aviso()?.desfazer?.()
    expect(aviso()?.texto).toBe('Você está sem internet. Nada mudou.')
    expect(naTela()).toEqual([idDe(2), idDe(3)])
    naRede.mockReturnValue(true)
    aviso()?.desfazer?.()
    await responder(devolve(1), 500)
    expect(naTela()).toEqual([idDe(2), idDe(3)])
    expect(aviso()?.texto).toBe('Não deu para desfazer. Tente de novo.')
    aviso()?.desfazer?.()
    await responder(devolve(1), 204)
    expect(naTela()).toEqual([idDe(1), idDe(2), idDe(3)])
  })
  it('desfazer uma vaga que não está na lista carregada pede a lista de novo', async () => {
    await comVagaAberta()
    descartar(idDe(1))
    await responder(descarta(1), 204)
    loja().fechar()
    void loja().filtrar('com_nota')
    await responder(`${LISTA}com_nota`, 200, lista([vaga(5, { nota: 5 })], 4))
    aviso()?.desfazer?.()
    await responder(devolve(1), 204)
    expect(feitos).toContain(`${LISTA}todas&limite=1`)
    await responder(`${LISTA}com_nota`, 200, lista([vaga(5, { nota: 5 })], 4))
    await responder(`${LISTA}todas&limite=1`, 200, lista([], 23, true))
    expect(loja().totais.todas).toBe(23)
  })
  it('a descartada aberta pelo endereço dá para devolver, e a lista vem de novo com ela', async () => {
    void loja().abrir(idDe(9))
    await responder(ver(9), 200, completa(9, { descartada: true }))
    expect(loja().foraDaLista).toEqual([idDe(9)])
    devolver(idDe(9))
    expect(aberta()?.descartada).toBe(false)
    await responder(devolve(9), 204)
    await responder(`${LISTA}todas`, 200, lista([vaga(9)]))
    expect(naTela()).toEqual([idDe(9)])
  })
  it('a nova descartada antes de a API saber que foi vista não é tirada duas vezes do número', async () => {
    await comVagaAberta({ nova: true })
    descartar(idDe(1))
    expect(loja().totais.novas).toBe(5)
    await responder(`PUT /v1/jobs/${idDe(1)}/seen`, 204)
    expect(loja().totais.novas).toBe(5)
    await responder(descarta(1), 204)
    aviso()?.desfazer?.()
    // Volta, mas já vista.
    expect(loja().totais).toMatchObject({ todas: 23, novas: 5 })
  })
})

describe('leitura e marca ao mesmo tempo', () => {
  it('a lista pedida antes da marca não vale: lê de novo depois de gravar', async () => {
    await comVagaAberta()
    void loja().buscar()
    favoritar(idDe(1), true)
    await responder(`${LISTA}todas`, 200, lista([vaga(1), vaga(2)], 23))
    await responder(`${LISTA}favoritas&limite=1`, 200, lista([], 3))
    expect(item(1)?.favorita).toBe(true)
    expect(loja().totais.favoritas).toBe(4)
    expect(noAr.map((p) => p.pedido)).not.toContain(`${LISTA}todas`)
    await responder(favorita(1), 204)
    await responder(`${LISTA}todas`, 200, lista([vaga(1, { favorita: true })], 23))
    await responder(`${LISTA}favoritas&limite=1`, 200, lista([], 4))
    expect(item(1)?.favorita).toBe(true)
    expect(loja().totais.favoritas).toBe(4)
  })
  it('a lista pedida com a marca no ar espera ela gravar', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    void loja().filtrar('favoritas')
    expect(feitos).toEqual([favorita(1)])
    await responder(favorita(1), 204)
    expect(feitos).toEqual([favorita(1), `${LISTA}favoritas`])
  })
  it('abrir a mesma vaga espera a marca dela; abrir outra não espera', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    void loja().abrir(idDe(2))
    expect(feitos).toContain(ver(2))
    void loja().abrir(idDe(1))
    expect(feitos).not.toContain(ver(1))
    await responder(favorita(1), 204)
    expect(feitos).toContain(ver(1))
  })
})

describe('conta', () => {
  it('a resposta que chega depois da troca de conta não muda nada nem avisa', async () => {
    await comVagaAberta()
    descartar(idDe(1))
    useSessao.setState({ conta: bia })
    await responder(descarta(1), 204)
    expect(aviso()).toBeNull()
    expect(loja()).toMatchObject({ itens: [], foraDaLista: [], totais: {} })
  })
  it('a marca de quem saiu não segura a de quem entrou', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    useSessao.setState({ conta: bia })
    await comVagaAberta()
    favoritar(idDe(1), true)
    expect(gravacoes()).toEqual([favorita(1)])
  })
  it('a leitura que esperava a marca não sai em nome da conta nova', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    void comAMesmaConta(() => loja().filtrar('favoritas'))
    useSessao.setState({ conta: bia })
    await responder(favorita(1), 204)
    expect(feitos).toEqual([favorita(1)])
  })
  it('o "Desfazer" some com a conta', async () => {
    await comVagaAberta()
    descartar(idDe(1))
    await responder(descarta(1), 204)
    useSessao.setState({ conta: bia })
    expect(aviso()).toBeNull()
  })
  it('a sessão que acabou não gera aviso', async () => {
    await comVagaAberta()
    favoritar(idDe(1), true)
    await responder(favorita(1), 401)
    expect(aviso()).toBeNull()
    expect(feitos.at(-1)).toBe('GET /v1/account')
  })
})
