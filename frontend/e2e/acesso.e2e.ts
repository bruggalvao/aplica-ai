import type { Page } from '@playwright/test'
import { expect, NUNCA_SALVO, problema, SALVO, simular, simularPerfil, simularVagas, test } from './api'

const CODIGO = 'codigo-de-exemplo'
const SENHA = 'senha de exemplo'
const EMAIL = 'lia@exemplo.com'
const conta = { id: '1', email: EMAIL, dono: false, criada_em: '2026-12-22T00:00:00Z' }
const SEM_SESSAO = problema(401, 'Entre para continuar.')
const CONVITE = { status: 200, json: { email: EMAIL, primeiro_acesso: false } }
const OUTRO_EMAIL = 'bia@exemplo.com'
const outraConta = { ...conta, id: '2', email: OUTRO_EMAIL }

const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome })
// No computador é a lateral; no celular, a barra de abas.
const portal = (page: Page) => page.getByRole('navigation', { name: /^(Principal|Abas)$/ })
/** Nada de rolagem para o lado. */
const cabeNaTela = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

async function criarContaPeloConvite(page: Page) {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/invites/check', CONVITE)
  const corpos = await simular(page, '/v1/accounts', { status: 201, json: conta })
  await simularPerfil(page)

  await simularVagas(page)

  await page.goto(`/#convite/${CODIGO}`)
  await expect(page.getByLabel('E-mail')).toHaveValue(EMAIL)
  await expect(page.getByText('Seus dados')).toBeVisible()
  await cabeNaTela(page)
  await page.getByLabel('Crie uma senha').fill(SENHA)
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(portal(page)).toBeVisible()
  await expect(page).toHaveURL(/#perfil$/)
  expect(corpos).toEqual([{ convite: CODIGO, senha: SENHA }])
}

async function entrarComErroEDepoisCerto(page: Page) {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/auth/login', problema(401, 'E-mail ou senha incorretos.'), { status: 200, json: conta })

  await simularVagas(page)

  await page.goto('/')
  await cabeNaTela(page)
  await page.getByLabel('E-mail').fill(EMAIL)
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.')
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(portal(page)).toBeVisible()
  // Quem entra sem endereço cai em Vagas (specs/002, critério 3).
  await expect(page.getByRole('heading', { level: 1, name: 'Vagas' })).toBeVisible()
  await expect(page).toHaveURL(/#vagas$/)
}

async function salvarCidadeNoPerfil(page: Page, cidade: string) {
  await page.getByLabel(/^Cidade/).fill(cidade)
  await page.getByRole('button', { name: 'Salvar perfil' }).click()
  await expect(page.locator('#avisos').getByRole('status')).toHaveText('Perfil salvo')
}

async function sair(page: Page, email: string) {
  await page.getByRole('button', { name: `${email}, abrir menu da conta` }).click()
  await page.getByRole('menuitem', { name: 'Sair' }).click()
  await expect(titulo(page, 'Entrar')).toBeVisible()
}

async function entrar(page: Page, email: string) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(portal(page)).toBeVisible()
  await page.evaluate(() => {
    location.hash = 'perfil'
  })
}

test('do convite até o Perfil', async ({ page }) => {
  await criarContaPeloConvite(page)
})

test('cada conta vê só o próprio Perfil, mesmo depois de recarregar', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: conta })
  await simular(page, '/v1/auth/logout', { status: 204 })
  await simular(page, '/v1/auth/login', { status: 200, json: outraConta }, { status: 200, json: conta })
  const cidade = page.getByLabel(/^Cidade/)
  const deA = await simularPerfil(page, SALVO)

  await simularVagas(page)

  await page.goto('/#perfil')
  await salvarCidadeNoPerfil(page, 'Olinda')
  await sair(page, EMAIL)
  // A API responde pela sessão: agora é a da outra conta. A rota registrada por último vale.
  await simularPerfil(page)
  await entrar(page, OUTRO_EMAIL)
  await expect(cidade).toHaveValue('')
  await expect(page.getByRole('button', { name: /^Tirar/ })).toHaveCount(0)

  await simular(page, '/v1/account', { status: 200, json: outraConta })
  await page.reload()
  await expect(cidade).toHaveValue('')

  await sair(page, OUTRO_EMAIL)
  await simularPerfil(page, deA.perfil)
  await entrar(page, EMAIL)
  await expect(cidade).toHaveValue('Olinda')
})

test('em duas abas, a que não foi tocada acompanha a conta que saiu e a que entrou', async ({ page, context }) => {
  await simular(page, '/v1/account', { status: 200, json: conta })
  await simularPerfil(page, SALVO)
  await simularVagas(page)
  await page.goto('/#perfil')
  await salvarCidadeNoPerfil(page, 'Olinda')

  const outraAba = await context.newPage()
  await simular(outraAba, '/v1/account', { status: 200, json: conta })
  await simular(outraAba, '/v1/auth/logout', { status: 204 })
  await simular(outraAba, '/v1/auth/login', { status: 200, json: outraConta })
  await simularPerfil(outraAba, SALVO)
  await simularVagas(outraAba)
  await outraAba.goto('/#perfil')

  // A primeira aba pergunta à API de novo, e passa a receber o que a sessão do navegador é agora.
  await simular(page, '/v1/account', SEM_SESSAO)
  await sair(outraAba, EMAIL)
  await expect(titulo(page, 'Entrar')).toBeVisible()
  await expect(page.getByLabel(/^Cidade/)).toHaveCount(0)

  await simular(page, '/v1/account', { status: 200, json: outraConta })
  await simularPerfil(page)
  await simularPerfil(outraAba)
  await entrar(outraAba, OUTRO_EMAIL)
  await expect(page.getByLabel(/^Cidade/)).toHaveValue('')
  await expect(page.getByRole('button', { name: `${OUTRO_EMAIL}, abrir menu da conta` })).toBeVisible()
})

test('entrar com erro e depois certo', async ({ page }) => {
  await entrarComErroEDepoisCerto(page)
})

test('link morto leva para Entrar', async ({ page }) => {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/invites/check', problema(410, 'Convite inválido.'))

  await page.goto(`/#convite/${CODIGO}`)
  await expect(titulo(page, 'Este convite não vale mais')).toBeVisible()
  await page.getByRole('button', { name: 'Já tenho conta' }).click()

  await expect(titulo(page, 'Entrar')).toBeVisible()
})

test('com outra conta aberta, sai antes de usar o convite', async ({ page }) => {
  await simular(page, '/v1/account', {
    status: 200,
    json: { ...conta, id: '2', email: 'bia@exemplo.com' },
  })
  await simular(page, '/v1/invites/check', CONVITE)
  await simular(page, '/v1/auth/logout', { status: 204 })

  await simularVagas(page)

  await page.goto(`/#convite/${CODIGO}`)
  await expect(titulo(page, 'Este convite é para outra pessoa')).toBeVisible()
  await page.getByRole('button', { name: 'Sair e abrir o convite' }).click()

  await expect(titulo(page, 'Seu convite chegou.')).toBeVisible()
})

test('a conta criada pelo convite não vê o que a anterior deixou na memória', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: { ...conta, id: '2', email: 'bia@exemplo.com' } })
  await simular(page, '/v1/invites/check', CONVITE)
  await simular(page, '/v1/auth/logout', { status: 204 })
  await simular(page, '/v1/accounts', { status: 201, json: conta })
  const rascunho = 'rascunho que só a outra pessoa digitou'
  const cidade = page.getByLabel(/^Cidade/)
  await simularPerfil(page, SALVO)
  const irPara = (rota: string) =>
    page.evaluate((r) => {
      location.hash = r
    }, rota)

  await simularVagas(page)

  await page.goto('/#perfil')
  await cidade.fill(rascunho)

  // Na mesma aba, sem recarregar: só muda o que vem depois do #.
  await irPara(`convite/${CODIGO}`)
  await page.getByRole('button', { name: 'Sair e abrir o convite' }).click()
  await page.getByLabel('Crie uma senha').fill(SENHA)
  await simularPerfil(page, NUNCA_SALVO)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL(/#perfil$/)
  await expect(cidade).toHaveValue('')
  await expect(page.getByRole('button', { name: /^Tirar/ })).toHaveCount(0)
})

test('sair volta para Entrar', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: conta })
  await simular(page, '/v1/auth/logout', { status: 204 })

  await simularVagas(page)

  await page.goto('/')
  await page.getByRole('button', { name: `${EMAIL}, abrir menu da conta` }).click()
  await page.getByRole('menuitem', { name: 'Sair' }).click()

  await expect(titulo(page, 'Entrar')).toBeVisible()
})

test('sem internet avisa, não envia e mantém o digitado', async ({ page, context }) => {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/invites/check', CONVITE)
  const corpos = await simular(page, '/v1/accounts', { status: 201, json: conta })
  await simularVagas(page)
  await page.goto(`/#convite/${CODIGO}`)
  await page.getByLabel('Crie uma senha').fill(SENHA)

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('alert')).toHaveText('Sem internet. A conta não foi criada. Tente de novo quando a conexão voltar.')
  await expect(page.getByLabel('Crie uma senha')).toHaveValue(SENHA)
  expect(corpos).toEqual([])
})

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('do convite até o Perfil', async ({ page }) => {
    await criarContaPeloConvite(page)
  })

  test('entrar com erro e depois certo', async ({ page }) => {
    await entrarComErroEDepoisCerto(page)
  })

  // Com menos de 16px, o iPhone dá zoom ao tocar no campo.
  test('e-mail e senha têm texto de 16px', async ({ page }) => {
    await simular(page, '/v1/account', SEM_SESSAO)

    await page.goto('/')

    await expect(page.getByLabel('E-mail')).toHaveCSS('font-size', '16px')
    await expect(page.getByLabel('Senha', { exact: true })).toHaveCSS('font-size', '16px')
  })
})

// O botão fica fora do portal: sem o carregador de animações, o ícone nunca aparecia.
test('o botão de tema em Entrar mostra o ícone', async ({ page }) => {
  await simular(page, '/v1/account', SEM_SESSAO)

  await page.goto('/')

  const icone = page
    .getByRole('button', { name: /^Usar tema/ })
    .locator('span')
    .first()
  await expect(icone).toHaveCSS('opacity', '1')
})

test('a conta bloqueada vê com quem falar e volta para o formulário limpo', async ({ page }) => {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/auth/login', problema(403, 'Seu acesso está bloqueado. Para voltar, fale com quem convidou você.', 'acesso_bloqueado'))

  await page.goto('/')
  await page.getByLabel('E-mail').fill(EMAIL)
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(titulo(page, 'Seu acesso está bloqueado')).toBeFocused()
  await expect(page.getByText('Para voltar, fale com quem convidou você.')).toBeVisible()
  await expect(page.getByLabel('Senha', { exact: true })).toHaveCount(0)
  await cabeNaTela(page)
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]))).not.toContain(EMAIL)
  const voltar = page.getByRole('button', { name: 'Voltar para Entrar' })
  expect((await voltar.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await voltar.click()

  await expect(page.getByLabel('E-mail')).toHaveValue('')
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('')
})

const TEXTO_DO_ESQUECI = 'Peça um link novo para quem te convidou. Ele vale por 1 hora e uma vez só.'
const NOVA_SENHA = `/#nova-senha/${CODIGO}`
const semCodigoNoAparelho = async (page: Page) =>
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]))).not.toContain(CODIGO)

test('"Esqueci minha senha" diz a quem pedir o link e volta para Entrar', async ({ page }) => {
  await simular(page, '/v1/account', SEM_SESSAO)

  await page.goto('/')
  const esqueci = page.getByRole('button', { name: 'Esqueci minha senha' })
  expect((await esqueci.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await esqueci.click()

  await expect(titulo(page, 'Esqueceu a senha?')).toBeFocused()
  await expect(page.getByText(TEXTO_DO_ESQUECI)).toBeVisible()
  await expect(page.locator('input')).toHaveCount(0)
  await cabeNaTela(page)
  await page.getByRole('button', { name: 'Voltar para Entrar' }).click()
  await expect(titulo(page, 'Entrar')).toBeVisible()
})

test('cria a senha nova pelo link e entra com ela', async ({ page }) => {
  await simular(page, '/v1/account', SEM_SESSAO)
  const trocas = await simular(page, '/v1/auth/password', { status: 204 })
  const entradas = await simular(page, '/v1/auth/login', { status: 200, json: conta })

  await simularVagas(page)

  await page.goto(NOVA_SENHA)
  await expect(titulo(page, 'Crie uma nova senha')).toBeVisible()
  await expect(page.getByLabel('Nova senha')).toHaveCSS('font-size', '16px')
  await cabeNaTela(page)
  await page.getByLabel('Nova senha').fill('curta')
  await page.getByRole('button', { name: 'Salvar senha' }).click()
  await expect(page.getByRole('alert')).toContainText('Use 8 caracteres ou mais.')
  expect(trocas).toEqual([])
  await page.getByLabel('Nova senha').fill(SENHA)
  await page.getByRole('button', { name: 'Salvar senha' }).dblclick()

  await expect(page.getByText('Senha nova salva. Entre com ela.')).toBeVisible()
  await expect(page).toHaveURL(/#vagas$/)
  await semCodigoNoAparelho(page)
  await cabeNaTela(page)
  expect(trocas).toEqual([{ link: CODIGO, senha: SENHA }])
  await page.getByLabel('E-mail').fill(EMAIL)
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(portal(page)).toBeVisible()
  expect(entradas).toEqual([{ email: EMAIL, senha: SENHA }])

  // O Voltar do navegador não pode trazer o código de novo.
  await page.goBack()
  await expect(page).not.toHaveURL(/nova-senha/)
})

test('o link de senha morto explica e leva para Entrar', async ({ page }) => {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/auth/password', problema(410, 'Este link não vale mais.', 'link_invalido'))

  await page.goto(NOVA_SENHA)
  await page.getByLabel('Nova senha').fill(SENHA)
  await page.getByRole('button', { name: 'Salvar senha' }).click()

  await expect(titulo(page, 'Este link não vale mais')).toBeFocused()
  await expect(page.getByRole('button')).toHaveText(['Voltar para Entrar'])
  await cabeNaTela(page)
  await page.getByRole('button', { name: 'Voltar para Entrar' }).click()
  await expect(titulo(page, 'Entrar')).toBeVisible()
  await expect(page).toHaveURL(/#vagas$/)
})

for (const largura of [320, 360]) {
  test(`com outra conta aberta, a senha é salva e o aviso inteiro cabe em ${largura}px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 740 })
    await simular(page, '/v1/account', { status: 200, json: outraConta })
    await simular(page, '/v1/auth/password', { status: 204 })

    await simularVagas(page)

    await page.goto(NOVA_SENHA)
    await page.getByLabel('Nova senha').fill(SENHA)
    await page.getByRole('button', { name: 'Salvar senha' }).click()

    await expect(portal(page)).toBeVisible()
    const aviso = page.locator('#avisos').getByRole('status')
    await expect(aviso).toHaveText('Senha nova salva. Você continua em outra conta.')
    // Medido depois da animação: a caixa que corta o texto tem que conter o aviso inteiro.
    await expect(async () => {
      const [texto, caixa] = await Promise.all([aviso.boundingBox(), aviso.locator('..').boundingBox()])
      if (!texto || !caixa) throw new Error('sem aviso')
      expect(texto.x).toBeGreaterThanOrEqual(caixa.x - 1)
      expect(texto.x + texto.width).toBeLessThanOrEqual(caixa.x + caixa.width + 1)
      expect(texto.height).toBeLessThanOrEqual(caixa.height)
      expect(caixa.x).toBeGreaterThanOrEqual(0)
      expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura)
    }).toPass({ timeout: 4000 })
  })
}
