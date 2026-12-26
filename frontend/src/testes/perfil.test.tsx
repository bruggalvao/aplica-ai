import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { App } from '@/App'
import { achar } from '@/dominio/cargos'
import { useAparencia } from '@/estado/aparencia'
import { useLoja } from '@/estado/loja'
import { type Perfil, usePerfil } from '@/estado/perfil'
import { type Conta, useSessao } from '@/estado/sessao'
import { CARGOS, NUNCA_SALVO, SALVO } from './dados-de-perfil'
import { SEM_VAGAS } from './dados-de-vagas'

const conta: Conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }
const outra: Conta = { ...conta, id: '2', email: 'bia@exemplo.com' }

type Simulada = () => Response | Promise<Response>
const json =
  (status: number, corpo?: unknown): Simulada =>
  () =>
    new Response(corpo === undefined ? null : JSON.stringify(corpo), { status })
const semRede: Simulada = () => Promise.reject(new TypeError('rede'))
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
const enviados = () => pedidos('PUT /v1/profile').map(([, opcoes]) => JSON.parse(String(opcoes?.body)))

const sessaoInicial = useSessao.getState()
let telaLarga = true

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
  Element.prototype.scrollTo = () => {}
  // O aviso do portal usa popover, que o jsdom não tem.
  HTMLElement.prototype.showPopover = () => {}
  HTMLElement.prototype.hidePopover = () => {}
  // O jsdom não abre <dialog>. Esc e toque fora de verdade ficam nos testes de tela.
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
  window.matchMedia = ((media: string) => ({
    matches: media.includes('min-width') ? telaLarga : true,
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  telaLarga = true
  useSessao.setState(sessaoInicial, true)
  usePerfil.getState().esquecer()
  useLoja.setState({ aviso: null })
  useAparencia.setState({ tema: null })
  delete document.documentElement.dataset.theme
  localStorage.clear()
  api.clear()
  semSimulacao.length = 0
  simular('GET /v1/account', json(200, conta))
  simular('GET /v1/roles', json(200, { cargos: CARGOS }))
  simular('GET /v1/profile', json(200, NUNCA_SALVO))
  for (const [endereco, vazia] of SEM_VAGAS) simular(`GET ${endereco}`, json(200, vazia))
  buscar.mockReset()
  buscar.mockImplementation(async (url, opcoes) => {
    const pedido = `${opcoes?.method ?? 'GET'} ${String(url)}`
    const fila = api.get(pedido)
    if (!fila) {
      semSimulacao.push(pedido)
      throw new TypeError('pedido não simulado')
    }
    return ((fila.length > 1 ? fila.shift() : fila[0]) as Simulada)()
  })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(semSimulacao).toEqual([])
})

const abrir = async (perfil?: Perfil) => {
  if (perfil) simular('GET /v1/profile', json(200, perfil))
  history.replaceState(null, '', '/#perfil')
  render(<App />)
  await screen.findByRole('group', { name: /^Cargos/ })
}
const botao = (name: string | RegExp) => screen.getByRole('button', { name })
const tocar = (name: string | RegExp) => userEvent.click(botao(name))
const salvar = () => tocar('Salvar perfil')
/** Toca, espera a resposta e toca de novo no mesmo instante: o relógio parado tira do teste a velocidade do computador. */
const tocarDeNovoComAResposta = async (alvo: HTMLElement) => {
  vi.spyOn(performance, 'now').mockReturnValue(performance.now())
  fireEvent.click(alvo)
  expect(alvo).toBeDisabled()
  await waitFor(() => expect(alvo).toBeEnabled())
  await act(async () => void fireEvent.click(alvo))
}
const cidade = () => screen.getByLabelText(/^Cidade/)
const cartaoDeCargos = () => screen.getByRole('group', { name: /^Cargos/ })
const painel = () => screen.getByRole('dialog', { name: 'Adicionar cargo' })
const abrirPainel = () => tocar('+ Adicionar cargo')
const busca = () => screen.getByLabelText('Busque ou escreva um cargo')
const opcoesDoPainel = () => within(painel()).queryAllByRole('checkbox')
const opcao = (name: string | RegExp) => within(painel()).getByRole('checkbox', { name })
const avisoRapido = () => useLoja.getState().aviso?.texto

describe('a loja do perfil', () => {
  const loja = () => usePerfil.getState()
  const { salvo_em: _, ...dados } = SALVO

  it('lê o perfil e a lista de cargos', async () => {
    simular('GET /v1/profile', json(200, SALVO))
    await loja().buscar()
    expect(loja()).toMatchObject({ situacao: 'pronta', perfil: SALVO, cargos: CARGOS })
  })
  it.each(['GET /v1/profile', 'GET /v1/roles'])('sem %s fica em erro, e não vira um perfil vazio', async (pedido) => {
    simular(pedido, json(500))
    await loja().buscar()
    expect(loja()).toMatchObject({ situacao: 'erro', perfil: null })
  })
  it('salva o perfil inteiro e guarda o que a API devolveu', async () => {
    simular('PUT /v1/profile', json(200, SALVO))
    await expect(loja().salvar(dados)).resolves.toEqual({ tipo: 'ok', dados: SALVO })
    expect(enviados()).toEqual([dados])
    expect(loja().perfil).toEqual(SALVO)
  })
  it('sucesso sem o perfil na resposta não vale como salvo', async () => {
    simular('PUT /v1/profile', json(204))
    await expect(loja().salvar(dados)).resolves.toEqual({ tipo: 'sem-resposta' })
  })
  it('a resposta atrasada de quem saiu não entra na conta seguinte', async () => {
    const leitura = adiada()
    const gravacao = adiada()
    simular('GET /v1/profile', leitura.simulada)
    simular('PUT /v1/profile', gravacao.simulada)
    act(() => useSessao.getState().definirConta(conta))
    const lendo = loja().buscar()
    const salvando = loja().salvar(dados)
    act(() => useSessao.getState().definirConta(outra))
    leitura.responder(200, SALVO)
    gravacao.responder(200, SALVO)
    await Promise.all([lendo, salvando])
    expect(loja()).toMatchObject({ situacao: 'carregando', perfil: null, cargos: [] })
  })
  it('quem salva, sai da tela e volta só lê depois de a gravação terminar', async () => {
    const gravacao = adiada()
    simular('PUT /v1/profile', gravacao.simulada)
    const salvando = loja().salvar(dados)
    const lendo = loja().buscar()
    await Promise.resolve()
    expect(pedidos('GET /v1/profile')).toHaveLength(0)
    simular('GET /v1/profile', json(200, SALVO))
    gravacao.responder(200, SALVO)
    await Promise.all([salvando, lendo])
    expect(loja()).toMatchObject({ situacao: 'pronta', perfil: SALVO })
  })
  it('a gravação presa de uma conta não segura a leitura da seguinte', async () => {
    simular('PUT /v1/profile', adiada().simulada)
    void loja().salvar(dados)
    loja().esquecer()
    await loja().buscar()
    expect(loja().situacao).toBe('pronta')
  })
})

describe('o perfil antigo do aparelho', () => {
  const FASTAPPLY = '{ "nome": "Dona Antiga",  "sobra": 1 }'

  it('some ao abrir com sessão, o de todas as contas, sem tocar em mais nada', async () => {
    localStorage.setItem('aplicaai:perfil:1', '{"nome":"Lia"}')
    localStorage.setItem('aplicaai:perfil:2', '{"nome":"Bia"}')
    localStorage.setItem('aplicaai:perfil-antigo', '9')
    localStorage.setItem('fastapply:perfil', FASTAPPLY)
    localStorage.setItem('fastapply:aparencia', '{"tema":"dark"}')
    localStorage.setItem('aplicaai:outra-coisa', 'fica')
    const ler = vi.spyOn(Storage.prototype, 'getItem')

    await act(() => useSessao.getState().carregar())

    expect(ler.mock.calls.flat()).not.toContain('fastapply:perfil')
    ler.mockRestore()
    expect(Object.keys({ ...localStorage }).sort()).toEqual(['aplicaai:outra-coisa', 'fastapply:aparencia', 'fastapply:perfil'])
    expect(localStorage.getItem('fastapply:perfil')).toBe(FASTAPPLY)
  })
  it('sem sessão, fica como está', async () => {
    localStorage.setItem('aplicaai:perfil:1', '{"nome":"Lia"}')
    simular('GET /v1/account', json(401))
    await act(() => useSessao.getState().carregar())
    expect(localStorage.getItem('aplicaai:perfil:1')).not.toBeNull()
  })
  it('com o armazenamento bloqueado, o app abre do mesmo jeito', async () => {
    vi.stubGlobal('localStorage', undefined)
    await act(() => useSessao.getState().carregar())
    expect(useSessao.getState().situacao).toBe('dentro')
  })
  it('nada do perfil novo fica no aparelho', async () => {
    simular('PUT /v1/profile', json(200, SALVO))
    await abrir(SALVO)
    await salvar()
    await waitFor(() => expect(avisoRapido()).toBe('Perfil salvo'))
    expect({ ...localStorage, ...sessionStorage }).toEqual({})
  })
})

describe('abrir o Perfil', () => {
  it('quem nunca salvou vê o formulário vazio, com 08h e 18h', async () => {
    await abrir()
    expect(within(cartaoDeCargos()).getByText('0 de 10')).toBeInTheDocument()
    for (const nome of ['Júnior', 'Pleno', 'Sênior', 'Remoto', 'Híbrido', 'Presencial']) expect(botao(nome)).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('switch', { name: 'Aceito vaga remota de outros países' })).toHaveAttribute('aria-checked', 'false')
    expect(cidade()).toHaveValue('')
    expect(screen.getByLabelText('Primeira')).toHaveDisplayValue('08h')
    expect(screen.getByLabelText('Segunda')).toHaveDisplayValue('18h')
  })
  it('o que foi salvo aparece igual', async () => {
    await abrir(SALVO)
    const tirar = within(cartaoDeCargos()).getAllByRole('button', { name: /^Tirar / })
    expect(tirar.map((b) => b.getAttribute('aria-label'))).toEqual(['Tirar Engenheiro de Dados', 'Tirar ML Engineer', 'Tirar Analista de Fraude'])
    expect(within(cartaoDeCargos()).getByText('3 de 10')).toBeInTheDocument()
    for (const nome of [/Pleno$/, /Sênior$/, /Remoto$/, /Híbrido$/]) expect(botao(nome)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('switch', { name: 'Aceito vaga remota de outros países' })).toHaveAttribute('aria-checked', 'true')
    expect(cidade()).toHaveValue('São Paulo, SP')
    expect(screen.getByLabelText('Primeira')).toHaveDisplayValue('07h')
    expect(screen.getByLabelText('Segunda')).toHaveDisplayValue('19h')
  })
  it('enquanto carrega e quando a leitura falha, não mostra um formulário vazio como se fosse o perfil', async () => {
    const leitura = adiada()
    simular('GET /v1/profile', leitura.simulada, json(200, SALVO))
    history.replaceState(null, '', '/#perfil')
    render(<App />)
    expect(await screen.findByRole('status', { name: 'Carregando o perfil' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar perfil' })).toBeNull()

    leitura.responder(500)
    expect(await screen.findByText('Não deu para carregar o seu perfil.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar perfil' })).toBeNull()
    // Sair e trocar a aparência não dependem do perfil.
    expect(screen.getByRole('heading', { name: 'Sua conta' })).toBeInTheDocument()

    await tocar('Tentar de novo')
    await waitFor(() => expect(cidade()).toHaveValue('São Paulo, SP'))
  })
  it('voltar à tela lê de novo: outro aparelho pode ter mudado', async () => {
    await abrir(SALVO)
    const leitura = adiada()
    simular('GET /v1/profile', leitura.simulada)
    act(() => {
      location.hash = 'vagas'
    })
    await screen.findByRole('heading', { name: 'Ainda não há vagas.' })
    act(() => {
      location.hash = 'perfil'
    })
    // O que estava na tela antes não aparece nem por um instante.
    await screen.findByRole('status', { name: 'Carregando o perfil' })
    leitura.responder(200, { ...SALVO, cidade: 'Recife' })
    await waitFor(() => expect(cidade()).toHaveValue('Recife'))
  })
  it('não pede nome, currículo, CPF nem telefone, e diz que a busca não está ligada', async () => {
    await abrir()
    expect(document.body).not.toHaveTextContent(/curr[ií]culo|\bCPF\b|telefone|dados de exemplo/i)
    expect(screen.getAllByRole('textbox')).toEqual([cidade()])
    expect(screen.getByText(/A busca começa perto do horário escolhido\./)).toHaveTextContent('Brasília')
    expect(screen.getByText('A busca ainda não está ligada. Seu horário fica guardado.')).toBeInTheDocument()
  })
})

describe('achar um cargo pelo nome', () => {
  it.each([
    ['Líder de Time', 'lider', 'Líder'],
    ['Líder de Time', 'DE  TIME', 'de Time'],
    ['Back-end Developer', 'backend', 'Back-end'],
    ['Desenvolvedor C#', 'c#', 'C#'],
    ['Li\u0301der de Time', 'líder', 'Li\u0301der'],
  ])('em "%s", "%s" destaca "%s"', (nome, texto, destacado) => {
    const trecho = achar(nome, texto)
    expect(trecho && nome.slice(...trecho)).toBe(destacado)
  })
  it.each(['', '  ', '...', 'java'])('"%s" não acha Líder de Time', (texto) => {
    expect(achar('Líder de Time', texto)).toBeNull()
  })
  it('C, C# e C++ são diferentes', () => {
    expect(achar('Desenvolvedor C', 'C#')).toBeNull()
    expect(achar('Desenvolvedor C#', 'C++')).toBeNull()
  })
})

describe('o painel de cargos', () => {
  it('escolhe e tira da lista, e "Pronto" só fecha: quem grava é "Salvar perfil"', async () => {
    await abrir()
    await abrirPainel()
    expect(busca()).toHaveFocus()
    expect(
      within(painel())
        .getAllByRole('group')
        .map((g) => g.getAttribute('aria-label')),
    ).toEqual(['Desenvolvimento', 'Dados', 'Gestão e liderança'])
    await userEvent.click(opcao('ML Engineer'))
    await userEvent.click(opcao('Diretor'))
    await userEvent.click(opcao('Diretor'))
    expect(within(painel()).getByText('1 de 10 cargos')).toBeInTheDocument()
    await tocar('Pronto')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(botao('+ Adicionar cargo')).toHaveFocus()
    expect(botao('Tirar ML Engineer')).toBeInTheDocument()
    expect(enviados()).toEqual([])
  })
  it('no celular, abre com o foco em "Pronto", para o teclado não cobrir a lista', async () => {
    telaLarga = false
    await abrir()
    await abrirPainel()
    expect(botao('Pronto')).toHaveFocus()
  })
  it('acha pelo nome parecido e diz qual', async () => {
    await abrir()
    await abrirPainel()
    await userEvent.type(busca(), 'machine learning')
    expect(opcoesDoPainel()).toHaveLength(1)
    expect(painel()).toHaveTextContent('ML EngineerTambém procura Machine Learning Engineer')
    expect(within(painel()).queryByRole('button', { name: /^Adicionar/ })).toBeNull()
    await tocar('Limpar')
    expect(busca()).toHaveValue('')
    expect(busca()).toHaveFocus()
    expect(opcoesDoPainel()).toHaveLength(CARGOS.length)
  })
  it('escreve um cargo que não está na lista, sem espaço sobrando', async () => {
    await abrir()
    await abrirPainel()
    await userEvent.type(busca(), '  Analista   de Fraude ')
    await tocar('Adicionar “Analista de Fraude”')
    expect(busca()).toHaveValue('')
    expect(within(painel()).getByRole('group', { name: 'Escritos por você' })).toBeInTheDocument()
    expect(opcao('Analista de Fraude')).toBeChecked()
    expect(opcao('Analista de Fraude')).toHaveFocus()
  })
  it.each(['líder de time', 'LIDER-DE-TIME', 'team lead', 'analista de fraude'])('"%s" já existe: não dá para escrever de novo', async (texto) => {
    await abrir(SALVO)
    await abrirPainel()
    await userEvent.type(busca(), texto)
    expect(opcoesDoPainel()).toHaveLength(1)
    expect(within(painel()).queryByRole('button', { name: /^Adicionar/ })).toBeNull()
  })
  it.each(['z', '!!', '# #'])('"%s" não serve como cargo', async (texto) => {
    await abrir()
    await abrirPainel()
    await userEvent.type(busca(), texto)
    expect(within(painel()).getByText('Escreva pelo menos 2 letras.')).toBeInTheDocument()
    expect(within(painel()).queryByRole('button', { name: /^Adicionar/ })).toBeNull()
  })
  it('o campo não passa de 60 caracteres', async () => {
    await abrir()
    await abrirPainel()
    expect(busca()).toHaveAttribute('maxlength', '60')
  })
  it('desmarcar um escrito à mão não some com ele até o painel fechar', async () => {
    await abrir(SALVO)
    await abrirPainel()
    await userEvent.click(opcao('Analista de Fraude'))
    expect(opcao('Analista de Fraude')).not.toBeChecked()
    expect(opcao('Analista de Fraude')).toHaveFocus()
    await tocar('Pronto')
    expect(screen.queryByRole('button', { name: 'Tirar Analista de Fraude' })).toBeNull()
    await abrirPainel()
    expect(within(painel()).queryByRole('checkbox', { name: 'Analista de Fraude' })).toBeNull()
  })
  it('com 10 cargos não entra mais nenhum, da lista nem escrito', async () => {
    const dez = { ...SALVO, cargos: CARGOS.slice(0, 9).map((c) => c.id) }
    await abrir(dez)
    expect(screen.queryByRole('button', { name: '+ Adicionar cargo' })).toBeNull()
    expect(screen.getByText('Você chegou ao máximo. Para trocar, tire um.')).toBeInTheDocument()

    await tocar('Tirar Desenvolvedor Backend')
    expect(botao('+ Adicionar cargo')).toHaveFocus()
    await abrirPainel()
    await userEvent.click(opcao('Desenvolvedor Backend'))
    expect(within(painel()).getByText('Você chegou a 10 cargos, o máximo. Para trocar, tire um dos marcados.')).toBeInTheDocument()
    expect(opcao('Product Manager')).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(opcao('Product Manager'))
    expect(opcao('Product Manager')).not.toBeChecked()
    expect(within(painel()).getByText('10 de 10 cargos')).toBeInTheDocument()

    await userEvent.type(busca(), 'Atuário')
    expect(within(painel()).getByText('Nenhum cargo da lista tem esse nome.')).toBeInTheDocument()
    expect(within(painel()).queryByRole('button', { name: /^Adicionar/ })).toBeNull()

    // O botão que abriu o painel sumiu: o foco vai para o título do grupo.
    await tocar('Pronto')
    expect(screen.getByText('10 de 10').closest('legend')).toHaveFocus()
  })
  it('com 5 escritos, o sexto só entra se um sair', async () => {
    const cinco = ['Analista de Fraude', 'Analista de Risco', 'Estatístico', 'Atuário', 'Geógrafo']
    await abrir({ ...SALVO, cargos: [], cargos_proprios: cinco })
    await abrirPainel()
    await userEvent.type(busca(), 'Pesquisador')
    expect(within(painel()).getByText('Você já escreveu 5 cargos, o máximo. Para escrever outro, tire um destes.')).toBeInTheDocument()
    expect(within(painel()).queryByRole('button', { name: /^Adicionar/ })).toBeNull()
    expect(opcoesDoPainel()).toHaveLength(5)
    await userEvent.click(opcao('Atuário'))
    await tocar('Adicionar “Pesquisador”')
    expect(opcao('Pesquisador')).toBeChecked()
    // Com 5 de novo, o que saiu não volta por cima.
    expect(opcao('Atuário')).toHaveAttribute('aria-disabled', 'true')
    // Da lista ainda cabe.
    await userEvent.click(opcao('Diretor'))
    expect(opcao('Diretor')).toBeChecked()
  })
})

describe('salvar', () => {
  const { salvo_em: _, ...dados } = SALVO

  it('com tudo faltando, diz o que falta em cada campo, foca o primeiro e não envia', async () => {
    await abrir()
    await tocar('Presencial')
    await tocar(/Presencial$/)
    await salvar()
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      '!Escolha ou escreva pelo menos um cargo.',
      '!Escolha pelo menos um nível.',
      '!Escolha pelo menos uma modalidade.',
    ])
    expect(botao('+ Adicionar cargo')).toHaveFocus()
    expect(botao('+ Adicionar cargo')).toHaveAccessibleDescription(/Escolha ou escreva pelo menos um cargo\./)
    await tocar('Pleno')
    expect(screen.queryByText('Escolha pelo menos um nível.')).toBeNull()
    expect(enviados()).toEqual([])
  })
  it.each([
    ['Híbrido', true],
    ['Presencial', true],
    ['Remoto', false],
  ])('só com %s, cidade obrigatória: %s', async (modalidade, obrigatoria) => {
    simular('PUT /v1/profile', json(200, SALVO))
    await abrir({ ...SALVO, modalidades: [], cidade: '   ' })
    await tocar(modalidade)
    expect(screen.queryByLabelText('Cidade') !== null).toBe(obrigatoria)
    expect(screen.queryByLabelText('Cidade (só para híbrido ou presencial)') !== null).toBe(!obrigatoria)
    await salvar()
    if (obrigatoria) {
      expect(await screen.findByRole('alert')).toHaveTextContent('Diga a cidade para vagas híbridas ou presenciais.')
      expect(cidade()).toHaveFocus()
    }
    expect(enviados()).toHaveLength(obrigatoria ? 0 : 1)
  })
  it('sem precisar mais de cidade, o erro dela some', async () => {
    await abrir({ ...SALVO, cidade: '' })
    await salvar()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await tocar(/Híbrido$/)
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('envia os sete campos e avisa', async () => {
    const novo = {
      cargos: ['ml-engineer'],
      cargos_proprios: [],
      niveis: ['junior', 'senior'],
      modalidades: ['presencial'],
      aceita_exterior: true,
      cidade: 'Recife',
      horarios: [6],
    }
    simular('PUT /v1/profile', json(200, { ...novo, salvo_em: SALVO.salvo_em }))
    await abrir()
    await abrirPainel()
    await userEvent.click(opcao('ML Engineer'))
    await tocar('Pronto')
    // Fora de ordem: vai na ordem da tela.
    await tocar('Sênior')
    await tocar('Júnior')
    await tocar('Presencial')
    await userEvent.click(screen.getByRole('switch'))
    await userEvent.type(cidade(), 'Recife')
    await userEvent.selectOptions(screen.getByLabelText('Primeira'), '06h')
    await userEvent.selectOptions(screen.getByLabelText('Segunda'), 'Nenhuma')
    await salvar()
    await waitFor(() => expect(avisoRapido()).toBe('Perfil salvo'))
    expect(enviados()).toEqual([novo])
  })
  it('a primeira busca sempre tem horário, e as duas não podem ser iguais', async () => {
    await abrir(SALVO)
    expect(within(screen.getByLabelText('Primeira')).queryByRole('option', { name: 'Nenhuma' })).toBeNull()
    expect(within(screen.getByLabelText('Primeira')).getAllByRole('option')).toHaveLength(24)
    await userEvent.selectOptions(screen.getByLabelText('Segunda'), '07h')
    await salvar()
    expect(screen.getByRole('alert')).toHaveTextContent('Os dois horários são iguais.')
    expect(screen.getByLabelText('Segunda')).toHaveFocus()
    expect(enviados()).toEqual([])
  })
  it('a tela fica com o que a API devolveu', async () => {
    simular('PUT /v1/profile', json(200, { ...SALVO, cidade: 'Olinda', horarios: [7, 19] }))
    await abrir({ ...SALVO, cidade: ' Olinda ', horarios: [19, 7] })
    await salvar()
    await waitFor(() => expect(cidade()).toHaveValue('Olinda'))
    expect(screen.getByLabelText('Primeira')).toHaveDisplayValue('07h')
  })
  it('o que foi digitado durante a gravação não se perde', async () => {
    const gravacao = adiada()
    simular('PUT /v1/profile', gravacao.simulada)
    await abrir(SALVO)
    await salvar()
    await userEvent.type(cidade(), ' capital')
    gravacao.responder(200, SALVO)
    await waitFor(() => expect(avisoRapido()).toBe('Perfil salvo'))
    expect(cidade()).toHaveValue('São Paulo, SP capital')
  })
  it('toque duplo faz um pedido só, e o botão diz "Salvando"', async () => {
    const gravacao = adiada()
    simular('PUT /v1/profile', gravacao.simulada)
    await abrir(SALVO)
    const alvo = botao('Salvar perfil')
    act(() => {
      alvo.click()
      alvo.click()
    })
    expect(await screen.findByRole('button', { name: 'Salvando' })).toBeDisabled()
    expect(enviados()).toEqual([dados])
    gravacao.responder(200, SALVO)
    expect(await screen.findByRole('button', { name: 'Salvar perfil' })).toBeEnabled()
  })
  it('um segundo toque logo depois da resposta não salva de novo', async () => {
    simular('PUT /v1/profile', json(200, SALVO))
    await abrir(SALVO)
    await tocarDeNovoComAResposta(botao('Salvar perfil'))
    expect(enviados()).toHaveLength(1)
  })
  it('erro da API aparece no campo certo, com tudo o que foi preenchido', async () => {
    const campos = [
      { campo: 'cidade', mensagem: 'Escreva a cidade com até 80 caracteres, em uma linha.' },
      { campo: 'cargos_proprios', mensagem: 'Este cargo já está na lista: Diretor.' },
    ]
    simular('PUT /v1/profile', json(422, { status: 422, detail: 'Confira os campos.', codigo: 'validacao_falhou', campos }))
    await abrir(SALVO)
    await salvar()
    expect(await screen.findByText('Este cargo já está na lista: Diretor.')).toBeInTheDocument()
    expect(cidade()).toHaveAccessibleDescription('Escreva a cidade com até 80 caracteres, em uma linha.')
    expect(botao('+ Adicionar cargo')).toHaveFocus()
    expect(cidade()).toHaveValue('São Paulo, SP')
    expect(avisoRapido()).toBeUndefined()
  })
  it.each([
    ['sem resposta', semRede, 'Não deu para confirmar. Salve de novo.'],
    ['com erro do servidor', json(500), 'Algo deu errado. Tente de novo em instantes.'],
    [
      'com 422 de um campo que a tela não mostra',
      json(422, { campos: [{ campo: 'aceita_exterior', mensagem: 'Use true ou false.' }] }),
      'Algo deu errado. Tente de novo em instantes.',
    ],
  ])('%s, avisa, não diz que salvou e mantém o preenchido', async (_, resposta, texto) => {
    simular('PUT /v1/profile', resposta)
    await abrir(SALVO)
    await userEvent.type(cidade(), ' capital')
    await salvar()
    expect(await screen.findByRole('alert')).toHaveTextContent(texto)
    expect(cidade()).toHaveValue('São Paulo, SP capital')
    expect(botao('Salvar perfil')).toBeEnabled()
    expect(avisoRapido()).toBeUndefined()
  })
  it('sem internet nem tenta', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await abrir(SALVO)
    await salvar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem internet. O perfil não foi salvo. Tente de novo quando a conexão voltar.')
    expect(enviados()).toEqual([])
  })
  it('com a sessão vencida, volta para Entrar', async () => {
    simular('PUT /v1/profile', json(401))
    await abrir(SALVO)
    simular('GET /v1/account', json(401))
    await salvar()
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })
  it('se a conta muda no meio, a resposta da anterior não aparece', async () => {
    const gravacao = adiada()
    simular('PUT /v1/profile', gravacao.simulada)
    await abrir(SALVO)
    await salvar()
    simular('GET /v1/profile', json(200, NUNCA_SALVO))
    act(() => useSessao.getState().definirConta(outra))
    await act(async () => gravacao.responder(200, SALVO))
    await waitFor(() => expect(cidade()).toHaveValue(''))
    expect(avisoRapido()).toBeUndefined()
  })
})

describe('Sua conta', () => {
  const aparencia = () => screen.getByLabelText('Aparência')

  it('mostra o e-mail e sai', async () => {
    simular('POST /v1/auth/logout', json(204))
    await abrir()
    const cartao = screen.getByRole('list', { name: 'Sua conta' })
    expect(within(cartao).getByText(conta.email)).toBeInTheDocument()
    await userEvent.click(within(cartao).getByRole('button', { name: 'Sair' }))
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })
  it('avisa quando não deu para sair', async () => {
    simular('POST /v1/auth/logout', json(500))
    await abrir()
    await tocar('Sair')
    await waitFor(() => expect(avisoRapido()).toBe('Não deu para sair. Tente de novo'))
  })
  it('a aparência começa igual ao aparelho, muda e volta', async () => {
    await abrir()
    expect(aparencia()).toHaveDisplayValue('Igual ao aparelho')
    expect(within(aparencia()).getAllByRole('option')).toHaveLength(3)
    await userEvent.selectOptions(aparencia(), 'Claro')
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    await userEvent.selectOptions(aparencia(), 'Escuro')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    await userEvent.selectOptions(aparencia(), 'Igual ao aparelho')
    expect(document.documentElement).not.toHaveAttribute('data-theme')
    expect(JSON.parse(localStorage.getItem('fastapply:aparencia') ?? '')).toMatchObject({ tema: null })
  })
})

// O teclado do celular cobre a página sem mudar o tamanho dela: só a área visível encolhe.
it('com o teclado aberto, o painel de cargos termina em cima dele', async () => {
  const visivel = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', visivel)
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800)
  await abrir()
  await abrirPainel()
  const corpo = botao('Pronto').closest<HTMLElement>('[data-corpo]')
  expect(corpo).toHaveStyle({ paddingBottom: '0px' })
  visivel.height = 500
  fireEvent(visivel as unknown as Window, new Event('resize'))
  expect(corpo).toHaveStyle({ paddingBottom: '300px' })
})
