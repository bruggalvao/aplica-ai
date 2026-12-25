import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { Barra } from '@/componentes/Barra'
import { useAparencia } from '@/estado/aparencia'
import { useSessao } from '@/estado/sessao'

const EMAIL = 'ana@exemplo.com'
const montar = () =>
  render(
    <LazyMotion features={domMax} strict>
      <Barra rota="vagas" />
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
  useSessao.setState({ situacao: 'dentro', conta: { id: '1', email: EMAIL, dono: false, criada_em: '2026-12-14T00:00:00Z' } })
})

describe('barra lateral', () => {
  it('marca a tela atual', () => {
    montar()
    const [lateral] = screen.getAllByRole('navigation', { name: 'Principal' })
    expect(within(lateral).getByRole('link', { name: 'Vagas' })).toHaveAttribute('aria-current', 'page')
    expect(within(lateral).getByRole('link', { name: 'Candidaturas' })).not.toHaveAttribute('aria-current')
  })
  it('o menu da conta leva ao perfil e fecha com Esc', async () => {
    montar()
    const gatilho = screen.getByRole('button', { name: `${EMAIL}, abrir menu da conta` })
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
    const gatilho = screen.getByRole('button', { name: `${EMAIL}, abrir menu da conta` })
    await userEvent.click(gatilho)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Usar tema claro' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(salvo().tema).toBe('light')
    await userEvent.click(gatilho)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Usar tema escuro' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
  it('sem escolha, o tema acompanha o aparelho que muda com a tela aberta', async () => {
    let escuro = true
    let avisar = () => {}
    const original = window.matchMedia
    window.matchMedia = (() => ({
      get matches() {
        return escuro
      },
      addEventListener: (_: string, ouvir: () => void) => {
        avisar = ouvir
      },
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia
    montar()
    await userEvent.click(screen.getByRole('button', { name: `${EMAIL}, abrir menu da conta` }))
    expect(screen.getByRole('menuitem', { name: 'Usar tema claro' })).toBeInTheDocument()
    escuro = false
    act(() => avisar())
    expect(screen.getByRole('menuitem', { name: 'Usar tema escuro' })).toBeInTheDocument()
    window.matchMedia = original
  })
  it('ignora preferência estragada no navegador', async () => {
    localStorage.setItem('fastapply:aparencia', '{"tema":"roxo","recolhida":"sim"}')
    vi.resetModules()
    const { useAparencia: nova } = await import('@/estado/aparencia')
    expect(nova.getState()).toMatchObject({ tema: null, recolhida: false })
  })
})
