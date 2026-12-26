import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { usePergunta } from '@/estado/pergunta'
import { type Conta, useSessao } from '@/estado/sessao'
import { useTutorial } from '@/estado/tutorial'
import { TOQUE_DUPLO } from '@/lib/um-por-vez'
import { Tutorial } from '@/telas/vagas/Tutorial'

const CHAVE = 'aplicaai:tutorial-arrastar'
const ana: Conta = { id: '1', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }
const sessaoInicial = useSessao.getState()

/** Celular, com dedo e sem animação, salvo o que o teste mudar. */
const aparelho = ({ larga = false, comDedo = true } = {}) => {
  window.matchMedia = ((media: string) => ({
    matches: media.includes('min-width') ? larga : media.includes('coarse') ? comDedo : media.includes('reduced-motion'),
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia
}
const janela = () => screen.queryByRole('dialog', { name: 'Arraste para escolher' })
const passarDoToqueDuplo = () => act(() => new Promise<void>((pronto) => setTimeout(pronto, TOQUE_DUPLO + 20)))
const entendi = () => fireEvent.click(screen.getByRole('button', { name: 'Entendi' }))
/** O arquivo carregado de novo, como quem recarrega a página. */
const recarregado = async () => {
  vi.resetModules()
  return (await import('@/estado/tutorial')).useTutorial.getState()
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
})
beforeEach(() => {
  aparelho()
  localStorage.clear()
  useTutorial.setState({ visto: false })
  usePergunta.setState({ pergunta: null })
  useSessao.setState({ ...sessaoInicial, situacao: 'dentro', conta: ana }, true)
})
afterEach(() => vi.restoreAllMocks())

describe('quando aparece', () => {
  it('no celular, com vaga na lista e nada por cima, com o foco em "Entendi"', () => {
    render(<Tutorial livre />)
    expect(janela()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entendi' })).toHaveFocus()
    expect(localStorage.getItem(CHAVE)).toBeNull()
  })
  it.each([
    ['a lista está ocupada ou vazia', () => {}, false],
    ['a tela é larga', () => aparelho({ larga: true }), true],
    ['não há tela de toque', () => aparelho({ comDedo: false }), true],
    [
      'há uma confirmação na tela',
      () => usePergunta.setState({ pergunta: { cargo: '', empresa: '', itens: [], apagar: async () => null, concluir() {} } }),
      true,
    ],
    ['já foi visto', () => useTutorial.setState({ visto: true }), true],
  ])('não aparece se %s, e não se gasta', (_, preparar, livre) => {
    preparar()
    render(<Tutorial livre={livre} />)
    expect(janela()).toBeNull()
    expect(localStorage.getItem(CHAVE)).toBeNull()
  })
  it('espera a vez: aparece quando a confirmação sai', () => {
    usePergunta.setState({ pergunta: { cargo: '', empresa: '', itens: [], apagar: async () => null, concluir() {} } })
    render(<Tutorial livre />)
    act(() => usePergunta.setState({ pergunta: null }))
    expect(janela()).toBeInTheDocument()
  })
})

describe('a marca do aparelho', () => {
  it('ao fechar guarda só o valor 1, sem nada da conta, e vale depois de recarregar', async () => {
    render(<Tutorial livre />)
    await passarDoToqueDuplo()
    entendi()
    await waitFor(() => expect(janela()).toBeNull())
    expect({ ...localStorage }).toEqual({ [CHAVE]: '1' })
    expect((await recarregado()).visto).toBe(true)
  })
  it('o toque que já ia para a lista não fecha a janela que surgiu embaixo dele', () => {
    render(<Tutorial livre />)
    entendi()
    expect(janela()).toBeInTheDocument()
    expect(localStorage.getItem(CHAVE)).toBeNull()
  })
  it('se o navegador não deixar guardar, vale até recarregar', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cheio')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('proibido')
    })
    render(<Tutorial livre />)
    await passarDoToqueDuplo()
    entendi()
    await waitFor(() => expect(janela()).toBeNull())
    expect(useTutorial.getState().visto).toBe(true)
    expect((await recarregado()).visto).toBe(false)
  })
  it.each([
    ['sair', () => useSessao.setState({ situacao: 'fora', conta: null })],
    ['trocar de conta', () => useSessao.setState({ conta: { ...ana, id: '2' } })],
    ['excluir a conta', () => useSessao.getState().sairExcluida()],
  ])('%s não traz o tutorial de volta', (_, mudar) => {
    useTutorial.getState().marcarVisto()
    mudar()
    expect(useTutorial.getState().visto).toBe(true)
    expect(localStorage.getItem(CHAVE)).toBe('1')
  })
})
