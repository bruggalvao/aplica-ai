import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { App } from '@/App'
import { useLoja } from '@/estado/loja'
import { usePerfil } from '@/estado/perfil'
import { type Conta, useSessao } from '@/estado/sessao'
import { CARGOS, SALVO } from './dados-de-perfil'
import { SEM_VAGAS } from './dados-de-vagas'

const ROTA = 'POST /v1/account/delete'
const SENHA = 'senha-atual-de-teste'
const EXCLUIDA = 'Sua conta foi excluída.'

const conta: Conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }

type Simulada = () => Response | Promise<Response>
const json =
  (status: number, corpo?: unknown): Simulada =>
  () =>
    new Response(corpo === undefined ? null : JSON.stringify(corpo), { status })
const semRede: Simulada = () => Promise.reject(new TypeError('rede'))
/** Uma resposta que só chega quando o teste mandar. */
const adiada = () => {
  let entregar = (_: Response) => {}
  const resposta = new Promise<Response>((resolver) => {
    entregar = resolver
  })
  return { simulada: () => resposta, responder: (status: number, corpo?: unknown) => entregar(json(status, corpo)() as Response) }
}

const buscar = vi.fn<typeof fetch>()
const api = new Map<string, Simulada[]>()
const semSimulacao: string[] = []
/** Cada pedido ("MÉTODO /rota") responde em ordem; a última resposta se repete. */
const simular = (pedido: string, ...respostas: Simulada[]) => api.set(pedido, respostas)
const pedidos = (pedido: string) => buscar.mock.calls.filter(([url, opcoes]) => `${opcoes?.method ?? 'GET'} ${String(url)}` === pedido)

const sessaoInicial = useSessao.getState()
let telaLarga = true

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
  Element.prototype.scrollTo = () => {}
  // O aviso do portal usa popover, que o jsdom não tem.
  HTMLElement.prototype.showPopover = () => {}
  HTMLElement.prototype.hidePopover = () => {}
  // O jsdom não abre <dialog>. Esc e toque fora de verdade ficam nos testes de tela.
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
  window.matchMedia = ((media: string) => ({
    matches: media.includes('min-width') ? telaLarga : true,
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia
})
beforeEach(() => {
  telaLarga = true
  useSessao.setState(sessaoInicial, true)
  usePerfil.getState().esquecer()
  useLoja.setState({ aviso: null })
  localStorage.clear()
  api.clear()
  semSimulacao.length = 0
  simular('GET /v1/account', json(200, conta))
  simular('GET /v1/roles', json(200, { cargos: CARGOS }))
  simular('GET /v1/profile', json(200, SALVO))
  for (const [endereco, vazia] of SEM_VAGAS) simular(`GET ${endereco}`, json(200, vazia))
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

const problema = (status: number, detail: string, resto: object = {}, cabecalhos?: Record<string, string>): Simulada => {
  return () => new Response(JSON.stringify({ status, detail, ...resto }), { status, headers: cabecalhos })
}
const senhaIncorreta = problema(422, 'Confira os campos.', { codigo: 'validacao_falhou', campos: [{ campo: 'senha', mensagem: 'Senha incorreta.' }] })

/** "Sua conta" é montada de novo quando o perfil chega: sem esperar por ele, o toque pode cair no botão antigo. */
const abrirPerfil = async (perfilPronto = true) => {
  history.replaceState(null, '', '/#perfil')
  render(<App />)
  await screen.findByRole('heading', { name: 'Sua conta' })
  if (perfilPronto) await screen.findByRole('group', { name: /^Cargos/ })
}
const linha = () => screen.getByRole('button', { name: 'Excluir minha conta', hidden: true })
const dialogo = () => screen.getByRole('dialog', { name: 'Excluir sua conta?' })
const semDialogo = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
const campo = () => screen.getByLabelText('Sua senha atual')
const cancelar = () => screen.getByRole('button', { name: 'Cancelar' })
const confirmar = () => dialogo().querySelector('[type=submit]') as HTMLButtonElement
const abrirDialogo = async (perfilPronto = true) => {
  await abrirPerfil(perfilPronto)
  await userEvent.click(linha())
}
const excluir = async (senha = SENHA) => {
  await abrirDialogo()
  await userEvent.type(campo(), senha)
  await userEvent.click(confirmar())
}
/** Avança só o relógio que separa um toque duplo de duas ações, sem espera de verdade. Uma vez por teste. */
const passarToqueDuplo = () => {
  const agora = performance.now.bind(performance)
  vi.spyOn(performance, 'now').mockImplementation(() => agora() + 500)
}
/** Toca, espera a resposta e toca de novo no mesmo instante: o relógio parado tira do teste a velocidade do computador. */
const tocarDeNovoComAResposta = async (alvo: HTMLElement) => {
  vi.spyOn(performance, 'now').mockReturnValue(performance.now())
  fireEvent.click(alvo)
  expect(alvo).toBeDisabled()
  await waitFor(() => expect(alvo).toBeEnabled())
  await act(async () => void fireEvent.click(alvo))
}
const naTelaDeEntrar = () => screen.findByRole('heading', { name: 'Entrar' })

describe('excluir a conta', () => {
  it('diz o que some, pede a senha e volta para Entrar com o aviso', async () => {
    simular(ROTA, json(204))
    await excluir()
    expect(await screen.findByText(EXCLUIDA)).toHaveFocus()
    expect(screen.getByText(EXCLUIDA)).toHaveAttribute('role', 'status')
    expect(pedidos(ROTA).map(([, opcoes]) => JSON.parse(String(opcoes?.body)))).toEqual([{ senha: SENHA }])
    // A sessão acabou com a conta: nada de sair nem de perguntar de novo.
    expect(pedidos('POST /v1/auth/logout')).toHaveLength(0)
    expect(pedidos('GET /v1/account')).toHaveLength(1)
    expect(useSessao.getState()).toMatchObject({ situacao: 'fora', conta: null })
    expect(usePerfil.getState().perfil).toBeNull()
  })
  it('o diálogo é lido com o texto do que some', async () => {
    await abrirDialogo()
    expect(dialogo()).toHaveAccessibleDescription(
      'Some na hora: seu perfil, suas vagas marcadas, notas, candidaturas e entrevistas. Não dá para desfazer. Para voltar, você precisa de um convite novo.',
    )
    expect(campo()).toHaveAttribute('autocomplete', 'current-password')
    expect(campo()).toHaveAttribute('type', 'password')
  })
  it('senha errada mostra o erro no campo, não sai da conta e deixa corrigir com Enter', async () => {
    simular(ROTA, senhaIncorreta, json(204))
    await excluir('senha-errada')
    await waitFor(() => expect(campo()).toHaveAccessibleDescription('Senha incorreta.'))
    expect(campo()).toHaveFocus()
    expect(campo()).toHaveValue('senha-errada')
    expect(useSessao.getState().situacao).toBe('dentro')
    passarToqueDuplo()
    await userEvent.clear(campo())
    await userEvent.type(campo(), `${SENHA}{Enter}`)
    expect(await screen.findByText(EXCLUIDA)).toBeInTheDocument()
  })
  it('sem senha, avisa no campo e não envia', async () => {
    await abrirDialogo()
    await userEvent.click(confirmar())
    expect(campo()).toHaveAttribute('aria-invalid', 'true')
    expect(campo()).toHaveFocus()
    expect(pedidos(ROTA)).toHaveLength(0)
  })
  it('no limite de tentativas, mostra o texto da API e trava só o botão de excluir', async () => {
    simular(ROTA, problema(429, 'Foram muitas tentativas. Espere 15 minutos para tentar de novo.', {}, { 'Retry-After': '900' }))
    await excluir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Foram muitas tentativas. Espere 15 minutos para tentar de novo.')
    expect(confirmar()).toBeDisabled()
    await userEvent.click(cancelar())
    await semDialogo()
  })
  it('sessão que acabou leva para Entrar sem dizer que excluiu', async () => {
    simular('GET /v1/account', json(200, conta), json(401))
    simular(ROTA, problema(401, 'Entre para continuar.', { codigo: 'sem_sessao' }))
    await excluir()
    expect(await naTelaDeEntrar()).toBeInTheDocument()
    expect(screen.queryByText(EXCLUIDA)).not.toBeInTheDocument()
  })
  it('sem internet, não envia e diz que a conta não foi excluída', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await excluir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem internet. Sua conta não foi excluída.')
    expect(pedidos(ROTA)).toHaveLength(0)
    expect(campo()).toHaveValue(SENHA)
  })
  it.each([
    ['recusado', problema(500, 'detalhe interno')],
    ['de outro site', problema(403, 'Este pedido veio de um site que não é o AplicaAi.')],
  ])('pedido %s mostra um texto geral e continua dentro', async (_, resposta) => {
    simular(ROTA, resposta)
    await excluir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo em instantes.')
    expect(dialogo()).toBeInTheDocument()
  })

  describe('sem resposta', () => {
    it('com a sessão encerrada, vai para Entrar sem afirmar nada', async () => {
      simular('GET /v1/account', json(200, conta), json(401))
      simular(ROTA, semRede)
      await excluir()
      expect(await naTelaDeEntrar()).toBeInTheDocument()
      expect(screen.queryByText(EXCLUIDA)).not.toBeInTheDocument()
    })
    it.each([
      ['a conta ainda aberta', json(200, conta)],
      ['a conferência também sem resposta', semRede],
      ['a API com erro', json(500)],
    ])('com %s, não afirma nada e deixa tentar de novo', async (_, conferencia) => {
      simular('GET /v1/account', json(200, conta), conferencia)
      simular(ROTA, semRede, json(204))
      await excluir()
      expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para confirmar. Tente de novo.')
      expect(pedidos('GET /v1/account')).toHaveLength(2)
      expect(campo()).toHaveValue(SENHA)
      passarToqueDuplo()
      await userEvent.click(confirmar())
      expect(await screen.findByText(EXCLUIDA)).toBeInTheDocument()
    })
  })

  it('enquanto envia, trava tudo, não fecha e ignora o toque duplo', async () => {
    const resposta = adiada()
    simular(ROTA, resposta.simulada)
    await abrirDialogo()
    await userEvent.type(campo(), SENHA)
    await userEvent.dblClick(confirmar())
    expect(confirmar()).toHaveTextContent('Excluindo...')
    for (const parte of [confirmar(), cancelar(), campo()]) expect(parte).toBeDisabled()
    fireEvent(dialogo(), new Event('cancel', { cancelable: true }))
    expect(dialogo()).toHaveAttribute('open')
    // No segundo Esc, o navegador fecha sem perguntar.
    ;(dialogo() as HTMLDialogElement).close()
    fireEvent(document.querySelector('dialog') as Element, new Event('close'))
    expect(dialogo()).toHaveAttribute('open')
    expect(pedidos(ROTA)).toHaveLength(1)
    await act(async () => resposta.responder(204))
    expect(await screen.findByText(EXCLUIDA)).toBeInTheDocument()
  })
  it('um segundo toque logo depois da resposta não gasta outra tentativa', async () => {
    simular(ROTA, senhaIncorreta)
    await abrirDialogo()
    await userEvent.type(campo(), 'senha-errada')
    await tocarDeNovoComAResposta(confirmar())
    expect(pedidos(ROTA)).toHaveLength(1)
  })
  it.each([
    ['no computador, no campo', true],
    ['no celular, em Cancelar, para o teclado não cobrir o texto', false],
  ])('o foco começa %s', async (_, larga) => {
    telaLarga = larga
    await abrirDialogo()
    expect(larga ? campo() : cancelar()).toHaveFocus()
  })
  it('desistir com Esc ou Cancelar devolve o foco e esquece a senha', async () => {
    await abrirDialogo()
    await userEvent.type(campo(), SENHA)
    await userEvent.click(cancelar())
    await semDialogo()
    expect(linha()).toHaveFocus()
    await userEvent.click(linha())
    expect(campo()).toHaveValue('')
    fireEvent(dialogo(), new Event('cancel', { cancelable: true }))
    await semDialogo()
    expect(linha()).toHaveFocus()
    expect(pedidos(ROTA)).toHaveLength(0)
  })
  it('o perfil que termina de carregar não fecha o diálogo nem perde a senha', async () => {
    const perfil = adiada()
    simular('GET /v1/profile', perfil.simulada)
    await abrirDialogo(false)
    await userEvent.type(campo(), SENHA)
    await act(async () => perfil.responder(200, SALVO))
    expect(await screen.findByRole('group', { name: /^Cargos/, hidden: true })).toBeInTheDocument()
    expect(campo()).toHaveValue(SENHA)
    await userEvent.click(cancelar())
    await semDialogo()
    expect(linha()).toHaveFocus()
  })
  it('o dono vê a explicação no lugar do botão', async () => {
    simular('GET /v1/account', json(200, { ...conta, dono: true }))
    await abrirPerfil()
    expect(await screen.findByText('Você é o dono do app. A conta do dono não pode ser excluída.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Excluir minha conta' })).not.toBeInTheDocument()
  })

  it('a senha não vai para loja, aparelho, endereço, console nem outra aba', async () => {
    const escritas = (['log', 'info', 'warn', 'error', 'debug'] as const).map((nome) => vi.spyOn(console, nome).mockImplementation(() => {}))
    const avisos = vi.spyOn(BroadcastChannel.prototype, 'postMessage')
    const gravacoes = vi.spyOn(Storage.prototype, 'setItem')
    const conferir = () => {
      const visto = [localStorage, sessionStorage, location.href, history.state, useSessao.getState(), useLoja.getState(), usePerfil.getState()]
      const chamadas = [...escritas, avisos, gravacoes].flatMap((espia) => espia.mock.calls)
      expect(JSON.stringify([visto, chamadas])).not.toContain(SENHA)
    }
    simular(ROTA, senhaIncorreta, json(204))
    await excluir()
    await waitFor(() => expect(campo()).toHaveAccessibleDescription('Senha incorreta.'))
    conferir()
    passarToqueDuplo()
    await userEvent.click(confirmar())
    await screen.findByText(EXCLUIDA)
    conferir()
    // O mesmo aviso de quem sai: não diz que a conta foi excluída.
    expect(avisos.mock.calls).toEqual([[null]])
  })
  it('não deixa nada da conta no aparelho e não toca no que é do FastApply', async () => {
    simular(ROTA, json(204))
    await abrirDialogo()
    localStorage.setItem('aplicaai:perfil:1', '{}')
    localStorage.setItem('fastapply:perfil', 'de outro app')
    await userEvent.type(campo(), `${SENHA}{Enter}`)
    await screen.findByText(EXCLUIDA)
    expect(Object.keys(localStorage).filter((chave) => chave.startsWith('aplicaai:perfil'))).toEqual([])
    expect(localStorage.getItem('fastapply:perfil')).toBe('de outro app')
  })

  describe('o aviso de conta excluída', () => {
    const excluida = async () => {
      simular(ROTA, json(204))
      await excluir()
      await screen.findByText(EXCLUIDA)
    }
    const nova = { ...conta, id: '2', email: 'bia@exemplo.com' }

    it('some quando alguém entra, e não volta ao sair', async () => {
      await excluida()
      act(() => useSessao.getState().definirConta(nova))
      simular('POST /v1/auth/logout', json(204))
      await act(async () => void (await useSessao.getState().sair()))
      expect(await naTelaDeEntrar()).toBeInTheDocument()
      expect(screen.queryByText(EXCLUIDA)).not.toBeInTheDocument()
    })
    it('some quando alguém entra por outra aba', async () => {
      await excluida()
      simular('GET /v1/account', json(200, nova))
      const canal = new BroadcastChannel('aplicaai:conta')
      canal.postMessage(nova.id)
      await waitFor(() => expect(useSessao.getState().conta?.id).toBe(nova.id))
      canal.close()
      expect(useSessao.getState().contaExcluida).toBe(false)
    })
    it('dá lugar ao de senha nova, quando ela é salva por um link', async () => {
      await excluida()
      simular('GET /v1/account', json(401))
      simular('POST /v1/auth/password', json(204))
      await act(async () => {
        location.hash = `#nova-senha/${'a'.repeat(43)}`
        dispatchEvent(new HashChangeEvent('hashchange'))
      })
      await userEvent.type(await screen.findByLabelText('Nova senha'), 'senha-nova-de-teste{Enter}')
      expect(await screen.findByText('Senha nova salva. Entre com ela.')).toBeInTheDocument()
      expect(screen.queryByText(EXCLUIDA)).not.toBeInTheDocument()
    })
    it('a outra aba da mesma conta vai para Entrar sem ele', async () => {
      await abrirDialogo()
      simular('GET /v1/account', json(401))
      const canal = new BroadcastChannel('aplicaai:conta')
      canal.postMessage(null)
      expect(await naTelaDeEntrar()).toBeInTheDocument()
      canal.close()
      await waitFor(() => expect(useSessao.getState().situacao).toBe('fora'))
      expect(screen.queryByText(EXCLUIDA)).not.toBeInTheDocument()
      expect(usePerfil.getState().perfil).toBeNull()
    })
  })
})
