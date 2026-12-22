import { act, fireEvent, render, screen } from '@testing-library/react'
import { domMax, LazyMotion } from 'motion/react'
import { criarExemplo } from '@/dados/exemplo'
import { type Contas, gerarCodigo, proximaVaga, TETO_SEGURO, VALIDADE_DO_CODIGO } from '@/dominio/robo'
import type { Candidatura, Plataforma, Vaga } from '@/dominio/tipos'
import { useIntegracoes } from '@/estado/integracoes'
import { useLoja } from '@/estado/loja'
import Integracoes from '@/telas/Integracoes'

const AGORA = new Date(2026, 11, 12, 15).getTime()
const exemplo = criarExemplo(AGORA)
const vaga = (id: string, plataforma: Plataforma): Vaga => ({ ...exemplo.fila[0], id, plataforma })
const enviada = (plataforma: Plataforma): Candidatura => ({ ...exemplo.candidaturas[0], plataforma, peloRobo: true, enviadaEm: AGORA })
const contas = (teto: number): Contas => ({ LinkedIn: { logada: true, teto }, Gupy: { logada: false, teto: TETO_SEGURO } })
const lojaInicial = useLoja.getState()
const inicial = useIntegracoes.getState()
const montar = () =>
  render(
    <LazyMotion features={domMax}>
      <Integracoes />
    </LazyMotion>,
  )
const clicar = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  useLoja.setState(lojaInicial, true)
  useIntegracoes.setState(inicial, true)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('próxima vaga do robô', () => {
  const fila = [vaga('g', 'Gupy'), vaga('l', 'LinkedIn'), vaga('a', 'Ashby')]
  it('pula conta com login vencido', () => expect(proximaVaga(fila, [], contas(5), AGORA)?.id).toBe('l'))
  it('para no limite da conta', () => expect(proximaVaga(fila, [enviada('LinkedIn')], contas(1), AGORA)?.id).toBe('a'))
  it('não envia quando só sobra conta travada', () => expect(proximaVaga([fila[0]], [], contas(5), AGORA)).toBeUndefined())
})

it('gera código sem letra confusa', () => expect(gerarCodigo()).toMatch(/^[A-HJKMNP-TV-Z2-9]{4}-[A-HJKMNP-TV-Z2-9]{4}$/))

it('o limite fica entre zero e o seguro', () => {
  inicial.mudarTeto('LinkedIn', 999)
  expect(useIntegracoes.getState().contas.LinkedIn.teto).toBe(TETO_SEGURO)
  inicial.mudarTeto('LinkedIn', -3)
  expect(useIntegracoes.getState().contas.LinkedIn.teto).toBe(0)
})

it('liga o Google e arruma a Gupy', () => {
  montar()
  expect(screen.getByText('Desconectado')).toBeInTheDocument()
  clicar('Conectar Google Agenda')
  expect(screen.getByText(/^Conectada/)).toBeInTheDocument()
  clicar('Arrumar login')
  clicar('Já entrei')
  expect(screen.queryByText(/Login vencido/)).not.toBeInTheDocument()
})

it('pede certeza para desconectar e o código vence', () => {
  vi.useFakeTimers()
  montar()
  clicar('Desconectar')
  expect(useIntegracoes.getState().roboConectado).toBe(true)
  clicar('Desconectar')
  expect(screen.getByText('Conecte seu robô')).toBeInTheDocument()
  act(() => {
    vi.advanceTimersByTime(VALIDADE_DO_CODIGO + 1000)
  })
  expect(screen.getByRole('button', { name: 'Simular a conexão' })).toBeDisabled()
  clicar('Gerar outro código')
  expect(screen.getByRole('button', { name: 'Simular a conexão' })).toBeEnabled()
})
