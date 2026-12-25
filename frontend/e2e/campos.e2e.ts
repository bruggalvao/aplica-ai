import type { Locator } from '@playwright/test'
import { expect, problema, simular, test } from './api'

const EMAIL = 'lia@exemplo.com'
const conta = { id: '1', email: EMAIL, dono: false, criada_em: '2026-12-22T00:00:00Z' }
const SEM_SESSAO = problema(401, 'Entre para continuar.')

async function temTamanho(tamanho: string, ...campos: Locator[]) {
  for (const campo of campos) await expect(campo).toHaveCSS('font-size', tamanho)
}

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  // Com menos de 16px, o iPhone dá zoom ao tocar no campo.
  test('os campos do portal têm texto de 16px, também com o aparelho deitado', async ({ page }) => {
    await simular(page, '/v1/account', { status: 200, json: conta })

    for (const tela of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(tela)

      await page.goto('/#perfil')
      // Os números das linhas acompanham o texto, senão desalinham.
      await temTamanho(
        '16px',
        page.getByLabel('Nome'),
        page.getByLabel('Cargo que você busca'),
        page.getByLabel('Currículo em LaTeX'),
        page.locator('#curriculo-tex').locator('xpath=preceding-sibling::pre'),
      )
    }
  })
})

test('no computador, o editor do currículo continua com 13px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await simular(page, '/v1/account', { status: 200, json: conta })

  await page.goto('/#perfil')

  await temTamanho('13px', page.getByLabel('Currículo em LaTeX'))
})

for (const tema of [
  { esquema: 'light', fundo: 'rgb(236, 236, 232)', texto: 'rgb(92, 92, 92)' },
  { esquema: 'dark', fundo: 'rgb(38, 38, 38)', texto: 'rgb(166, 166, 166)' },
] as const) {
  test(`botão desativado é cinza no tema ${tema.esquema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: tema.esquema })
    await simular(page, '/v1/account', { status: 200, json: conta })

    await page.goto('/#perfil')
    const botao = page.getByRole('button', { name: 'Tudo salvo' })

    await expect(botao).toBeDisabled()
    await expect(botao).toHaveCSS('background-color', tema.fundo)
    await expect(botao).toHaveCSS('color', tema.texto)
    await expect(botao).toHaveCSS('opacity', '1')
    // Parado: passar o mouse não muda o brilho.
    await botao.hover({ force: true })
    // A transição tem que terminar, senão a leitura pega o brilho antigo e nunca falha.
    await botao.evaluate((b) => Promise.all(b.getAnimations().map((a) => a.finished)))
    await expect(botao).toHaveCSS('filter', /^(none|brightness\(1\))$/)
  })
}

test('rótulo, dica e erro de campo têm 13px', async ({ page }) => {
  await simular(page, '/v1/account', SEM_SESSAO)
  await simular(page, '/v1/invites/check', { status: 200, json: { email: EMAIL, primeiro_acesso: false } })

  await page.goto('/#convite/codigo-de-exemplo')
  await temTamanho('13px', page.getByText('Crie uma senha', { exact: true }), page.getByText('8 caracteres ou mais.', { exact: true }))

  await page.getByLabel('Crie uma senha').fill('curta')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await temTamanho('13px', page.getByRole('alert').filter({ hasText: 'Use 8 caracteres ou mais.' }))
})
