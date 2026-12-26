import type { Page } from '@playwright/test'
import { expect, simular, simularCandidaturas, simularPerfil, simularVagas, test } from './api'

// Comprido de propósito: é o nome de quem entrou, no topo, no menu lateral e no menu da conta.
const EMAIL = 'um-endereco-de-exemplo-bem-comprido-para-quebrar@exemplo.com'
const dono = { id: '1', email: EMAIL, dono: true, criada_em: '2026-12-14T00:00:00Z' }

const TELAS = [
  ['vagas', 'Vagas'],
  ['candidaturas', 'Candidaturas'],
  ['perfil', 'Perfil'],
  ['convidados', 'Convidados'],
] as const

// O app corta o que passa da borda, então a página nunca rola: mede o topo e o conteúdo por dentro.
const passaDaBorda = (page: Page) =>
  page.evaluate(() =>
    Math.max(...[...document.querySelectorAll('header, main')].flatMap((e) => [e.scrollWidth - e.clientWidth, e.getBoundingClientRect().right - innerWidth])),
  )

const titulo = (page: Page) => page.getByRole('heading', { level: 1 })
// No computador é a lateral; no celular, a barra de abas.
const menu = (page: Page) => page.getByRole('navigation', { name: /^(Principal|Abas)$/ })

async function abrir(page: Page, endereco: string) {
  await simular(page, '/v1/account', { status: 200, json: dono })
  await simular(page, '/v1/guests', { status: 200, json: { pessoas: [dono], convites: [] } })
  await simularPerfil(page)
  await simularVagas(page)
  await simularCandidaturas(page)
  await page.goto(endereco)
  await expect(page.locator('main > div > *').first()).toBeVisible()
}

async function temAlturaDeDedo(page: Page, nome: string) {
  const medida = await page.getByRole('button', { name: nome }).boundingBox()
  expect(medida?.height ?? 0, nome).toBeGreaterThanOrEqual(44)
}

for (const esquema of ['light', 'dark'] as const) {
  for (const [rota, nome] of TELAS) {
    test(`${nome} abre no tema ${esquema}, sem passar da borda`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: esquema })
      await abrir(page, `/#${rota}`)

      await expect(titulo(page)).toHaveText(nome)
      await expect(menu(page).getByRole('link', { name: nome })).toHaveAttribute('aria-current', 'page')
      await expect.poll(() => passaDaBorda(page)).toBeLessThanOrEqual(0)
    })
  }
}

test('Vagas diz que ainda não há vagas e leva ao Perfil', async ({ page }) => {
  await abrir(page, '/')

  await expect(page).toHaveURL(/#vagas$/)
  await expect(page.getByRole('heading', { level: 2, name: 'Ainda não há vagas.' })).toBeVisible()
  await temAlturaDeDedo(page, 'Rever meu perfil')
  await page.getByRole('button', { name: 'Rever meu perfil' }).click()

  await expect(titulo(page)).toHaveText('Perfil')
  await expect(page).toHaveURL(/#perfil$/)
})

for (const esquema of ['light', 'dark'] as const) {
  test(`Candidaturas diz que ainda não há nenhuma, no tema ${esquema}, também em 360px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    await abrir(page, '/#candidaturas')

    const vazio = page.getByRole('heading', { level: 2, name: 'Nenhuma candidatura ainda.' })
    const explicacao = page.getByText('As vagas em que você se candidatar vão aparecer aqui.')
    await expect(vazio).toBeVisible()
    await expect(explicacao).toBeVisible()
    // Nada inventado: sem quadro, busca, filtro ou número, nem resumo no topo.
    for (const papel of ['button', 'searchbox', 'combobox', 'radio', 'listitem'] as const) {
      await expect(page.getByRole('main').getByRole(papel), papel).toHaveCount(0)
    }
    await expect(page.getByRole('main')).not.toContainText(/\d/)
    await expect(titulo(page).locator('+ p')).toHaveCount(0)

    await page.setViewportSize({ width: 360, height: 740 })
    await expect(vazio).toBeInViewport({ ratio: 1 })
    await expect(explicacao).toBeInViewport({ ratio: 1 })
    await expect.poll(() => passaDaBorda(page)).toBeLessThanOrEqual(0)
  })
}

test('os endereços antigos mostram Vagas, e o Voltar não cai neles de novo', async ({ page }) => {
  await abrir(page, '/#perfil')

  for (const antigo of ['hoje', 'fila', 'agenda', 'analises', 'mentor', 'integracoes']) {
    await page.evaluate((rota) => {
      location.hash = rota
    }, antigo)
    await expect(page, antigo).toHaveURL(/#vagas$/)
    await expect(titulo(page), antigo).toHaveText('Vagas')

    await page.goBack()
    await expect(titulo(page), antigo).toHaveText('Perfil')
  }
})

for (const largura of [320, 360]) {
  test(`em ${largura}px, os quatro nomes das abas cabem, um ao lado do outro`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 740 })
    for (const [rota] of TELAS) {
      await abrir(page, `/#${rota}`)
      const abas = page.getByRole('navigation', { name: 'Abas' })
      await expect(abas.getByRole('link')).toHaveCount(4)

      // O nome de cada aba fica dentro da própria área, também em negrito na aba aberta.
      const sobras = await abas.getByRole('link').evaluateAll((links) =>
        links.map((link) => {
          const trecho = document.createRange()
          trecho.selectNodeContents(link.lastChild as Node)
          const texto = trecho.getBoundingClientRect()
          const area = link.getBoundingClientRect()
          return { nome: link.textContent, cabe: texto.left >= area.left - 0.5 && texto.right <= area.right + 0.5, dedo: area.width >= 44 && area.height >= 44 }
        }),
      )
      expect(
        sobras.filter((aba) => !aba.cabe || !aba.dedo),
        rota,
      ).toEqual([])
    }
  })

  test(`em ${largura}px, o e-mail comprido termina em reticências no menu da conta, sem sair da tela`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 740 })
    await abrir(page, '/#vagas')

    await page.getByRole('button', { name: `${EMAIL}, abrir menu da conta` }).click()
    const aberto = page.getByRole('menu', { name: 'Conta' })
    await expect(aberto).toHaveCSS('opacity', '1')

    const medida = await aberto.boundingBox()
    expect(medida?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((medida?.x ?? 0) + (medida?.width ?? largura)).toBeLessThanOrEqual(largura)
    await expect(aberto.getByText(EMAIL)).toHaveCSS('text-overflow', 'ellipsis')
    expect(await aberto.getByText(EMAIL).evaluate((p) => p.scrollWidth - p.clientWidth)).toBeGreaterThan(0)
    for (const item of ['Ver perfil', 'Sair']) {
      expect((await aberto.getByRole('menuitem', { name: item }).boundingBox())?.height ?? 0, item).toBeGreaterThanOrEqual(44)
    }
    expect(await passaDaBorda(page)).toBeLessThanOrEqual(0)
  })
}

test('no computador, o e-mail comprido não alarga o menu lateral', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await abrir(page, '/#vagas')

  const conta = page.getByRole('button', { name: `${EMAIL}, abrir menu da conta` })
  const lateral = await page.locator('aside').boundingBox()
  const botao = await conta.boundingBox()

  expect(lateral?.width).toBe(248)
  expect((botao?.x ?? 0) + (botao?.width ?? 248)).toBeLessThanOrEqual(248)
  await expect(conta.getByText(EMAIL)).toHaveCSS('text-overflow', 'ellipsis')
})
