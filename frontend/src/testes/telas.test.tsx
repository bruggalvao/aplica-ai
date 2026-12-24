import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { useLoja } from '@/estado/loja'
import { Lista } from '@/componentes/Lista'
import Perfil from '@/telas/Perfil'

const inicial = useLoja.getState()
const montar = (tela: React.ReactNode) => render(<LazyMotion features={domMax}>{tela}</LazyMotion>)

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  localStorage.clear()
  useLoja.setState(inicial, true)
})

describe('loja', () => {
  it('move de etapa e desfaz', () => {
    const { id, etapa, historico } = inicial.candidaturas[0]
    inicial.mover(id, 'oferta')
    expect(useLoja.getState().candidaturas[0]).toMatchObject({ etapa: 'oferta' })
    useLoja.getState().aviso?.desfazer?.()
    expect(useLoja.getState().candidaturas[0]).toMatchObject({ etapa, historico })
  })
})

describe('telas', () => {
  it('o resumo acompanha o currículo e o perfil é salvo', async () => {
    // O perfil é guardado por conta: sem uma aberta, não há onde salvar.
    useLoja.setState({ contaId: '1' })
    montar(<Perfil />)
    const campo = screen.getByLabelText('Currículo em LaTeX')
    await userEvent.clear(campo)
    expect(await screen.findByText('Nenhum currículo ainda')).toBeInTheDocument()
    await userEvent.click(campo)
    await userEvent.paste('\\section{Skills} Python')
    expect(await screen.findByText('1 linhas de LaTeX')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(JSON.parse(localStorage.getItem('aplicaai:perfil:1') ?? '{}')).toMatchObject({ tex: '\\section{Skills} Python' })
  })
  it('recusa arquivo que não é .tex', async () => {
    montar(<Perfil />)
    await userEvent.upload(screen.getByLabelText('Arquivo .tex'), new File(['x'], 'cv.pdf'), { applyAccept: false })
    await waitFor(() => expect(useLoja.getState().aviso?.texto).toBe('Só aceito arquivo .tex'))
  })
  it('a lista não desenha tudo de uma vez', () => {
    montar(<Lista candidaturas={inicial.candidaturas} />)
    expect(screen.queryAllByRole('listitem').length).toBeLessThan(60)
  })
})
