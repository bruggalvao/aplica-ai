import type { Locator, Page } from '@playwright/test'
import { expect, simular, simularCandidaturas, simularPerfil, simularVagas, test } from './api'

// Dono: é quem vê todas as telas, inclusive Convidados.
const dono = {
  id: '1',
  email: 'marina@exemplo.com',
  dono: true,
  criada_em: '2026-12-14T00:00:00Z',
}

const titulo = (page: Page) => page.getByRole('heading', { level: 1 })

async function entrar(page: Page) {
  await simular(page, '/v1/account', { status: 200, json: dono })
  await simular(page, '/v1/guests', {
    status: 200,
    json: { pessoas: [dono], convites: [] },
  })
  await simularPerfil(page)
  await simularVagas(page)
  await simularCandidaturas(page)
  await page.goto('/')
  // A tela de entrada aparece antes da conta chegar: só o app tem o topo.
  await expect(page.locator('header')).toBeVisible()
}

// O app corta o que passa da borda, então a página nunca rola: mede o topo e o conteúdo por dentro.
const passaDaBorda = (page: Page) =>
  page.evaluate(() =>
    Math.max(...[...document.querySelectorAll('header, main')].flatMap((e) => [e.scrollWidth - e.clientWidth, e.getBoundingClientRect().right - innerWidth])),
  )

// O título muda antes da tela: espera a tela nova terminar de entrar, senão a medida vale para a anterior ou para uma vazia.
async function abrirTela(page: Page, link: Locator) {
  await page.locator('main > div').evaluate((tela) => tela.setAttribute('data-anterior', ''))
  await link.click()
  const nova = page.locator('main > div:not([data-anterior])')
  await expect(nova.locator('> *').first()).toBeVisible()
  await expect(nova).toHaveCSS('opacity', '1')
}

async function chegou(page: Page, rota: string, nome: string | RegExp) {
  await expect(page).toHaveURL(new RegExp(`#${rota}$`))
  await expect(titulo(page)).toHaveText(nome)
  await expect.poll(() => passaDaBorda(page), { message: rota }).toBeLessThanOrEqual(0)
}

/** O ponto do resumo continua redondo (8px), antes do texto e no meio da altura da primeira linha. */
async function pontoAoLadoDoTexto(page: Page, rota: string) {
  await expect
    .poll(
      () =>
        titulo(page)
          .locator('+ p')
          .evaluate((p) => {
            const trecho = document.createRange()
            trecho.selectNodeContents(document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode() as Node)
            const linha = trecho.getClientRects()[0]
            const ponto = (p.firstElementChild as Element).getBoundingClientRect()
            const meio = ponto.top + ponto.height / 2
            return {
              largura: Math.round(ponto.width),
              antes: ponto.right <= linha.left,
              centrado: Math.abs(meio - (linha.top + linha.bottom) / 2) <= 2,
            }
          }),
      { message: rota },
    )
    .toEqual({ largura: 8, antes: true, centrado: true })
}

/** A conta fica encostada na margem direita, também quando o título da tela é curto. */
async function contaNaDireita(page: Page, rota: string) {
  const botao = await page.getByRole('button', { name: `${dono.email}, abrir menu da conta` }).boundingBox()
  // 360 da tela menos a margem de 16.
  expect((botao?.x ?? 0) + (botao?.width ?? 0), rota).toBeCloseTo(344, 0)
}

test('no computador, o menu lateral leva a todas as telas', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await entrar(page)
  const lateral = page.getByRole('navigation', { name: 'Principal' })

  for (const [nome, rota] of [
    ['Candidaturas', 'candidaturas'],
    ['Perfil', 'perfil'],
    ['Convidados', 'convidados'],
    ['Vagas', 'vagas'],
  ] as const) {
    await abrirTela(page, lateral.getByRole('link', { name: nome }))
    await chegou(page, rota, nome)
  }
})

test.describe('no celular', () => {
  test.use({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  })

  // Sem a busca do topo, as abas são o único caminho.
  test('as abas levam a todas as telas', async ({ page }) => {
    await entrar(page)
    const abas = page.getByRole('navigation', { name: 'Abas' })

    for (const [nome, rota] of [
      ['Candidaturas', 'candidaturas'],
      ['Perfil', 'perfil'],
      ['Convidados', 'convidados'],
      ['Vagas', 'vagas'],
    ] as const) {
      await abrirTela(page, abas.getByRole('link', { name: nome }))
      await chegou(page, rota, nome)
      // Só Convidados tem resumo no topo, e o ponto dele.
      if (rota === 'convidados') await pontoAoLadoDoTexto(page, rota)
      await contaNaDireita(page, rota)
    }
  })
})
