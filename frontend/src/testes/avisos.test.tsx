import { act, fireEvent, render, screen } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { Avisos } from '@/componentes/Avisos'
import { useLoja } from '@/estado/loja'

const avisar = (aviso: Parameters<ReturnType<typeof useLoja.getState>['avisar']>[0]) => act(() => useLoja.getState().avisar(aviso))
const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const botao = () => screen.queryByRole('button', { name: 'Desfazer' })

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
  // O jsdom não abre popover e trata o conteúdo dele como escondido.
  HTMLElement.prototype.showPopover = function () {
    this.removeAttribute('popover')
  }
  HTMLElement.prototype.hidePopover = () => {}
  window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  vi.useFakeTimers()
  useLoja.setState(useLoja.getInitialState(), true)
  render(
    <>
      <button type="button">Antes</button>
      <Avisos />
    </>,
  )
})
afterEach(() => {
  vi.useRealTimers()
})

describe('aviso com "Desfazer"', () => {
  it('fica 8 segundos; o aviso sem ação continua em 4,5', () => {
    avisar({ texto: 'Perfil salvo' })
    passar(4499)
    expect(useLoja.getState().aviso).not.toBeNull()
    passar(1)
    expect(useLoja.getState().aviso).toBeNull()

    avisar({ texto: 'Vaga descartada', desfazer: vi.fn() })
    passar(7999)
    expect(screen.getByRole('status')).toHaveTextContent('Vaga descartada')
    passar(1)
    expect(botao()).toBeNull()
  })
  it.each([
    ['mouse em cima', (el: HTMLElement) => fireEvent.pointerEnter(el), (el: HTMLElement) => fireEvent.pointerLeave(el)],
    ['foco dentro', () => botao()?.focus(), () => screen.getByRole('button', { name: 'Antes' }).focus()],
  ])('para com %s e continua de onde parou', (_, entrar, sair) => {
    avisar({ texto: 'Vaga descartada', desfazer: vi.fn() })
    passar(5000)
    act(() => void entrar(screen.getByRole('status')))
    passar(60_000)
    expect(botao()).not.toBeNull()
    act(() => void sair(screen.getByRole('status')))
    passar(2999)
    expect(botao()).not.toBeNull()
    passar(1)
    expect(botao()).toBeNull()
  })
  it('o aviso novo toma o lugar e conta do começo, mesmo com o mesmo texto', () => {
    avisar({ texto: 'Vaga descartada', desfazer: vi.fn() })
    passar(7000)
    const segundo = vi.fn()
    avisar({ texto: 'Vaga descartada', desfazer: segundo })
    passar(7000)
    fireEvent.click(botao() as HTMLElement)
    expect(segundo).toHaveBeenCalledOnce()
    expect(botao()).toBeNull()
  })
  it('o que o desfazer avisar fica na tela', () => {
    avisar({ texto: 'Vaga descartada', desfazer: () => useLoja.getState().avisar({ texto: 'Você está sem internet. Nada mudou.', erro: true }) })
    fireEvent.click(botao() as HTMLElement)
    expect(screen.getByRole('status')).toHaveTextContent('!Você está sem internet. Nada mudou.')
  })
  it('pelo teclado, o foco vem para o botão, e Esc ou Tab o devolve sem fechar o aviso', () => {
    const antes = screen.getByRole('button', { name: 'Antes' })
    for (const key of ['Escape', 'Tab']) {
      antes.focus()
      avisar({ texto: 'Vaga descartada', focar: true, desfazer: vi.fn() })
      expect(botao()).toHaveFocus()
      passar(20_000)
      fireEvent.keyDown(botao() as HTMLElement, { key: 'a' })
      expect(botao()).toHaveFocus()
      fireEvent.keyDown(botao() as HTMLElement, { key })
      expect(antes).toHaveFocus()
      expect(botao()).not.toBeNull()
    }
  })
  it('sem o teclado, o foco fica onde estava; depois de desfazer, volta para lá', () => {
    const antes = screen.getByRole('button', { name: 'Antes' })
    antes.focus()
    avisar({ texto: 'Vaga favoritada', desfazer: vi.fn() })
    expect(antes).toHaveFocus()
    act(() => botao()?.focus())
    fireEvent.click(botao() as HTMLElement)
    expect(antes).toHaveFocus()
  })
  it('sem lugar para voltar, Esc só solta o botão, e o aviso volta a contar', () => {
    avisar({ texto: 'Vaga favoritada', desfazer: vi.fn() })
    act(() => botao()?.focus())
    passar(20_000)
    fireEvent.keyDown(botao() as HTMLElement, { key: 'Escape' })
    expect(botao()).not.toHaveFocus()
    passar(8000)
    expect(botao()).toBeNull()
  })
  it('a falha com "Desfazer" é um alerta', () => {
    avisar({ texto: 'Não deu para desfazer. Tente de novo.', erro: true, desfazer: vi.fn() })
    expect(screen.getByRole('alert')).toHaveTextContent('Não deu para desfazer. Tente de novo.')
  })
})
