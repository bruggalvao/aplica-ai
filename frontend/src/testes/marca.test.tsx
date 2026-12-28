import { act, cleanup, fireEvent, render } from '@testing-library/react'

/** Cada teste começa como uma página recém-aberta. */
async function abrirPagina() {
  vi.resetModules()
  return (await import('@/componentes/Marca')).Marca
}
const animacoes = (tela: Element) => [...tela.querySelectorAll<HTMLImageElement>('img[src^="/assets/logo-animada.svg"]')]
const parada = (tela: Element) => tela.querySelector('img[src^="data:image/svg+xml"]')
const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms))

describe('Marca', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('sem `animada`, só tem a logo parada', async () => {
    const Marca = await abrirPagina()
    const { container } = render(<Marca />)
    expect(parada(container)).not.toBeNull()
    expect(animacoes(container)).toHaveLength(0)
  })

  it('a animação dura 2,4 s depois de carregar e deixa a logo parada', async () => {
    const Marca = await abrirPagina()
    const { container } = render(<Marca animada />)
    // Internet lenta: o tempo só conta depois que o desenho chega.
    passar(10_000)
    expect(animacoes(container)).toHaveLength(1)
    fireEvent.load(animacoes(container)[0])
    passar(2399)
    expect(animacoes(container)).toHaveLength(1)
    passar(1)
    expect(animacoes(container)).toHaveLength(0)
    expect(parada(container)).not.toBeNull()
  })

  it('enquanto a animação carrega, o bloco dela não cobre a logo parada', async () => {
    const Marca = await abrirPagina()
    const { container } = render(<Marca animada />)
    const [animacao] = animacoes(container)
    expect(animacao.parentElement).toHaveClass('invisible')
    fireEvent.load(animacao)
    expect(animacao.parentElement).not.toHaveClass('invisible')
  })

  it('depois do fim, outra tela não anima de novo', async () => {
    const Marca = await abrirPagina()
    const primeira = render(<Marca animada />)
    fireEvent.load(animacoes(primeira.container)[0])
    passar(2400)
    primeira.unmount()
    expect(animacoes(render(<Marca animada />).container)).toHaveLength(0)
  })

  it('quem sai do "Carregando..." antes do fim vê a animação do começo na tela seguinte', async () => {
    const Marca = await abrirPagina()
    const carregando = render(<Marca animada />)
    const endereco = animacoes(carregando.container)[0].src
    fireEvent.load(animacoes(carregando.container)[0])
    passar(1000)
    carregando.unmount()
    // O relógio da tela que saiu não pode valer para a que entrou.
    passar(5000)
    const { container } = render(<Marca animada />)
    expect(animacoes(container)).toHaveLength(1)
    // Com o mesmo endereço, o Safari continuaria do meio.
    expect(animacoes(container)[0].src).not.toBe(endereco)
  })

  it('o menu lateral e o topo animam juntos, cada um até o seu fim', async () => {
    const Marca = await abrirPagina()
    const { container } = render(
      <>
        <Marca animada />
        <Marca animada />
      </>,
    )
    const [lateral, topo] = animacoes(container)
    fireEvent.load(lateral)
    passar(400)
    fireEvent.load(topo)
    passar(2000)
    expect(animacoes(container)).toEqual([topo])
    passar(400)
    expect(animacoes(container)).toHaveLength(0)
  })

  it('se a animação não carregar, fica a logo parada', async () => {
    const Marca = await abrirPagina()
    const { container } = render(<Marca animada />)
    fireEvent.error(animacoes(container)[0])
    expect(animacoes(container)).toHaveLength(0)
    expect(parada(container)).not.toBeNull()
  })
})
