import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '@/App'
import { useConvidados } from '@/estado/convidados'
import { type Conta, useSessao } from '@/estado/sessao'

// As telas da v1 (specs/002-app-instalavel.md, critérios 1 a 4): o app só mostra o que já faz.

const dono: Conta = { id: '1', email: 'marina@exemplo.com', dono: true, criada_em: '2026-12-14T00:00:00Z' }
const convidado: Conta = { id: '2', email: 'joao@exemplo.com', dono: false, criada_em: '2026-12-15T00:00:00Z' }

const buscar = vi.fn<typeof fetch>()
const api = new Map<string, () => Response>()
const semSimulacao: string[] = []
const json = (status: number, corpo: unknown) => () => new Response(JSON.stringify(corpo), { status })

const inicial = useSessao.getState()

/** Abre o app no endereço pedido, com a conta já dentro. */
const abrir = (endereco: string, conta: Conta = convidado) => {
  api.set('/v1/account', json(200, conta))
  if (conta.dono) api.set('/v1/guests', json(200, { pessoas: [dono, convidado], convites: [] }))
  history.replaceState(null, '', endereco)
  return render(<App />)
}
const titulo = (nome: string) => screen.findByRole('heading', { level: 1, name: nome })
const lateral = () => screen.getByRole('navigation', { name: 'Principal' })
const abas = () => screen.getByRole('navigation', { name: 'Abas' })
const nomesDe = (navegacao: HTMLElement) =>
  within(navegacao)
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-label') === null)
    .map((link) => link.textContent)

/** Tudo o que a tela diz: o texto de cada elemento e os nomes que só o leitor de tela fala. */
const tudoQueSeLe = () =>
  [...document.body.querySelectorAll('*')].flatMap((el) => [
    ...([...el.childNodes].some((no) => no.nodeType === Node.TEXT_NODE) ? [el.textContent ?? ''] : []),
    ...['aria-label', 'title', 'placeholder', 'alt'].flatMap((atributo) => el.getAttribute(atributo) ?? []),
  ])
/** O que a v1 não faz, e por isso não pode prometer. */
const PROMESSAS =
  /fastapply|discord|rob[ôo]|\bats\b|mentor|envio autom|nota \d|\d\/10|\d de 10|combina com|quem enviou|comparado com|você tem:|falta:|nova candidatura/i
const semPromessas = () => expect(tudoQueSeLe().filter((texto) => PROMESSAS.test(texto))).toEqual([])

beforeAll(() => {
  Element.prototype.scrollTo = () => {}
  Element.prototype.scrollIntoView = () => {}
  // O aviso do portal usa popover, que o jsdom não tem.
  HTMLElement.prototype.showPopover = () => {}
  HTMLElement.prototype.hidePopover = () => {}
  // Nem o diálogo modal, que o detalhe da candidatura usa.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  // O jsdom não mede nada, e a lista e o quadro só desenham o que cabe na área.
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 })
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
  api.clear()
  semSimulacao.length = 0
  localStorage.clear()
  buscar.mockReset()
  buscar.mockImplementation(async (url) => {
    const resposta = api.get(String(url))
    if (!resposta) {
      semSimulacao.push(String(url))
      throw new TypeError('pedido não simulado')
    }
    return resposta()
  })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.unstubAllGlobals()
  expect(semSimulacao).toEqual([])
})

describe('quem entra cai em Vagas, mesmo que o endereço fosse de outra tela', () => {
  const preencherEEntrar = async () => {
    await userEvent.type(await screen.findByLabelText('E-mail'), convidado.email)
    await userEvent.type(screen.getByLabelText('Senha'), 'senha de teste')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  }
  it.each(['/#perfil', '/#candidaturas'])('sem sessão em %s, como quando ela vence', async (endereco) => {
    api.set('/v1/account', json(401, {}))
    history.replaceState(null, '', endereco)
    render(<App />)
    api.set('/v1/auth/login', json(200, convidado))
    await preencherEEntrar()
    await titulo('Vagas')
    expect(location.hash).toBe('#vagas')
  })
  it('depois de sair pelo menu em Perfil', async () => {
    api.set('/v1/auth/logout', () => new Response(null, { status: 204 }))
    api.set('/v1/auth/login', json(200, convidado))
    abrir('/#perfil')
    await titulo('Perfil')
    await userEvent.click(screen.getAllByRole('button', { name: `${convidado.email}, abrir menu da conta` })[0] as HTMLElement)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
    await preencherEEntrar()
    await titulo('Vagas')
    expect(location.hash).toBe('#vagas')
  })
})

describe('endereços', () => {
  it.each(['/', '/#hoje', '/#fila', '/#agenda', '/#analises', '/#mentor', '/#integracoes', '/#qualquer-coisa'])(
    '%s abre Vagas e vira #vagas',
    async (endereco) => {
      abrir(endereco)
      await titulo('Vagas')
      await waitFor(() => expect(location.hash).toBe('#vagas'))
    },
  )
  it('o convidado em #convidados cai em Vagas, sem pedir a lista', async () => {
    abrir('/#convidados')
    await titulo('Vagas')
    await waitFor(() => expect(location.hash).toBe('#vagas'))
    expect(buscar.mock.calls.map(([url]) => url)).toEqual(['/v1/account'])
  })
  it('o dono continua abrindo Convidados', async () => {
    abrir('/#convidados', dono)
    await titulo('Convidados')
    expect(location.hash).toBe('#convidados')
  })
  it('o endereço antigo sai do histórico: Voltar leva à tela de antes', async () => {
    abrir('/#perfil')
    await titulo('Perfil')
    location.hash = 'hoje'
    await titulo('Vagas')
    await waitFor(() => expect(location.hash).toBe('#vagas'))
    history.back()
    await titulo('Perfil')
    expect(location.hash).toBe('#perfil')
  })
})

describe('menu e abas', () => {
  it.each([
    ['o convidado', convidado, ['Vagas', 'Candidaturas', 'Perfil']],
    ['o dono', dono, ['Vagas', 'Candidaturas', 'Perfil', 'Convidados']],
  ])('%s vê só as telas da v1, com a atual marcada', async (_, conta, telas) => {
    abrir('/#vagas', conta)
    await titulo('Vagas')
    for (const navegacao of [lateral(), abas()]) {
      expect(nomesDe(navegacao)).toEqual(telas)
      expect(within(navegacao).getByRole('link', { name: 'Vagas' })).toHaveAttribute('aria-current', 'page')
    }
    for (const tela of telas.slice(1)) {
      await userEvent.click(within(abas()).getByRole('link', { name: tela }))
      await titulo(tela)
      for (const navegacao of [lateral(), abas()]) {
        const marcadas = within(navegacao)
          .getAllByRole('link')
          .filter((link) => link.getAttribute('aria-current') === 'page')
        expect(marcadas.map((link) => link.textContent)).toEqual([tela])
      }
    }
  })
  it('a logo se chama AplicaAi e leva para Vagas', async () => {
    abrir('/#perfil')
    await titulo('Perfil')
    const logos = screen.getAllByRole('link', { name: 'AplicaAi, ir para Vagas' })
    expect(logos).toHaveLength(2)
    for (const logo of logos) expect(logo).toHaveAttribute('href', '#vagas')
  })
})

describe('tela Vagas', () => {
  it('diz que ainda não há vagas e leva ao perfil', async () => {
    abrir('/#vagas')
    expect(await screen.findByRole('heading', { level: 2, name: 'Ainda não há vagas.' })).toBeInTheDocument()
    // Não existe busca ainda: nada de horário de próxima busca.
    expect(screen.queryByText(/próxima busca/i)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Rever meu perfil' }))
    await titulo('Perfil')
    expect(location.hash).toBe('#perfil')
  })
  it('não tem linha de resumo no topo, nem o ponto verde de quando há o que resumir', async () => {
    abrir('/#vagas')
    expect((await titulo('Vagas')).nextElementSibling).toBeNull()
  })
})

describe('o app não promete o que não faz', () => {
  it('em Vagas', async () => {
    abrir('/#vagas', dono)
    await screen.findByRole('heading', { level: 2, name: 'Ainda não há vagas.' })
    semPromessas()
  })
  it('em Candidaturas, no quadro, na lista e no detalhe', async () => {
    abrir('/#candidaturas')
    await titulo('Candidaturas')
    /** Os cartões se chamam "empresa, cargo"; o botão da conta também tem vírgula. */
    const cartoes = () => screen.findAllByRole('button', { name: /, (?!abrir menu da conta)/ })
    const lista = await screen.findByRole('radio', { name: 'Lista' })
    expect((await cartoes()).length).toBeGreaterThan(0)
    semPromessas()
    await userEvent.click(lista)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Etapa' })).toBeInTheDocument())
    expect((await screen.findAllByRole('listitem')).length).toBeGreaterThan(0)
    semPromessas()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Etapa' }), 'tecnica')
    await userEvent.click(screen.getByRole('radio', { name: 'Quadro' }))
    const [cartao] = await cartoes()
    await userEvent.click(cartao as HTMLElement)
    const detalhe = await screen.findByRole('dialog')
    expect(within(detalhe).getByText('Linha do tempo')).toBeInTheDocument()
    // O passo mais antigo é o último da linha do tempo.
    const passos = detalhe.querySelectorAll('ol > li')
    expect(passos[passos.length - 1]).toHaveTextContent(/^Enviada/)
    semPromessas()
  })
  it('no Perfil', async () => {
    abrir('/#perfil', dono)
    expect(await screen.findByText('Seus dados e seu currículo')).toBeInTheDocument()
    await screen.findByLabelText('Currículo em LaTeX')
    semPromessas()
  })
  it('em Convidados', async () => {
    abrir('/#convidados', dono)
    await screen.findByText(convidado.email)
    semPromessas()
  })
  it('nas telas de fora', async () => {
    api.set('/v1/account', json(401, { status: 401, detail: 'Entre.' }))
    history.replaceState(null, '', '/')
    render(<App />)
    await screen.findByRole('button', { name: 'Entrar' })
    expect(tudoQueSeLe().filter((texto) => /fastapply|discord/i.test(texto))).toEqual([])
  })
})

describe('o que é dado de exemplo está marcado', () => {
  it('em Candidaturas, em qualquer largura', async () => {
    abrir('/#candidaturas')
    await titulo('Candidaturas')
    expect(screen.getByText('Dados de exemplo')).not.toHaveClass('hidden')
  })
  it('no Perfil, só enquanto o perfil for o de exemplo', async () => {
    abrir('/#perfil')
    const nome = await screen.findByLabelText('Nome')
    expect(screen.getByText('Dados de exemplo')).not.toHaveClass('hidden')
    await userEvent.clear(nome)
    await userEvent.type(nome, 'Joana Prado')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(screen.queryByText('Dados de exemplo')).toBeNull())
  })
  it.each(['Cargo que você busca', 'Currículo em LaTeX'])('no Perfil, mudar só "%s" já tira o aviso, mesmo com o nome de exemplo', async (campo) => {
    abrir('/#perfil')
    await userEvent.type(await screen.findByLabelText(campo), ' Go')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(screen.queryByText('Dados de exemplo')).toBeNull())
  })
  it.each(['/#vagas', '/#convidados'])('%s não tem dado de exemplo', async (endereco) => {
    abrir(endereco, dono)
    await titulo(endereco === '/#vagas' ? 'Vagas' : 'Convidados')
    expect(screen.queryByText('Dados de exemplo')).toBeNull()
  })
})
