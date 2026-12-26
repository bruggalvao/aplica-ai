import { act, fireEvent, render, screen } from '@testing-library/react'
import { useUmPorVez } from '@/lib/um-por-vez'

let agora = 0
beforeEach(() => {
  agora = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => agora)
})
afterEach(() => vi.restoreAllMocks())

/** O botão não usa `disabled`, para o teste ver a trava e não o navegador. */
function Tela({ acao }: { acao: () => Promise<unknown> }) {
  const [rodando, umPorVez] = useUmPorVez()
  return (
    <button type="button" aria-busy={rodando} onClick={() => void umPorVez(acao).catch(() => {})}>
      Pedir
    </button>
  )
}
const botao = () => screen.getByRole('button', { name: 'Pedir' })
/** Toca e deixa chegar a resposta que já estiver pronta. */
const tocar = () => act(async () => void fireEvent.click(botao()))

it('o segundo toque de um toque duplo é ignorado, mesmo com a resposta já recebida', async () => {
  const acao = vi.fn(async () => {})
  render(<Tela acao={acao} />)
  await tocar()
  expect(botao()).toHaveAttribute('aria-busy', 'false')
  await tocar()
  expect(acao).toHaveBeenCalledTimes(1)
})
it.each([
  [499, 1],
  [500, 2],
])('%i ms depois do primeiro toque, são %i pedidos', async (espera, total) => {
  const acao = vi.fn(async () => {})
  render(<Tela acao={acao} />)
  await tocar()
  agora += espera
  await tocar()
  expect(acao).toHaveBeenCalledTimes(total)
})
it('um toque ignorado não estica a espera', async () => {
  const acao = vi.fn(async () => {})
  render(<Tela acao={acao} />)
  await tocar()
  agora += 300
  await tocar()
  agora += 200
  await tocar()
  expect(acao).toHaveBeenCalledTimes(2)
})
it('com o pedido no ar, a trava dura o quanto ele durar, e a resposta lenta não ganha espera extra', async () => {
  let responder = () => {}
  const acao = vi.fn(
    () =>
      new Promise<void>((pronto) => {
        responder = pronto
      }),
  )
  render(<Tela acao={acao} />)
  await tocar()
  agora += 1500
  expect(botao()).toHaveAttribute('aria-busy', 'true')
  await tocar()
  expect(acao).toHaveBeenCalledTimes(1)
  agora += 1500
  await act(async () => responder())
  await tocar()
  expect(acao).toHaveBeenCalledTimes(2)
})
it('uma ação que dá erro abre a trava', async () => {
  const acao = vi.fn(() => Promise.reject(new Error('falhou')))
  render(<Tela acao={acao} />)
  await tocar()
  expect(botao()).toHaveAttribute('aria-busy', 'false')
  agora += 500
  await tocar()
  expect(acao).toHaveBeenCalledTimes(2)
})
