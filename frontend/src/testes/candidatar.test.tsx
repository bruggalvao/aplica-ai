import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { App } from '@/App'
import { Pergunta } from '@/componentes/Pergunta'
import { type Candidatura, useCandidaturas } from '@/estado/candidaturas'
import { useLoja } from '@/estado/loja'
import { usePergunta } from '@/estado/pergunta'
import { type Conta, useSessao } from '@/estado/sessao'
import { useVagas, type VagaCompleta } from '@/estado/vagas'
import { TOQUE_DUPLO } from '@/lib/um-por-vez'
import { candidatura, emEntrevista, guardada, idCand, pagina } from './dados-de-candidaturas'
import { completa, idDe, lista } from './dados-de-vagas'

const ana: Conta = { id: '1', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }

/** As vagas e as candidaturas da API: marcar tira de uma e põe na outra. */
let vagas: VagaCompleta[] = []
let candidaturas: Candidatura[] = []
let entrevistas: object[] = []
let gravacoes: string[] = []
/** Pedidos que falham com este status (0 é sem resposta), ou que esperam o teste soltar. */
const falhas = new Map<string, number>()
let segurar: Promise<void> | null = null
let segurarEntrevistas: Promise<void> | null = null

const numero = (id = '') => Number(id.slice(-12))
const responder = (status: number, corpo?: unknown) => new Response(corpo === undefined ? null : JSON.stringify(corpo), { status })
const buscar = vi.fn(async (url: string, opcoes?: RequestInit) => {
  const metodo = opcoes?.method ?? 'GET'
  const [caminho, busca] = url.split('?')
  const [, , grupo, id, resto, em] = caminho.split('/')
  if (metodo !== 'GET' && resto !== 'seen') {
    gravacoes.push(`${metodo} ${resto} ${numero(id)}`)
    if (segurar) await segurar
  }
  if (resto === 'interviews' && segurarEntrevistas) await segurarEntrevistas
  const falha = falhas.get(`${metodo} ${resto ?? grupo}`)
  if (falha === 0) throw new TypeError('rede')
  if (falha) return responder(falha, {})
  if (grupo === 'account') return responder(200, ana)
  if (grupo === 'jobs') {
    if (!id) {
      const itens = vagas.filter((v) => !v.candidatura && !v.descartada && !busca.includes('filtro=novas'))
      return responder(200, lista(itens))
    }
    const vaga = vagas.find((v) => v.id === id)
    if (!vaga) return responder(404, {})
    if (resto === 'application') {
      vaga.candidatura = metodo === 'PUT' ? { id: idCand(numero(id)), etapa: 'enviada' } : null
      candidaturas = candidaturas.filter((c) => c.id !== idCand(numero(id)))
      if (metodo === 'PUT') candidaturas.push(daVaga(numero(id)))
      return responder(204)
    }
    return resto ? responder(204) : responder(200, vaga)
  }
  if (!id) return responder(200, pagina(candidaturas.filter((c) => busca.includes(`etapa=${c.etapa}`))))
  if (resto === 'interviews') return responder(200, entrevistas)
  const achada = candidaturas.find((c) => c.id === id)
  if (!achada) return responder(404, {})
  if (resto === 'stages' && em) {
    achada.historico = achada.historico.slice(0, -1)
    achada.etapa = 'enviada'
  }
  return responder(200, achada)
})

const daVaga = (n: number, mais: Partial<Candidatura> = {}) => candidatura(n, { vaga: guardada(n, { id: idDe(n) }), ...mais })
const emEntrevistaDaVaga = (n: number, mais: Partial<Candidatura> = {}) => emEntrevista(n, { vaga: guardada(n, { id: idDe(n), nota: 9 }), ...mais })

const sessaoInicial = useSessao.getState()
const abrir = (endereco = '/#vagas') => {
  history.replaceState(null, '', endereco)
  return render(<App />)
}
let ondeTocar = 0
/** Cada toque em um lugar: o app ignora por meio segundo o segundo toque no mesmo ponto, e o próximo teste não pode pegar esse resto. */
const clicar = (alvo: HTMLElement) => {
  ondeTocar += 1000
  fireEvent.click(alvo, { detail: 1, clientX: ondeTocar })
}
const passarDoToqueDuplo = () => act(() => new Promise<void>((pronto) => setTimeout(pronto, TOQUE_DUPLO + 20)))
const link = (nome: string) => screen.getByRole('link', { name: nome })
const candidatar = (n: number) => screen.getAllByRole('link', { name: `Candidatar: Cargo ${n}, abre o site da vaga` })
const aberta = () => within(screen.getByRole('article', { name: 'Vaga aberta' }))
const pergunta = () => screen.findByRole('dialog', { name: 'Você se candidatou?' })
const confirmacao = () => screen.findByRole('dialog', { name: 'Apagar esta candidatura?' })
const semDialogo = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
const aviso = () => useLoja.getState().aviso
const naLista = () => [...document.querySelectorAll('[data-vaga]')].map((a) => a.textContent)
const desfazer = async () => clicar(await screen.findByRole('button', { name: 'Desfazer', hidden: true }))
/** A largura do celular. */
const noCelular = () =>
  vi
    .spyOn(window, 'matchMedia')
    .mockImplementation(
      (media) => ({ matches: media.includes('reduced-motion'), media, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
    )

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
  Element.prototype.scrollTo = () => {}
  HTMLElement.prototype.showPopover = () => {}
  HTMLElement.prototype.hidePopover = () => {}
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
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
  usePergunta.setState({ pergunta: null })
  localStorage.clear()
  vagas = [1, 2, 3].map((n) => completa(n))
  candidaturas = []
  entrevistas = []
  gravacoes = []
  falhas.clear()
  segurar = null
  segurarEntrevistas = null
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a pergunta "Você se candidatou?"', () => {
  /** Toca em "Candidatar" no cartão da vaga `n` e espera a pergunta aceitar resposta. */
  async function perguntar(n = 1) {
    await screen.findByRole('link', { name: `Cargo ${n}` })
    const alvo = candidatar(n)[0]
    clicar(alvo)
    const janela = within(await pergunta())
    await passarDoToqueDuplo()
    return { janela, alvo }
  }

  it('aparece junto com o site, diz qual é a vaga, e começa em "Ainda não"', async () => {
    abrir()
    await screen.findByRole('link', { name: 'Cargo 1' })
    const seguiu = fireEvent.click(candidatar(1)[0], { detail: 0 })
    // O navegador abre a aba pelo próprio link: ninguém impede o clique.
    expect(seguiu).toBe(true)
    const janela = within(await pergunta())
    expect(janela.getByText('Cargo 1, em Empresa 1. A candidatura é feita no site da vaga.')).toBeInTheDocument()
    expect(janela.getByRole('button', { name: 'Ainda não' })).toHaveFocus()
    expect(gravacoes).toEqual([])
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/Cargo|Empresa|0000-4000/)
  })
  it.each<[string, (dialogo: HTMLElement) => void]>([
    ['"Ainda não"', (dialogo) => clicar(within(dialogo).getByRole('button', { name: 'Ainda não' }))],
    ['Esc', (dialogo) => fireEvent(dialogo, new Event('cancel', { cancelable: true }))],
    ['tocar fora', (dialogo) => clicar(dialogo.firstElementChild as HTMLElement)],
  ])('%s fecha, não muda nada e devolve o foco ao link', async (_, fechar) => {
    abrir()
    const { alvo } = await perguntar()
    fechar(screen.getByRole('dialog'))
    await semDialogo()
    expect(alvo).toHaveFocus()
    expect(naLista()).toHaveLength(3)
    expect(gravacoes).toEqual([])
    expect(aviso()).toBeNull()
  })
  it('"Sim" pelo cartão tira a vaga da lista e não muda de tela; "Desfazer" a devolve', async () => {
    abrir()
    const { janela } = await perguntar(2)
    clicar(janela.getByRole('button', { name: 'Sim, me candidatei' }))
    await semDialogo()
    await waitFor(() => expect(aviso()?.texto).toBe('Vaga em Candidaturas'))
    expect(naLista()).toEqual(['Cargo 1', 'Cargo 3'])
    expect(link('Cargo 3')).toHaveFocus()
    expect(location.hash).toBe('#vagas')
    expect(gravacoes).toEqual(['PUT application 2'])

    await desfazer()
    await waitFor(() => expect(aviso()?.texto).toBe('A vaga voltou para Vagas'))
    expect(naLista()).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(link('Cargo 2')).toHaveFocus()
    expect(gravacoes).toEqual(['PUT application 2', 'DELETE application 2'])
  })
  it('enquanto salva, fica aberta e nada a fecha; a falha aparece dentro dela', async () => {
    abrir()
    const { janela } = await perguntar()
    let soltar = () => {}
    segurar = new Promise((pronto) => (soltar = pronto))
    falhas.set('PUT application', 500)
    clicar(janela.getByRole('button', { name: 'Sim, me candidatei' }))
    const salvando = await janela.findByRole('button', { name: 'Salvando...' })
    clicar(salvando)
    clicar(janela.getByRole('button', { name: 'Ainda não' }))
    const dialogo = screen.getByRole('dialog')
    fireEvent(dialogo, new Event('cancel', { cancelable: true }))
    clicar(dialogo.firstElementChild as HTMLElement)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await act(async () => soltar())
    expect(await janela.findByRole('alert')).toHaveTextContent('Não deu para salvar. Tente de novo.')
    expect(naLista()).toHaveLength(3)
    expect(aviso()).toBeNull()
    expect(gravacoes).toEqual(['PUT application 1'])

    falhas.clear()
    await passarDoToqueDuplo()
    clicar(janela.getByRole('button', { name: 'Sim, me candidatei' }))
    await semDialogo()
    expect(naLista()).toEqual(['Cargo 2', 'Cargo 3'])
  })
  it('o segundo toque de quem tocou em "Candidatar" não responde "Sim"', async () => {
    abrir()
    await screen.findByRole('link', { name: 'Cargo 1' })
    clicar(candidatar(1)[0])
    clicar(within(await pergunta()).getByRole('button', { name: 'Sim, me candidatei' }))
    await act(async () => {})
    expect(gravacoes).toEqual([])
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
  it('link inválido não vira botão, então não pergunta', async () => {
    vagas[0].url = 'javascript:alert(1)'
    abrir()
    clicar((await screen.findAllByText('O link desta vaga não é válido.'))[0])
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('quem saiu de Vagas enquanto salvava fica sabendo pelo aviso', async () => {
    abrir()
    const { janela } = await perguntar()
    let soltar = () => {}
    segurar = new Promise((pronto) => (soltar = pronto))
    clicar(janela.getByRole('button', { name: 'Sim, me candidatei' }))
    location.hash = 'candidaturas'
    await screen.findByText('Nenhuma candidatura ainda.').catch(() => {})
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await act(async () => soltar())
    await waitFor(() => expect(aviso()?.texto).toBe('Vaga em Candidaturas'))
  })
  it('na vaga aberta, "Sim" abre a próxima no computador', async () => {
    abrir(`/#vagas/${idDe(1)}`)
    await screen.findByText('Descrição 1')
    clicar(aberta().getByRole('link', { name: /^Candidatar/ }))
    const janela = within(await pergunta())
    await passarDoToqueDuplo()
    clicar(janela.getByRole('button', { name: 'Sim, me candidatei' }))
    expect(await screen.findByText('Descrição 2')).toBeInTheDocument()
    expect(aberta().getByRole('heading', { name: 'Cargo 2' })).toHaveFocus()
    expect(aviso()?.texto).toBe('Vaga em Candidaturas')
  })
  it('a pergunta aberta não passa para outra conta', async () => {
    abrir()
    await perguntar()
    act(() => useSessao.setState({ conta: { ...ana, id: '2' } }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

it('a janela que já está fechando não aceita mais resposta', async () => {
  // Sem "reduzir movimento", ela leva um tempo para sair da tela.
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList)
  const aoConfirmar = vi.fn(async () => null)
  render(
    <Pergunta titulo="Certeza?" texto="" sim={{ nome: 'Sim', fazendo: '...', tipo: 'primario' }} nao="Não" aoConfirmar={aoConfirmar} aoFechar={() => {}} />,
  )
  await passarDoToqueDuplo()
  clicar(screen.getByRole('button', { name: 'Não' }))
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  clicar(screen.getByRole('button', { name: 'Sim' }))
  expect(aoConfirmar).not.toHaveBeenCalled()
})

describe('"Me candidatei" na vaga aberta', () => {
  it('marca sem perguntar, uma vez só, e abre a próxima', async () => {
    abrir(`/#vagas/${idDe(1)}`)
    await screen.findByText('Descrição 1')
    const antes = history.length
    const botao = aberta().getByRole('button', { name: 'Me candidatei' })
    fireEvent.click(botao, { detail: 1, clientX: -500 })
    fireEvent.click(botao, { detail: 2, clientX: -500 })
    expect(await screen.findByText('Descrição 2')).toBeInTheDocument()
    await waitFor(() => expect(aviso()?.texto).toBe('Vaga em Candidaturas'))
    expect(gravacoes).toEqual(['PUT application 1'])
    expect(history.length).toBe(antes)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('no celular, volta à lista, no cartão seguinte', async () => {
    noCelular()
    abrir()
    clicar(await screen.findByRole('link', { name: 'Cargo 1' }))
    await screen.findByText('Descrição 1')
    clicar(aberta().getByRole('button', { name: 'Me candidatei' }))
    await waitFor(() => expect(location.hash).toBe('#vagas'))
    await waitFor(() => expect(link('Cargo 2')).toHaveFocus())
    await waitFor(() => expect(aviso()?.texto).toBe('Vaga em Candidaturas'))
  })
  it('a falha avisa e deixa tudo como estava', async () => {
    falhas.set('PUT application', 500)
    abrir(`/#vagas/${idDe(1)}`)
    await screen.findByText('Descrição 1')
    clicar(aberta().getByRole('button', { name: 'Me candidatei' }))
    await waitFor(() => expect(aviso()).toEqual({ texto: 'Não deu para salvar. Tente de novo.', erro: true }))
    expect(location.hash).toBe(`#vagas/${idDe(1)}`)
    expect(naLista()).toHaveLength(3)
  })
  it('a resposta que chega depois não tira a pessoa da vaga que ela abriu', async () => {
    abrir(`/#vagas/${idDe(1)}`)
    await screen.findByText('Descrição 1')
    let soltar = () => {}
    segurar = new Promise((pronto) => (soltar = pronto))
    clicar(aberta().getByRole('button', { name: 'Me candidatei' }))
    expect(aberta().getByRole('button', { name: 'Salvando...' })).toBeInTheDocument()
    clicar(link('Cargo 3'))
    await screen.findByText('Descrição 3')
    await act(async () => soltar())
    await waitFor(() => expect(aviso()?.texto).toBe('Vaga em Candidaturas'))
    expect(location.hash).toBe(`#vagas/${idDe(3)}`)
    expect(naLista()).toEqual(['Cargo 2', 'Cargo 3'])
  })
})

describe('quem foi para outra tela enquanto salvava', () => {
  /** Segura a gravação; devolve quem a solta. */
  function segurarGravacao() {
    let soltar = () => {}
    segurar = new Promise((pronto) => {
      soltar = pronto
    })
    return () => act(async () => soltar())
  }
  const irPara = async (endereco: string) => {
    act(() => {
      location.hash = endereco
    })
    await waitFor(() => expect(location.hash).toBe(endereco))
    await act(async () => {})
  }

  it('fica sabendo, com "Desfazer", que a vaga foi para Candidaturas', async () => {
    abrir(`/#vagas/${idDe(1)}`)
    await screen.findByText(/^Descrição/)
    const soltar = segurarGravacao()
    clicar(aberta().getByRole('button', { name: 'Me candidatei' }))
    await irPara('#perfil')
    expect(aviso()).toBeNull()
    await soltar()
    await waitFor(() => expect(aviso()).toMatchObject({ texto: 'Vaga em Candidaturas', desfazer: expect.any(Function) }))
    expect(location.hash).toBe('#perfil')
  })
  it('não é levado de volta à lista quando a candidatura termina de ser apagada', async () => {
    candidaturas = [daVaga(1)]
    abrir(`/#candidaturas/${idCand(1)}`)
    const soltar = segurarGravacao()
    clicar(await screen.findByRole('button', { name: 'Não me candidatei' }))
    await waitFor(() => expect(gravacoes).toEqual(['DELETE application 1']))
    await irPara('#perfil')
    await soltar()
    await waitFor(() => expect(aviso()?.texto).toBe('A vaga voltou para Vagas'))
    expect(location.hash).toBe('#perfil')
  })
})

describe('a vaga que já está em Candidaturas', () => {
  it.each([
    ['enviada', 'Me candidatei'],
    ['entrevista', 'Entrevista'],
  ] as const)('em %s, diz onde ela está e leva até lá', async (etapa, nome) => {
    vagas[0].candidatura = { id: idCand(1), etapa }
    abrir(`/#vagas/${idDe(1)}`)
    expect(await screen.findByText('Esta vaga está em Candidaturas.')).toBeInTheDocument()
    expect(aberta().getByRole('region', { name: 'Situação' })).toHaveTextContent(nome)
    expect(aberta().getByRole('link', { name: 'Ver em Candidaturas' })).toHaveAttribute('href', `#candidaturas/${idCand(1)}`)
    expect(aberta().queryByRole('button', { name: /Me candidatei|[Dd]escart/ })).toBeNull()
    expect(aberta().queryByRole('link', { name: /^Candidatar/ })).toBeNull()
    // Abrir o site aqui não pergunta de novo.
    clicar(aberta().getByRole('link', { name: 'Abrir vaga no site: Cargo 1, em outra aba' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('corrigir na candidatura aberta', () => {
  /** Abre a candidatura 1, com a lista por trás. */
  async function abrirCandidatura(uma: Candidatura) {
    candidaturas = [uma, daVaga(2)]
    vagas[0].candidatura = { id: idCand(1), etapa: uma.etapa }
    vagas[1].candidatura = { id: idCand(2), etapa: 'enviada' }
    abrir('/#candidaturas')
    clicar(await screen.findByRole('link', { name: 'Cargo 1' }))
    await screen.findByText('Sobre a vaga')
    return aberta()
  }
  const NAO = { name: 'Não me candidatei' }

  it('mostra a situação, a nota e há quantos dias, no lugar da data', async () => {
    const dias = (n: number) => Date.now() - n * 86_400_000
    const uma = emEntrevistaDaVaga(1, {
      enviadaEm: dias(12),
      historico: [
        { etapa: 'enviada', em: dias(12) },
        { etapa: 'entrevista', em: dias(1) },
      ],
    })
    const tela = await abrirCandidatura(uma)
    expect(tela.getByRole('region', { name: 'Situação' })).toHaveTextContent('EntrevistaDesde ontem')
    expect(tela.getByText('Sua nota 9')).toBeInTheDocument()
    expect(tela.getByText('Há 12 dias, no Gupy')).toBeInTheDocument()
  })
  it('a recém-marcada se apaga sem perguntar, e volta para a lista sem ela', async () => {
    const tela = await abrirCandidatura(daVaga(1))
    expect(tela.getByRole('region', { name: 'Situação' })).toHaveTextContent('Me candidateiEsperando resposta')
    expect(tela.queryByRole('button', { name: 'Ainda não é entrevista' })).toBeNull()
    const botao = tela.getByRole('button', NAO)
    fireEvent.click(botao, { detail: 1, clientX: -900 })
    fireEvent.click(botao, { detail: 2, clientX: -900 })
    expect(botao).toHaveTextContent('Conferindo...')
    await waitFor(() => expect(location.hash).toBe('#candidaturas'))
    expect(aviso()).toEqual({ texto: 'A vaga voltou para Vagas' })
    expect(screen.queryByRole('link', { name: 'Cargo 1' })).toBeNull()
    expect(gravacoes).toEqual(['DELETE application 1'])
  })
  it('a que avançou pergunta antes, com o foco em "Cancelar", e cancelar não apaga', async () => {
    entrevistas = [{ cancelada: true }, {}]
    const tela = await abrirCandidatura(emEntrevistaDaVaga(1, { notas: 'Falar com a Lia' }))
    clicar(tela.getByRole('button', NAO))
    const janela = within(await confirmacao())
    expect(janela.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['A marca de entrevista', 'Suas anotações', '2 entrevistas marcadas'])
    expect(janela.getByText('Cargo 1, em Empresa 1.')).toBeInTheDocument()
    expect(janela.getByText('A vaga volta para Vagas. A favorita e a sua nota continuam como estão.')).toBeInTheDocument()
    expect(janela.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    clicar(janela.getByRole('button', { name: 'Cancelar' }))
    await semDialogo()
    expect(tela.getByRole('button', NAO)).toHaveFocus()
    expect(gravacoes).toEqual([])
  })
  it('o segundo toque de "Não me candidatei" não confirma', async () => {
    const tela = await abrirCandidatura(emEntrevistaDaVaga(1))
    clicar(tela.getByRole('button', NAO))
    clicar(within(await confirmacao()).getByRole('button', { name: 'Apagar candidatura' }))
    await act(async () => {})
    expect(gravacoes).toEqual([])
  })
  it('confirmada: a falha fica na janela, e tentar de novo apaga e volta à lista', async () => {
    const tela = await abrirCandidatura(emEntrevistaDaVaga(1))
    clicar(tela.getByRole('button', NAO))
    const janela = within(await confirmacao())
    falhas.set('DELETE application', 500)
    await passarDoToqueDuplo()
    clicar(janela.getByRole('button', { name: 'Apagar candidatura' }))
    expect(await janela.findByRole('alert')).toHaveTextContent('Não deu para corrigir. Tente de novo.')
    expect(location.hash).toBe(`#candidaturas/${idCand(1)}`)
    falhas.clear()
    await passarDoToqueDuplo()
    clicar(janela.getByRole('button', { name: 'Apagar candidatura' }))
    await waitFor(() => expect(location.hash).toBe('#candidaturas'))
    await semDialogo()
    expect(aviso()?.texto).toBe('A vaga voltou para Vagas')
    expect(candidaturas.map((c) => c.cargo)).toEqual(['Cargo 2'])
  })
  it('mudou em outro aparelho com a janela aberta: a lista cresce, e o toque seguinte logo depois não confirma', async () => {
    const tela = await abrirCandidatura(emEntrevistaDaVaga(1))
    clicar(tela.getByRole('button', NAO))
    const janela = within(await confirmacao())
    await passarDoToqueDuplo()
    entrevistas = [{}]
    let soltar = () => {}
    segurarEntrevistas = new Promise((pronto) => (soltar = pronto))
    clicar(janela.getByRole('button', { name: 'Apagar candidatura' }))
    // A conferência demora mais que um toque duplo.
    await passarDoToqueDuplo()
    await act(async () => soltar())
    expect(await janela.findByRole('alert')).toHaveTextContent('Esta candidatura mudou. Confira a lista de novo.')
    expect(janela.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['A marca de entrevista', '1 entrevista marcada'])
    clicar(janela.getByRole('button', { name: 'Apagar candidatura' }))
    await act(async () => {})
    expect(gravacoes).toEqual([])
    await passarDoToqueDuplo()
    clicar(janela.getByRole('button', { name: 'Apagar candidatura' }))
    await semDialogo()
    expect(gravacoes).toEqual(['DELETE application 1'])
  })
  it('se não der para conferir, diz ali mesmo e não apaga', async () => {
    const tela = await abrirCandidatura(emEntrevistaDaVaga(1))
    falhas.set('GET interviews', 500)
    clicar(tela.getByRole('button', NAO))
    expect(await tela.findByRole('alert')).toHaveTextContent('Não deu para conferir esta candidatura. Nada mudou.')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(gravacoes).toEqual([])
  })
  it('"Ainda não é entrevista" não pergunta, e o segundo toque não cai em "Não me candidatei"', async () => {
    const tela = await abrirCandidatura(emEntrevistaDaVaga(1))
    fireEvent.click(tela.getByRole('button', { name: 'Ainda não é entrevista' }), { detail: 1, clientX: -1500 })
    await waitFor(() => expect(tela.getByRole('region', { name: 'Situação' })).toHaveTextContent('Me candidatei'))
    fireEvent.click(tela.getByRole('button', NAO), { detail: 2, clientX: -1500 })
    fireEvent.click(tela.getByRole('button', NAO), { detail: 0 })
    await act(async () => {})
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(gravacoes).toEqual(['DELETE stages 1'])
    // O botão sumiu: o foco vai para a situação, e não para o que apaga.
    expect(tela.getByRole('region', { name: 'Situação' })).toHaveFocus()
  })
  it('sem a vaga no banco, explica e não mostra botão', async () => {
    const tela = await abrirCandidatura(emEntrevista(1))
    expect(tela.getByText('A vaga original não existe mais, então não dá para corrigir a marca.')).toBeInTheDocument()
    expect(tela.queryByRole('button', NAO)).toBeNull()
    expect(tela.queryByRole('button', { name: 'Ainda não é entrevista' })).toBeNull()
  })
  it('a confirmação aberta não passa para outra conta', async () => {
    const tela = await abrirCandidatura(emEntrevistaDaVaga(1))
    clicar(tela.getByRole('button', NAO))
    await confirmacao()
    act(() => useSessao.setState({ conta: { ...ana, id: '2' } }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
