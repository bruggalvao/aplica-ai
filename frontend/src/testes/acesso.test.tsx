import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { App } from '@/App'
import { conferirConvite, criarConta, entrar, trocarSenha } from '@/estado/acesso'
import { useLoja } from '@/estado/loja'
import { type Conta, useSessao } from '@/estado/sessao'

const CODIGO = 'Ab3_cod-igo'
const SENHA = ' segredo comprido '
const EMAIL = 'lia@exemplo.com'
const conta: Conta = { id: '1', email: EMAIL, dono: false, criada_em: '2026-12-14T00:00:00Z' }
const outra: Conta = { ...conta, id: '2', email: 'bia@exemplo.com' }
const convite = { email: EMAIL, primeiro_acesso: false }

type Simulada = () => Response | Promise<Response>
const json =
  (status: number, corpo?: unknown, cabecalhos?: Record<string, string>): Simulada =>
  () =>
    new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: cabecalhos })
const html =
  (status: number): Simulada =>
  () =>
    new Response('<html><body>Bad gateway</body></html>', { status })
const semRede: Simulada = () => Promise.reject(new TypeError('rede'))
const nuncaResponde: Simulada = () => new Promise<Response>(() => {})
const problema = (status: number, detail: string, mais?: object, cabecalhos?: Record<string, string>) => json(status, { status, detail, ...mais }, cabecalhos)

const buscar = vi.fn<typeof fetch>()
const api = new Map<string, Simulada[]>()
const semSimulacao: string[] = []
/** Cada rota responde em ordem; a última resposta se repete. */
const simular = (rota: string, ...respostas: Simulada[]) => api.set(rota, respostas)
const pedidos = (rota: string) => buscar.mock.calls.filter(([url]) => url === rota)
const corpo = (rota: string) => JSON.parse(String(pedidos(rota)[0]?.[1]?.body))

const inicial = useSessao.getState()
const abrir = (endereco = '/') => {
  history.replaceState(null, '', endereco)
  return render(<App />)
}
const trocarEndereco = (endereco: string) =>
  act(() => {
    history.replaceState(null, '', endereco)
    dispatchEvent(new HashChangeEvent('hashchange'))
  })

beforeAll(() => {
  // No jsdom, depois do relógio falso, a saída de uma tela nunca termina e a seguinte não monta.
  MotionGlobalConfig.skipAnimations = true
  Element.prototype.scrollTo = () => {}
  // O aviso do portal usa popover, que o jsdom não tem.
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
  useSessao.setState(inicial, true)
  useLoja.setState({ aviso: null })
  api.clear()
  semSimulacao.length = 0
  localStorage.clear()
  sessionStorage.clear()
  buscar.mockReset()
  buscar.mockImplementation(async (url) => {
    const fila = api.get(String(url))
    if (!fila) {
      semSimulacao.push(String(url))
      throw new TypeError('pedido não simulado')
    }
    const resposta = fila.length > 1 ? fila.shift() : fila[0]
    return (resposta as Simulada)()
  })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(semSimulacao).toEqual([])
})

describe('pedidos de acesso', () => {
  it('envia JSON por POST, com limite de 10 segundos', async () => {
    const limite = vi.spyOn(AbortSignal, 'timeout')
    simular('/v1/invites/check', json(200, convite))
    await expect(conferirConvite(CODIGO)).resolves.toEqual({ tipo: 'ok', dados: convite })
    expect(pedidos('/v1/invites/check')[0]?.[1]).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } })
    expect(corpo('/v1/invites/check')).toEqual({ convite: CODIGO })
    expect(limite).toHaveBeenCalledWith(10_000)
  })
  it('devolve a recusa com o texto, os campos e a espera', async () => {
    const campos = [{ campo: 'email', mensagem: 'Este e-mail não é válido.' }]
    simular('/v1/auth/login', problema(429, 'Espere.', { campos }, { 'Retry-After': '900' }))
    await expect(entrar(EMAIL, SENHA)).resolves.toEqual({ tipo: 'recusa', status: 429, detalhe: 'Espere.', codigo: null, campos, espera: 900 })
    expect(corpo('/v1/auth/login')).toEqual({ email: EMAIL, senha: SENHA })
  })
  it('devolve o código do erro, que é por onde o portal decide', async () => {
    simular('/v1/auth/login', problema(403, 'Seu acesso está bloqueado.', { codigo: 'acesso_bloqueado' }))
    await expect(entrar(EMAIL, SENHA)).resolves.toMatchObject({ status: 403, codigo: 'acesso_bloqueado' })
  })
  it('não quebra com resposta que não é JSON', async () => {
    simular('/v1/accounts', html(502))
    await expect(criarConta(CODIGO, SENHA)).resolves.toEqual({ tipo: 'recusa', status: 502, detalhe: null, codigo: null, campos: [], espera: 0 })
  })
  it.each([
    ['sem rede', semRede],
    ['com um sucesso que não dá para ler', html(201)],
  ])('diz que ficou sem resposta %s', async (_, resposta) => {
    simular('/v1/accounts', resposta)
    await expect(criarConta(CODIGO, SENHA)).resolves.toEqual({ tipo: 'sem-resposta' })
  })
  it('trocar a senha dá certo sem corpo na resposta, e só com 204', async () => {
    simular('/v1/auth/password', json(204), json(200))
    await expect(trocarSenha(CODIGO, SENHA)).resolves.toEqual({ tipo: 'ok', dados: null })
    expect(corpo('/v1/auth/password')).toEqual({ link: CODIGO, senha: SENHA })
    await expect(trocarSenha(CODIGO, SENHA)).resolves.toEqual({ tipo: 'sem-resposta' })
  })
  it('os outros pedidos com senha não aceitam 204', async () => {
    simular('/v1/accounts', json(204))
    simular('/v1/auth/login', json(204))
    await expect(criarConta(CODIGO, SENHA)).resolves.toEqual({ tipo: 'sem-resposta' })
    await expect(entrar(EMAIL, SENHA)).resolves.toEqual({ tipo: 'sem-resposta' })
  })
})

const preencherEntrar = async (email = EMAIL, senha = SENHA) => {
  await userEvent.type(await screen.findByLabelText('E-mail'), email)
  await userEvent.type(screen.getByLabelText('Senha'), senha)
}
const botaoEntrar = () => screen.getByRole('button', { name: 'Entrar' })
const enviarEntrar = async (senha = SENHA) => {
  await preencherEntrar(EMAIL, senha)
  await userEvent.click(botaoEntrar())
}

describe('entrar', () => {
  beforeEach(() => simular('/v1/account', json(401)))

  it('mostra o formulário pronto para o gerenciador de senhas', async () => {
    abrir()
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('Senha')).toHaveAttribute('autocomplete', 'current-password')
    expect(screen.getByText('A entrada é só por convite.')).toBeInTheDocument()
    expect(screen.getByText('AplicaAi')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Esqueci minha senha' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/discord/i)
  })
  it('entra com e-mail e senha, sem tirar espaços da senha', async () => {
    simular('/v1/auth/login', json(200, conta))
    abrir()
    await enviarEntrar()
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    expect(corpo('/v1/auth/login')).toEqual({ email: EMAIL, senha: SENHA })
  })
  it('mostra o texto da API quando e-mail ou senha estão errados, sem apagar o digitado', async () => {
    simular('/v1/auth/login', problema(401, 'E-mail ou senha incorretos.'))
    abrir()
    await enviarEntrar()
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.')
    expect(screen.getByLabelText('E-mail')).toHaveValue(EMAIL)
    expect(screen.getByLabelText('Senha')).toHaveValue(SENHA)
    expect(botaoEntrar()).toBeEnabled()
  })
  it('recusa senha curta no campo, sem enviar', async () => {
    abrir()
    await enviarEntrar('1234567')
    expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('Use 8 caracteres ou mais.')
    expect(screen.getByLabelText('Senha')).toHaveAttribute('aria-invalid', 'true')
    expect(pedidos('/v1/auth/login')).toHaveLength(0)
  })
  it('mostra no campo o que a API recusou nele', async () => {
    simular('/v1/auth/login', problema(422, 'Confira os campos.', { campos: [{ campo: 'email', mensagem: 'Este e-mail não é válido.' }] }))
    abrir()
    await enviarEntrar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Este e-mail não é válido.')
    expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription('Este e-mail não é válido.')
    expect(screen.queryByText('Confira os campos.')).not.toBeInTheDocument()
  })
  it.each([
    ['o 502 em HTML', html(502)],
    ['o 403 que ainda fala em FastApply', problema(403, 'Abra o FastApply pelo endereço certo.')],
    ['o 403 de outro endereço, que não é bloqueio', problema(403, 'Abra o app pelo endereço certo.', { codigo: 'origem_recusada' })],
    ['um 422 sem campo conhecido', problema(422, 'Corpo inválido.')],
  ])('usa o texto genérico para %s', async (_, resposta) => {
    simular('/v1/auth/login', resposta)
    abrir()
    await enviarEntrar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo deu errado. Tente de novo em instantes.')
  })
  const bloqueada = problema(403, 'Seu acesso está bloqueado. Para voltar, fale com quem convidou você.', { codigo: 'acesso_bloqueado' })

  it('quem está bloqueado vê com quem falar, no lugar do formulário, sem nada salvo', async () => {
    simular('/v1/auth/login', bloqueada)
    abrir()
    await enviarEntrar()
    expect(await screen.findByRole('heading', { name: 'Seu acesso está bloqueado' })).toHaveFocus()
    expect(screen.getByText('Para voltar, fale com quem convidou você. Seus dados continuam guardados, e a busca de vagas está parada.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
    const guardado = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href])
    expect(guardado).not.toContain(EMAIL)
    expect(guardado).not.toContain(SENHA.trim())
    expect(guardado).not.toContain('bloquead')
  })
  it('voltar para Entrar mostra o formulário vazio', async () => {
    simular('/v1/auth/login', bloqueada)
    abrir()
    await enviarEntrar()
    await userEvent.click(await screen.findByRole('button', { name: 'Voltar para Entrar' }))
    expect(screen.getByLabelText('E-mail')).toHaveValue('')
    expect(screen.getByLabelText('Senha')).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('"Esqueci minha senha" diz a quem pedir o link, sem formulário nem pedido, e volta', async () => {
    abrir()
    await preencherEntrar()
    await userEvent.click(screen.getByRole('button', { name: 'Esqueci minha senha' }))
    expect(screen.getByRole('heading', { name: 'Esqueceu a senha?' })).toHaveFocus()
    expect(screen.getByText('Peça um link novo para quem te convidou. Ele vale por 1 hora e uma vez só.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/e-?mail/i)
    expect(buscar.mock.calls.map(([url]) => url)).toEqual(['/v1/account'])
    await userEvent.click(screen.getByRole('button', { name: 'Voltar para Entrar' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.getByLabelText('Senha')).toHaveValue('')
  })
  it('avisa quando o servidor não responde', async () => {
    simular('/v1/auth/login', semRede)
    abrir()
    await enviarEntrar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para falar com o servidor. Tente de novo.')
  })
  it('sem internet não envia e mantém o digitado', async () => {
    abrir()
    await preencherEntrar()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await userEvent.click(botaoEntrar())
    expect(screen.getByRole('alert')).toHaveTextContent('Sem internet. Tente de novo quando a conexão voltar.')
    expect(pedidos('/v1/auth/login')).toHaveLength(0)
    expect(screen.getByLabelText('Senha')).toHaveValue(SENHA)
  })
  it('faz um pedido só com dois toques', async () => {
    simular('/v1/auth/login', nuncaResponde)
    abrir()
    await preencherEntrar()
    await userEvent.dblClick(botaoEntrar())
    expect(botaoEntrar()).toBeDisabled()
    expect(pedidos('/v1/auth/login')).toHaveLength(1)
  })
  it('mostra e esconde a senha', async () => {
    abrir()
    const senha = await screen.findByLabelText('Senha')
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(senha).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }))
    expect(senha).toHaveAttribute('type', 'password')
  })
})

/** Preenche e envia com o relógio falso, em que o userEvent não anda. */
async function enviarComRelogio() {
  await screen.findByLabelText('E-mail')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: EMAIL } })
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: SENHA } })
  await act(async () => {
    fireEvent.click(botaoEntrar())
    await vi.advanceTimersByTimeAsync(0)
  })
}
const passar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const MUITAS = 'Foram muitas tentativas. Espere 15 minutos para tentar de novo.'

describe('espera depois de muitas tentativas', () => {
  beforeEach(() => simular('/v1/account', json(401)))

  it.each([1, 900])('trava o botão por %i segundo(s) e mantém a mensagem', async (segundos) => {
    simular('/v1/auth/login', problema(429, MUITAS, {}, { 'Retry-After': String(segundos) }))
    abrir()
    await enviarComRelogio()
    expect(screen.getByRole('alert')).toHaveTextContent(MUITAS)
    expect(botaoEntrar()).toBeDisabled()
    await passar(segundos * 1000 - 1)
    expect(botaoEntrar()).toBeDisabled()
    await passar(1)
    expect(botaoEntrar()).toBeEnabled()
    expect(screen.getByRole('alert')).toHaveTextContent(MUITAS)
  })
  it.each([undefined, 'amanhã', '-5'])('não trava com Retry-After %s', async (valor) => {
    simular('/v1/auth/login', problema(429, MUITAS, {}, valor === undefined ? undefined : { 'Retry-After': valor }))
    abrir()
    await enviarComRelogio()
    expect(screen.getByRole('alert')).toHaveTextContent(MUITAS)
    expect(botaoEntrar()).toBeEnabled()
  })
  it('destrava quando o e-mail muda, porque o bloqueio é por e-mail', async () => {
    simular('/v1/auth/login', problema(429, MUITAS, {}, { 'Retry-After': '900' }))
    abrir()
    await enviarComRelogio()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'outra@exemplo.com' } })
    expect(botaoEntrar()).toBeEnabled()
  })
})

const botaoCriar = () => screen.getByRole('button', { name: 'Criar conta' })
const abrirConvite = () => abrir(`/#convite/${CODIGO}`)
const enviarConvite = async (senha = SENHA) => {
  await userEvent.type(await screen.findByLabelText('Crie uma senha'), senha)
  await userEvent.click(botaoCriar())
}
const titulo = (nome: string) => screen.findByRole('heading', { name: nome })
const MORTO = 'Este convite não vale mais'
const OUTRA = 'Este convite é para outra pessoa'

describe('convite', () => {
  beforeEach(() => {
    simular('/v1/account', json(401))
    simular('/v1/invites/check', json(200, convite))
  })

  it('mostra o e-mail travado e o aviso dos dados antes do botão', async () => {
    abrirConvite()
    expect(await titulo('Seu convite chegou.')).toBeInTheDocument()
    const email = screen.getByLabelText('E-mail')
    expect(email).toHaveValue(EMAIL)
    expect(email).toHaveAttribute('readonly')
    expect(email).toHaveAttribute('autocomplete', 'username')
    expect(email).toHaveAccessibleDescription('O convite vale só para este e-mail.')
    expect(screen.getByLabelText('Crie uma senha')).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText('Crie uma senha')).toHaveAccessibleDescription('8 caracteres ou mais.')
    const aviso = screen.getByText('Seus dados')
    expect(aviso.parentElement).toHaveTextContent('Quem convidou vê só seu e-mail e se sua conta está bloqueada.')
    expect(aviso.compareDocumentPosition(botaoCriar()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(corpo('/v1/invites/check')).toEqual({ convite: CODIGO })
    expect(buscar.mock.calls.every(([url]) => !String(url).includes(CODIGO))).toBe(true)
  })
  it('no primeiro acesso usa os textos do dono, sem o aviso dos dados', async () => {
    simular('/v1/invites/check', json(200, { ...convite, primeiro_acesso: true }))
    abrirConvite()
    expect(await titulo('Comece por aqui.')).toBeInTheDocument()
    expect(screen.getByText('A primeira conta é a de quem vai convidar as outras pessoas.')).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription('É o e-mail do dono, definido na configuração.')
    expect(screen.queryByText('Seus dados')).not.toBeInTheDocument()
  })
  it('mostra que está carregando até ter a sessão e o convite', async () => {
    simular('/v1/invites/check', nuncaResponde)
    abrirConvite()
    await act(async () => {})
    expect(screen.getByRole('status')).toHaveTextContent('Carregando...')
  })
  it('link morto mostra a tela própria, mesmo com conta aberta', async () => {
    simular('/v1/account', json(200, outra))
    simular('/v1/invites/check', problema(410, 'Convite inválido.'))
    abrirConvite()
    expect(await titulo(MORTO)).toBeInTheDocument()
    expect(screen.getByText('Cada convite vale por 24 horas e uma vez só. Peça outro a quem convidou você.')).toBeInTheDocument()
  })
  it('"Já tenho conta" tira o código do endereço e leva para Entrar', async () => {
    simular('/v1/invites/check', problema(410, 'Convite inválido.'))
    abrirConvite()
    await userEvent.click(await screen.findByRole('button', { name: 'Já tenho conta' }))
    expect(await titulo('Entrar')).toBeInTheDocument()
    expect(location.hash).toBe('#vagas')
  })
  it.each(['', '/', '/a.b', '/a%20b', '/ção', '/a/b'])('não chama a API com o código inválido "%s"', async (resto) => {
    abrir(`/#convite${resto}`)
    expect(await titulo(MORTO)).toBeInTheDocument()
    expect(pedidos('/v1/invites/check')).toHaveLength(0)
  })
  it.each([
    ['sem resposta', semRede, 'Não deu para falar com o servidor.'],
    ['com 429', problema(429, 'Espere um pouco.'), 'Espere um pouco.'],
    ['com 500', html(500), 'Algo deu errado. Tente de novo em instantes.'],
  ])('convite %s deixa tentar de novo, sem recarregar a sessão', async (_, resposta, mensagem) => {
    simular('/v1/invites/check', resposta, json(200, convite))
    abrirConvite()
    expect(await screen.findByRole('alert')).toHaveTextContent(mensagem)
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await titulo('Seu convite chegou.')).toBeInTheDocument()
    expect(pedidos('/v1/account')).toHaveLength(1)
  })
  it('sessão sem resposta deixa tentar de novo, sem conferir o convite outra vez', async () => {
    simular('/v1/account', html(500), json(401))
    abrirConvite()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para falar com o servidor.')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await titulo('Seu convite chegou.')).toBeInTheDocument()
    expect(pedidos('/v1/invites/check')).toHaveLength(1)
  })
  it('outro link na mesma aba confere o novo e começa do zero', async () => {
    simular('/v1/invites/check', json(200, convite), json(200, { email: 'caio@exemplo.com', primeiro_acesso: false }))
    abrirConvite()
    await userEvent.type(await screen.findByLabelText('Crie uma senha'), SENHA)
    await trocarEndereco('/#convite/outro-codigo')
    expect(await screen.findByDisplayValue('caio@exemplo.com')).toBeInTheDocument()
    expect(screen.getByLabelText('Crie uma senha')).toHaveValue('')
    expect(JSON.parse(String(pedidos('/v1/invites/check')[1]?.[1]?.body))).toEqual({ convite: 'outro-codigo' })
  })
})

describe('criar conta', () => {
  beforeEach(() => {
    simular('/v1/account', json(401))
    simular('/v1/invites/check', json(200, convite))
  })

  it('cria a conta, entra no Perfil e não guarda código nem senha', async () => {
    const registros = (['log', 'info', 'warn', 'error', 'debug'] as const).map((nivel) => vi.spyOn(console, nivel))
    simular('/v1/accounts', json(201, conta))
    abrirConvite()
    let piscou = false
    // Olha cada pedaço que entra na tela: o aviso ao observador chega depois de a tela já ter trocado.
    const olho = new MutationObserver((mudancas) => {
      piscou ||= mudancas.some((m) => [...m.addedNodes].some((no) => no.textContent?.includes(OUTRA)))
    })
    olho.observe(document.body, { childList: true, subtree: true, characterData: true })
    await enviarConvite()
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    olho.disconnect()
    expect(piscou).toBe(false)
    expect(location.hash).toBe('#perfil')
    expect(corpo('/v1/accounts')).toEqual({ convite: CODIGO, senha: SENHA })
    expect(buscar.mock.calls.every(([url]) => !String(url).includes(CODIGO))).toBe(true)
    const guardado = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, registros.map((r) => r.mock.calls)])
    expect(guardado).not.toContain(CODIGO)
    expect(guardado).not.toContain(SENHA.trim())
  })
  it('faz um pedido só com dois toques', async () => {
    simular('/v1/accounts', nuncaResponde)
    abrirConvite()
    await userEvent.type(await screen.findByLabelText('Crie uma senha'), SENHA)
    await userEvent.dblClick(botaoCriar())
    expect(botaoCriar()).toBeDisabled()
    expect(pedidos('/v1/accounts')).toHaveLength(1)
  })
  it('recusa senha com menos de 8 caracteres, contando emoji como um, sem enviar', async () => {
    abrirConvite()
    await enviarConvite('🔑🔑🔑🔑')
    expect(screen.getByRole('alert')).toHaveTextContent('Use 8 caracteres ou mais.')
    expect(screen.getByLabelText('Crie uma senha')).toHaveAccessibleDescription('Use 8 caracteres ou mais.')
    expect(pedidos('/v1/accounts')).toHaveLength(0)
  })
  it('convite que morre entre abrir e criar mostra o link morto e deixa entrar quem já tem sessão', async () => {
    simular('/v1/account', json(401), json(200, conta))
    simular('/v1/accounts', problema(410, 'Convite inválido.'))
    abrirConvite()
    await enviarConvite()
    expect(await titulo(MORTO)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Já tenho conta' }))
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
  })
  it('sem internet avisa que a conta não foi criada, sem enviar', async () => {
    abrirConvite()
    await userEvent.type(await screen.findByLabelText('Crie uma senha'), SENHA)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await userEvent.click(botaoCriar())
    expect(screen.getByRole('alert')).toHaveTextContent('Sem internet. A conta não foi criada. Tente de novo quando a conexão voltar.')
    expect(screen.getByLabelText('Crie uma senha')).toHaveValue(SENHA)
    expect(pedidos('/v1/accounts')).toHaveLength(0)
  })
  it('sem resposta, não afirma que a conta não foi criada', async () => {
    simular('/v1/accounts', semRede)
    abrirConvite()
    await enviarConvite()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não deu para confirmar. Tente de novo; se o convite não valer mais, entre com a senha que você criou.',
    )
    expect(screen.getByLabelText('Crie uma senha')).toHaveValue(SENHA)
  })
  it('na espera mostra o texto da API e trava o botão', async () => {
    simular('/v1/accounts', problema(429, MUITAS, {}, { 'Retry-After': '900' }))
    abrirConvite()
    await enviarConvite()
    expect(await screen.findByRole('alert')).toHaveTextContent(MUITAS)
    expect(botaoCriar()).toBeDisabled()
  })
  it('mostra no campo a senha que a API recusou', async () => {
    simular('/v1/accounts', problema(422, 'Confira os campos.', { campos: [{ campo: 'senha', mensagem: 'Essa senha é muito comum.' }] }))
    abrirConvite()
    await enviarConvite()
    expect(await screen.findByRole('alert')).toHaveTextContent('Essa senha é muito comum.')
    expect(screen.getByLabelText('Crie uma senha')).toHaveAccessibleDescription('Essa senha é muito comum.')
  })
})

describe('convite com outra conta aberta', () => {
  beforeEach(() => {
    simular('/v1/account', json(200, outra))
    simular('/v1/invites/check', json(200, convite))
  })

  it('mostra as duas contas e deixa continuar na que está aberta', async () => {
    abrirConvite()
    expect(await titulo(OUTRA)).toBeInTheDocument()
    expect(screen.getByText(`Você está na conta bia@exemplo.com. Para usar o convite de ${EMAIL}, saia desta conta antes.`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Continuar na minha conta' }))
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    expect(location.hash).toBe('#vagas')
  })
  it('"Sair e abrir o convite" sai e segue no mesmo convite, sem conferir de novo', async () => {
    simular('/v1/auth/logout', json(204))
    abrirConvite()
    await userEvent.click(await screen.findByRole('button', { name: 'Sair e abrir o convite' }))
    expect(await titulo('Seu convite chegou.')).toBeInTheDocument()
    expect(pedidos('/v1/invites/check')).toHaveLength(1)
  })
  it('avisa na própria tela quando não dá para sair', async () => {
    simular('/v1/auth/logout', html(500))
    abrirConvite()
    await userEvent.click(await screen.findByRole('button', { name: 'Sair e abrir o convite' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para sair. Tente de novo')
    expect(screen.getByRole('heading', { name: OUTRA })).toBeInTheDocument()
  })
})

describe('nova senha pelo link', () => {
  const ROTA = '/v1/auth/password'
  const LINK_MORTO = 'Este link não vale mais'
  const SALVA = 'Senha nova salva. Entre com ela.'
  const CONTINUA = 'Senha nova salva. Você continua em outra conta.'
  const abrirLink = (codigo = CODIGO) => abrir(`/#nova-senha/${codigo}`)
  const campo = () => screen.getByLabelText('Nova senha')
  const botaoSalvar = () => screen.getByRole('button', { name: 'Salvar senha' })
  const salvar = async (senha = SENHA) => {
    await userEvent.type(await screen.findByLabelText('Nova senha'), senha)
    await userEvent.click(botaoSalvar())
  }
  const semCodigo = () => {
    const guardado = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href, history.state, useSessao.getState(), useLoja.getState()])
    expect(guardado).not.toContain(CODIGO)
    expect(guardado).not.toContain(SENHA.trim())
  }

  beforeEach(() => {
    simular('/v1/account', json(401))
    simular(ROTA, json(204))
  })

  it('mostra o formulário sem conferir o link, com ou sem conta aberta', async () => {
    simular('/v1/account', json(200, outra))
    abrirLink()
    await act(async () => {})
    expect(await titulo('Crie uma nova senha')).toBeInTheDocument()
    expect(screen.getByText('Ao salvar, sua conta sai de todos os aparelhos. Depois é só entrar com a senha nova.')).toBeInTheDocument()
    expect(campo()).toHaveAttribute('autocomplete', 'new-password')
    expect(campo()).toHaveAccessibleDescription('8 caracteres ou mais.')
    expect(pedidos(ROTA)).toHaveLength(0)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
  it('salva, tira o código do endereço e pede para entrar com a senha nova', async () => {
    const entradas = history.length
    abrirLink()
    await salvar()
    expect(await screen.findByText(SALVA)).toHaveAttribute('role', 'status')
    expect(await titulo('Entrar')).toBeInTheDocument()
    expect(corpo(ROTA)).toEqual({ link: CODIGO, senha: SENHA })
    expect(buscar.mock.calls.every(([url]) => !String(url).includes(CODIGO))).toBe(true)
    expect(location.hash).toBe('#vagas')
    expect(history.length).toBe(entradas)
    semCodigo()
  })
  it('tira o código do endereço antes de recarregar a sessão', async () => {
    const enderecos: string[] = []
    const conferir = () => {
      enderecos.push(location.hash)
      return json(401)()
    }
    simular('/v1/account', conferir)
    abrirLink()
    await salvar()
    await screen.findByText(SALVA)
    expect(enderecos).toEqual([`#nova-senha/${CODIGO}`, '#vagas'])
  })
  it('a conta que estava aberta caiu: vai para Entrar com o aviso, que some ao entrar', async () => {
    simular('/v1/account', json(200, conta), json(401))
    simular('/v1/auth/login', json(200, conta))
    simular('/v1/auth/logout', json(204))
    abrirLink()
    await salvar()
    expect(await screen.findByText(SALVA)).toBeInTheDocument()
    await enviarEntrar()
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    expect(useLoja.getState().aviso).toBeNull()
    await act(() => useSessao.getState().sair())
    expect(await titulo('Entrar')).toBeInTheDocument()
    expect(screen.queryByText(SALVA)).not.toBeInTheDocument()
  })
  it('com outra conta aberta, continua nela com um aviso curto', async () => {
    simular('/v1/account', json(200, outra))
    simular('/v1/auth/logout', json(204))
    abrirLink()
    await salvar()
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    expect(useLoja.getState().aviso?.texto).toBe(CONTINUA)
    semCodigo()
    await act(() => useSessao.getState().sair())
    expect(await titulo('Entrar')).toBeInTheDocument()
    expect(screen.queryByText(SALVA)).not.toBeInTheDocument()
  })
  it('sem servidor depois de salvar, o aviso espera Entrar abrir', async () => {
    simular('/v1/account', json(401), semRede, json(401))
    abrirLink()
    await salvar()
    expect(await screen.findByText('Não deu para falar com o servidor.')).toBeInTheDocument()
    expect(screen.queryByText(SALVA)).not.toBeInTheDocument()
    semCodigo()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText(SALVA)).toBeInTheDocument()
  })
  it('quem entra por outra aba depois de salvar não ouve que continua em outra conta', async () => {
    abrirLink()
    await salvar()
    await screen.findByText(SALVA)
    simular('/v1/account', json(200, conta))
    const canal = new BroadcastChannel('aplicaai:conta')
    canal.postMessage(conta.id)
    expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
    canal.close()
    expect(useLoja.getState().aviso).toBeNull()
    expect(useSessao.getState().senhaSalva).toBe(false)
  })
  it('a senha errada depois de salvar mostra só o erro', async () => {
    simular('/v1/auth/login', problema(401, 'E-mail ou senha incorretos.'))
    abrirLink()
    await salvar()
    await screen.findByText(SALVA)
    await enviarEntrar()
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.')
    expect(screen.queryByText(SALVA)).not.toBeInTheDocument()
  })
  it('senha curta avisa no campo, contando emoji como um, sem enviar', async () => {
    abrirLink()
    await salvar('🔒🔒🔒🔒')
    expect(campo()).toHaveAccessibleDescription('Use 8 caracteres ou mais.')
    expect(campo()).toHaveAttribute('aria-invalid', 'true')
    expect(pedidos(ROTA)).toHaveLength(0)
  })
  it('mostra no campo a senha que a API recusou', async () => {
    simular(ROTA, problema(422, 'Confira os campos.', { campos: [{ campo: 'senha', mensagem: 'Use no máximo 256 caracteres.' }] }))
    abrirLink()
    await salvar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Use no máximo 256 caracteres.')
    expect(campo()).toHaveAttribute('aria-invalid', 'true')
  })
  it('link morto mostra a tela própria, sem outro pedido de link, e volta para Entrar', async () => {
    simular(ROTA, problema(410, 'Este link não vale mais.', { codigo: 'link_invalido' }))
    abrirLink()
    await salvar()
    expect(await titulo(LINK_MORTO)).toHaveFocus()
    expect(screen.getByText('Cada link de nova senha vale por 1 hora e uma vez só. Peça um link novo para quem te convidou.')).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Voltar para Entrar'])
    await userEvent.click(screen.getByRole('button', { name: 'Voltar para Entrar' }))
    expect(await titulo('Entrar')).toBeInTheDocument()
    expect(location.hash).toBe('#vagas')
    expect(screen.queryByText(SALVA)).not.toBeInTheDocument()
  })
  it.each(['', '/', '/a.b', '/a%20b', '/ção', '/a/b'])('o endereço "#nova-senha%s" abre o link morto, sem chamar a API', async (resto) => {
    abrir(`/#nova-senha${resto}`)
    expect(await titulo(LINK_MORTO)).toBeInTheDocument()
    expect(pedidos(ROTA)).toHaveLength(0)
  })
  it('sem internet avisa que a senha não foi trocada, sem enviar', async () => {
    abrirLink()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await salvar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem internet. A senha não foi trocada. Tente de novo quando a conexão voltar.')
    expect(campo()).toHaveValue(SENHA)
    expect(pedidos(ROTA)).toHaveLength(0)
  })
  it('sem resposta, não afirma que a senha não foi trocada', async () => {
    simular(ROTA, semRede)
    abrirLink()
    await salvar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para confirmar. Tente de novo; se o link não valer mais, entre com a senha nova.')
    expect(botaoSalvar()).toBeEnabled()
    expect(location.hash).toBe(`#nova-senha/${CODIGO}`)
  })
  it('na espera mostra o texto da API e trava o botão', async () => {
    simular(ROTA, problema(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.', {}, { 'Retry-After': '900' }))
    abrirLink()
    await salvar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Espere alguns minutos e tente de novo.')
    expect(botaoSalvar()).toBeDisabled()
  })
  it('faz um pedido só com dois toques', async () => {
    simular(ROTA, nuncaResponde)
    abrirLink()
    await userEvent.type(await screen.findByLabelText('Nova senha'), SENHA)
    await userEvent.dblClick(botaoSalvar())
    expect(pedidos(ROTA)).toHaveLength(1)
    expect(botaoSalvar()).toBeDisabled()
  })
  it('outro link na mesma aba começa do zero', async () => {
    simular(ROTA, problema(410, 'Este link não vale mais.'), json(204))
    abrirLink()
    await salvar()
    await titulo(LINK_MORTO)
    await trocarEndereco('/#nova-senha/outro-codigo')
    expect(await screen.findByLabelText('Nova senha')).toHaveValue('')
    await salvar()
    await screen.findByText(SALVA)
    expect(JSON.parse(String(pedidos(ROTA)[1]?.[1]?.body))).toEqual({ link: 'outro-codigo', senha: SENHA })
  })
  it('a resposta do link anterior não tira da tela o link que a pessoa abriu depois', async () => {
    let responder = (_: Response) => {}
    simular(
      ROTA,
      () =>
        new Promise<Response>((resolver) => {
          responder = resolver
        }),
    )
    abrirLink()
    await salvar()
    await trocarEndereco('/#nova-senha/outro-codigo')
    await act(async () => responder(new Response(null, { status: 204 })))
    expect(location.hash).toBe('#nova-senha/outro-codigo')
    expect(await titulo('Crie uma nova senha')).toBeInTheDocument()
  })
})

describe('conta aberta no portal', () => {
  it('mostra o e-mail uma vez só no menu e volta para Entrar ao sair', async () => {
    simular('/v1/account', json(200, conta))
    simular('/v1/auth/logout', json(204))
    abrir()
    const [abrirMenu] = await screen.findAllByRole('button', { name: `${EMAIL}, abrir menu da conta` })
    await userEvent.click(abrirMenu as HTMLElement)
    const menu = screen.getByRole('menu', { name: 'Conta' })
    expect(menu.textContent?.split(EMAIL)).toHaveLength(2)
    expect(document.body).not.toHaveTextContent(/discord/i)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
    expect(await titulo('Entrar')).toBeInTheDocument()
  })
})

const NOME_DE_EXEMPLO = 'Alex Moreira'
const ANTIGA = 'fastapply:perfil'
const MARCA = 'aplicaai:perfil-antigo'
const chaveDe = (c: Conta) => `aplicaai:perfil:${c.id}`
const dono: Conta = { ...conta, id: '9', email: 'dono@exemplo.com', dono: true }
const CURRICULO = '\\section{Skills} segredo de uma pessoa'
// Com espaços e campo a mais: qualquer regravação mudaria o texto.
const VALOR_ANTIGO = '{ "nome": "Dona Antiga",  "cargo": "Dev", "tex": "antigo", "sobra": 1 }'

const abrirConta = (c: Conta) => act(() => useSessao.getState().definirConta(c))
const fecharConta = () => act(() => useSessao.setState({ situacao: 'fora', conta: null }))
const nomeNaLoja = () => useLoja.getState().perfil.nome
const anotar = (nota: string) => useLoja.getState().salvarPerfil({ cargo: nota })
const salvarNome = (nome: string) => act(() => useLoja.getState().salvarPerfil({ nome, tex: CURRICULO }))

describe('o que uma conta deixa na memória não passa para a seguinte', () => {
  const RASCUNHO = 'rascunho que só uma pessoa digitou'
  const NOTA = 'nota que só uma pessoa anotou'
  const campo = () => screen.findByLabelText('Currículo em LaTeX')

  /** Mexe nos dados e deixa um rascunho na tela Perfil, como quem usa o portal. */
  const usarOPortal = async () => {
    fireEvent.change(await campo(), { target: { value: RASCUNHO } })
    act(() => anotar(NOTA))
    expect(await campo()).toHaveValue(RASCUNHO)
  }
  const sairPeloMenu = async () => {
    const [abrirMenu] = screen.getAllByRole('button', { name: /, abrir menu da conta$/ })
    await userEvent.click(abrirMenu as HTMLElement)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
  }
  const entrarComo = async (email: string) => {
    await userEvent.type(await screen.findByLabelText('E-mail'), email)
    await userEvent.type(screen.getByLabelText('Senha'), SENHA)
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    // Quem entra cai em Vagas: para conferir o Perfil, vai até ele.
    await screen.findByRole('heading', { name: 'Ainda não há vagas.' })
    await trocarEndereco('/#perfil')
  }
  const lojasZeradas = () => {
    const guardado = JSON.stringify(useLoja.getState())
    for (const texto of [RASCUNHO, NOTA]) expect(guardado).not.toContain(texto)
  }

  it('sair e entrar com outra conta, sem apagar o perfil salvo no aparelho', async () => {
    simular('/v1/account', json(200, conta))
    simular('/v1/auth/logout', json(204))
    simular('/v1/auth/login', json(200, outra))
    abrir('/#perfil')
    await usarOPortal()
    act(() => useLoja.getState().salvarPerfil({ nome: 'Lia Souza' }))
    const salvo = localStorage.getItem('aplicaai:perfil:1')
    expect(salvo).toContain('Lia Souza')

    await sairPeloMenu()
    await entrarComo(outra.email)

    expect(await campo()).not.toHaveValue(RASCUNHO)
    lojasZeradas()
    // O currículo só existe neste aparelho: fica guardado, mas só quem salvou o vê.
    expect(localStorage.getItem('aplicaai:perfil:1')).toBe(salvo)
    expect(useLoja.getState().perfil.nome).toBe(NOME_DE_EXEMPLO)
  })
  it('"Sair e abrir o convite" cria a conta nova sem nada da anterior, no mesmo convite', async () => {
    simular('/v1/account', json(200, outra))
    simular('/v1/auth/logout', json(204))
    simular('/v1/invites/check', json(200, convite))
    simular('/v1/accounts', json(201, conta))
    abrir('/#perfil')
    await usarOPortal()

    await trocarEndereco(`/#convite/${CODIGO}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Sair e abrir o convite' }))
    await userEvent.type(await screen.findByLabelText('Crie uma senha'), SENHA)
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    await screen.findByRole('navigation', { name: 'Principal' })

    lojasZeradas()
    expect(corpo('/v1/accounts')).toEqual({ convite: CODIGO, senha: SENHA })
  })
  it('sessão vencida, percebida pelo link morto, também não deixa nada', async () => {
    simular('/v1/account', json(200, conta), json(401))
    simular('/v1/invites/check', problema(410, 'Convite inválido.'))
    simular('/v1/auth/login', json(200, outra))
    abrir('/#perfil')
    await usarOPortal()

    await trocarEndereco(`/#convite/${CODIGO}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Já tenho conta' }))
    await screen.findByRole('button', { name: 'Entrar' })
    await entrarComo(outra.email)

    expect(await campo()).not.toHaveValue(RASCUNHO)
    lojasZeradas()
  })
  it('se a saída falha, não limpa nada', async () => {
    simular('/v1/account', json(200, conta))
    simular('/v1/auth/logout', html(500))
    abrir('/#perfil')
    await usarOPortal()

    await sairPeloMenu()

    await screen.findAllByText('Não deu para sair. Tente de novo')
    expect(await campo()).toHaveValue(RASCUNHO)
    expect(JSON.stringify(useLoja.getState())).toContain(NOTA)
  })
})

describe('o perfil de cada conta', () => {
  const sairPeloMenu = async () => {
    const [abrirMenu] = screen.getAllByRole('button', { name: /, abrir menu da conta$/ })
    await userEvent.click(abrirMenu as HTMLElement)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sair' }))
  }
  const entrarComo = async (email: string) => {
    await userEvent.type(await screen.findByLabelText('E-mail'), email)
    await userEvent.type(screen.getByLabelText('Senha'), SENHA)
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    // Quem entra cai em Vagas: para conferir o Perfil, vai até ele.
    await screen.findByRole('heading', { name: 'Ainda não há vagas.' })
    await trocarEndereco('/#perfil')
  }
  const campoNome = () => screen.findByLabelText('Nome')
  const campoCurriculo = () => screen.getByLabelText('Currículo em LaTeX')

  it('B não vê o que A salvou, e A volta a ver o seu', async () => {
    simular('/v1/account', json(200, conta))
    simular('/v1/auth/logout', json(204))
    simular('/v1/auth/login', json(200, outra), json(200, conta))
    abrir('/#perfil')
    await userEvent.clear(await campoNome())
    await userEvent.type(await campoNome(), 'Lia Souza')
    fireEvent.change(campoCurriculo(), { target: { value: CURRICULO } })
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await sairPeloMenu()
    await entrarComo(outra.email)
    expect(await campoNome()).toHaveValue(NOME_DE_EXEMPLO)
    expect(campoCurriculo()).not.toHaveValue(CURRICULO)

    await sairPeloMenu()
    await entrarComo(conta.email)
    expect(await campoNome()).toHaveValue('Lia Souza')
    expect(campoCurriculo()).toHaveValue(CURRICULO)
  })

  it('a conta criada pelo convite não vê o perfil de quem estava antes', async () => {
    abrirConta(outra)
    salvarNome('Bia Lima')
    fecharConta()
    simular('/v1/account', json(200, outra))
    simular('/v1/auth/logout', json(204))
    simular('/v1/invites/check', json(200, convite))
    simular('/v1/accounts', json(201, conta))
    abrirConvite()

    await userEvent.click(await screen.findByRole('button', { name: 'Sair e abrir o convite' }))
    await enviarConvite()

    expect(await campoNome()).toHaveValue(NOME_DE_EXEMPLO)
    expect(campoCurriculo()).not.toHaveValue(CURRICULO)
    expect(localStorage.getItem(chaveDe(outra))).toContain('Bia Lima')
    expect(localStorage.getItem(chaveDe(conta))).toBeNull()
  })

  it('recarregar a página lê o perfil da conta que está dentro', async () => {
    abrirConta(conta)
    salvarNome('Lia Souza')
    fecharConta()

    /** Módulos novos, como na página recarregada. Sem o canal, como num navegador antigo. */
    const recarregar = async (quem: Conta) => {
      vi.stubGlobal('BroadcastChannel', undefined)
      vi.resetModules()
      const sessao = await import('@/estado/sessao')
      const loja = await import('@/estado/loja')
      simular('/v1/account', json(200, quem))
      await sessao.useSessao.getState().carregar()
      return loja.useLoja.getState().perfil
    }

    expect((await recarregar(outra)).nome).toBe(NOME_DE_EXEMPLO)
    expect((await recarregar(conta)).nome).toBe('Lia Souza')
  })

  it('na troca direta, a tela Perfil não leva o rascunho nem o perfil de A', async () => {
    simular('/v1/account', json(200, conta))
    abrir('/#perfil')
    await campoNome()
    salvarNome('Lia Souza')
    fireEvent.change(campoCurriculo(), { target: { value: 'rascunho que não foi salvo' } })

    abrirConta(outra)

    expect(await campoNome()).toHaveValue(NOME_DE_EXEMPLO)
    expect(campoCurriculo()).not.toHaveValue('rascunho que não foi salvo')
    expect(campoCurriculo()).not.toHaveValue(CURRICULO)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
  })

  it('a mesma conta conferida de novo não apaga nada', async () => {
    abrirConta(conta)
    salvarNome('Lia Souza')
    act(() => anotar('nota'))
    const { perfil } = useLoja.getState()
    simular('/v1/account', json(200, conta))

    abrirConta({ ...conta })
    await act(() => useSessao.getState().carregar())

    expect(useLoja.getState().perfil).toBe(perfil)
  })
})

describe('o perfil que já estava no aparelho', () => {
  beforeEach(() => {
    useLoja.setState(useLoja.getInitialState(), true)
    localStorage.setItem(ANTIGA, VALOR_ANTIGO)
  })
  const antigoIntacto = () => expect(localStorage.getItem(ANTIGA)).toBe(VALOR_ANTIGO)

  it('vai para o dono, que fica com uma cópia na própria chave', () => {
    abrirConta(dono)
    expect(useLoja.getState().perfil).toEqual({ nome: 'Dona Antiga', cargo: 'Dev', tex: 'antigo' })
    expect(localStorage.getItem(MARCA)).toBe(dono.id)
    expect(localStorage.getItem(chaveDe(dono))).toContain('Dona Antiga')
    antigoIntacto()
  })

  it('não vai para convidado, nem antes nem depois do dono', () => {
    abrirConta(conta)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
    expect(localStorage.getItem(MARCA)).toBeNull()
    abrirConta(dono)
    abrirConta(outra)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
    antigoIntacto()
  })

  it('não vai para um segundo dono', () => {
    abrirConta(dono)
    fecharConta()
    abrirConta({ ...dono, id: '10' })
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
    expect(localStorage.getItem(MARCA)).toBe(dono.id)
    antigoIntacto()
  })

  it('não passa por cima do perfil que o dono já tem', () => {
    const proprio = JSON.stringify({ nome: 'Dona Nova', cargo: 'Dev', tex: 'novo' })
    localStorage.setItem(chaveDe(dono), proprio)
    abrirConta(dono)
    expect(nomeNaLoja()).toBe('Dona Nova')
    expect(localStorage.getItem(chaveDe(dono))).toBe(proprio)
    antigoIntacto()
  })

  it('o dono que salva de novo não mexe no valor antigo', () => {
    abrirConta(dono)
    salvarNome('Dona Nova')
    expect(localStorage.getItem(chaveDe(dono))).toContain('Dona Nova')
    antigoIntacto()
  })

  it.each(['não é JSON', '42', 'null'])('ilegível (%s) não quebra', (valor) => {
    localStorage.setItem(ANTIGA, valor)
    abrirConta(dono)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
    expect(localStorage.getItem(ANTIGA)).toBe(valor)
  })

  it('valor ilegível na própria chave mostra o exemplo, nunca o de outra conta', () => {
    localStorage.setItem(chaveDe(dono), '{quebrado')
    abrirConta(dono)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
    antigoIntacto()
  })

  it('não aparece se não der para marcar quem ficou com ele', () => {
    const gravar = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError')
    })
    abrirConta(dono)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
    gravar.mockRestore()
    antigoIntacto()
  })

  it('aparece mesmo se só a cópia falhar, e é copiado na vez seguinte', () => {
    const original = Storage.prototype.setItem
    const gravar = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, chave, valor) {
      if (chave === chaveDe(dono)) throw new DOMException('cheio', 'QuotaExceededError')
      original.call(this, chave, valor)
    })
    abrirConta(dono)
    expect(nomeNaLoja()).toBe('Dona Antiga')
    expect(localStorage.getItem(chaveDe(dono))).toBeNull()
    gravar.mockRestore()
    fecharConta()
    abrirConta(dono)
    expect(localStorage.getItem(chaveDe(dono))).toContain('Dona Antiga')
  })

  it('com o armazenamento bloqueado, abre com o exemplo e avisa ao salvar', () => {
    const bloqueado = () => {
      throw new DOMException('bloqueado', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(bloqueado)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(bloqueado)
    abrirConta(dono)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
    salvarNome('Dona Nova')
    expect(useLoja.getState().aviso?.texto).toBe('Este navegador não deixou salvar')
  })

  it('sem conta aberta, não grava nada', () => {
    salvarNome('Sem Conta')
    expect(useLoja.getState().aviso?.texto).toBe('Este navegador não deixou salvar')
    expect(Object.keys({ ...localStorage })).toEqual([ANTIGA])
    antigoIntacto()
  })
})

describe('duas abas', () => {
  const canais: BroadcastChannel[] = []
  /** Faz o papel da outra aba. */
  const outraAba = () => {
    const canal = new BroadcastChannel('aplicaai:conta')
    const recebidas: unknown[] = []
    canal.onmessage = ({ data }) => recebidas.push(data)
    canais.push(canal)
    return { avisar: (id: string | null) => canal.postMessage(id), recebidas }
  }
  afterEach(() => {
    for (const canal of canais.splice(0)) canal.close()
  })

  const NOTA = 'nota de A'
  const esperarCanal = () => act(() => new Promise((pronto) => setTimeout(pronto, 50)))
  const comADentro = () => {
    abrirConta(conta)
    salvarNome('Lia Souza')
    act(() => anotar(NOTA))
  }
  const semNadaDeA = () => {
    expect(useSessao.getState().conta).toBeNull()
    expect(JSON.stringify(useLoja.getState())).not.toContain(NOTA)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
  }
  const adiada = () => {
    let responder: (resposta: Simulada) => void = () => {}
    let falhar: () => void = () => {}
    const promessa = new Promise<Response>((resolver, rejeitar) => {
      responder = (resposta) => resolver(resposta())
      falhar = () => rejeitar(new TypeError('rede'))
    })
    return { simulada: () => promessa, responder, falhar }
  }

  it.each([outra.id, null])('o aviso "%s" tira os dados de A na hora, antes de a API responder', async (id) => {
    comADentro()
    simular('/v1/account', nuncaResponde)

    outraAba().avisar(id)
    await esperarCanal()

    semNadaDeA()
    expect(useSessao.getState().situacao).toBe('carregando')
    expect(pedidos('/v1/account')).toHaveLength(1)
  })

  it('quem a aba passa a mostrar é o que a API responde, não o que veio no aviso', async () => {
    comADentro()
    simular('/v1/account', json(200, outra))

    outraAba().avisar('id-inventado')
    await esperarCanal()

    expect(useSessao.getState().conta).toEqual(outra)
    expect(JSON.stringify(useLoja.getState())).not.toContain(NOTA)
    expect(nomeNaLoja()).toBe(NOME_DE_EXEMPLO)
  })

  it('com a API fora do ar, A não volta', async () => {
    comADentro()
    simular('/v1/account', semRede)

    outraAba().avisar(null)
    await esperarCanal()

    semNadaDeA()
    expect(useSessao.getState().situacao).toBe('erro')
  })

  it('aviso da mesma conta não faz pedido nem apaga', async () => {
    comADentro()

    outraAba().avisar(conta.id)
    await esperarCanal()

    expect(pedidos('/v1/account')).toHaveLength(0)
    expect(JSON.stringify(useLoja.getState())).toContain(NOTA)
  })

  it('o aviso da mesma conta vale se a aba ainda está conferindo quem é', async () => {
    simular('/v1/account', nuncaResponde, json(200, conta))
    void useSessao.getState().carregar()

    outraAba().avisar(null)
    await esperarCanal()

    expect(pedidos('/v1/account')).toHaveLength(2)
    expect(useSessao.getState().conta).toEqual(conta)
  })

  it('avisa as outras abas ao entrar e ao sair', async () => {
    const aba = outraAba()
    simular('/v1/auth/logout', json(204))

    abrirConta(conta)
    await act(async () => {
      await useSessao.getState().sair()
    })
    await esperarCanal()

    expect(aba.recebidas).toEqual([conta.id, null])
  })

  it('não avisa ao conferir a sessão nem quando a saída falha', async () => {
    const aba = outraAba()
    simular('/v1/account', json(200, conta), json(401))
    simular('/v1/auth/logout', html(500))

    await act(() => useSessao.getState().carregar())
    await act(async () => {
      await useSessao.getState().sair()
    })
    await act(() => useSessao.getState().carregar())
    await esperarCanal()

    expect(aba.recebidas).toEqual([])
  })

  it.each(['entrar com outra conta', 'sair', 'conferir de novo'])('resposta atrasada de A é descartada depois de %s', async (depois) => {
    const antiga = adiada()
    simular('/v1/account', antiga.simulada, json(200, outra))
    simular('/v1/auth/logout', json(204))
    const primeiro = useSessao.getState().carregar()

    if (depois === 'entrar com outra conta') abrirConta(outra)
    if (depois === 'sair')
      await act(async () => {
        await useSessao.getState().sair()
      })
    if (depois === 'conferir de novo') {
      simular('/v1/account', json(200, outra))
      await act(() => useSessao.getState().carregar())
    }
    antiga.responder(json(200, conta))
    await act(() => primeiro)

    expect(useSessao.getState().conta).toEqual(depois === 'sair' ? null : outra)
  })

  it('falha atrasada não derruba quem acabou de entrar', async () => {
    const antiga = adiada()
    simular('/v1/account', antiga.simulada)
    const primeiro = useSessao.getState().carregar()

    abrirConta(outra)
    antiga.falhar()
    await act(() => primeiro)

    expect(useSessao.getState()).toMatchObject({ situacao: 'dentro', conta: outra })
  })
})
