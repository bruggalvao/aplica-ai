import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { Barra } from '@/componentes/Barra'
import { useAparencia } from '@/estado/aparencia'
import { useLoja } from '@/estado/loja'

const montar = () =>
  render(
    <LazyMotion features={domMax} strict>
      <Barra rota="hoje" />
    </LazyMotion>,
  )
const salvo = () => JSON.parse(localStorage.getItem('fastapply:aparencia') ?? '{}')

beforeAll(() => {
  window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  useAparencia.setState({ tema: null, recolhida: false })
})

describe('barra lateral', () => {
  it('marca a tela atual e mostra quantas vagas esperam na fila', () => {
    montar()
    const [lateral] = screen.getAllByRole('navigation', { name: 'Principal' })
    expect(within(lateral).getByRole('link', { name: 'Hoje' })).toHaveAttribute('aria-current', 'page')
    expect(within(lateral).getByRole('link', { name: /Agenda/ })).not.toHaveAttribute('aria-current')
    const fila = useLoja.getState().fila.length
    expect(within(lateral).getByRole('link', { name: `Fila do robô, ${fila} vagas esperando` })).toBeInTheDocument()
  })
  it('no mobile, as telas sem aba marcam o Perfil', () => {
    render(
      <LazyMotion features={domMax} strict>
        <Barra rota="mentor" />
      </LazyMotion>,
    )
    const abas = screen.getByRole('navigation', { name: 'Abas' })
    expect(within(abas).getByRole('link', { name: 'Perfil' })).toHaveAttribute('aria-current', 'page')
  })
  it('o menu da conta leva ao perfil e fecha com Esc', async () => {
    montar()
    const { nome } = useLoja.getState().perfil
    const gatilho = screen.getByRole('button', { name: `${nome}, abrir menu da conta` })
    await userEvent.click(gatilho)
    expect(gatilho).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(gatilho).toHaveFocus()
    await userEvent.click(gatilho)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ver perfil' }))
    expect(location.hash).toBe('#perfil')
  })
  it('troca o tema pelo menu da conta e guarda', async () => {
    montar()
    const { nome } = useLoja.getState().perfil
    const gatilho = screen.getByRole('button', { name: `${nome}, abrir menu da conta` })
    await userEvent.click(gatilho)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Usar tema claro' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(salvo().tema).toBe('light')
    await userEvent.click(gatilho)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Usar tema escuro' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
  it('ignora preferência estragada no navegador', async () => {
    localStorage.setItem('fastapply:aparencia', '{"tema":"roxo","recolhida":"sim"}')
    vi.resetModules()
    const { useAparencia: nova } = await import('@/estado/aparencia')
    expect(nova.getState()).toMatchObject({ tema: null, recolhida: false })
  })
})
