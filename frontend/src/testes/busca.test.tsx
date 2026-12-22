import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { Busca } from '@/componentes/Busca'
import { useLoja } from '@/estado/loja'
import { useTela } from '@/estado/tela'

const montar = () =>
  render(
    <LazyMotion features={domMax}>
      <Busca />
    </LazyMotion>,
  )

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView = () => {}
})
beforeEach(() => {
  location.hash = ''
  useTela.setState({ modal: null, aberto: false })
})

describe('busca do topo', () => {
  it('abre embaixo ao clicar, com poucos itens, e fecha no Esc', async () => {
    montar()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('combobox'))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.getAllByRole('option').length).toBeLessThanOrEqual(6)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  })
  it('abre com Ctrl K e vai para a tela, mesmo sem acento', async () => {
    montar()
    await userEvent.keyboard('{Control>}k{/Control}')
    await userEvent.keyboard('integracoes')
    await userEvent.click(await screen.findByRole('option', { name: 'Integrações' }))
    expect(location.hash).toBe('#integracoes')
    expect(screen.getByRole('combobox')).not.toHaveFocus()
  })
  it('abre a candidatura escolhida', async () => {
    montar()
    const [primeira] = useLoja.getState().candidaturas
    await userEvent.click(screen.getByRole('combobox'))
    await userEvent.click(screen.getAllByRole('option')[0])
    expect(useTela.getState()).toMatchObject({ aberto: true, modal: { tipo: 'candidatura', id: primeira.id } })
  })
  it('o Enter abre o primeiro resultado depois de digitar', async () => {
    montar()
    await userEvent.type(screen.getByRole('combobox'), 'ga')
    await waitFor(() => expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true'))
    await userEvent.keyboard('{Enter}')
    expect(useTela.getState().aberto).toBe(true)
  })
  it('avisa quando não acha nada', async () => {
    montar()
    await userEvent.type(screen.getByRole('combobox'), 'zzzzz')
    expect(await screen.findByText('Nada com esse nome.')).toBeInTheDocument()
  })
})
