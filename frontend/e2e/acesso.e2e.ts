import type { Page } from '@playwright/test'
import { expect, problema, simular, test } from './api'

const CODIGO = 'codigo-de-exemplo'
const SENHA = 'senha de exemplo'
const EMAIL = 'lia@exemplo.com'
const conta = { id: '1', usuario: EMAIL, nome: EMAIL, foto_url: null, criada_em: '2026-12-22T00:00:00Z', email: EMAIL, dono: false }
const SEM_SESSAO = problema(401, 'Entre para continuar.')
const CONVITE = { status: 200, json: { email: EMAIL, primeiro_acesso: false } }

const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome })
// No computador é a lateral; no celular, a barra de abas.
const portal = (page: Page) => page.getByRole('navigation', { name: /^(Principal|Abas)$/ })
/** Nada de rolagem para o lado. */
const cabeNaTela = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

async function criarContaPeloConvite(page: Page) {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/invites/check', CONVITE)
  const corpos = await simular(page, '/v1/accounts', { status: 201, json: conta })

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

  await page.goto('/')
  await cabeNaTela(page)
  await page.getByLabel('E-mail').fill(EMAIL)
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.')
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(portal(page)).toBeVisible()
}

test('do convite até o Perfil', async ({ page }) => {
  await criarContaPeloConvite(page)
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
    json: { ...conta, id: '2', usuario: 'bia@exemplo.com', nome: 'bia@exemplo.com', email: 'bia@exemplo.com' },
  })
  await simular(page, '/v1/invites/check', CONVITE)
  await simular(page, '/v1/auth/logout', { status: 204 })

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
  const recado = 'recado que só a outra pessoa escreveu'
  const conversa = page.getByRole('log', { name: 'Conversa' })

  await page.goto('/#mentor')
  await page.getByRole('textbox').fill(recado)
  await page.getByRole('textbox').press('Enter')
  await expect(conversa).toContainText(recado)

  // Na mesma aba, sem recarregar: só muda o que vem depois do #.
  await page.evaluate((codigo) => {
    location.hash = `convite/${codigo}`
  }, CODIGO)
  await page.getByRole('button', { name: 'Sair e abrir o convite' }).click()
  await page.getByLabel('Crie uma senha').fill(SENHA)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL(/#perfil$/)
  await page.evaluate(() => {
    location.hash = 'mentor'
  })

  await expect(conversa).toBeVisible()
  await expect(conversa).not.toContainText(recado)
})

test('sair volta para Entrar', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: conta })
  await simular(page, '/v1/auth/logout', { status: 204 })

  await page.goto('/')
  await page.getByRole('button', { name: `${EMAIL}, abrir menu da conta` }).click()
  await page.getByRole('menuitem', { name: 'Sair' }).click()

  await expect(titulo(page, 'Entrar')).toBeVisible()
})

test('sem internet avisa, não envia e mantém o digitado', async ({ page, context }) => {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/invites/check', CONVITE)
  const corpos = await simular(page, '/v1/accounts', { status: 201, json: conta })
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
