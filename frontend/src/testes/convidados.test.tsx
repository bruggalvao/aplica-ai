import { act, fireEvent, render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '@/App'
import { pedir } from '@/estado/acesso'
import { useConvidados } from '@/estado/convidados'
import { useLoja } from '@/estado/loja'
import { type Conta, useSessao } from '@/estado/sessao'
import { NUNCA_SALVO } from './dados-de-perfil'
import { SEM_VAGAS } from './dados-de-vagas'

const dono: Conta = { id: '1', email: 'marina@exemplo.com', dono: true, criada_em: '2026-12-14T00:00:00Z' }
const convidado: Conta = { id: '2', email: 'joao@exemplo.com', dono: false, criada_em: '2026-12-15T00:00:00Z' }
const convite = { id: 'c1', email: 'lia@exemplo.com', criado_em: '2026-12-22T17:10:00Z', expira_em: '2026-12-23T17:10:00Z' }
/** Como a API manda cada pessoa na lista. */
const pessoa = (conta: Conta, bloqueada = false) => ({ ...conta, bloqueada })
const lista = { pessoas: [pessoa(dono), pessoa(convidado)], convites: [convite] }
const comBloqueado = { ...lista, pessoas: [pessoa(dono), pessoa(convidado, true)] }

type Simulada = () => Response | Promise<Response>
const json =
  (status: number, corpo?: unknown): Simulada =>
  () =>
    new Response(corpo === undefined ? null : JSON.stringify(corpo), { status })
/** Uma resposta que só chega quando o teste mandar. */
const adiada = () => {
  let entregar = (_: Response) => {}
  const resposta = new Promise<Response>((resolver) => {
    entregar = resolver
  })
  return { simulada: () => resposta, responder: (status: number, corpo?: unknown) => entregar(json(status, corpo)() as Response) }
}

const buscar = vi.fn<typeof fetch>()
const api = new Map<string, Simulada[]>()
const semSimulacao: string[] = []
/** Cada pedido ("MÉTODO /rota") responde em ordem; a última resposta se repete. */
const simular = (pedido: string, ...respostas: Simulada[]) => api.set(pedido, respostas)

const pedidos = (pedido: string) => buscar.mock.calls.filter(([url, opcoes]) => `${opcoes?.method ?? 'GET'} ${String(url)}` === pedido)

const inicial = useSessao.getState()

beforeAll(() => {
  Element.prototype.scrollTo = () => {}
  Element.prototype.scrollIntoView = () => {}
  // O aviso do portal usa popover, que o jsdom não tem.
  HTMLElement.prototype.showPopover = () => {}
  HTMLElement.prototype.hidePopover = () => {}
  // O jsdom não abre <dialog>. Foco, Esc e toque fora de verdade ficam nos testes de tela.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  useSessao.setState(inicial, true)
  useConvidados.getState().esquecer()
  useLoja.setState({ aviso: null })
  history.replaceState(null, '', '/')
  api.clear()
  simular('GET /v1/profile', json(200, NUNCA_SALVO))
  simular('GET /v1/roles', json(200, { cargos: [] }))
  for (const [endereco, vazia] of SEM_VAGAS) simular(`GET ${endereco}`, json(200, vazia))
  semSimulacao.length = 0
  localStorage.clear()
  sessionStorage.clear()
  buscar.mockReset()
  buscar.mockImplementation(async (url, opcoes) => {
    const pedido = `${opcoes?.method ?? 'GET'} ${String(url)}`
    const fila = api.get(pedido)
    if (!fila) {
      semSimulacao.push(pedido)
      throw new TypeError('pedido não simulado')
    }
    const resposta = fila.length > 1 ? fila.shift() : fila[0]
    return (resposta as Simulada)()
  })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'clipboard')
  expect(semSimulacao).toEqual([])
})

describe('pedidos além do POST', () => {
  it('um DELETE com 204 deu certo', async () => {
    simular('DELETE /v1/invites/c1', json(204))
    await expect(pedir('DELETE', '/v1/invites/c1')).resolves.toEqual({ tipo: 'ok', dados: null })
  })
  it('um PUT com 204 deu certo', async () => {
    simular('PUT /v1/guests/2/block', json(204))
    await expect(pedir('PUT', '/v1/guests/2/block')).resolves.toEqual({ tipo: 'ok', dados: null })
  })
  it('um GET não manda corpo', async () => {
    simular('GET /v1/guests', json(200, lista))
    await expect(pedir('GET', '/v1/guests')).resolves.toEqual({ tipo: 'ok', dados: lista })
    expect(buscar.mock.calls[0]?.[1]).not.toHaveProperty('body')
    expect(buscar.mock.calls[0]?.[1]).not.toHaveProperty('headers')
  })
  it.each([
    ['POST', 201],
    ['POST', 204],
    ['GET', 204],
    ['DELETE', 200],
    ['PUT', 200],
  ] as const)('um %s com %i e sem corpo fica sem resposta', async (metodo, status) => {
    simular(`${metodo} /v1/guests`, json(status))
    await expect(pedir(metodo, '/v1/guests')).resolves.toEqual({ tipo: 'sem-resposta' })
  })
})

describe('a lista de convidados na memória', () => {
  const guardada = () => {
    const { situacao, pessoas, convites } = useConvidados.getState()
    return { situacao, pessoas, convites }
  }
  const vazia = { situacao: 'carregando', pessoas: [], convites: [] }

  it('uma resposta velha não apaga a nova', async () => {
    const velha = adiada()
    simular('GET /v1/guests', velha.simulada, json(200, lista))
    const primeira = useConvidados.getState().buscar()
    await useConvidados.getState().buscar()
    velha.responder(200, { pessoas: [dono], convites: [] })
    await primeira
    expect(guardada()).toEqual({ situacao: 'pronta', ...lista })
  })
  it('uma falha depois da lista pronta vira erro, e buscar de novo mostra que está carregando', async () => {
    simular('GET /v1/guests', json(200, lista), json(500), json(200, lista))
    await useConvidados.getState().buscar()
    await useConvidados.getState().buscar()
    expect(useConvidados.getState().situacao).toBe('erro')
    const nova = useConvidados.getState().buscar()
    expect(useConvidados.getState().situacao).toBe('carregando')
    await nova
    expect(guardada()).toEqual({ situacao: 'pronta', ...lista })
  })
  it('trocar de conta zera a lista, e uma resposta atrasada não a devolve', async () => {
    const atrasada = adiada()
    simular('GET /v1/guests', json(200, lista), atrasada.simulada)
    act(() => useSessao.getState().definirConta(dono))
    await useConvidados.getState().buscar()
    const pendente = useConvidados.getState().buscar()
    act(() => useSessao.getState().definirConta(convidado))
    expect(guardada()).toEqual(vazia)
    atrasada.responder(200, lista)
    await pendente
    expect(guardada()).toEqual(vazia)
  })
})

const entrarComo = (conta: Conta, endereco = '/') => {
  simular('GET /v1/account', json(200, conta))
  history.replaceState(null, '', endereco)
  return render(<App />)
}
const irPara = (endereco: string) =>
  act(() => {
    history.replaceState(null, '', endereco)
    dispatchEvent(new HashChangeEvent('hashchange'))
  })
const LENTO = { timeout: 5000 }
const navegacao = (name: string) => screen.findByRole('navigation', { name }, LENTO)
const titulo = (name: string) => screen.findByRole('heading', { name }, LENTO)
const semRede: Simulada = () => Promise.reject(new TypeError('rede'))
const problema = (status: number, detail: string, mais?: object) => json(status, { status, detail, ...mais })
const semInternet = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
const copiadora = (writeText: ((texto: string) => Promise<void>) | null) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: writeText ? { writeText } : undefined })

const LINK = 'http://localhost:3000/#convite/codigo-de-teste'
const novo = { ...convite, link: LINK }
const soEu = { pessoas: [pessoa(dono)], convites: [] }
const semConvites = { ...lista, convites: [] }

/** O dono na tela, já com o formulário desenhado. */
const abrirTela = async (...listas: Simulada[]) => {
  simular('GET /v1/guests', ...(listas.length ? listas : [json(200, lista)]))
  entrarComo(dono, '/#convidados')
  await titulo('Convidar alguém')
}
const campoEmail = () => screen.getByRole('textbox', { name: 'E-mail da pessoa' })
const gerar = async (email = 'lia@exemplo.com') => {
  fireEvent.change(campoEmail(), { target: { value: email } })
  await userEvent.click(screen.getByRole('button', { name: 'Gerar convite' }))
}
const botaoCancelar = () => screen.findByRole('button', { name: 'Cancelar convite: lia@exemplo.com' })
/** Avança só o relógio que separa um toque duplo de duas ações, sem espera de verdade. Uma vez por teste. */
const passarToqueDuplo = () => {
  const agora = performance.now.bind(performance)
  vi.spyOn(performance, 'now').mockImplementation(() => agora() + 500)
}
/** Toca, espera a resposta e toca de novo no mesmo instante: o relógio parado tira do teste a velocidade do computador. */
const tocarDeNovoComAResposta = async (alvo: HTMLElement) => {
  vi.spyOn(performance, 'now').mockReturnValue(performance.now())
  fireEvent.click(alvo)
  expect(alvo).toBeDisabled()
  await waitFor(() => expect(alvo).toBeEnabled())
  await act(async () => void fireEvent.click(alvo))
}
/** Tudo o que ficou guardado fora do componente. */
const guardado = () => JSON.stringify([useConvidados.getState(), { ...localStorage }, { ...sessionStorage }, useLoja.getState().aviso, location.href])

describe('quem vê a tela Convidados', () => {
  it('o dono acha a tela na lateral e nas abas', async () => {
    entrarComo(dono, '/#perfil')
    const lateral = await navegacao('Principal')
    expect(within(lateral).getByRole('link', { name: 'Convidados' })).toHaveAttribute('href', '#convidados')
    expect(within(await navegacao('Abas')).getByRole('link', { name: 'Convidados' })).toHaveAttribute('href', '#convidados')
  })
  it('o convidado não acha a tela em lugar nenhum', async () => {
    entrarComo(convidado, '/#perfil')
    const abas = await navegacao('Abas')
    expect(within(abas).queryByRole('link', { name: 'Convidados' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Convidados' })).not.toBeInTheDocument()
  })
  it('#convidados leva o convidado para as Vagas, sem desenhar a tela nem pedir a lista', async () => {
    entrarComo(convidado, '/#convidados')
    const lateral = await navegacao('Principal')
    expect(within(lateral).getByRole('link', { name: 'Vagas' })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByRole('heading', { level: 1, name: 'Vagas' })).toBeInTheDocument()
    expect(location.hash).toBe('#vagas')
    expect(screen.queryByRole('heading', { name: 'Convidar alguém' })).not.toBeInTheDocument()
    expect(pedidos('GET /v1/guests')).toHaveLength(0)
  })
  it('a tela marca a lateral no computador e a aba no celular, e resume a lista no topo', async () => {
    await abrirTela()
    const lateral = await navegacao('Principal')
    expect(within(lateral).getByRole('link', { name: 'Convidados' })).toHaveAttribute('aria-current', 'page')
    expect(within(await navegacao('Abas')).getByRole('link', { name: 'Convidados' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { level: 1, name: 'Convidados' })).toBeInTheDocument()
    expect(await screen.findByText('2 pessoas, 1 convite pendente')).toBeInTheDocument()
  })
})

describe('as listas', () => {
  it('mostra o lugar da lista enquanto ela não chega', async () => {
    const atrasada = adiada()
    await abrirTela(atrasada.simulada)
    expect(screen.getByRole('status', { name: 'Carregando a lista' })).toBeInTheDocument()
    await act(async () => atrasada.responder(200, lista))
    expect(screen.getByRole('heading', { name: 'Pessoas' })).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Carregando a lista' })).not.toBeInTheDocument()
  })
  it('mostra até quando o convite vale e quem já entra, sem botão no dono', async () => {
    const amanha = new Date()
    amanha.setDate(amanha.getDate() + 1)
    amanha.setHours(14, 10, 0, 0)
    await abrirTela(json(200, { ...lista, convites: [{ ...convite, expira_em: amanha.toISOString() }] }))
    expect(await screen.findByText('Vale até amanhã, às 14h10')).toBeInTheDocument()
    const pessoas = screen.getByRole('list', { name: 'Pessoas' })
    expect(within(pessoas).getByText('Você, dono do app')).toBeInTheDocument()
    expect(within(pessoas).getByText('Pode entrar')).toBeInTheDocument()
    const [linhaDoDono, linhaDoConvidado] = within(pessoas).getAllByRole('listitem')
    expect(within(linhaDoDono as HTMLElement).queryByRole('button')).not.toBeInTheDocument()
    expect(within(linhaDoConvidado as HTMLElement).getByRole('button', { name: 'Bloquear: joao@exemplo.com' })).toBeInTheDocument()
  })
  it('sem convite pendente não há cartão de convites', async () => {
    await abrirTela(json(200, soEu))
    expect(await screen.findByText('Só você')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Convites pendentes' })).not.toBeInTheDocument()
  })
  it('a falha avisa e deixa tentar de novo, com o formulário no lugar', async () => {
    await abrirTela(json(500), json(200, lista))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para carregar a lista.')
    expect(campoEmail()).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await titulo('Pessoas')).toBeInTheDocument()
  })
  it('a sessão que acabou leva para a tela de entrar', async () => {
    simular('GET /v1/guests', json(401))
    simular('GET /v1/account', json(200, dono), json(401))
    history.replaceState(null, '', '/#convidados')
    render(<App />)
    expect(await titulo('Entrar')).toBeInTheDocument()
  })
})

describe('gerar um convite', () => {
  it('mostra o link uma vez, com o foco no cartão, e não o guarda em lugar nenhum', async () => {
    simular('POST /v1/invites', json(201, novo))
    await abrirTela(json(200, semConvites), json(200, lista))
    await gerar('  Lia@Exemplo.com ')
    expect(await titulo('Convite pronto')).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveValue(LINK)
    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveAttribute('readonly')
    expect(screen.getByText('Mande para lia@exemplo.com. Vale por 24 horas e uma vez só. O link só aparece agora.')).toBeInTheDocument()
    expect(JSON.parse(String(pedidos('POST /v1/invites')[0]?.[1]?.body))).toEqual({ email: 'Lia@Exemplo.com' })
    expect(await botaoCancelar()).toBeInTheDocument()
    expect(guardado()).not.toContain('codigo-de-teste')
  })
  it('o link some ao convidar outra pessoa, com o foco de volta no e-mail vazio', async () => {
    simular('POST /v1/invites', json(201, novo))
    await abrirTela()
    await gerar()
    await userEvent.click(await screen.findByRole('button', { name: 'Convidar outra pessoa' }))
    expect(campoEmail()).toHaveValue('')
    expect(campoEmail()).toHaveFocus()
    expect(screen.queryByRole('textbox', { name: 'Link' })).not.toBeInTheDocument()
  })
  it('o link some ao sair da tela e voltar', async () => {
    simular('POST /v1/invites', json(201, novo))
    await abrirTela()
    await gerar()
    await titulo('Convite pronto')
    irPara('/#vagas')
    // A tela sai com uma animação curta: espera ela ir embora.
    await waitForElementToBeRemoved(() => screen.queryByRole('heading', { name: 'Convite pronto' }), LENTO)
    irPara('/#convidados')
    expect(await titulo('Convidar alguém')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Convite pronto' })).not.toBeInTheDocument()
  })
  it('o mesmo e-mail de novo mostra o último link', async () => {
    const segundo = { ...novo, id: 'c2', link: 'http://localhost:3000/#convite/segundo' }
    simular('POST /v1/invites', json(201, novo), json(201, segundo))
    await abrirTela()
    await gerar()
    await userEvent.click(await screen.findByRole('button', { name: 'Convidar outra pessoa' }))
    await gerar()
    expect(await screen.findByRole('textbox', { name: 'Link' })).toHaveValue(segundo.link)
  })
  it.each([
    ['o e-mail já tem conta', 409, 'Este e-mail já tem conta. Nenhum convite foi gerado.', {}, 'Este e-mail já tem conta. Nenhum convite foi gerado.'],
    ['o e-mail não é válido', 422, 'Confira os campos.', { campos: [{ campo: 'email', mensagem: 'Este e-mail não é válido.' }] }, 'Este e-mail não é válido.'],
  ])('quando %s, o campo avisa e o e-mail digitado fica', async (_, status, detail, mais, mensagem) => {
    simular('POST /v1/invites', problema(status, detail, mais))
    await abrirTela()
    await gerar('carla@exemplo.com')
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem)
    expect(campoEmail()).toHaveAttribute('aria-invalid', 'true')
    expect(campoEmail()).toHaveValue('carla@exemplo.com')
    expect(screen.queryByRole('heading', { name: 'Convite pronto' })).not.toBeInTheDocument()
  })
  it.each([403, 500])('com %i avisa sem culpar o campo nem recarregar a sessão', async (status) => {
    simular('POST /v1/invites', problema(status, 'detalhe que não é para a tela'))
    await abrirTela()
    await gerar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo em instantes.')
    expect(campoEmail()).not.toHaveAttribute('aria-invalid')
    expect(campoEmail()).toHaveValue('lia@exemplo.com')
    expect(pedidos('GET /v1/account')).toHaveLength(1)
  })
  it('sem resposta, não afirma que falhou e confere a lista', async () => {
    simular('POST /v1/invites', semRede)
    await abrirTela(json(200, semConvites), json(200, lista))
    await gerar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para confirmar. Se o convite aparecer na lista, gere de novo para receber o link.')
    expect(await botaoCancelar()).toBeInTheDocument()
    expect(campoEmail()).toHaveValue('lia@exemplo.com')
  })
  it('sem internet, avisa e não pede nada', async () => {
    await abrirTela()
    semInternet()
    await gerar()
    expect(screen.getByRole('alert')).toHaveTextContent('Sem internet. Nenhum convite foi gerado. Tente de novo quando a conexão voltar.')
    expect(pedidos('POST /v1/invites')).toHaveLength(0)
    expect(campoEmail()).toHaveValue('lia@exemplo.com')
  })
  it('dois envios no mesmo instante geram um convite só', async () => {
    const atrasada = adiada()
    simular('POST /v1/invites', atrasada.simulada)
    await abrirTela()
    fireEvent.change(campoEmail(), { target: { value: 'lia@exemplo.com' } })
    const formulario = campoEmail().closest('form') as HTMLFormElement
    act(() => {
      fireEvent.submit(formulario)
      fireEvent.submit(formulario)
    })
    expect(screen.getByRole('button', { name: 'Gerar convite' })).toBeDisabled()
    await act(async () => atrasada.responder(201, novo))
    expect(pedidos('POST /v1/invites')).toHaveLength(1)
  })
  it('um segundo toque logo depois da resposta não gera outro convite', async () => {
    simular('POST /v1/invites', json(500))
    await abrirTela()
    fireEvent.change(campoEmail(), { target: { value: 'lia@exemplo.com' } })
    await tocarDeNovoComAResposta(screen.getByRole('button', { name: 'Gerar convite' }))
    expect(pedidos('POST /v1/invites')).toHaveLength(1)
  })
  it('a resposta que chega depois de trocar de conta não mostra o link nem pede a lista', async () => {
    const atrasada = adiada()
    simular('POST /v1/invites', atrasada.simulada)
    await abrirTela()
    await gerar()
    act(() => useSessao.getState().definirConta(convidado))
    const antes = pedidos('GET /v1/guests').length
    await act(async () => atrasada.responder(201, novo))
    expect(pedidos('GET /v1/guests')).toHaveLength(antes)
    expect(screen.queryByRole('textbox', { name: 'Link' })).not.toBeInTheDocument()
  })
})

describe('copiar o link', () => {
  const comLink = async () => {
    simular('POST /v1/invites', json(201, novo))
    await abrirTela()
    await gerar()
    await titulo('Convite pronto')
  }
  const copiar = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copiar link' })))

  it('copia e diz que copiou', async () => {
    const writeText = vi.fn(async () => {})
    await comLink()
    copiadora(writeText)
    await copiar()
    expect(writeText).toHaveBeenCalledWith(LINK)
    expect(screen.getByText('Copiado')).toBeInTheDocument()
  })
  it.each([
    ['o navegador não tem a área de transferência', null],
    ['o navegador recusa a cópia', () => Promise.reject(new Error('recusado'))],
  ])('quando %s, seleciona o link e ensina a copiar', async (_, writeText) => {
    await comLink()
    copiadora(writeText)
    await copiar()
    expect(screen.getByRole('alert')).toHaveTextContent('Não deu para copiar. Selecione o link e copie.')
    const campo = screen.getByRole<HTMLInputElement>('textbox', { name: 'Link' })
    expect(campo).toHaveFocus()
    expect([campo.selectionStart, campo.selectionEnd]).toEqual([0, LINK.length])
    expect(screen.queryByText('Copiado')).not.toBeInTheDocument()
  })
})

describe('cancelar um convite', () => {
  it('tira o convite da lista, avisa e devolve o foco', async () => {
    simular('DELETE /v1/invites/c1', json(204))
    await abrirTela(json(200, lista), json(200, semConvites))
    await userEvent.click(await botaoCancelar())
    expect(await screen.findAllByText('Convite cancelado')).not.toHaveLength(0)
    expect(screen.queryByRole('heading', { name: 'Convites pendentes' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pessoas' })).toHaveFocus()
  })
  it('apaga da tela o link do convite cancelado', async () => {
    simular('POST /v1/invites', json(201, novo))
    simular('DELETE /v1/invites/c1', json(204))
    await abrirTela(json(200, lista), json(200, lista), json(200, semConvites))
    await gerar()
    await titulo('Convite pronto')
    await userEvent.click(await botaoCancelar())
    expect(await titulo('Convidar alguém')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Link' })).not.toBeInTheDocument()
  })
  it('um convite que já não valia mostra o motivo e atualiza a lista', async () => {
    simular('DELETE /v1/invites/c1', problema(404, 'Este convite não está mais pendente.'))
    await abrirTela(json(200, lista), json(200, semConvites))
    await userEvent.click(await botaoCancelar())
    expect(await screen.findByRole('alert')).toHaveTextContent('Este convite não está mais pendente.')
    expect(screen.queryByRole('button', { name: /Cancelar convite/ })).not.toBeInTheDocument()
  })
  it.each([
    ['sem resposta', semRede, 'Não deu para confirmar. Confira a lista.'],
    ['com um erro do servidor', json(500), 'Algo deu errado. Tente de novo em instantes.'],
  ])('%s, avisa sem dizer que cancelou', async (_, resposta, mensagem) => {
    simular('DELETE /v1/invites/c1', resposta)
    await abrirTela()
    await userEvent.click(await botaoCancelar())
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem)
    expect(await botaoCancelar()).toBeEnabled()
    expect(screen.queryByText('Convite cancelado')).not.toBeInTheDocument()
  })
  it('sem internet, avisa e não pede nada', async () => {
    await abrirTela()
    const botao = await botaoCancelar()
    semInternet()
    await userEvent.click(botao)
    expect(screen.getByRole('alert')).toHaveTextContent('Sem internet. O convite não foi cancelado.')
    expect(pedidos('DELETE /v1/invites/c1')).toHaveLength(0)
  })
  it('um toque duplo cancela uma vez só', async () => {
    const atrasada = adiada()
    simular('DELETE /v1/invites/c1', atrasada.simulada)
    await abrirTela(json(200, lista), json(200, semConvites))
    const botao = await botaoCancelar()
    act(() => {
      fireEvent.click(botao)
      fireEvent.click(botao)
    })
    expect(botao).toBeDisabled()
    await act(async () => atrasada.responder(204))
    expect(pedidos('DELETE /v1/invites/c1')).toHaveLength(1)
  })
  it('um segundo toque logo depois da resposta não pede de novo', async () => {
    simular('DELETE /v1/invites/c1', json(500))
    await abrirTela()
    await tocarDeNovoComAResposta(await botaoCancelar())
    expect(pedidos('DELETE /v1/invites/c1')).toHaveLength(1)
  })
})

const botaoBloquear = () => screen.findByRole('button', { name: 'Bloquear: joao@exemplo.com' })
const botaoDesbloquear = () => screen.findByRole('button', { name: 'Desbloquear: joao@exemplo.com' })
const pergunta = () => screen.getByRole('dialog', { name: 'Bloquear joao@exemplo.com?' })
const tocarEmBloquear = async () => userEvent.click(await botaoBloquear())
const confirmar = () => userEvent.click(within(pergunta()).getByRole('button', { name: 'Bloquear' }))
const tituloDasPessoas = () => screen.getByRole('heading', { name: 'Pessoas' })
const BLOQUEAR = 'PUT /v1/guests/2/block'
const DESBLOQUEAR = 'DELETE /v1/guests/2/block'

describe('bloquear uma pessoa', () => {
  it('pergunta antes, dizendo o que acontece, com o foco em Cancelar e sem pedir nada', async () => {
    await abrirTela()
    await tocarEmBloquear()
    expect(pergunta()).toHaveTextContent('A pessoa perde o acesso, e a busca de vagas dela para. Os dados ficam guardados, e você pode desbloquear depois.')
    expect(within(pergunta()).getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    expect(pedidos(BLOQUEAR)).toHaveLength(0)
  })
  it.each([
    ['Cancelar', () => userEvent.click(within(pergunta()).getByRole('button', { name: 'Cancelar' }))],
    ['a tecla Esc', () => act(async () => void fireEvent(pergunta(), new Event('cancel', { cancelable: true })))],
    ['um toque fora', () => userEvent.click(pergunta().firstElementChild as Element)],
  ])('%s fecha sem pedir nada e devolve o foco ao botão', async (_, desistir) => {
    await abrirTela()
    await tocarEmBloquear()
    await desistir()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await botaoBloquear()).toHaveFocus()
    expect(pedidos(BLOQUEAR)).toHaveLength(0)
  })
  it('bloqueia, atualiza a lista, avisa e põe o foco em Pessoas', async () => {
    simular(BLOQUEAR, json(204))
    await abrirTela(json(200, lista), json(200, comBloqueado))
    await tocarEmBloquear()
    await confirmar()
    expect(await botaoDesbloquear()).toBeEnabled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Pessoas' })).getByText('Acesso bloqueado')).toBeInTheDocument()
    expect(useLoja.getState().aviso?.texto).toBe('Acesso bloqueado')
    expect(tituloDasPessoas()).toHaveFocus()
    expect(pedidos(BLOQUEAR)).toHaveLength(1)
    expect(pedidos(BLOQUEAR)[0]?.[1]).not.toHaveProperty('body')
  })
  it('dois toques na confirmação bloqueiam uma vez só, e o botão da linha fica travado até a resposta', async () => {
    const atrasada = adiada()
    simular(BLOQUEAR, atrasada.simulada)
    await abrirTela(json(200, lista), json(200, comBloqueado))
    await tocarEmBloquear()
    const botao = within(pergunta()).getByRole('button', { name: 'Bloquear' })
    act(() => {
      fireEvent.click(botao)
      fireEvent.click(botao)
    })
    expect(await botaoBloquear()).toBeDisabled()
    await act(async () => atrasada.responder(204))
    expect(pedidos(BLOQUEAR)).toHaveLength(1)
    expect(await botaoDesbloquear()).toBeEnabled()
  })
  it('desbloqueia com um toque, sem perguntar', async () => {
    simular(DESBLOQUEAR, json(204))
    await abrirTela(json(200, comBloqueado), json(200, lista))
    await userEvent.click(await botaoDesbloquear())
    expect(await botaoBloquear()).toBeEnabled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(useLoja.getState().aviso?.texto).toBe('Acesso liberado')
    expect(tituloDasPessoas()).toHaveFocus()
    expect(pedidos(DESBLOQUEAR)).toHaveLength(1)
  })
  it('dois toques em Desbloquear pedem uma vez só', async () => {
    const atrasada = adiada()
    simular(DESBLOQUEAR, atrasada.simulada)
    await abrirTela(json(200, comBloqueado), json(200, lista))
    const botao = await botaoDesbloquear()
    act(() => {
      fireEvent.click(botao)
      fireEvent.click(botao)
    })
    expect(botao).toBeDisabled()
    await act(async () => atrasada.responder(204))
    expect(pedidos(DESBLOQUEAR)).toHaveLength(1)
  })
  it('um segundo toque em Desbloquear logo depois da resposta não pede de novo', async () => {
    simular(DESBLOQUEAR, json(500))
    await abrirTela(json(200, comBloqueado))
    await tocarDeNovoComAResposta(await botaoDesbloquear())
    expect(pedidos(DESBLOQUEAR)).toHaveLength(1)
  })
  it('a pessoa que saiu da lista mostra o motivo e atualiza a lista', async () => {
    simular(BLOQUEAR, problema(404, 'Esta pessoa não está na lista.'))
    await abrirTela(json(200, lista), json(200, soEu))
    await tocarEmBloquear()
    await confirmar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta pessoa não está na lista.')
    expect(await screen.findByText('Só você')).toBeInTheDocument()
    expect(tituloDasPessoas()).toHaveFocus()
    expect(useLoja.getState().aviso).toBeNull()
  })
  it.each([
    ['sem resposta', semRede, 'Não deu para confirmar. Confira a lista.'],
    ['com um erro do servidor', json(500), 'Algo deu errado. Tente de novo em instantes.'],
  ])('%s, avisa sem dizer que mudou e confere a lista', async (_, resposta, mensagem) => {
    simular(BLOQUEAR, resposta)
    await abrirTela()
    await tocarEmBloquear()
    const antes = pedidos('GET /v1/guests').length
    await confirmar()
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem)
    expect(await botaoBloquear()).toBeEnabled()
    expect(pedidos('GET /v1/guests')).toHaveLength(antes + 1)
    expect(useLoja.getState().aviso).toBeNull()
  })
  it('sem internet, avisa e não pede o bloqueio', async () => {
    await abrirTela()
    await tocarEmBloquear()
    semInternet()
    await confirmar()
    expect(screen.getByRole('alert')).toHaveTextContent('Sem internet. O acesso não foi mudado.')
    expect(pedidos(BLOQUEAR)).toHaveLength(0)
  })
  it('sem internet, avisa e não pede o desbloqueio', async () => {
    await abrirTela(json(200, comBloqueado))
    const botao = await botaoDesbloquear()
    semInternet()
    await userEvent.click(botao)
    expect(screen.getByRole('alert')).toHaveTextContent('Sem internet. O acesso não foi mudado.')
    expect(pedidos(DESBLOQUEAR)).toHaveLength(0)
  })
  it('a sessão que acabou leva para a tela de entrar', async () => {
    simular(BLOQUEAR, json(401))
    await abrirTela()
    simular('GET /v1/account', json(401))
    await tocarEmBloquear()
    await confirmar()
    expect(await titulo('Entrar')).toBeInTheDocument()
  })
  it('a resposta que chega depois de trocar de conta não avisa nem pede a lista', async () => {
    const atrasada = adiada()
    simular(BLOQUEAR, atrasada.simulada)
    await abrirTela()
    await tocarEmBloquear()
    await confirmar()
    act(() => useSessao.getState().definirConta(convidado))
    const antes = pedidos('GET /v1/guests').length
    await act(async () => atrasada.responder(204))
    expect(pedidos('GET /v1/guests')).toHaveLength(antes)
    expect(useLoja.getState().aviso).toBeNull()
  })
})

describe('link de nova senha', () => {
  const ROTA = 'POST /v1/guests/2/password-reset'
  const LINK_DE_SENHA = 'http://localhost:3000/#nova-senha/codigo-de-senha'
  const feito = { link: LINK_DE_SENHA, expira_em: '2026-12-22T18:10:00Z' }
  const PRONTO = 'Link de nova senha pronto'
  const botaoDoLink = () => screen.findByRole('button', { name: 'Link de nova senha: joao@exemplo.com' })
  const gerarLink = async () => userEvent.click(await botaoDoLink())
  const campoDoLink = () => screen.queryByRole('textbox', { name: 'Link' })

  it('mostra o link uma vez, com o foco no cartão, e não o guarda em lugar nenhum', async () => {
    simular(ROTA, json(201, feito))
    await abrirTela()
    await gerarLink()
    expect(await titulo(PRONTO)).toHaveFocus()
    expect(campoDoLink()).toHaveValue(LINK_DE_SENHA)
    expect(screen.getByText('Mande para joao@exemplo.com. Vale por 1 hora e uma vez só. O link só aparece agora.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Convidar alguém' })).not.toBeInTheDocument()
    expect(pedidos(ROTA)[0]?.[1]).not.toHaveProperty('body')
    expect(guardado()).not.toContain('codigo-de-senha')
  })
  it('copia o link de senha', async () => {
    const writeText = vi.fn(async () => {})
    simular(ROTA, json(201, feito))
    await abrirTela()
    await gerarLink()
    await titulo(PRONTO)
    copiadora(writeText)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copiar link' })))
    expect(writeText).toHaveBeenCalledWith(LINK_DE_SENHA)
    expect(screen.getByText('Copiado')).toBeInTheDocument()
    expect(guardado()).not.toContain('codigo-de-senha')
  })
  it('não há botão para quem está bloqueado nem para o dono', async () => {
    await abrirTela(json(200, comBloqueado))
    await botaoDesbloquear()
    expect(screen.queryByRole('button', { name: /Link de nova senha/ })).not.toBeInTheDocument()
  })
  it('"Fechar" apaga o link e devolve o foco ao botão da linha', async () => {
    simular(ROTA, json(201, feito))
    await abrirTela()
    await gerarLink()
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar' }))
    expect(campoDoLink()).not.toBeInTheDocument()
    expect(await titulo('Convidar alguém')).toBeInTheDocument()
    expect(await botaoDoLink()).toHaveFocus()
  })
  it('"Fechar" devolve o foco à linha mesmo depois de "Convidar outra pessoa"', async () => {
    simular('POST /v1/invites', json(201, novo))
    simular(ROTA, json(201, feito))
    await abrirTela()
    await gerar()
    await userEvent.click(await screen.findByRole('button', { name: 'Convidar outra pessoa' }))
    await gerarLink()
    await userEvent.click(await screen.findByRole('button', { name: 'Fechar' }))
    expect(await botaoDoLink()).toHaveFocus()
  })
  it('"Fechar" põe o foco em Pessoas quando a linha saiu', async () => {
    simular(ROTA, json(201, feito))
    await abrirTela(json(200, lista), json(200, soEu))
    await gerarLink()
    await titulo(PRONTO)
    await act(async () => void (await useConvidados.getState().buscar()))
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(tituloDasPessoas()).toHaveFocus()
  })
  it('gerar de novo para a mesma pessoa troca o link e recomeça o cartão', async () => {
    const segundo = { ...feito, link: 'http://localhost:3000/#nova-senha/segundo' }
    simular(ROTA, json(201, feito), json(201, segundo))
    await abrirTela()
    await gerarLink()
    await titulo(PRONTO)
    copiadora(async () => {})
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copiar link' })))
    passarToqueDuplo()
    await gerarLink()
    expect(await screen.findByDisplayValue(segundo.link)).toBeInTheDocument()
    expect(screen.queryByText('Copiado')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: PRONTO })).toHaveFocus()
  })
  it('toma o lugar do convite pronto: só um link por vez', async () => {
    simular('POST /v1/invites', json(201, novo))
    simular(ROTA, json(201, feito))
    await abrirTela()
    await gerar()
    await titulo('Convite pronto')
    await gerarLink()
    await titulo(PRONTO)
    expect(screen.queryByRole('heading', { name: 'Convite pronto' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('textbox', { name: 'Link' })).toHaveLength(1)
  })
  it('dois toques geram um link só, e a linha fica travada até a resposta', async () => {
    const atrasada = adiada()
    simular(ROTA, atrasada.simulada)
    await abrirTela()
    const botao = await botaoDoLink()
    act(() => {
      fireEvent.click(botao)
      fireEvent.click(botao)
    })
    expect(botao).toBeDisabled()
    expect(await botaoBloquear()).toBeDisabled()
    await act(async () => atrasada.responder(201, feito))
    expect(pedidos(ROTA)).toHaveLength(1)
    expect(await botaoBloquear()).toBeEnabled()
  })
  it('com um link já aberto, um segundo toque logo depois da resposta não gera outro', async () => {
    simular(ROTA, json(201, feito))
    await abrirTela()
    await gerarLink()
    await titulo(PRONTO)
    passarToqueDuplo()
    await tocarDeNovoComAResposta(await botaoDoLink())
    expect(pedidos(ROTA)).toHaveLength(2)
  })
  it.each([
    ['bloquear', json(204)],
    ['um bloqueio sem resposta, que pode ter valido,', semRede],
  ])('%s tira da tela o link da pessoa', async (_, resposta) => {
    simular(ROTA, json(201, feito))
    simular(BLOQUEAR, resposta)
    await abrirTela()
    await gerarLink()
    await titulo(PRONTO)
    passarToqueDuplo()
    await tocarEmBloquear()
    await confirmar()
    expect(await titulo('Convidar alguém')).toBeInTheDocument()
    expect(campoDoLink()).not.toBeInTheDocument()
  })
  it('bloquear outra pessoa deixa o link na tela', async () => {
    const carla = { ...convidado, id: '3', email: 'carla@exemplo.com' }
    simular(ROTA, json(201, feito))
    simular('PUT /v1/guests/3/block', json(204))
    await abrirTela(json(200, { ...lista, pessoas: [...lista.pessoas, pessoa(carla)] }))
    await gerarLink()
    await titulo(PRONTO)
    await userEvent.click(screen.getByRole('button', { name: 'Bloquear: carla@exemplo.com' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Bloquear' }))
    expect(pedidos('PUT /v1/guests/3/block')).toHaveLength(1)
    expect(campoDoLink()).toHaveValue(LINK_DE_SENHA)
  })
  it.each([
    [409, 'Desbloqueie a pessoa antes de gerar o link.', comBloqueado],
    [404, 'Esta pessoa não está na lista.', soEu],
  ])('com %i, mostra o texto da API, tira o link antigo e recarrega a lista', async (status, detalhe, depois) => {
    simular(ROTA, json(201, feito), problema(status, detalhe))
    await abrirTela(json(200, lista), json(200, depois))
    await gerarLink()
    await titulo(PRONTO)
    passarToqueDuplo()
    await gerarLink()
    expect(await screen.findByRole('alert')).toHaveTextContent(detalhe)
    expect(campoDoLink()).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Link de nova senha/ })).not.toBeInTheDocument()
    expect(tituloDasPessoas()).toHaveFocus()
  })
  it('sem resposta, pede para gerar de novo e tira o link antigo, que pode não valer', async () => {
    simular(ROTA, json(201, feito), semRede)
    await abrirTela()
    await gerarLink()
    await titulo(PRONTO)
    passarToqueDuplo()
    await gerarLink()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para confirmar. Gere de novo para receber um link que vale.')
    expect(campoDoLink()).not.toBeInTheDocument()
  })
  it('com um erro do servidor, usa o texto genérico', async () => {
    simular(ROTA, json(500))
    await abrirTela()
    await gerarLink()
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo em instantes.')
    expect(await botaoDoLink()).toBeEnabled()
  })
  it('sem internet, avisa e não pede nada', async () => {
    await abrirTela()
    const botao = await botaoDoLink()
    semInternet()
    await userEvent.click(botao)
    expect(screen.getByRole('alert')).toHaveTextContent('Sem internet. Nenhum link foi gerado. Tente de novo quando a conexão voltar.')
    expect(pedidos(ROTA)).toHaveLength(0)
  })
  it('a conta trocada em outra aba no meio do pedido não vê o link', async () => {
    const atrasada = adiada()
    simular(ROTA, atrasada.simulada)
    await abrirTela()
    await gerarLink()
    simular('GET /v1/account', json(200, { ...dono, id: '9', email: 'outra-dona@exemplo.com' }))
    const canal = new BroadcastChannel('aplicaai:conta')
    canal.postMessage('9')
    await vi.waitFor(() => expect(useSessao.getState().conta?.id).toBe('9'))
    canal.close()
    await act(async () => atrasada.responder(201, feito))
    expect(await titulo('Convidar alguém')).toBeInTheDocument()
    expect(campoDoLink()).not.toBeInTheDocument()
    expect(guardado()).not.toContain('codigo-de-senha')
  })
})
