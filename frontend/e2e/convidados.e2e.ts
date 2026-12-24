import type { Page } from '@playwright/test'
import { expect, problema, simular, test } from './api'

const dono = { id: '1', email: 'marina@exemplo.com', dono: true, criada_em: '2026-12-14T00:00:00Z' }
const convidado = { id: '2', email: 'joao.um-endereco-bem-comprido-para-quebrar-a-linha@exemplo.com', dono: false, criada_em: '2026-12-15T00:00:00Z' }
const convite = { id: 'c1', email: 'lia@exemplo.com', criado_em: '2026-12-22T17:10:00Z', expira_em: '2026-12-23T17:10:00Z' }
const LINK = 'http://localhost:4180/#convite/codigo-de-exemplo'
const SEM_CONVITES = { status: 200, json: { pessoas: [dono, convidado], convites: [] } }
const COM_CONVITE = { status: 200, json: { pessoas: [dono, convidado], convites: [convite] } }

const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome })
const cabeNaTela = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

async function gerarCopiarECancelar(page: Page, abrirATela: () => Promise<void>) {
  // O WebKit do Playwright só conhece a permissão de leitura; a escrita pelo clique ele já aceita.
  const soChromium = page.context().browser()?.browserType().name() === 'chromium' ? ['clipboard-write'] : []
  await page.context().grantPermissions(['clipboard-read', ...soChromium])
  await simular(page, '/v1/account', { status: 200, json: dono })
  // A lista acompanha o que foi feito: em desenvolvimento o React pede duas vezes, então a ordem das respostas não serve.
  let pendente = false
  await page.route('**/v1/guests', (rota) => rota.fulfill(pendente ? COM_CONVITE : SEM_CONVITES))
  const gerados: unknown[] = []
  await page.route('**/v1/invites', (rota) => {
    gerados.push(rota.request().postDataJSON())
    pendente = true
    return rota.fulfill({ status: 201, json: { ...convite, link: LINK } })
  })
  const cancelados: string[] = []
  await page.route('**/v1/invites/c1', (rota) => {
    cancelados.push(rota.request().method())
    pendente = false
    return rota.fulfill({ status: 204 })
  })

  await page.goto('/#perfil')
  await abrirATela()
  await expect(titulo(page, 'Pessoas')).toBeVisible()
  await page.getByLabel('E-mail da pessoa').fill(convite.email)
  await page.getByRole('button', { name: 'Gerar convite' }).dblclick()

  await expect(titulo(page, 'Convite pronto')).toBeVisible()
  await expect(page.getByLabel('Link')).toHaveValue(LINK)
  await page.getByRole('button', { name: 'Copiar link' }).click()
  await expect(page.getByText('Copiado')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINK)
  expect(gerados).toEqual([{ email: convite.email }])
  await cabeNaTela(page)

  await page.getByRole('button', { name: `Cancelar convite: ${convite.email}` }).click()

  await expect(titulo(page, 'Convites pendentes')).toHaveCount(0)
  await expect(page.getByLabel('Link')).toHaveCount(0)
  expect(cancelados).toEqual(['DELETE'])
}

test('o dono gera, copia e cancela um convite', async ({ page }) => {
  // Menu lateral no computador; no celular, as abas.
  const menu = page.getByRole('navigation', { name: /^(Principal|Abas)$/ })
  await gerarCopiarECancelar(page, () => menu.getByRole('link', { name: 'Convidados' }).click())
})

test('o e-mail que já tem conta avisa no campo', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: dono })
  await simular(page, '/v1/guests', SEM_CONVITES)
  await simular(page, '/v1/invites', problema(409, 'Este e-mail já tem conta. Nenhum convite foi gerado.'))

  await page.goto('/#convidados')
  await page.getByLabel('E-mail da pessoa').fill(convidado.email)
  await page.getByRole('button', { name: 'Gerar convite' }).click()

  await expect(page.getByRole('alert')).toContainText('Este e-mail já tem conta. Nenhum convite foi gerado.')
  await expect(page.getByLabel('E-mail da pessoa')).toHaveValue(convidado.email)
  await expect(titulo(page, 'Convite pronto')).toHaveCount(0)
})

// O pedido da lista não é simulado: se a tela do convidado o fizesse, o teste cairia.
test('o convidado que abre #convidados vê as Vagas', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: { ...convidado, email: 'joao@exemplo.com' } })

  await page.goto('/#convidados')

  await expect(page.getByRole('heading', { level: 1, name: 'Vagas' })).toBeVisible()
  await expect(page).toHaveURL(/#vagas$/)
  await expect(page.getByRole('link', { name: 'Convidados' })).toHaveCount(0)
  await expect(titulo(page, 'Convidar alguém')).toHaveCount(0)
})

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('o dono chega pela aba e gera, copia e cancela um convite', async ({ page }) => {
    await gerarCopiarECancelar(page, () => page.getByRole('navigation', { name: 'Abas' }).getByRole('link', { name: 'Convidados' }).click())
  })

  // Com menos de 16px, o iPhone dá zoom ao tocar no campo.
  test('o e-mail tem texto de 16px e a tela estreita não rola para o lado', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await simular(page, '/v1/account', { status: 200, json: dono })
    await simular(page, '/v1/guests', COM_CONVITE)

    await page.goto('/#convidados')

    await expect(page.getByLabel('E-mail da pessoa')).toHaveCSS('font-size', '16px')
    await expect(titulo(page, 'Pessoas')).toBeVisible()
    await cabeNaTela(page)
  })
})
