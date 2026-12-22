import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { App } from '@/App'
import { Topo } from '@/componentes/Topo'
import { useLoja } from '@/estado/loja'
import { type Conta, useSessao } from '@/estado/sessao'

const conta: Conta = { id: '1', usuario: 'ana', nome: 'Ana Teste', foto_url: null, criada_em: '2026-12-14T00:00:00Z' }
const inicial = useSessao.getState()
const buscar = vi.fn<typeof fetch>()
const responder = (status: number, corpo?: unknown) => buscar.mockResolvedValueOnce(new Response(corpo ? JSON.stringify(corpo) : null, { status }))
const montarTopo = () =>
  render(
    <LazyMotion features={domMax}>
      <Topo />
    </LazyMotion>,
  )

beforeAll(() => {
  Element.prototype.scrollTo = () => {}
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  useSessao.setState(inicial, true)
  buscar.mockReset()
  vi.stubGlobal('fetch', buscar)
  history.replaceState(null, '', '/')
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('entrada no portal', () => {
  it('sem sessão mostra o botão do Discord e nada do portal', async () => {
    responder(401)
    render(<App />)
    expect(await screen.findByRole('link', { name: 'Entrar com o Discord' })).toHaveAttribute('href', '/v1/auth/discord')
    expect(screen.queryByRole('navigation', { name: 'Principal' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(buscar).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['fora_da_comunidade', 'Só entra quem é membro do servidor da Acelera Dev no Discord.'],
    ['toString', 'Algo deu errado. Tente de novo em instantes.'],
  ])('mostra o motivo da recusa %s e limpa o endereço', async (codigo, mensagem) => {
    history.replaceState(null, '', `/?erro_login=${codigo}`)
    responder(401)
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem)
    expect(location.search).toBe('')
  })
  it('com a API fora do ar deixa tentar de novo', async () => {
    buscar.mockRejectedValueOnce(new TypeError('rede'))
    responder(401)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('link', { name: 'Entrar com o Discord' })).toBeInTheDocument()
  })
  it('erro do servidor não vira tela de entrar', async () => {
    responder(500)
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para falar com o servidor.')
  })
  it('com sessão abre o portal com o nome de quem entrou', async () => {
    responder(200, conta)
    render(<App />)
    expect(await screen.findByText(conta.nome)).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
  })
})

describe('sair', () => {
  it('encerra a sessão na API', async () => {
    useSessao.setState({ situacao: 'dentro', conta })
    responder(204)
    montarTopo()
    await userEvent.click(screen.getByRole('button', { name: 'Ana Teste, abrir menu da conta' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
    expect(buscar).toHaveBeenCalledWith('/v1/auth/logout', expect.objectContaining({ method: 'POST' }))
    expect(useSessao.getState()).toMatchObject({ situacao: 'fora', conta: null })
  })
  it('continua dentro e avisa quando a API falha', async () => {
    useSessao.setState({ situacao: 'dentro', conta })
    responder(500)
    montarTopo()
    await userEvent.click(screen.getByRole('button', { name: 'Ana Teste, abrir menu da conta' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
    expect(useSessao.getState().situacao).toBe('dentro')
    expect(useLoja.getState().aviso?.texto).toBe('Não deu para sair. Tente de novo')
  })
})
