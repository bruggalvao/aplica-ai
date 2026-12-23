import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { useLoja } from '@/estado/loja'
import { Lista } from '@/componentes/Lista'
import { FormularioNova } from '@/componentes/FormularioNova'
import Fila from '@/telas/Fila'
import Mentor from '@/telas/Mentor'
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
  it('envia da fila uma vez só', () => {
    const [vaga] = inicial.fila
    inicial.enviarVaga(vaga.id)
    inicial.enviarVaga(vaga.id)
    expect(useLoja.getState().candidaturas).toHaveLength(inicial.candidaturas.length + 1)
    expect(useLoja.getState().fila).toHaveLength(inicial.fila.length - 1)
  })
  it('pula vaga e devolve para o mesmo lugar', () => {
    inicial.pularVaga(inicial.fila[2].id)
    useLoja.getState().aviso?.desfazer?.()
    expect(useLoja.getState().fila).toEqual(inicial.fila)
  })
})

describe('telas', () => {
  it('a fila mostra todas as próximas vagas sem rolagem própria', () => {
    const { container } = montar(<Fila />)
    expect(container.querySelectorAll('ol > li')).toHaveLength(inicial.fila.length - 1)
    expect(container.querySelector('[class*="overflow-y"]')).toBeNull()
  })
  it('a nota muda com o currículo e o perfil é salvo', async () => {
    // O perfil é guardado por conta: sem uma aberta, não há onde salvar.
    useLoja.setState({ contaId: '1' })
    montar(<Perfil />)
    const campo = screen.getByLabelText('Currículo em LaTeX')
    await userEvent.clear(campo)
    expect(await screen.findByText('Sem currículo ainda')).toBeInTheDocument()
    await userEvent.click(campo)
    await userEvent.paste('\\section{Skills} Python')
    expect(await screen.findByText('Precisa de ajuste')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(JSON.parse(localStorage.getItem('aplicaai:perfil:1') ?? '{}')).toMatchObject({ tex: '\\section{Skills} Python' })
  })
  it('recusa arquivo que não é .tex', async () => {
    montar(<Perfil />)
    await userEvent.upload(screen.getByLabelText('Arquivo .tex'), new File(['x'], 'cv.pdf'), { applyAccept: false })
    await waitFor(() => expect(useLoja.getState().aviso?.texto).toBe('Só aceito arquivo .tex'))
  })
  it('o mentor responde', async () => {
    montar(<Mentor />)
    await userEvent.click(screen.getByRole('button', { name: 'Quais são meus maiores gaps?' }))
    expect(await screen.findByText(/Seus maiores gaps/, undefined, { timeout: 2000 })).toBeInTheDocument()
  })
  it('nova candidatura pede os campos', async () => {
    montar(<FormularioNova />)
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    expect(screen.getByText(/Escreva o nome da empresa\./)).toBeInTheDocument()
    expect(useLoja.getState().candidaturas).toHaveLength(inicial.candidaturas.length)
  })
  it('a lista não desenha tudo de uma vez', () => {
    montar(<Lista candidaturas={inicial.candidaturas} />)
    expect(screen.queryAllByRole('listitem').length).toBeLessThan(60)
  })
})
