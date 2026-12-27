import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { App } from '@/App'
import { useLoja } from '@/estado/loja'
import { usePerfil } from '@/estado/perfil'
import { type Conta, useSessao } from '@/estado/sessao'
import { type Filtro, useVagas, type Vaga, type VagaCompleta } from '@/estado/vagas'
import { completa, idDe, lista, vaga } from './dados-de-vagas'
import { SEM_CANDIDATURAS } from './dados-de-candidaturas'
import { CARGOS, NUNCA_SALVO } from './dados-de-perfil'

const ana: Conta = { id: '1', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }

type Simulada = () => Response | Promise<Response>
const json =
  (status: number, corpo?: unknown): Simulada =>
  () =>
    new Response(corpo === undefined ? null : JSON.stringify(corpo), { status })
const semRede: Simulada = () => Promise.reject(new TypeError('rede'))
const nuncaResponde: Simulada = () => new Promise<Response>(() => {})

const buscar = vi.fn<typeof fetch>()
const api = new Map<string, Simulada[]>()
const semSimulacao: string[] = []
/** Cada pedido ("MÉTODO /rota") responde em ordem; a última resposta se repete. */
const simular = (pedido: string, ...respostas: Simulada[]) => api.set(pedido, respostas)
const pedidos = (trecho: string) => buscar.mock.calls.map(([url, opcoes]) => `${opcoes?.method ?? 'GET'} ${String(url)}`).filter((p) => p.includes(trecho))

const DO_FILTRO: Record<Filtro, (v: Vaga) => boolean> = {
  todas: () => true,
  novas: (v) => v.nova,
  favoritas: (v) => v.favorita,
  com_nota: (v) => v.nota !== null,
}
/** As vagas como a API as devolve, em cada filtro. */
function simularVagas(...vagas: Vaga[]) {
  for (const [filtro, serve] of Object.entries(DO_FILTRO)) {
    const itens = vagas.filter(serve)
    simular(`GET /v1/jobs?filtro=${filtro}`, json(200, lista(itens)))
    simular(`GET /v1/jobs?filtro=${filtro}&limite=1`, json(200, lista(itens.slice(0, 1), itens.length)))
  }
}
const simularAberta = (n: number, mais: Partial<VagaCompleta> = {}) => {
  simular(`GET /v1/jobs/${idDe(n)}`, json(200, completa(n, mais)))
  simular(`PUT /v1/jobs/${idDe(n)}/seen`, json(204))
}

const sessaoInicial = useSessao.getState()
const abrir = (endereco = '/#vagas') => {
  history.replaceState(null, '', endereco)
  return render(<App />)
}
const cartao = async (nome: string) => (await screen.findByRole('link', { name: nome })).closest('article') as HTMLElement
const etiquetas = (dentro: HTMLElement) =>
  [...dentro.querySelectorAll('.whitespace-nowrap, .whitespace-normal')].filter((e) => e.tagName === 'SPAN').map((e) => e.textContent)
const aberta = () => screen.getByRole('article', { name: 'Vaga aberta' })
const filtros = () => within(screen.getByRole('radiogroup', { name: 'Mostrar' })).getAllByRole('radio')
const menu = (nome: string) => within(screen.getByRole('navigation', { name: nome }))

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
  usePerfil.getState().esquecer()
  useLoja.setState(useLoja.getInitialState(), true)
  localStorage.clear()
  sessionStorage.clear()
  api.clear()
  semSimulacao.length = 0
  simular('GET /v1/account', json(200, ana))
  buscar.mockReset()
  buscar.mockImplementation(async (url, opcoes) => {
    const pedido = `${opcoes?.method ?? 'GET'} ${String(url)}`
    const fila = api.get(pedido)
    if (!fila) {
      semSimulacao.push(pedido)
      throw new TypeError('pedido não simulado')
    }
    return ((fila.length > 1 ? fila.shift() : fila[0]) as Simulada)()
  })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(semSimulacao).toEqual([])
})

describe('o cartão', () => {
  it('mostra o que ajuda a decidir e diz o que a fonte não informou', async () => {
    simularVagas(
      vaga(1, {
        cargo: 'Engenheira de Dados',
        empresa: 'Vento Sul',
        fonte: 'LinkedIn',
        modalidade: 'hibrido',
        cidade: 'São Paulo',
        nivel: 'senior',
        nova: true,
        favorita: true,
        nota: 8,
      }),
      vaga(2, { cargo: 'Analista', modalidade: null, cidade: null, nivel: null }),
    )
    abrir()
    const cheio = await cartao('Engenheira de Dados')
    expect(within(cheio).getByText('Vento Sul, no LinkedIn')).toBeInTheDocument()
    expect(etiquetas(cheio)).toEqual(['Favorita', 'Sua nota 8', 'Nova', 'Híbrido, São Paulo', 'Sênior'])
    expect(etiquetas(await cartao('Analista'))).toEqual(['Modalidade não informada, cidade não informada', 'Nível não informado'])
  })
  it('"Candidatar" abre o site em outra aba, sem contar de onde a pessoa veio', async () => {
    simularVagas(vaga(1, { cargo: 'Analista', url: 'https://exemplo.com/v/1?a=b' }))
    abrir()
    await cartao('Analista')
    const link = screen.getByRole('link', { name: 'Candidatar: Analista, abre o site da vaga' })
    expect(link).toHaveAttribute('href', 'https://exemplo.com/v/1?a=b')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
  it('o endereço que não é http nem https não vira link, nem no cartão nem na vaga aberta', async () => {
    const url = 'javascript:alert(document.cookie)'
    simularVagas(vaga(1, { cargo: 'Analista', url }))
    simularAberta(1, { cargo: 'Analista', url })
    abrir(`/#vagas/${idDe(1)}`)
    expect(within(await cartao('Analista')).getByText('O link desta vaga não é válido.')).toBeInTheDocument()
    expect(await within(aberta()).findByText('O link desta vaga não é válido.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Candidatar/ })).toBeNull()
    expect(document.querySelector('[href^="javascript" i]')).toBeNull()
  })
})

describe('filtros', () => {
  const tres = [vaga(1, { nova: true }), vaga(2, { favorita: true }), vaga(3, { nota: 5 })]

  it('mostram quantas vagas cada um tem, e a escolha troca a lista sem perder o foco', async () => {
    simularVagas(...tres)
    abrir()
    await cartao('Cargo 1')
    await waitFor(() => expect(filtros().map((f) => f.textContent)).toEqual(['Novas 1', 'Todas 3', 'Favoritas 1', 'Com nota 1']))
    await userEvent.click(screen.getByRole('radio', { name: 'Favoritas 1' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Cargo 1' })).toBeNull())
    await cartao('Cargo 2')
    expect(screen.getByRole('radio', { name: 'Favoritas 1' })).toHaveFocus()
    expect(screen.getByRole('radio', { name: 'Favoritas 1' })).toBeChecked()
  })
  it('o número que falhou não aparece, sem aviso', async () => {
    simularVagas(...tres)
    simular('GET /v1/jobs?filtro=com_nota&limite=1', json(500))
    abrir()
    await cartao('Cargo 1')
    await waitFor(() => expect(filtros().map((f) => f.textContent)).toEqual(['Novas 1', 'Todas 3', 'Favoritas 1', 'Com nota']))
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('escolher o filtro que já está na tela não pede nada', async () => {
    simularVagas(...tres)
    abrir()
    await cartao('Cargo 1')
    buscar.mockClear()
    await userEvent.click(screen.getByRole('radio', { name: /^Todas/ }))
    expect(buscar).not.toHaveBeenCalled()
  })
  it.each([
    ['Novas', 'Nenhuma vaga nova.'],
    ['Favoritas', 'Nenhuma favorita ainda'],
    ['Com nota', 'Nenhuma vaga com nota ainda'],
  ])('%s vazia diz isso e volta para todas', async (nome, texto) => {
    simularVagas(vaga(1))
    abrir()
    await cartao('Cargo 1')
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(`^${nome}`) }))
    expect(await screen.findByRole('heading', { name: texto })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver todas as vagas' }))
    await cartao('Cargo 1')
    expect(screen.getByRole('radio', { name: /^Todas/ })).toBeChecked()
  })
  it('sem nenhuma vaga, não há o que filtrar', async () => {
    simularVagas()
    abrir()
    await screen.findByRole('heading', { name: 'Ainda não há vagas.' })
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })
})

describe('mostrar mais', () => {
  it('traz o resto, põe o foco na primeira que chegou e some no fim', async () => {
    simularVagas(vaga(1))
    simular('GET /v1/jobs?filtro=todas', json(200, lista([vaga(1)], 2, true)))
    simular(`GET /v1/jobs?filtro=todas&depois=${idDe(1)}`, json(500), json(200, lista([vaga(2)], 2)))
    abrir()
    await cartao('Cargo 1')
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não consegui carregar mais vagas.')
    await cartao('Cargo 1')
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }))
    await cartao('Cargo 2')
    expect(screen.getByRole('link', { name: 'Cargo 2' })).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Mostrar mais' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('sem lista', () => {
  it('carregando, avisa o leitor de tela e não diz que está vazia', async () => {
    simularVagas()
    simular('GET /v1/jobs?filtro=todas', nuncaResponde)
    abrir()
    expect(await screen.findByText('Carregando vagas')).toHaveAttribute('role', 'status')
    expect(screen.queryByText('Ainda não há vagas.')).toBeNull()
  })
  it('na falha, dá para tentar de novo', async () => {
    simularVagas(vaga(1))
    simular('GET /v1/jobs?filtro=todas', json(500), json(200, lista([vaga(1)])))
    abrir()
    expect(await screen.findByRole('heading', { name: 'Não consegui carregar suas vagas.' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await cartao('Cargo 1')
  })
  it('sem internet diz isso, e a volta da conexão tenta sozinha', async () => {
    const naRede = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    simularVagas(vaga(1))
    simular('GET /v1/jobs?filtro=todas', semRede, json(200, lista([vaga(1)])))
    abrir()
    expect(await screen.findByRole('heading', { name: 'Você está sem internet' })).toBeInTheDocument()
    expect(screen.getByText('Suas vagas aparecem quando a conexão voltar.')).toBeInTheDocument()
    naRede.mockReturnValue(true)
    act(() => void dispatchEvent(new Event('online')))
    await cartao('Cargo 1')
  })
})

describe('a vaga aberta', () => {
  it('mostra tudo, tira a etiqueta "Nova", baixa os números e deixa o cartão no filtro Novas', async () => {
    simularVagas(vaga(1, { nova: true }), vaga(2, { nova: true }))
    simularAberta(1, { nova: true, salario: 'R$ 12.000', cidade: 'Recife', encontrada_em: new Date().toISOString() })
    abrir()
    await cartao('Cargo 1')
    await userEvent.click(screen.getByRole('radio', { name: /^Novas/ }))
    await cartao('Cargo 1')
    await userEvent.click(screen.getByRole('link', { name: 'Cargo 1' }))
    expect(await within(aberta()).findByText('Descrição 1')).toBeInTheDocument()
    expect(location.hash).toBe(`#vagas/${idDe(1)}`)
    expect([...aberta().querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual(['Remoto, Recife', 'Pleno', 'R$ 12.000', 'Hoje, no Gupy'])
    expect(within(aberta()).getByRole('heading', { name: 'Cargo 1' })).toHaveFocus()
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Novas 1' })).toBeInTheDocument())
    expect(etiquetas(await cartao('Cargo 1'))).not.toContain('Nova')
    expect(etiquetas(await cartao('Cargo 2'))).toContain('Nova')
    expect(menu('Abas').getByRole('link', { name: /Vagas/ })).toHaveTextContent('Vagas1 nova')
    expect(pedidos('/seen')).toHaveLength(1)
  })
  it('diz o que a fonte não informou', async () => {
    simularVagas(vaga(1))
    simularAberta(1, { nivel: null, descricao: '  ' })
    abrir(`/#vagas/${idDe(1)}`)
    expect(await screen.findByText('A fonte não informou a descrição.')).toBeInTheDocument()
    expect([...aberta().querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual([
      'Remoto, cidade não informada',
      'Não informado',
      'Não informado',
      '20/12/2026, no Gupy',
    ])
  })
  it('o que veio da fonte é texto, nunca código da página', async () => {
    const codigo = '<img src=x onerror="window.invadido=1"><script>window.invadido=1</script>\n**https://exemplo.com**'
    simularVagas(vaga(1, { cargo: codigo, empresa: codigo, cidade: codigo }))
    simularAberta(1, { cargo: codigo, empresa: codigo, cidade: codigo, salario: codigo, descricao: codigo })
    abrir(`/#vagas/${idDe(1)}`)
    await within(await screen.findByRole('article', { name: 'Vaga aberta' })).findByText('Sobre a vaga')
    expect(aberta().querySelector('h3 + p')?.textContent).toBe(codigo)
    expect(document.querySelector('#root img, main img, main script, main strong')).toBeNull()
    expect(within(aberta()).getAllByRole('link')).toHaveLength(1)
  })
  it('enquanto carrega, o cartão já diz qual é', async () => {
    simularVagas(vaga(1))
    simular(`GET /v1/jobs/${idDe(1)}`, nuncaResponde)
    abrir()
    await userEvent.click(await screen.findByRole('link', { name: 'Cargo 1' }))
    expect(within(aberta()).getByRole('heading', { name: 'Cargo 1' })).toHaveFocus()
    expect(within(aberta()).getByText('Empresa 1')).toBeInTheDocument()
    expect(within(aberta()).getByRole('status')).toHaveTextContent('Carregando vaga')
  })
  it('na falha, dá para tentar de novo', async () => {
    simularVagas(vaga(1))
    simular(`GET /v1/jobs/${idDe(1)}`, json(500), json(200, completa(1)))
    abrir(`/#vagas/${idDe(1)}`)
    expect(await screen.findByRole('heading', { name: 'Não consegui abrir esta vaga.' })).toBeInTheDocument()
    await userEvent.click(within(aberta()).getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Descrição 1')).toBeInTheDocument()
  })
  it('a que não existe diz isso e volta para a lista', async () => {
    simularVagas(vaga(1))
    simular(`GET /v1/jobs/${idDe(9)}`, json(404))
    abrir(`/#vagas/${idDe(9)}`)
    expect(await screen.findByRole('heading', { name: 'Esta vaga não existe.' })).toBeInTheDocument()
    await userEvent.click(within(aberta()).getAllByRole('button', { name: 'Voltar para Vagas' }).at(-1) as HTMLElement)
    await waitFor(() => expect(location.hash).toBe('#vagas'))
    expect(await screen.findByText('Escolha uma vaga para ler.')).toBeInTheDocument()
  })
  it('sem vaga aberta, não abre nenhuma sozinha: isso tiraria a etiqueta sem a pessoa ler', async () => {
    simularVagas(vaga(1, { nova: true }))
    abrir()
    await cartao('Cargo 1')
    expect(screen.getByText('Escolha uma vaga para ler.')).toBeInTheDocument()
    expect(pedidos('/seen')).toEqual([])
  })
})

describe('marcar a vaga aberta', () => {
  const botao = (nome: string) => within(aberta()).getByRole('button', { name: nome })
  /** Cada toque em um lugar: o app ignora por meio segundo o segundo toque no mesmo ponto, e o próximo teste não pode pegar esse resto. */
  let lugar = 0
  const tocarEmDescartar = () => {
    lugar += 100
    fireEvent.click(botao('Descartar'), { detail: 1, clientX: lugar })
  }
  const avisado = () => useLoja.getState().aviso?.texto
  const gravacoes = () =>
    buscar.mock.calls
      .filter(([, o]) => o?.method !== 'GET' && o?.method)
      .map(([url, o]) => `${o?.method} ${String(url).split('/').at(-1)} ${o?.body ?? ''}`.trim())
  const naLista = () => [...document.querySelectorAll('[data-vaga]')].map((a) => a.textContent)
  /** Três vagas, com a de número `n` aberta por um clique no cartão. */
  async function comAberta(n: number, mais: Partial<VagaCompleta> = {}) {
    simularVagas(...[1, 2, 3].map((i) => (i === n ? vaga(i, mais) : vaga(i))))
    for (const i of [1, 2, 3]) {
      simularAberta(i, i === n ? mais : {})
      for (const metodo of ['PUT', 'DELETE']) for (const rota of ['favorite', 'discard', 'rating']) simular(`${metodo} /v1/jobs/${idDe(i)}/${rota}`, json(204))
    }
    abrir()
    await userEvent.click(await screen.findByRole('link', { name: `Cargo ${n}` }))
    await screen.findByText(`Descrição ${n}`)
  }
  /** A largura do celular. */
  const noCelular = () =>
    vi
      .spyOn(window, 'matchMedia')
      .mockImplementation((media) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList)

  it('a marca aparece no botão e na nota, e a etiqueta só no cartão', async () => {
    await comAberta(1, { favorita: true, nota: 8 })
    expect(botao('Favoritar')).toHaveAttribute('aria-pressed', 'true')
    expect(botao('8')).toHaveAttribute('aria-pressed', 'true')
    expect(within(aberta()).getAllByRole('button', { pressed: true })).toHaveLength(2)
    expect(within(aberta()).getByText('Sua nota é 8. Toque de novo no 8 para limpar.')).toBeInTheDocument()
    expect(within(aberta()).queryByText('Favorita')).toBeNull()
    expect(within(aberta()).queryByText('Sua nota 8')).toBeNull()
    const doCartao = await cartao('Cargo 1')
    expect(etiquetas(doCartao)).toEqual(expect.arrayContaining(['Favorita', 'Sua nota 8']))
    expect(within(doCartao).queryByRole('button')).toBeNull()
  })
  it('toque duplo em Favoritar ou no mesmo número é um só; trocar rápido de número vale', async () => {
    await comAberta(1)
    fireEvent.click(botao('Favoritar'))
    fireEvent.click(botao('Favoritar'))
    fireEvent.click(botao('7'))
    fireEvent.click(botao('8'))
    fireEvent.click(botao('8'))
    await waitFor(() => expect(gravacoes()).toEqual(['PUT favorite', 'PUT rating {"nota":7}', 'PUT rating {"nota":8}']))
    expect(botao('Favoritar')).toHaveAttribute('aria-pressed', 'true')
    expect(botao('8')).toHaveAttribute('aria-pressed', 'true')
  })
  it('tocar de novo na nota limpa', async () => {
    await comAberta(1, { nota: 8 })
    await userEvent.click(botao('8'))
    expect(within(aberta()).queryByText(/^Sua nota é/)).toBeNull()
    expect(within(aberta()).getByRole('group', { name: 'Sua nota, se quiser dar uma' })).toBeInTheDocument()
    await waitFor(() => expect(gravacoes()).toEqual(['DELETE rating']))
  })
  it('no computador, descartar abre a próxima sem criar histórico, e o toque duplo não descarta as duas', async () => {
    await comAberta(1)
    const antes = history.length
    fireEvent.click(botao('Descartar'), { detail: 1, clientX: 300, clientY: 500 })
    await screen.findByText('Descrição 2')
    fireEvent.click(botao('Descartar'), { detail: 2, clientX: 302, clientY: 500 })
    await waitFor(() => expect(avisado()).toBe('Vaga descartada'))
    expect(location.hash).toBe(`#vagas/${idDe(2)}`)
    expect(history.length).toBe(antes)
    expect(naLista()).toEqual(['Cargo 2', 'Cargo 3'])
    expect(gravacoes()).toEqual(['PUT discard'])
    expect(within(aberta()).getByRole('heading', { name: 'Cargo 2' })).toHaveFocus()
  })
  it('desfazer devolve o cartão ao lugar, com o foco nele, e não troca a vaga aberta', async () => {
    await comAberta(1)
    tocarEmDescartar()
    await screen.findByText('Descrição 2')
    // O popover do aviso fica escondido no jsdom.
    fireEvent.click(await screen.findByRole('button', { name: 'Desfazer', hidden: true }))
    expect(naLista()).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(screen.getByRole('link', { name: 'Cargo 1' })).toHaveFocus()
    expect(location.hash).toBe(`#vagas/${idDe(2)}`)
    await waitFor(() => expect(gravacoes()).toEqual(['PUT discard', 'DELETE discard']))
  })
  it('no computador, descartar a última fecha a vaga e põe o foco no último cartão', async () => {
    await comAberta(3)
    tocarEmDescartar()
    await waitFor(() => expect(location.hash).toBe('#vagas'))
    await waitFor(() => expect(screen.getByRole('link', { name: 'Cargo 2' })).toHaveFocus())
    await waitFor(() => expect(avisado()).toBe('Vaga descartada'))
  })
  it('no celular, descartar volta à lista, com o foco no cartão seguinte', async () => {
    noCelular()
    const voltar = vi.spyOn(history, 'back')
    await comAberta(1)
    tocarEmDescartar()
    await waitFor(() => expect(screen.getByRole('link', { name: 'Cargo 2' })).toHaveFocus())
    expect(voltar).toHaveBeenCalledTimes(1)
    expect(location.hash).toBe('#vagas')
    await waitFor(() => expect(avisado()).toBe('Vaga descartada'))
  })
  it('sem internet, descartar não sai da vaga', async () => {
    await comAberta(1)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    tocarEmDescartar()
    expect(avisado()).toBe('Você está sem internet. Nada mudou.')
    expect(location.hash).toBe(`#vagas/${idDe(1)}`)
    expect(naLista()).toHaveLength(3)
    expect(gravacoes()).toEqual([])
  })
  it('descartar a única vaga mostra a lista vazia', async () => {
    simularVagas(vaga(1))
    simularAberta(1)
    simular(`PUT /v1/jobs/${idDe(1)}/discard`, json(204))
    abrir()
    await userEvent.click(await screen.findByRole('link', { name: 'Cargo 1' }))
    await screen.findByText('Descrição 1')
    tocarEmDescartar()
    expect(await screen.findByRole('heading', { name: 'Ainda não há vagas.' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rever meu perfil' })).toHaveFocus())
  })
  it('a descartada aberta pelo endereço oferece desfazer o descarte', async () => {
    simularVagas(vaga(1))
    simularAberta(9, { descartada: true })
    simular(`DELETE /v1/jobs/${idDe(9)}/discard`, json(204))
    abrir(`/#vagas/${idDe(9)}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Desfazer descarte' }))
    expect(botao('Descartar')).toBeInTheDocument()
    await waitFor(() => expect(pedidos('/discard')).toEqual([`DELETE /v1/jobs/${idDe(9)}/discard`]))
  })
  it('a que já é candidatura não se descarta', async () => {
    await comAberta(1, { candidatura: { id: idDe(1), etapa: 'enviada' } })
    expect(botao('Favoritar')).toBeInTheDocument()
    expect(within(aberta()).queryByRole('button', { name: /[Dd]escart/ })).toBeNull()
  })
  // As duas frases estão no documento: a largura da tela esconde uma.
  it('Favoritas vazia ensina a favoritar: arrastando no celular, pela vaga aberta no computador', async () => {
    simularVagas(vaga(1))
    abrir()
    await userEvent.click(await screen.findByRole('radio', { name: /^Favoritas/ }))
    expect(await screen.findByText('Na lista, arraste uma vaga para a direita.')).toHaveClass('lg:hidden')
    expect(screen.getByText('Abra uma vaga e clique em Favoritar.')).toHaveClass('max-lg:hidden')
  })
})

describe('endereço da vaga', () => {
  it.each(['1', '', idDe(1).slice(1), `${idDe(1)}/seen`, `${idDe(1)}?a=1`, '../account', 'x'.repeat(36)])(
    '#vagas/%s vira #vagas, sem pedir vaga',
    async (resto) => {
      simularVagas(vaga(1))
      abrir(`/#vagas/${resto}`)
      await cartao('Cargo 1')
      await waitFor(() => expect(location.hash).toBe('#vagas'))
      expect(pedidos('/v1/jobs/')).toEqual([])
    },
  )
  it('Voltar depois de abrir pela lista usa o histórico, e o foco volta ao cartão', async () => {
    simularVagas(vaga(1), vaga(2))
    simularAberta(2)
    const voltar = vi.spyOn(history, 'back')
    abrir()
    await userEvent.click(await screen.findByRole('link', { name: 'Cargo 2' }))
    await screen.findByText('Descrição 2')
    // Toque duplo: o endereço demora a mudar, e o segundo não pode sair do app.
    const botao = screen.getByRole('button', { name: 'Voltar para Vagas' })
    fireEvent.click(botao)
    fireEvent.click(botao)
    await waitFor(() => expect(location.hash).toBe('#vagas'))
    expect(voltar).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('link', { name: 'Cargo 2' })).toHaveFocus())
  })
  it('depois de passar de uma vaga para outra, Voltar leva à lista, e não à vaga anterior', async () => {
    simularVagas(vaga(1), vaga(2))
    simularAberta(1)
    simularAberta(2)
    abrir()
    await userEvent.click(await screen.findByRole('link', { name: 'Cargo 1' }))
    await screen.findByText('Descrição 1')
    await userEvent.click(screen.getByRole('link', { name: 'Cargo 2' }))
    await screen.findByText('Descrição 2')
    await userEvent.click(screen.getByRole('button', { name: 'Voltar para Vagas' }))
    await waitFor(() => expect(location.hash).toBe('#vagas'))
  })
  it('Voltar de quem entrou direto pelo endereço não mexe no histórico', async () => {
    simularVagas(vaga(1))
    simularAberta(1)
    const voltar = vi.spyOn(history, 'back')
    abrir(`/#vagas/${idDe(1)}`)
    await screen.findByText('Descrição 1')
    const antes = history.length
    await userEvent.click(screen.getByRole('button', { name: 'Voltar para Vagas' }))
    await waitFor(() => expect(location.hash).toBe('#vagas'))
    expect(voltar).not.toHaveBeenCalled()
    expect(history.length).toBe(antes)
  })
})

describe('vagas novas no menu', () => {
  beforeEach(() => {
    simular('GET /v1/roles', json(200, { cargos: CARGOS }))
    simular('GET /v1/profile', json(200, NUNCA_SALVO))
    for (const [endereco, vazia] of SEM_CANDIDATURAS) simular(`GET ${endereco}`, json(200, vazia))
  })
  it('em outra tela, pede só o número, uma vez', async () => {
    simularVagas(vaga(1, { nova: true }), vaga(2, { nova: true }))
    abrir('/#candidaturas')
    for (const nome of ['Principal', 'Abas']) await waitFor(() => expect(menu(nome).getByRole('link', { name: /Vagas/ })).toHaveTextContent('Vagas2 novas'))
    await userEvent.click(menu('Abas').getByRole('link', { name: 'Perfil' }))
    await screen.findByRole('group', { name: /^Cargos/ })
    expect(pedidos('/v1/jobs')).toEqual(['GET /v1/jobs?filtro=novas&limite=1'])
  })
  it('em Vagas, o pedido do filtro serve ao menu', async () => {
    simularVagas(vaga(1, { nova: true }))
    abrir()
    await waitFor(() => expect(menu('Abas').getByRole('link', { name: /Vagas/ })).toHaveTextContent('Vagas1 nova'))
    expect(pedidos('filtro=novas')).toHaveLength(1)
  })
  it.each([
    ['sem nenhuma', json(200, lista([]))],
    ['na falha', json(500)],
  ])('%s, não aparece', async (_, resposta) => {
    simular('GET /v1/jobs?filtro=novas&limite=1', resposta)
    abrir('/#candidaturas')
    await waitFor(() => expect(pedidos('/v1/jobs')).toHaveLength(1))
    await act(async () => {})
    for (const nome of ['Principal', 'Abas']) expect(menu(nome).getByRole('link', { name: 'Vagas' })).toHaveTextContent(/^Vagas$/)
  })
})

describe('conta', () => {
  it('a sessão que acabou leva para Entrar, sem deixar vaga na tela', async () => {
    simularVagas(vaga(1))
    abrir()
    await userEvent.click(await screen.findByRole('radio', { name: /^Todas/ }))
    simular('GET /v1/account', json(401))
    simular(`GET /v1/jobs/${idDe(1)}`, json(401))
    await userEvent.click(screen.getByRole('link', { name: 'Cargo 1' }))
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('Cargo 1')
    expect(useVagas.getState().itens).toEqual([])
  })
  it('nenhuma vaga fica guardada no aparelho', async () => {
    simularVagas(vaga(1))
    simularAberta(1)
    abrir(`/#vagas/${idDe(1)}`)
    await screen.findByText('Descrição 1')
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/Cargo|Empresa|vagas|0000-4000/)
  })
})
