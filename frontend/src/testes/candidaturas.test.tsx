import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { App } from '@/App'
import { type Candidatura, useCandidaturas } from '@/estado/candidaturas'
import { useLoja } from '@/estado/loja'
import { type Conta, useSessao } from '@/estado/sessao'
import { useVagas } from '@/estado/vagas'
import { TOQUE_DUPLO } from '@/lib/um-por-vez'
import { candidatura, emEntrevista, guardada, idCand, listar, pagina, varias } from './dados-de-candidaturas'
import { lista, SEM_VAGAS, vaga } from './dados-de-vagas'

const ana: Conta = { id: '1', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }

type Simulada = () => Response | Promise<Response>
const json =
  (status: number, corpo?: unknown): Simulada =>
  () =>
    new Response(corpo === undefined ? null : JSON.stringify(corpo), { status })
const nuncaResponde: Simulada = () => new Promise<Response>(() => {})
const buscar = vi.fn<typeof fetch>()
const api = new Map<string, Simulada>()
const semSimulacao: string[] = []
const simular = (pedido: string, resposta: Simulada) => api.set(pedido, resposta)
const ENVIADAS = `GET ${listar('enviada')}`
const ENTREVISTAS = `GET ${listar('entrevista')}`
function simularGrupos(enviadas: Candidatura[], entrevistas: Candidatura[] = []) {
  simular(ENVIADAS, json(200, pagina(enviadas)))
  simular(ENTREVISTAS, json(200, pagina(entrevistas)))
}

/** A tela Vagas com uma vaga, para quem sai daqui ou vem de lá. */
function simularVagas() {
  for (const [endereco, corpo] of SEM_VAGAS) simular(`GET ${endereco}`, json(200, corpo))
  simular('GET /v1/jobs?filtro=todas', json(200, lista([vaga(1)])))
}

const sessaoInicial = useSessao.getState()
const abrir = (endereco = '/#candidaturas') => {
  history.replaceState(null, '', endereco)
  return render(<App />)
}
const coluna = (nome: RegExp) => within(screen.getByRole('region', { name: nome }))
const cartao = async (nome: string) => (await screen.findByRole('heading', { level: 3, name: nome })).closest('article') as HTMLElement
let ondeTocar = 0
/** Cada toque em um lugar: o app ignora por meio segundo o segundo toque no mesmo ponto, e o próximo teste não pode pegar esse resto. */
const clicar = (alvo: HTMLElement) => {
  ondeTocar += 1000
  fireEvent.click(alvo, { detail: 1, clientX: ondeTocar })
}
const resumo = () => screen.getByRole('heading', { level: 1 }).nextElementSibling

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
  Element.prototype.scrollTo = () => {}
  HTMLElement.prototype.showPopover = () => {}
  HTMLElement.prototype.hidePopover = () => {}
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  useSessao.setState(sessaoInicial, true)
  useVagas.getState().esquecer()
  useCandidaturas.getState().esquecer()
  useLoja.setState(useLoja.getInitialState(), true)
  localStorage.clear()
  sessionStorage.clear()
  api.clear()
  semSimulacao.length = 0
  simular('GET /v1/account', json(200, ana))
  simular('GET /v1/jobs?filtro=novas&limite=1', json(200, lista([])))
  buscar.mockReset()
  buscar.mockImplementation(async (url, opcoes) => {
    const pedido = `${opcoes?.method ?? 'GET'} ${String(url)}`
    const resposta = api.get(pedido)
    if (!resposta) {
      semSimulacao.push(pedido)
      throw new TypeError('pedido não simulado')
    }
    return resposta()
  })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(semSimulacao).toEqual([])
})

describe('grupos', () => {
  it('cada um com seu número, e a soma no topo', async () => {
    simularGrupos(varias(1, 3), [emEntrevista(4)])
    abrir()
    expect(await screen.findByRole('region', { name: 'Me candidatei 3' })).toBeInTheDocument()
    expect(coluna(/^Entrevista 1$/).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Me candidatei 3', 'Entrevista 1'])
    expect(resumo()).toHaveTextContent('4 em andamento')
  })
  it('o cartão mostra a nota de agora e há quanto tempo, pela data de cada grupo', async () => {
    const agora = Date.now()
    const nota = { vaga: guardada(1, { nota: 9 }) }
    simularGrupos(
      [candidatura(1, { ...nota, enviadaEm: agora }), candidatura(2, { enviadaEm: agora - 4 * 86_400_000 })],
      [emEntrevista(3, { historico: [{ etapa: 'entrevista', em: agora }] })],
    )
    abrir()
    expect(await cartao('Cargo 1')).toHaveTextContent('HojeSua nota 9')
    expect(await cartao('Cargo 2')).toHaveTextContent('Há 4 dias')
    expect(await cartao('Cargo 2')).not.toHaveTextContent('Sua nota')
    expect(await cartao('Cargo 3')).toHaveTextContent('Desde hoje')
  })
  it('a nota zero é uma nota', async () => {
    simularGrupos([candidatura(1, { vaga: guardada(1, { nota: 0 }) })])
    abrir()
    expect(await cartao('Cargo 1')).toHaveTextContent('Sua nota 0')
  })
  it('dois cliques em "Virou entrevista" gravam uma vez só', async () => {
    simularGrupos(varias(1, 1))
    simular(`PATCH /v1/applications/${idCand(1)}/stage`, nuncaResponde)
    abrir()
    const botao = within(await cartao('Cargo 1')).getByRole('button')
    clicar(botao)
    clicar(botao)
    await waitFor(() => expect(botao).toHaveTextContent('Salvando…'))
    expect(buscar.mock.calls.filter(([, opcoes]) => opcoes?.method === 'PATCH')).toHaveLength(1)
  })
  it('o segundo toque não marca o cartão que subiu, mesmo com a resposta já recebida', async () => {
    simularGrupos(varias(1, 2))
    simular(`PATCH /v1/applications/${idCand(1)}/stage`, json(200, emEntrevista(1)))
    abrir()
    const botao = within(await cartao('Cargo 1')).getByRole('button')
    // O meio segundo só acaba quando o teste manda: num computador lento ele acabaria antes do segundo toque.
    const relogio = setTimeout
    let acabar = () => {}
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((acao: () => void, ms?: number) => {
      if (ms !== TOQUE_DUPLO) return relogio(acao, ms)
      acabar = acao
      return 0
    }) as unknown as typeof setTimeout)
    const lugar = { detail: 1, clientX: -5000 }
    fireEvent.click(botao, lugar)
    await waitFor(() => expect(useCandidaturas.getState().entrevista.total).toBe(1))
    fireEvent.click(within(await cartao('Cargo 2')).getByRole('button'), lugar)
    acabar()
    expect(buscar.mock.calls.filter(([, opcoes]) => opcoes?.method === 'PATCH')).toHaveLength(1)
  })
  it('quem foi para outro lugar enquanto salvava não perde o foco', async () => {
    simularGrupos(varias(1, 2))
    let confirmar = (_: Response) => {}
    simular(`PATCH /v1/applications/${idCand(1)}/stage`, () => new Promise<Response>((resolver) => (confirmar = resolver)))
    abrir()
    clicar(within(await cartao('Cargo 1')).getByRole('button'))
    const outro = screen.getByRole('radio', { name: 'Entrevista 0' })
    outro.focus()
    await waitFor(() => expect(buscar.mock.lastCall?.[1]?.method).toBe('PATCH'))
    confirmar(new Response(JSON.stringify(emEntrevista(1))))
    await waitFor(() => expect(useCandidaturas.getState().entrevista.total).toBe(1))
    expect(await screen.findByText('Virou entrevista', { selector: '#avisos *' })).toBeInTheDocument()
    expect(outro).toHaveFocus()
  })
  it('quem já foi para Vagas não perde o foco quando a resposta chega', async () => {
    simularGrupos(varias(1, 2))
    simularVagas()
    let confirmar = (_: Response) => {}
    simular(`PATCH /v1/applications/${idCand(1)}/stage`, () => new Promise<Response>((resolver) => (confirmar = resolver)))
    abrir()
    clicar(within(await cartao('Cargo 1')).getByRole('button'))
    location.hash = 'vagas'
    const filtro = await screen.findByRole('radio', { name: /^Todas/ })
    confirmar(new Response(JSON.stringify(emEntrevista(1))))
    await waitFor(() => expect(useCandidaturas.getState().entrevista.total).toBe(1))
    expect(await screen.findByText('Virou entrevista', { selector: '#avisos *' })).toBeInTheDocument()
    expect(filtro).not.toHaveFocus()
  })
  it('um link só por cartão: "Ver vaga" não é lido de novo', async () => {
    simularGrupos([], [emEntrevista(1)])
    abrir()
    const dentro = within(await cartao('Cargo 1'))
    expect(dentro.getAllByRole('link').map((l) => l.textContent)).toEqual(['Cargo 1'])
    expect(dentro.getByText('Ver vaga')).toHaveAttribute('aria-hidden', 'true')
  })
  it('a criada à mão, sem vaga, não tem link nem "Ver vaga"', async () => {
    simularGrupos([candidatura(1, { vaga: null })], [emEntrevista(2, { vaga: null })])
    abrir()
    expect(within(await cartao('Cargo 1')).getByRole('button', { name: 'Virou entrevista: Cargo 1, Empresa 1' })).toBeInTheDocument()
    expect(screen.queryByText('Ver vaga')).toBeNull()
    expect(within(screen.getByRole('main')).queryByRole('link')).toBeNull()
  })
})

describe('estados', () => {
  it('um grupo vazio explica o que falta', async () => {
    simularGrupos(varias(1, 1))
    abrir()
    expect(await screen.findByText('Nenhuma entrevista ainda.')).toBeInTheDocument()
    expect(screen.getByText('Quando uma candidatura virar entrevista, marque no cartão dela.')).toBeInTheDocument()
  })
  it('só com entrevistas, "Me candidatei" diz que nenhuma espera resposta', async () => {
    simularGrupos([], [emEntrevista(1)])
    abrir()
    expect(await screen.findByText('Nenhuma esperando resposta.')).toBeInTheDocument()
  })
  it('enquanto um grupo não chega e o outro está vazio, não diz que está vazio', async () => {
    simular(ENVIADAS, json(200, pagina([])))
    simular(ENTREVISTAS, nuncaResponde)
    abrir()
    expect(await screen.findByText('Carregando candidaturas')).toBeInTheDocument()
    await waitFor(() => expect(useCandidaturas.getState().enviada.situacao).toBe('pronta'))
    expect(screen.queryByText(/^Nenhuma/)).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })
  it('enquanto um grupo não chega, o outro já mostra os cartões', async () => {
    simular(ENVIADAS, json(200, pagina(varias(1, 1))))
    simular(ENTREVISTAS, nuncaResponde)
    abrir()
    expect(await cartao('Cargo 1')).toBeInTheDocument()
  })
  it('um grupo que falhou tenta de novo sozinho, sem número e sem soma no topo', async () => {
    simularGrupos(varias(1, 2))
    simular(ENTREVISTAS, json(500))
    abrir()
    expect(await screen.findByRole('heading', { name: 'Não consegui carregar suas candidaturas.' })).toBeInTheDocument()
    expect(await cartao('Cargo 1')).toBeInTheDocument()
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Me candidatei 2', 'Entrevista'])
    expect(resumo()).toBeNull()
    const antes = buscar.mock.calls.length
    simular(ENTREVISTAS, json(200, pagina([emEntrevista(5)])))
    await userEvent.click(coluna(/^Entrevista/).getByRole('button', { name: 'Tentar de novo' }))
    expect(await cartao('Cargo 5')).toBeInTheDocument()
    expect(buscar.mock.calls.slice(antes).map(([url]) => url)).toEqual([listar('entrevista')])
  })
  it('sem internet nos dois, um aviso só, e carrega quando a conexão volta', async () => {
    const rede = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    simular(ENVIADAS, () => Promise.reject(new TypeError('rede')))
    simular(ENTREVISTAS, () => Promise.reject(new TypeError('rede')))
    abrir()
    expect(await screen.findAllByRole('heading', { name: 'Você está sem internet' })).toHaveLength(1)
    rede.mockReturnValue(true)
    simularGrupos(varias(1, 1))
    window.dispatchEvent(new Event('online'))
    expect(await cartao('Cargo 1')).toBeInTheDocument()
  })
})

describe('a vaga guardada', () => {
  const abrirGuardada = async (mais: Partial<Candidatura>) => {
    const inteira = candidatura(1, mais)
    simularGrupos([inteira])
    simular(`GET /v1/applications/${idCand(1)}`, json(200, inteira))
    abrir(`/#candidaturas/${idCand(1)}`)
    const aberta = await screen.findByRole('article', { name: 'Vaga aberta' })
    await within(aberta).findByText('Candidatura')
    return within(aberta)
  }
  it('mostra a cópia, sem pedir a vaga, que pode ter mudado', async () => {
    const aberta = await abrirGuardada({
      enviadaEm: Date.now(),
      vaga: guardada(1, { id: '00000000-0000-4000-8000-000000000001', cidade: 'Recife', salario: 'R$ 12.000', descricao: 'Como era no dia.' }),
    })
    for (const texto of ['Remoto, Recife', 'Pleno', 'R$ 12.000', 'Hoje, no Gupy', 'Como era no dia.']) expect(aberta.getByText(texto)).toBeInTheDocument()
    const link = aberta.getByRole('link', { name: 'Abrir vaga no site: Cargo 1, em outra aba' })
    expect(link).toHaveAttribute('href', 'https://exemplo.com/vagas/1')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // Aqui não se marca nada: isso é da tela Vagas.
    for (const nome of [/Favoritar/, /Descartar/, /^\d+$/]) expect(aberta.queryByRole('button', { name: nome })).toBeNull()
    expect(buscar.mock.calls.filter(([url]) => String(url).startsWith('/v1/jobs/'))).toEqual([])
  })
  it('sem salário, diz que não foi informado', async () => {
    const aberta = await abrirGuardada({ vaga: guardada(1) })
    expect(aberta.getByText('Salário').parentElement).toHaveTextContent('Não informado')
  })
  it('ao sair, a candidatura aberta não fica na memória', async () => {
    await abrirGuardada({})
    await userEvent.click(screen.getAllByRole('button', { name: 'Voltar para Candidaturas' })[0] as HTMLElement)
    await waitFor(() => expect(useCandidaturas.getState().aberta).toBeNull())
  })
  it('aberta a partir de Vagas, não é pedida como se fosse uma vaga', async () => {
    simularGrupos(varias(1, 1))
    simularVagas()
    simular(`GET /v1/applications/${idCand(1)}`, json(200, candidatura(1)))
    simular(`GET /v1/jobs/${idCand(1)}`, json(404, {}))
    abrir('/#vagas')
    await screen.findByRole('radio', { name: /^Todas/ })
    location.hash = `candidaturas/${idCand(1)}`
    expect(await screen.findByText('Sobre a vaga')).toBeInTheDocument()
    expect(buscar.mock.calls.map(([url]) => url)).not.toContain(`/v1/jobs/${idCand(1)}`)
  })
  it('link que não é http nem https não vira link', async () => {
    const aberta = await abrirGuardada({ vaga: guardada(1, { url: 'javascript:alert(1)', descricao: '' }) })
    expect(aberta.getByText('O link desta vaga não é válido.')).toBeInTheDocument()
    expect(aberta.queryByRole('link')).toBeNull()
    expect(aberta.getByText('A fonte não informou a descrição.')).toBeInTheDocument()
  })
  it('a criada à mão, aberta pelo endereço, não quebra a tela', async () => {
    const aberta = await abrirGuardada({ vaga: null })
    expect(aberta.getByRole('heading', { level: 2, name: 'Cargo 1' })).toBeInTheDocument()
    expect(aberta.queryByText('O link desta vaga não é válido.')).toBeNull()
  })
  it('a que não existe leva de volta', async () => {
    simularGrupos(varias(2, 2))
    simular(`GET /v1/applications/${idCand(1)}`, json(404, {}))
    abrir(`/#candidaturas/${idCand(1)}`)
    expect(await screen.findByRole('heading', { name: 'Esta candidatura não existe.' })).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Voltar para Candidaturas' })[0] as HTMLElement)
    await waitFor(() => expect(location.hash).toBe('#candidaturas'))
  })
  it('a falha deixa tentar de novo', async () => {
    simularGrupos(varias(1, 1))
    simular(`GET /v1/applications/${idCand(1)}`, json(500))
    abrir(`/#candidaturas/${idCand(1)}`)
    expect(await screen.findByRole('heading', { name: 'Não consegui abrir esta vaga.' })).toBeInTheDocument()
    simular(`GET /v1/applications/${idCand(1)}`, json(200, candidatura(1)))
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Sobre a vaga')).toBeInTheDocument()
  })
  it.each(['/#candidaturas/nao-e-uma', `/#candidaturas/${idCand(1)}/mais`])('%s vira #candidaturas', async (endereco) => {
    simularGrupos(varias(1, 1))
    abrir(endereco)
    await cartao('Cargo 1')
    await waitFor(() => expect(location.hash).toBe('#candidaturas'))
  })
})

it('nada fica guardado no aparelho', async () => {
  simularGrupos(varias(1, 2))
  abrir()
  await cartao('Cargo 1')
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/Cargo|Empresa|0000-4000/)
})
