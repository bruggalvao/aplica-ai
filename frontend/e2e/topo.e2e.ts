import type { Locator, Page } from '@playwright/test'
import { expect, simular, test } from './api'

const EMAIL = 'lia@exemplo.com'
const EMAIL_COMPRIDO = 'um-endereco-de-exemplo-bem-comprido@exemplo.com'
const conta = { id: '1', email: EMAIL, dono: false, criada_em: '2026-12-22T00:00:00Z' }

const titulo = (page: Page) => page.getByRole('heading', { level: 1 })
const contaNoTopo = (page: Page, email = EMAIL) => page.getByRole('button', { name: `${email}, abrir menu da conta` })
// O app corta o que passa da borda, então a página nunca rola: mede o topo e o conteúdo por dentro.
const passaDaBorda = (page: Page) =>
  page.evaluate(() =>
    Math.max(...[...document.querySelectorAll('header, main')].flatMap((e) => [e.scrollWidth - e.clientWidth, e.getBoundingClientRect().right - innerWidth])),
  )

async function abrir(page: Page, endereco: string, email = EMAIL) {
  await simular(page, '/v1/account', { status: 200, json: { ...conta, email } })
  await page.goto(endereco)
  // A tela de entrada também tem um título e aparece antes da conta chegar; a tela do app chega depois do topo.
  await expect(page.locator('header').getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('main > div > *').first()).toBeVisible()
}

async function caixa(alvo: Locator) {
  const medida = await alvo.boundingBox()
  if (!medida) throw new Error('o elemento não está na tela')
  return { ...medida, direita: medida.x + medida.width, baixo: medida.y + medida.height, meio: medida.y + medida.height / 2 }
}

for (const esquema of ['light', 'dark'] as const) {
  for (const largura of [320, 360, 1280]) {
    test(`em ${largura}px no tema ${esquema}, o topo não tem busca nem "Nova candidatura"`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: esquema })
      await page.setViewportSize({ width: largura, height: 800 })

      for (const endereco of ['/#hoje', '/#candidaturas', '/#perfil']) {
        await abrir(page, endereco)

        await expect(page.getByPlaceholder('Buscar empresa ou tela'), endereco).toHaveCount(0)
        await expect(page.getByRole('button', { name: 'Nova candidatura' }), endereco).toHaveCount(0)
        expect(await passaDaBorda(page), endereco).toBeLessThanOrEqual(0)
      }
    })
  }
}

// Sem a busca, o atalho volta a ser do navegador.
test('Ctrl K e Cmd K não fazem nada no app', async ({ page }) => {
  await abrir(page, '/#hoje')
  await page.evaluate(() => {
    addEventListener('keydown', (e) => {
      if (e.key === 'k') document.body.dataset.canceladas = `${document.body.dataset.canceladas ?? ''}${e.defaultPrevented} `
    })
  })

  await page.keyboard.press('Control+k')
  await page.keyboard.press('Meta+k')

  await expect(page.locator('body')).toHaveAttribute('data-canceladas', 'false false ')
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  for (const largura of [320, 360]) {
    test(`em ${largura}px, marca, título e conta ficam numa linha só`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 740 })
      await abrir(page, '/#candidaturas')

      const marca = await caixa(page.getByRole('link', { name: 'FastApply, ir para Hoje' }))
      // O bloco com o título e o resumo.
      const bloco = await caixa(titulo(page).locator('xpath=..'))
      const botao = await caixa(contaNoTopo(page))

      expect(marca.direita).toBeLessThanOrEqual(bloco.x)
      expect(bloco.direita).toBeLessThanOrEqual(botao.x)
      for (const lado of [marca, botao]) {
        expect(lado.meio).toBeGreaterThan(bloco.y)
        expect(lado.meio).toBeLessThan(bloco.baixo)
      }
      // O tamanho mínimo para acertar com o dedo.
      expect(botao.width).toBeGreaterThanOrEqual(44)
      expect(botao.height).toBeGreaterThanOrEqual(44)
      await expect(titulo(page)).toHaveCSS('font-size', '28px')
    })

    // No celular, este menu é o único caminho para sair e trocar o tema.
    test(`em ${largura}px, o menu da conta troca o tema e mostra Sair`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'light' })
      await page.setViewportSize({ width: largura, height: 740 })
      await abrir(page, '/#hoje')

      await contaNoTopo(page).click()
      await expect(page.getByRole('menuitem', { name: 'Sair' })).toBeVisible()
      await page.getByRole('menuitem', { name: 'Usar tema escuro' }).click()

      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    })
  }

  for (const endereco of ['/#perfil', '/#candidaturas', '/#mentor']) {
    test(`em 360px, o ponto do resumo fica ao lado do começo do texto em ${endereco}`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 })
      await abrir(page, endereco)

      const resumo = titulo(page).locator('+ p')
      const ponto = await caixa(resumo.locator('> span').first())
      const primeiraLinha = await resumo.evaluate((p) => {
        const trecho = document.createRange()
        trecho.selectNodeContents(document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode() as Node)
        const { left, top, bottom } = trecho.getClientRects()[0]
        return { left, top, bottom }
      })

      expect(ponto.direita).toBeLessThanOrEqual(primeiraLinha.left)
      expect(ponto.meio).toBeGreaterThan(primeiraLinha.top)
      expect(ponto.meio).toBeLessThan(primeiraLinha.bottom)
    })
  }

  test('em 320px, um e-mail comprido no título termina em reticências, sem invadir a conta', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 })
    await abrir(page, '/#hoje', EMAIL_COMPRIDO)

    const texto = await caixa(titulo(page))
    const botao = await caixa(contaNoTopo(page, EMAIL_COMPRIDO))

    expect(texto.direita).toBeLessThanOrEqual(botao.x)
    // Uma linha só: a letra tem 28px.
    expect(texto.height).toBeLessThan(2 * 28)
    await expect(titulo(page)).toHaveCSS('text-overflow', 'ellipsis')
    expect(await passaDaBorda(page)).toBeLessThanOrEqual(0)
  })
})

// Entre o menu lateral e a tela larga, a busca cobria o fim deste título.
for (const largura of [1024, 1040, 1055]) {
  test(`em ${largura}px, o título Candidaturas aparece inteiro, sem nada por cima`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 800 })
    await abrir(page, '/#candidaturas')
    await expect(titulo(page)).toHaveText('Candidaturas')

    expect(await titulo(page).evaluate((h1) => h1.scrollWidth - h1.clientWidth)).toBeLessThanOrEqual(0)
    // No começo, no meio e no fim do texto, quem está na frente é o próprio título.
    await expect
      .poll(() =>
        titulo(page).evaluate((h1) => {
          const trecho = document.createRange()
          trecho.selectNodeContents(h1)
          const { left, right, top, height } = trecho.getBoundingClientRect()
          return [left + 1, (left + right) / 2, right - 1].map((x) => document.elementFromPoint(x, top + height / 2) === h1)
        }),
      )
      .toEqual([true, true, true])
  })
}
