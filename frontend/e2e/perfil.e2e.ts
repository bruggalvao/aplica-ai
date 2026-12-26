import type { Page } from '@playwright/test'
import { expect, SALVO, simular, simularPerfil, simularVagas, test } from './api'

const EMAIL = 'um-endereco-de-exemplo-bem-comprido-para-quebrar@exemplo.com'
const conta = { id: '1', email: EMAIL, dono: false, criada_em: '2026-12-22T00:00:00Z' }
const DEZ = {
  ...SALVO,
  cargos: ['engenheiro-de-software', ...['backend', 'frontend', 'full-stack', 'mobile', 'android', 'ios', 'python', 'java'].map((c) => `desenvolvedor-${c}`)],
}

const cartaoDeCargos = (page: Page) => page.getByRole('group', { name: /^Cargos/ })
const adicionar = (page: Page) => page.getByRole('button', { name: '+ Adicionar cargo' })
const painel = (page: Page) => page.getByRole('dialog', { name: 'Adicionar cargo' })
const busca = (page: Page) => page.getByLabel('Busque ou escreva um cargo')
const ehLarga = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024

async function abrir(page: Page, perfil?: typeof SALVO) {
  await simular(page, '/v1/account', { status: 200, json: conta })
  const guardado = await simularPerfil(page, perfil)
  await simularVagas(page)
  await page.goto('/#perfil')
  await expect(cartaoDeCargos(page)).toBeVisible()
  return guardado
}

async function abrirPainel(page: Page) {
  await adicionar(page).click()
  await parado(page)
}

/** Espera a janela terminar de abrir, senão a medida vale para o meio da animação. */
async function parado(page: Page) {
  await expect(painel(page).locator('[data-rest]')).toBeVisible()
}

/** Nada passa da borda, nem na página nem dentro do painel. */
const passaDaBorda = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll('header, main, dialog[open], [data-corpo], [data-corpo] :not(input)')]
        .flatMap((e) => [e.scrollWidth - e.clientWidth, e.getBoundingClientRect().right - innerWidth])
        .filter((n) => n < 5000),
      0,
    ),
  )

async function temAreaDeToque(page: Page, area: string) {
  const pequenos = await page.locator(area).evaluate((raiz) =>
    [...raiz.querySelectorAll('button, select, label:has(input), input:not([type=checkbox])')]
      .map((e) => ({ nome: e.getAttribute('aria-label') ?? e.textContent, ...e.getBoundingClientRect().toJSON() }))
      .filter(({ width, height }) => width < 43.9 || height < 43.9)
      .map(({ nome, width, height }) => `${nome}: ${width}x${height}`),
  )
  expect(pequenos).toEqual([])
}

test('preenche tudo por toque ou mouse, salva e vê igual ao abrir de novo', async ({ page }) => {
  const guardado = await abrir(page)

  await abrirPainel(page)
  await painel(page).getByText('Engenheiro de Software').click()
  await busca(page).fill('machine learning')
  await painel(page).getByText('ML Engineer').click()
  await busca(page).fill('Analista de Fraude')
  await page.getByRole('button', { name: 'Adicionar “Analista de Fraude”' }).click()
  await expect(painel(page).getByRole('checkbox', { name: 'Analista de Fraude' })).toBeFocused()
  await expect(painel(page).getByText('3 de 10 cargos')).toBeVisible()
  await page.getByRole('button', { name: 'Pronto' }).click()
  await expect(painel(page)).toHaveCount(0)
  await expect(adicionar(page)).toBeFocused()
  expect(guardado.salvos).toEqual([])

  await page.getByRole('button', { name: 'Pleno' }).click()
  await page.getByRole('button', { name: 'Remoto' }).click()
  await page.getByRole('button', { name: 'Presencial' }).click()
  await page.getByRole('switch', { name: 'Aceito vaga remota de outros países' }).click()
  await page.getByLabel('Cidade', { exact: true }).fill('Recife')
  await page.getByLabel('Primeira').selectOption('06h')
  await page.getByLabel('Segunda').selectOption('Nenhuma')
  await page.getByRole('button', { name: 'Salvar perfil' }).dblclick()

  await expect(page.locator('#avisos').getByRole('status')).toHaveText('Perfil salvo')
  expect(guardado.salvos).toEqual([
    {
      cargos: ['engenheiro-de-software', 'ml-engineer'],
      cargos_proprios: ['Analista de Fraude'],
      niveis: ['pleno'],
      modalidades: ['remoto', 'presencial'],
      aceita_exterior: true,
      cidade: 'Recife',
      horarios: [6],
    },
  ])

  await page.reload()
  await expect(cartaoDeCargos(page).getByRole('button', { name: /^Tirar/ })).toHaveCount(3)
  await expect(page.getByLabel('Cidade', { exact: true })).toHaveValue('Recife')
  await expect(page.getByLabel('Primeira')).toHaveValue('6')
  await expect(page.getByLabel('Segunda')).toHaveValue('')
})

test('preenche e salva só com o teclado', async ({ page }) => {
  const guardado = await abrir(page)
  const tecla = (nome: string) => page.keyboard.press(nome)

  await adicionar(page).focus()
  await tecla('Enter')
  await parado(page)
  await busca(page).focus()
  await page.keyboard.type('tech lead')
  await painel(page).getByRole('checkbox', { name: 'Tech Lead' }).focus()
  await tecla('Space')
  await expect(painel(page).getByRole('checkbox', { name: 'Tech Lead' })).toBeChecked()
  await tecla('Escape')
  await expect(painel(page)).toHaveCount(0)
  await expect(adicionar(page)).toBeFocused()

  for (const nome of ['Sênior', 'Remoto']) {
    await page.getByRole('button', { name: nome }).focus()
    await tecla('Space')
  }
  // Enter num campo de texto salva, como em qualquer formulário.
  await page.getByLabel(/^Cidade/).focus()
  await tecla('Enter')

  await expect(page.locator('#avisos').getByRole('status')).toHaveText('Perfil salvo')
  expect(guardado.salvos).toHaveLength(1)
  expect(guardado.salvos[0]).toMatchObject({ cargos: ['tech-lead'], niveis: ['senior'], modalidades: ['remoto'], cidade: '', horarios: [8, 18] })
})

test('Enter no painel de cargos não salva o perfil', async ({ page }) => {
  const guardado = await abrir(page, SALVO)
  await abrirPainel(page)
  await busca(page).fill('diretor')
  await busca(page).press('Enter')
  await expect(painel(page).getByRole('checkbox', { name: 'Diretor' })).toBeVisible()
  await painel(page).getByRole('checkbox', { name: 'Diretor' }).press('Enter')
  await expect(painel(page)).toBeVisible()
  expect(guardado.salvos).toEqual([])
})

test('o painel começa com o foco certo, prende o foco e fecha tocando fora', async ({ page }) => {
  await abrir(page, SALVO)
  await abrirPainel(page)
  // No celular, focar o campo abriria o teclado em cima da lista.
  await expect(ehLarga(page) ? busca(page) : page.getByRole('button', { name: 'Pronto' })).toBeFocused()

  await busca(page).fill('dados')
  await page.mouse.click(5, 5)
  await expect(painel(page)).toHaveCount(0)
  await expect(adicionar(page)).toBeFocused()

  // Abrir de novo começa sem o texto de antes.
  await abrirPainel(page)
  await expect(busca(page)).toHaveValue('')
})

test('a lista rola por dentro, com a busca e o "Pronto" sempre à vista', async ({ page }) => {
  await abrir(page, SALVO)
  await abrirPainel(page)
  await painel(page).getByText('Diretor').scrollIntoViewIfNeeded()
  await expect(painel(page).getByText('Diretor')).toBeInViewport()
  await expect(busca(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Pronto' })).toBeInViewport({ ratio: 1 })
})

test('com 10 cargos, o botão some e o foco volta para o título', async ({ page }) => {
  await abrir(page, { ...DEZ, cargos_proprios: [] })
  await abrirPainel(page)
  await painel(page).getByText('Diretor').click()
  await expect(painel(page).getByText('Você chegou a 10 cargos, o máximo. Para trocar, tire um dos marcados.')).toBeVisible()
  await painel(page).getByText('Tech Lead').click({ force: true })
  await expect(painel(page).getByRole('checkbox', { name: 'Tech Lead' })).not.toBeChecked()
  await page.getByRole('button', { name: 'Pronto' }).click()
  await expect(painel(page)).toHaveCount(0)
  await expect(adicionar(page)).toHaveCount(0)
  await expect(cartaoDeCargos(page).locator('legend')).toBeFocused()
})

test('com coisa faltando, diz em cada campo e leva ao primeiro', async ({ page }) => {
  const guardado = await abrir(page)
  await page.getByRole('button', { name: 'Salvar perfil' }).click()
  for (const erro of ['Escolha ou escreva pelo menos um cargo.', 'Escolha pelo menos um nível.', 'Escolha pelo menos uma modalidade.']) {
    await expect(page.getByRole('alert').filter({ hasText: erro })).toBeVisible()
  }
  await expect(adicionar(page)).toBeFocused()
  await expect(adicionar(page)).toBeInViewport({ ratio: 1 })
  expect(guardado.salvos).toEqual([])
})

test('sem internet, avisa, não diz que salvou e mantém o preenchido', async ({ page, context }) => {
  const guardado = await abrir(page, SALVO)
  await page.getByLabel('Cidade').fill('Olinda')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Salvar perfil' }).click()
  await expect(page.getByRole('alert')).toHaveText('Sem internet. O perfil não foi salvo. Tente de novo quando a conexão voltar.')
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Perfil salvo')).toHaveCount(0)
  await expect(page.getByLabel('Cidade')).toHaveValue('Olinda')
  await context.setOffline(false)
  // Passa do tempo de um toque duplo: aqui são duas ações.
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Salvar perfil' }).click()
  await expect(page.locator('#avisos').getByRole('status')).toHaveText('Perfil salvo')
  expect(guardado.salvos).toHaveLength(1)
})

test('a aparência segue o aparelho com a tela aberta, até a pessoa escolher', async ({ page }) => {
  const fundo = () => page.locator('body').evaluate((b) => getComputedStyle(b).backgroundColor)
  const [CLARO, ESCURO] = ['rgb(243, 243, 240)', 'rgb(17, 17, 17)']
  await page.emulateMedia({ colorScheme: 'light' })
  await abrir(page)
  await expect(page.getByLabel('Aparência')).toHaveValue('')
  await expect.poll(fundo).toBe(CLARO)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(fundo).toBe(ESCURO)

  await page.getByLabel('Aparência').selectOption('Claro')
  await expect.poll(fundo).toBe(CLARO)
  await page.reload()
  await expect(page.getByLabel('Aparência')).toHaveValue('light')
  await expect.poll(fundo).toBe(CLARO)

  await page.getByLabel('Aparência').selectOption('Igual ao aparelho')
  await expect.poll(fundo).toBe(ESCURO)
})

test('o perfil antigo do aparelho some, e o do FastApply fica como estava', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('aplicaai:perfil:1', '{"nome":"Lia"}')
    localStorage.setItem('fastapply:perfil', '{ "nome": "Outro app" }')
  })
  await abrir(page)
  expect(await page.evaluate(() => [localStorage.getItem('aplicaai:perfil:1'), localStorage.getItem('fastapply:perfil')])).toEqual([
    null,
    '{ "nome": "Outro app" }',
  ])
})

for (const esquema of ['light', 'dark'] as const) {
  test(`em 360px no tema ${esquema}, a tela e o painel cabem e dão para tocar`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    await page.setViewportSize({ width: 360, height: 740 })
    const comprido = 'Especialista em Desenvolvimento de Integrações Corporativas X'
    await abrir(page, { ...DEZ, cargos: DEZ.cargos.slice(0, 7), cargos_proprios: [comprido.slice(0, 60), 'W'.repeat(60)] })
    await expect.poll(() => passaDaBorda(page)).toBeLessThanOrEqual(0)
    await temAreaDeToque(page, 'main')

    await abrirPainel(page)
    await expect.poll(() => passaDaBorda(page)).toBeLessThanOrEqual(0)
    await temAreaDeToque(page, '[data-corpo]')
    await busca(page).fill('M'.repeat(60))
    await expect(page.getByRole('button', { name: /^Adicionar “M/ })).toBeVisible()
    await expect.poll(() => passaDaBorda(page)).toBeLessThanOrEqual(0)
  })
}
