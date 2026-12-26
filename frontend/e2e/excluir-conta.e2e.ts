import type { Page } from '@playwright/test'
import { expect, SALVO, simular, simularPerfil, simularVagas, test } from './api'

const conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const SENHA = 'senha-atual-de-teste'
const senhaIncorreta = {
  status: 422,
  json: { type: 'about:blank', title: 'Erro', status: 422, codigo: 'validacao_falhou', campos: [{ campo: 'senha', mensagem: 'Senha incorreta.' }] },
}

const dialogo = (page: Page) => page.getByRole('dialog', { name: 'Excluir sua conta?' })
const botaoDaLinha = (page: Page) => page.locator('main').getByRole('button', { name: 'Excluir minha conta' }).first()
const confirmar = (page: Page) => dialogo(page).getByRole('button', { name: 'Excluir minha conta' })
const campo = (page: Page) => page.getByLabel('Sua senha atual')
const ehLarga = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024

async function abrir(page: Page, ...respostas: Parameters<typeof simular>[2][]) {
  await simular(page, '/v1/account', { status: 200, json: conta })
  await simularPerfil(page, SALVO)
  const pedidos = await simular(page, '/v1/account/delete', ...respostas)
  await simularVagas(page)
  await page.goto('/#perfil')
  await expect(page.getByRole('group', { name: /^Cargos/ })).toBeVisible()
  return pedidos
}

/** Espera a janela terminar de abrir, senão a medida vale para o meio da animação. */
const parado = (page: Page) => expect(dialogo(page).locator('[data-rest]')).toBeVisible()

for (const esquema of ['light', 'dark'] as const) {
  test(`por toque ou mouse no tema ${esquema}, erra a senha, acerta e volta para Entrar`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    const pedidos = await abrir(page, senhaIncorreta, { status: 204 })
    await botaoDaLinha(page).click()
    await parado(page)
    await expect(ehLarga(page) ? campo(page) : page.getByRole('button', { name: 'Cancelar' })).toBeFocused()
    await campo(page).fill('senha-errada')
    await confirmar(page).click()
    await expect(dialogo(page).getByRole('alert')).toHaveText(/Senha incorreta\./)
    await expect(campo(page)).toBeFocused()

    // Passa do tempo de um toque duplo: aqui são duas ações.
    await page.waitForTimeout(500)
    await campo(page).fill(SENHA)
    await confirmar(page).click()
    await expect(page.getByText('Sua conta foi excluída.')).toBeFocused()
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
    expect(pedidos).toEqual([{ senha: 'senha-errada' }, { senha: SENHA }])
  })

  test(`em 360px no tema ${esquema}, o diálogo cabe, dá para tocar e o teclado não cobre o campo`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    await page.setViewportSize({ width: 360, height: 640 })
    await abrir(page, senhaIncorreta)
    await botaoDaLinha(page).click()
    await parado(page)
    const passa = await page.evaluate(() =>
      Math.max(
        ...[...document.querySelectorAll('main, dialog[open], [data-corpo], [data-corpo] :not(input)')].flatMap((e) => [
          e.scrollWidth - e.clientWidth,
          e.getBoundingClientRect().right - innerWidth,
        ]),
      ),
    )
    expect(passa).toBeLessThanOrEqual(0)
    for (const alvo of [campo(page), confirmar(page), dialogo(page).getByRole('button', { name: 'Cancelar' })]) {
      expect((await alvo.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    }
    expect(await campo(page).evaluate((e) => Number.parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16)

    // O teclado de verdade não existe no simulador: aqui só a área visível encolhe, como no celular.
    await page.evaluate(() => {
      const visivel = window.visualViewport as VisualViewport
      Object.defineProperty(visivel, 'height', { configurable: true, get: () => 340 })
      visivel.dispatchEvent(new Event('resize'))
    })
    for (const alvo of [campo(page), confirmar(page)]) {
      await expect.poll(async () => alvo.evaluate((e) => Math.round(e.getBoundingClientRect().bottom))).toBeLessThanOrEqual(340)
      expect((await alvo.boundingBox())?.y).toBeGreaterThanOrEqual(0)
    }
  })
}

test('só com o teclado: desiste com Esc e depois exclui com Enter', async ({ page }) => {
  const pedidos = await abrir(page, { status: 204 })
  await botaoDaLinha(page).focus()
  await page.keyboard.press('Enter')
  await parado(page)
  await campo(page).focus()
  await page.keyboard.type(SENHA)
  await page.keyboard.press('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  await expect(botaoDaLinha(page)).toBeFocused()
  expect(pedidos).toEqual([])

  await page.keyboard.press('Enter')
  await parado(page)
  await expect(campo(page)).toHaveValue('')
  await campo(page).focus()
  await page.keyboard.type(SENHA)
  await page.keyboard.press('Enter')
  await expect(page.getByText('Sua conta foi excluída.')).toBeVisible()
  expect(pedidos).toEqual([{ senha: SENHA }])
})

test('enquanto exclui, Esc e toque fora não fecham', async ({ page }) => {
  await abrir(page)
  let responder = () => {}
  await page.route('**/v1/account/delete', async (rota) => {
    await new Promise<void>((pronto) => {
      responder = pronto
    })
    await rota.fulfill(senhaIncorreta)
  })
  await botaoDaLinha(page).click()
  await parado(page)
  await campo(page).fill(SENHA)
  await confirmar(page).click()
  await expect(dialogo(page).getByRole('button', { name: 'Excluindo...' })).toBeDisabled()
  // No segundo Esc seguido, o Chrome fecharia sem perguntar.
  for (const _ of [1, 2, 3]) await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)
  await expect(dialogo(page)).toBeVisible()
  responder()
  await expect(dialogo(page).getByRole('alert')).toHaveText(/Senha incorreta\./)
})
