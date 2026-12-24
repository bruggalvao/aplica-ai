import type { Page } from '@playwright/test'
import { expect, problema, simular, test } from './api'

const CODIGO = 'codigo-de-exemplo'
const SENHA = 'senha de exemplo'
const EMAIL = 'lia@exemplo.com'
const conta = { id: '1', email: EMAIL, dono: false, criada_em: '2026-12-22T00:00:00Z' }
const SEM_SESSAO = problema(401, 'Entre para continuar.')
const CONVITE = { status: 200, json: { email: EMAIL, primeiro_acesso: false } }
const OUTRO_EMAIL = 'bia@exemplo.com'
const outraConta = { ...conta, id: '2', email: OUTRO_EMAIL }
const NOME_DE_EXEMPLO = 'Alex Moreira'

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
  // Quem entra sem endereço cai em Vagas (specs/002, critério 3).
  await expect(page.getByRole('heading', { level: 1, name: 'Vagas' })).toBeVisible()
  await expect(page).toHaveURL(/#vagas$/)
}

async function salvarNomeNoPerfil(page: Page, nome: string) {
  await page.getByLabel('Nome').fill(nome)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Tudo salvo' })).toBeVisible()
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
  const nome = page.getByLabel('Nome')

  await page.goto('/#perfil')
  await salvarNomeNoPerfil(page, 'Lia Souza')
  await sair(page, EMAIL)
  await entrar(page, OUTRO_EMAIL)
  await expect(nome).toHaveValue(NOME_DE_EXEMPLO)

  // Daqui em diante a API responde a outra conta. A rota registrada por último vale.
  await simular(page, '/v1/account', { status: 200, json: outraConta })
  await page.reload()
  await expect(nome).toHaveValue(NOME_DE_EXEMPLO)

  await sair(page, OUTRO_EMAIL)
  await entrar(page, EMAIL)
  await expect(nome).toHaveValue('Lia Souza')
})

test('em duas abas, a que não foi tocada acompanha a conta que saiu e a que entrou', async ({ page, context }) => {
  await simular(page, '/v1/account', { status: 200, json: conta })
  await page.goto('/#perfil')
  await salvarNomeNoPerfil(page, 'Lia Souza')

  const outraAba = await context.newPage()
  await simular(outraAba, '/v1/account', { status: 200, json: conta })
  await simular(outraAba, '/v1/auth/logout', { status: 204 })
  await simular(outraAba, '/v1/auth/login', { status: 200, json: outraConta })
  await outraAba.goto('/#perfil')

  // A primeira aba pergunta à API de novo, e passa a receber o que a sessão do navegador é agora.
  await simular(page, '/v1/account', SEM_SESSAO)
  await sair(outraAba, EMAIL)
  await expect(titulo(page, 'Entrar')).toBeVisible()
  await expect(page.getByLabel('Nome')).toHaveCount(0)

  await simular(page, '/v1/account', { status: 200, json: outraConta })
  await entrar(outraAba, OUTRO_EMAIL)
  await expect(page.getByLabel('Nome')).toHaveValue(NOME_DE_EXEMPLO)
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
  const nota = 'nota que só a outra pessoa anotou'
  const rascunho = 'rascunho que só a outra pessoa digitou'
  const curriculo = page.getByLabel('Currículo em LaTeX')
  const irPara = (rota: string) =>
    page.evaluate((r) => {
      location.hash = r
    }, rota)
  const primeiroCartao = page.locator('main').getByRole('button', { name: /, / }).first()

  await page.goto('/#candidaturas')
  await primeiroCartao.click()
  await page.getByLabel('Suas notas').fill(nota)
  await page.getByRole('button', { name: 'Fechar' }).click()
  await irPara('perfil')
  await curriculo.fill(rascunho)

  // Na mesma aba, sem recarregar: só muda o que vem depois do #.
  await irPara(`convite/${CODIGO}`)
  await page.getByRole('button', { name: 'Sair e abrir o convite' }).click()
  await page.getByLabel('Crie uma senha').fill(SENHA)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL(/#perfil$/)
  await expect(curriculo).toBeVisible()
  await expect(curriculo).not.toHaveValue(rascunho)

  await irPara('candidaturas')
  await primeiroCartao.click()
  await expect(page.getByLabel('Suas notas')).toBeVisible()
  await expect(page.getByLabel('Suas notas')).not.toHaveValue(nota)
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
