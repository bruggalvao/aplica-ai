import type { Locator, Page } from '@playwright/test'
import { expect, idDaVaga, simular, simularVagas, test, tutorialVisto, vaga } from './api'

const conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const DESCRICAO = Array.from({ length: 60 }, (_, i) => `Linha ${i + 1} da descrição.`).join('\n')
const VAGAS = Array.from({ length: 12 }, (_, i) => vaga(i + 1, { descricao: `Descrição ${i + 1}\n${DESCRICAO}` }))

const ehLarga = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024
const cartao = (page: Page, nome: string) => page.getByRole('link', { name: nome, exact: true })
const oCartao = (page: Page, nome: string) => page.locator('main li').filter({ has: page.getByRole('link', { name: nome, exact: true, includeHidden: true }) })
const aberta = (page: Page) => page.getByRole('article', { name: 'Vaga aberta' })
const botao = (page: Page, nome: string) => aberta(page).getByRole('button', { name: nome, exact: true })
const aviso = (page: Page) => page.locator('#avisos')
const desfazer = (page: Page) => aviso(page).getByRole('button', { name: 'Desfazer' })
const titulo = (page: Page) => aberta(page).getByRole('heading', { level: 2 })
const filtros = (page: Page) => page.locator('main [role="radio"]')
const voltar = (page: Page) => page.getByRole('button', { name: 'Voltar para Vagas' }).click()

/** Entra em Vagas e abre a de número `n` pelo cartão. */
async function abrir(page: Page, n = 1, vagas = VAGAS) {
  await tutorialVisto(page)
  await simular(page, '/v1/account', { status: 200, json: conta })
  const guardado = await simularVagas(page, vagas)
  await page.goto('/#vagas')
  await cartao(page, `Cargo ${n}`).click()
  await expect(aberta(page).getByText(`Descrição ${n}`)).toBeVisible()
  return guardado
}

test('favoritar e dar nota: aparece no cartão e nos números, e continua depois de recarregar', async ({ page }) => {
  const guardado = await abrir(page)
  await botao(page, 'Favoritar').click()
  await expect(botao(page, 'Favoritar')).toHaveAttribute('aria-pressed', 'true')
  await expect(aviso(page)).toContainText('Vaga favoritada')
  await botao(page, '7').click()
  await botao(page, '8').click()
  await expect(aberta(page).getByText('Sua nota é 8. Toque de novo no 8 para limpar.')).toBeVisible()
  await expect.poll(() => guardado.marcas).toEqual(['PUT favorite 1', 'PUT rating 1 7', 'PUT rating 1 8'])
  await expect(filtros(page)).toHaveText(['Novas 0', 'Todas 12', 'Favoritas 1', 'Com nota 1'])

  await page.reload()
  await expect(botao(page, 'Favoritar')).toHaveAttribute('aria-pressed', 'true')
  await expect(botao(page, '8')).toHaveAttribute('aria-pressed', 'true')
  await expect(oCartao(page, 'Cargo 1')).toContainText('Favorita')
  await expect(oCartao(page, 'Cargo 1')).toContainText('Sua nota 8')

  await botao(page, '8').click()
  await expect(aberta(page).getByText(/^Sua nota é/)).toHaveCount(0)
  await botao(page, 'Favoritar').click()
  await expect(filtros(page)).toHaveText(['Novas 0', 'Todas 12', 'Favoritas 0', 'Com nota 0'])
  await expect.poll(() => guardado.marcas.slice(3).toSorted()).toEqual(['DELETE favorite 1', 'DELETE rating 1'])
})

test('descartar tira a vaga da lista, e "Desfazer" a devolve ao mesmo lugar', async ({ page }) => {
  await abrir(page, 5)
  const antes = await page.evaluate(() => history.length)
  await botao(page, 'Descartar').click()
  await expect(aviso(page)).toContainText('Vaga descartada')
  await expect(oCartao(page, 'Cargo 5')).toHaveCount(0)
  await expect(filtros(page).nth(1)).toHaveText('Todas 11')
  if (ehLarga(page)) {
    await expect(titulo(page)).toHaveText('Cargo 6')
    await expect(titulo(page)).toBeFocused()
  } else {
    await expect(aberta(page)).toHaveCount(0)
    await expect(page).toHaveURL(/#vagas$/)
    await expect(cartao(page, 'Cargo 6')).toBeFocused()
  }
  expect(await page.evaluate(() => history.length)).toBe(antes)

  await desfazer(page).click()
  await expect(page.locator('main li').nth(4)).toContainText('Cargo 5')
  await expect(cartao(page, 'Cargo 5')).toBeFocused()
  await expect(filtros(page).nth(1)).toHaveText('Todas 12')
  if (ehLarga(page)) await expect(titulo(page)).toHaveText('Cargo 6')
})

test('Voltar do navegador depois de descartar não abre a descartada', async ({ page }) => {
  await abrir(page, 5)
  await botao(page, 'Descartar').click()
  await expect(aviso(page)).toContainText('Vaga descartada')
  if (ehLarga(page)) {
    await page.goBack()
    await expect(page).toHaveURL(/#vagas$/)
  }
  await expect(aberta(page)).toHaveCount(0)
})

test('toque duplo: Favoritar não desmarca, o 8 não limpa, e Descartar não pega a próxima vaga nem o menu', async ({ page }) => {
  const guardado = await abrir(page, 2)
  await botao(page, 'Favoritar').dblclick()
  await botao(page, '8').dblclick()
  await expect.poll(() => guardado.marcas).toEqual(['PUT favorite 2', 'PUT rating 2 8'])
  await botao(page, 'Descartar').dblclick()
  await expect(aviso(page)).toContainText('Vaga descartada')
  await expect.poll(() => guardado.marcas.slice(2)).toEqual(['PUT discard 2'])
  await expect(page).toHaveURL(ehLarga(page) ? new RegExp(`#vagas/${idDaVaga(3)}$`) : /#vagas$/)
  await expect(filtros(page).nth(1)).toHaveText('Todas 11')
})

test('se não der para salvar, a tela volta ao que estava e avisa', async ({ page }) => {
  const guardado = await abrir(page)
  for (const marca of ['favorite', 'rating', 'discard']) guardado.falhas.set(marca, 500)
  await botao(page, 'Favoritar').click()
  await expect(aviso(page)).toContainText('Não deu para favoritar. Tente de novo.')
  await expect(botao(page, 'Favoritar')).toHaveAttribute('aria-pressed', 'false')
  await botao(page, '8').click()
  await expect(aviso(page)).toContainText('Não deu para salvar a nota. Tente de novo.')
  await expect(botao(page, '8')).toHaveAttribute('aria-pressed', 'false')
  await botao(page, 'Descartar').click()
  await expect(aviso(page)).toContainText('Não deu para descartar. Tente de novo.')
  await expect(oCartao(page, 'Cargo 1')).toHaveCount(1)
  await expect(filtros(page)).toHaveText(['Novas 0', 'Todas 12', 'Favoritas 0', 'Com nota 0'])
})

test('com o mouse em cima ou o foco dentro, "Desfazer" não some em 8 segundos', async ({ page }) => {
  await page.clock.install()
  await abrir(page)
  await botao(page, 'Favoritar').click()
  await expect(desfazer(page)).toBeVisible()
  await desfazer(page).focus()
  await page.clock.runFor(20_000)
  await expect(desfazer(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(desfazer(page)).not.toBeFocused()
  await page.clock.runFor(9_000)
  await expect(desfazer(page)).toHaveCount(0)
})

/** Quanto duas caixas se cobrem na vertical e na horizontal ao mesmo tempo. */
const seCobrem = async (a: Locator, b: Locator) => {
  const [x, y] = await Promise.all([a.boundingBox(), b.boundingBox()])
  if (!x || !y) throw new Error('fora da tela')
  return x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height
}

for (const largura of [360, 390]) {
  test(`em ${largura}px o aviso não cobre os botões nem o menu, tudo tem 44px e a nota cabe acima dos botões`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 740 })
    await abrir(page)
    await botao(page, 'Favoritar').click()
    await expect(desfazer(page)).toBeVisible()
    const caixa = aviso(page).locator('> *')
    for (const alvo of [botao(page, 'Descartar'), botao(page, 'Favoritar'), aberta(page).getByRole('link', { name: /^Candidatar/ })])
      expect(await seCobrem(caixa, alvo)).toBe(false)
    for (const alvo of [desfazer(page), botao(page, 'Descartar'), botao(page, 'Favoritar'), botao(page, '1'), botao(page, '10')]) {
      const medida = await alvo.boundingBox()
      expect(medida?.height).toBeGreaterThanOrEqual(44)
      expect(medida?.width).toBeGreaterThanOrEqual(44)
    }
    // Rolada até o fim não dá para tirar os números dali: um toque na nota cairia em "Desfazer".
    await aberta(page).evaluate((camada) => camada.scrollTo(0, camada.scrollHeight))
    for (const n of ['6', '10']) expect(await seCobrem(caixa, botao(page, n))).toBe(false)
    await botao(page, '10').click()
    await aberta(page).evaluate((camada) => camada.scrollTo(0, camada.scrollHeight))
    const dica = await aberta(page)
      .getByText(/^Sua nota é 10/)
      .boundingBox()
    const candidatar = await aberta(page)
      .getByRole('link', { name: /^Candidatar/ })
      .boundingBox()
    expect((dica?.y ?? 0) + (dica?.height ?? 0)).toBeLessThan(candidatar?.y ?? 0)

    await botao(page, 'Descartar').click()
    await expect(aviso(page)).toContainText('Vaga descartada')
    await expect(aberta(page)).toHaveCount(0)
    expect(await seCobrem(caixa, page.getByRole('navigation', { name: 'Abas' }))).toBe(false)
  })
}

for (const largura of [1024, 1280]) {
  test(`em ${largura}px a nota e os botões cabem no painel, com 44px em cada número`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 800 })
    const guardado = await abrir(page)
    for (const n of ['1', '10']) {
      const medida = await botao(page, n).boundingBox()
      expect(medida?.width).toBeGreaterThanOrEqual(44)
      expect(medida?.height).toBeGreaterThanOrEqual(44)
    }
    const passaDaBorda = () => aberta(page).evaluate((painel) => painel.scrollWidth - painel.clientWidth)
    expect(await passaDaBorda()).toBe(0)
    // O botão mais comprido, e a largura que sobra com a barra de rolagem de quem usa mouse.
    guardado.vagas.splice(1, 1, vaga(2, { descartada: true }))
    await page.goto(`/#vagas/${idDaVaga(2)}`)
    await expect(botao(page, 'Desfazer descarte')).toBeVisible()
    await aberta(page).evaluate((painel) => {
      painel.style.paddingRight = `${Number.parseFloat(getComputedStyle(painel).paddingRight) + 11}px`
    })
    expect(await passaDaBorda()).toBe(0)
    expect((await botao(page, '1').boundingBox())?.width).toBeGreaterThanOrEqual(44)
  })
}

test('só com o teclado: dá nota, descarta, e o foco vai ao "Desfazer" e volta com Esc', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const guardado = await abrir(page)
  await botao(page, '6').focus()
  await page.keyboard.press('Space')
  await expect(botao(page, '6')).toHaveAttribute('aria-pressed', 'true')
  await botao(page, 'Descartar').focus()
  await page.keyboard.press('Enter')
  await expect(desfazer(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(titulo(page)).toHaveText('Cargo 2')
  await expect(titulo(page)).toBeFocused()
  await expect(desfazer(page)).toBeVisible()
  await desfazer(page).focus()
  await page.keyboard.press('Enter')
  await expect(cartao(page, 'Cargo 1')).toBeFocused()
  await expect.poll(() => guardado.marcas).toEqual(['PUT rating 1 6', 'PUT discard 1', 'DELETE discard 1'])
})

test('no celular, descartar mantém a rolagem da lista', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await abrir(page, 1)
  await voltar(page)
  await cartao(page, 'Cargo 8').scrollIntoViewIfNeeded()
  const antes = await page.locator('main').evaluate((main) => main.scrollTop)
  expect(antes).toBeGreaterThan(300)
  await cartao(page, 'Cargo 8').click()
  await botao(page, 'Descartar').click()
  await expect(cartao(page, 'Cargo 9')).toBeFocused()
  expect(await page.locator('main').evaluate((main) => main.scrollTop)).toBe(antes)
})
