import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ouvirInstalacao, useInstalacao } from '@/estado/instalacao'
import { type Conta, useSessao } from '@/estado/sessao'
import Perfil from '@/telas/Perfil'

const ana: Conta = { id: '1', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }

/** `comoApp` responde a `display-mode: standalone`. `standalone` só existe no iPhone e no iPad. */
const aparelho = ({ comoApp = false, standalone }: { comoApp?: boolean; standalone?: boolean } = {}) => {
  window.matchMedia = ((media: string) => ({
    matches: media.includes('standalone') ? comoApp : media.includes('reduced-motion'),
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia
  if (standalone === undefined) Reflect.deleteProperty(navigator, 'standalone')
  else Object.defineProperty(navigator, 'standalone', { value: standalone, configurable: true })
}

/** O navegador oferece instalar. `responder` é a pessoa aceitando ou recusando. */
function oferecer() {
  let responder = (_: string) => {}
  const userChoice = new Promise((resolver) => {
    responder = (outcome) => resolver({ outcome })
  })
  const prompt = vi.fn(() => userChoice)
  const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt, userChoice })
  act(() => void dispatchEvent(evento))
  return { evento, prompt, responder: (resposta: string) => act(async () => responder(resposta)) }
}

const linha = () => screen.queryByText('AplicaAi na tela inicial')
const botao = () => screen.getByRole('button', { name: 'Instalar' })
const passos = () => screen.queryByRole('dialog', { name: 'AplicaAi na tela inicial' })

beforeAll(() => {
  ouvirInstalacao()
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
})
beforeEach(() => {
  aparelho()
  useInstalacao.setState({ pedido: null })
  useSessao.setState({ situacao: 'dentro', conta: ana })
  // O perfil não chega: "Sua conta" aparece mesmo assim.
  vi.stubGlobal('fetch', () => new Promise(() => {}))
})
afterEach(() => {
  vi.unstubAllGlobals()
  aparelho()
})

describe('a linha "AplicaAi na tela inicial"', () => {
  it('não aparece em navegador que não instala', () => {
    render(<Perfil />)
    expect(linha()).toBeNull()
  })
  it('aparece quando o navegador oferece, mesmo com o Perfil já aberto, entre Aparência e a última', () => {
    render(<Perfil />)
    const { evento } = oferecer()
    // Sem isto, o Chrome mostraria o próprio convite.
    expect(evento.defaultPrevented).toBe(true)
    const linhas = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(linhas.findIndex((texto) => texto?.startsWith('AplicaAi na tela inicial'))).toBe(linhas.length - 2)
    expect(linhas.at(-3)).toMatch(/^Aparência/)
  })
  it.each([
    ['display-mode', { comoApp: true }],
    ['navigator.standalone', { standalone: true }],
  ])('não aparece dentro do app instalado (%s)', (_, qual) => {
    aparelho(qual)
    render(<Perfil />)
    oferecer()
    expect(linha()).toBeNull()
  })
  it('no iPhone, abre o passo a passo e devolve o foco ao fechar', async () => {
    aparelho({ standalone: false })
    render(<Perfil />)
    fireEvent.click(botao())
    expect(passos()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveFocus()
    for (const passo of ['Abra este site no Safari', 'Toque em Compartilhar', 'Escolha Adicionar à Tela de Início'])
      expect(screen.getByText(passo)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(passos()).toBeNull())
    expect(botao()).toHaveFocus()
  })
})

describe('a oferta do navegador', () => {
  it.each(['accepted', 'dismissed'])('serve para um toque e some depois da resposta (%s)', async (resposta) => {
    render(<Perfil />)
    const { prompt, responder } = oferecer()
    botao().focus()
    fireEvent.click(botao())
    fireEvent.click(botao())
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(passos()).toBeNull()
    await responder(resposta)
    expect(linha()).toBeNull()
    expect(screen.getByRole('heading', { name: 'Sua conta' })).toHaveFocus()
  })
  it('o segundo toque de um toque duplo não cai em "Excluir minha conta", que sobe para o lugar da linha', async () => {
    render(<Perfil />)
    const { responder } = oferecer()
    // Longe do canto, onde caem os toques dos outros testes: o que eles engolem não vale aqui.
    const lugar = { clientX: 200, clientY: 200 }
    fireEvent.click(botao(), { ...lugar, detail: 1 })
    await responder('dismissed')
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }), { ...lugar, detail: 2 })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('depois de recusar, uma oferta nova traz a linha de volta', async () => {
    render(<Perfil />)
    const { responder } = oferecer()
    fireEvent.click(botao())
    await responder('dismissed')
    const outra = oferecer()
    fireEvent.click(botao())
    expect(outra.prompt).toHaveBeenCalledTimes(1)
  })
  it('a que chega enquanto a pessoa decide não se perde', async () => {
    render(<Perfil />)
    const { responder } = oferecer()
    fireEvent.click(botao())
    const outra = oferecer()
    await responder('dismissed')
    fireEvent.click(botao())
    expect(outra.prompt).toHaveBeenCalledTimes(1)
  })
  it('some se o navegador não abrir a confirmação', async () => {
    render(<Perfil />)
    const { prompt } = oferecer()
    prompt.mockRejectedValueOnce(new Error('sem gesto'))
    fireEvent.click(botao())
    await waitFor(() => expect(linha()).toBeNull())
  })
  it('some quando o app é instalado por outro caminho', () => {
    render(<Perfil />)
    oferecer()
    act(() => void dispatchEvent(new Event('appinstalled')))
    expect(linha()).toBeNull()
  })
  it('é do aparelho: trocar de conta não apaga, e nada é gravado', () => {
    const { evento } = oferecer()
    useSessao.setState({ situacao: 'fora', conta: null })
    useSessao.setState({ situacao: 'dentro', conta: { ...ana, id: '2' } })
    expect(useInstalacao.getState().pedido).toBe(evento)
    expect(localStorage).toHaveLength(0)
  })
})
