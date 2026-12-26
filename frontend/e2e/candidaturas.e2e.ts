import type { Locator, Page } from '@playwright/test'
import { candidatura, emEntrevista, expect, idDaCandidatura, simular, simularCandidaturas, simularVagas, test } from './api'

const conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const COMPRIDA = 'Desenvolvimento'.repeat(20)
const CODIGO = '<script>window.invadido = true</script><img src="x" onerror="window.invadido = true">'
const DESCRICAO = Array.from({ length: 60 }, (_, i) => `Linha ${i + 1} da descrição.`).join('\n')
const DOZE = Array.from({ length: 12 }, (_, i) => candidatura(i + 1, {}, { descricao: `Descrição ${i + 1}\n${DESCRICAO}` }))

const ehLarga = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024
const link = (page: Page, nome: string) => page.getByRole('link', { name: nome, exact: true })
const grupo = (page: Page, nome: 'Me candidatei' | 'Entrevista') => page.locator('section').filter({ has: page.locator('h2', { hasText: nome }) })
const cartoes = (page: Page, nome: 'Me candidatei' | 'Entrevista') => grupo(page, nome).locator('li h3')
const virou = (page: Page, n: number) => page.getByRole('button', { name: `Virou entrevista: Cargo ${n}, Empresa ${n}` })
const opcoes = (page: Page) => page.locator('main [role="radio"]')
const aberta = (page: Page) => page.getByRole('article', { name: 'Vaga aberta' })
const voltar = (page: Page) => page.getByRole('button', { name: 'Voltar para Candidaturas' })
const aviso = (page: Page) => page.locator('#avisos')
const desfazer = (page: Page) => aviso(page).getByRole('button', { name: 'Desfazer' })
const resumo = (page: Page) => page.locator('header h1 + p')

/** Dois toques no mesmo lugar em menos de meio segundo contam como um: no iPhone, "Desfazer" aparece onde estava o dedo. */
const passarDoToqueDuplo = (page: Page) => page.waitForTimeout(600)

async function abrir(page: Page, candidaturas = DOZE, endereco = '/#candidaturas') {
  await simular(page, '/v1/account', { status: 200, json: conta })
  await simularVagas(page)
  const guardado = await simularCandidaturas(page, candidaturas)
  await page.goto(endereco)
  return guardado
}

test('vira entrevista, muda de grupo, e "Desfazer" devolve o cartão ao mesmo lugar', async ({ page }) => {
  const guardado = await abrir(page, [...DOZE, emEntrevista(20)])
  await expect(resumo(page)).toHaveText('13 em andamento')
  await expect(opcoes(page)).toHaveText(['Me candidatei 12', 'Entrevista 1'])
  await virou(page, 3).click()
  await expect(aviso(page)).toContainText('Virou entrevista')
  await expect(cartoes(page, 'Me candidatei')).toHaveCount(11)
  await expect(cartoes(page, 'Entrevista')).toHaveText(['Cargo 3', 'Cargo 20'])
  await expect(opcoes(page)).toHaveText(['Me candidatei 11', 'Entrevista 2'])
  await expect(resumo(page)).toHaveText('13 em andamento')
  await expect(link(page, 'Cargo 4')).toBeFocused()

  await passarDoToqueDuplo(page)
  await desfazer(page).click()
  await expect(cartoes(page, 'Me candidatei').nth(2)).toHaveText('Cargo 3')
  await expect(link(page, 'Cargo 3')).toBeFocused()
  await expect(cartoes(page, 'Entrevista')).toHaveText(['Cargo 20'])
  expect(guardado.mudancas).toEqual(['PATCH 3', 'DELETE 3'])
})

test('continua em Entrevista depois de recarregar', async ({ page }) => {
  await abrir(page)
  await virou(page, 1).click()
  await expect(aviso(page)).toContainText('Virou entrevista')
  await page.reload()
  if (!ehLarga(page)) await page.getByRole('radio', { name: 'Entrevista 1' }).click()
  await expect(link(page, 'Cargo 1')).toBeVisible()
  await expect(grupo(page, 'Entrevista')).toContainText('Desde hoje')
})

test('toque duplo em "Virou entrevista" não pega o cartão que sobe', async ({ page }) => {
  const guardado = await abrir(page)
  await virou(page, 2).dblclick()
  await expect(aviso(page)).toContainText('Virou entrevista')
  await expect(cartoes(page, 'Me candidatei')).toHaveCount(11)
  await page.waitForTimeout(600)
  expect(guardado.mudancas).toEqual(['PATCH 2'])
})

test('se não der para salvar, nada muda e avisa', async ({ page }) => {
  const guardado = await abrir(page)
  guardado.falhas.set('PATCH', 500)
  await virou(page, 1).click()
  await expect(aviso(page)).toContainText('Não deu para marcar a entrevista. Tente de novo.')
  await expect(cartoes(page, 'Me candidatei')).toHaveCount(12)
  guardado.falhas.clear()
  await passarDoToqueDuplo(page)
  await virou(page, 1).click()
  await expect(aviso(page)).toContainText('Virou entrevista')
  guardado.falhas.set('DELETE', 500)
  await passarDoToqueDuplo(page)
  await desfazer(page).click()
  await expect(aviso(page)).toContainText('Não deu para desfazer. Tente de novo.')
  guardado.falhas.clear()
  await passarDoToqueDuplo(page)
  await desfazer(page).click()
  await expect(cartoes(page, 'Me candidatei')).toHaveCount(12)
})

test('dois aparelhos: a mudança do outro aparece, sem perder nada', async ({ page }) => {
  const guardado = await abrir(page)
  await expect(virou(page, 1)).toBeVisible()
  const outra = guardado.candidaturas[0] as (typeof DOZE)[number]
  Object.assign(outra, { atualizadaEm: 1, notas: 'Escrita no outro aparelho' })
  await virou(page, 1).click()
  await expect(aviso(page)).toContainText('Esta candidatura mudou em outro lugar. Confira e tente de novo.')
  await passarDoToqueDuplo(page)
  await virou(page, 1).click()
  await expect(aviso(page)).toContainText('Virou entrevista')
  await passarDoToqueDuplo(page)
  await desfazer(page).click()
  await expect(cartoes(page, 'Me candidatei')).toHaveCount(12)
  expect(outra.notas).toBe('Escrita no outro aparelho')
})

test('"Mostrar mais" depois de mover um cartão traz todas, sem pular nem repetir', async ({ page }) => {
  await abrir(
    page,
    Array.from({ length: 25 }, (_, i) => candidatura(i + 1)),
  )
  await virou(page, 5).click()
  await expect(cartoes(page, 'Me candidatei')).toHaveCount(19)
  await page.getByRole('button', { name: 'Mostrar mais' }).click()
  const certos = Array.from({ length: 25 }, (_, i) => `Cargo ${i + 1}`).filter((nome) => nome !== 'Cargo 5')
  // Sem a 5, a 21 subiu para a primeira página: ela vem antes das outras.
  await expect(cartoes(page, 'Me candidatei')).toHaveText(certos.slice(0, 20))
  await page.getByRole('button', { name: 'Mostrar mais' }).click()
  await expect(cartoes(page, 'Me candidatei')).toHaveText(certos)
  await expect(page.getByRole('button', { name: 'Mostrar mais' })).toHaveCount(0)
})

test('abre a cópia guardada mesmo sem a vaga no banco, e volta para onde estava', async ({ page }) => {
  await abrir(page)
  await link(page, 'Cargo 9').scrollIntoViewIfNeeded()
  const rolagem = () => page.evaluate(() => [...document.querySelectorAll('main, main section')].map((e) => e.scrollTop))
  const antes = await rolagem()
  expect(Math.max(...antes)).toBeGreaterThan(100)
  // O cartão inteiro abre: aqui, pela empresa. Quem recebe o clique é o link, por cima dela.
  await page.getByText('Empresa 9', { exact: true }).click({ force: true })
  await expect(page).toHaveURL(new RegExp(`#candidaturas/${idDaCandidatura(9)}$`))
  await expect(aberta(page).getByText('Linha 60 da descrição.')).toBeAttached()
  await expect(aberta(page)).toContainText(', no Gupy')
  await expect(aberta(page).getByRole('heading', { level: 2 })).toBeFocused()
  await expect(link(page, 'Cargo 9')).toHaveCount(0)
  await voltar(page).click()
  await expect(page).toHaveURL(/#candidaturas$/)
  await expect(link(page, 'Cargo 9')).toBeFocused()
  expect(await rolagem()).toEqual(antes)

  await link(page, 'Cargo 9').click()
  await page.reload()
  await expect(aberta(page).getByText('Descrição 9')).toBeVisible()
  await voltar(page).click()
  await expect(link(page, 'Cargo 1')).toBeVisible()
})

test('o Voltar do navegador fecha a vaga e fica em Candidaturas', async ({ page }) => {
  await abrir(page)
  await link(page, 'Cargo 1').click()
  await expect(aberta(page)).toBeVisible()
  await page.goBack()
  await expect(aberta(page)).toHaveCount(0)
  await expect(page).toHaveURL(/#candidaturas$/)
})

test('o site da vaga abre em outra aba, sem acesso a esta e sem saber de onde a pessoa veio', async ({ page, context }) => {
  const origens: (string | undefined)[] = []
  await context.route('https://site-da-vaga.exemplo/**', async (rota) => {
    origens.push((await rota.request().allHeaders()).referer)
    return rota.fulfill({ contentType: 'text/html', body: '<title>Site da vaga</title>' })
  })
  await abrir(page, DOZE, `/#candidaturas/${idDaCandidatura(6)}`)
  const chegou = context.waitForEvent('page')
  await aberta(page).getByRole('link', { name: 'Abrir vaga no site: Cargo 6, em outra aba' }).click()
  const site = await chegou
  await expect(site).toHaveTitle('Site da vaga')
  expect(await site.evaluate(() => window.opener)).toBeNull()
  expect(origens).toEqual([undefined])
})

test('código e link perigoso guardados na candidatura não rodam', async ({ page }) => {
  await abrir(page, [
    candidatura(1, { cargo: CODIGO, empresa: CODIGO, plataforma: CODIGO }, { descricao: CODIGO, salario: CODIGO, url: 'javascript:window.invadido=true' }),
  ])
  await link(page, CODIGO).click()
  await expect(aberta(page).getByRole('heading', { level: 2 })).toHaveText(CODIGO)
  await expect(aberta(page).locator('h3 + p')).toHaveText(CODIGO)
  await expect(aberta(page)).toContainText('O link desta vaga não é válido.')
  await expect(aberta(page).getByRole('link')).toHaveCount(0)
  await expect(page.locator('main img, main script')).toHaveCount(0)
  expect(await page.evaluate(() => 'invadido' in window)).toBe(false)
})

test('só com o teclado: marca, desfaz pelo aviso, abre e volta', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const guardado = await abrir(page)
  await virou(page, 2).focus()
  await page.keyboard.press('Enter')
  await expect(desfazer(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(link(page, 'Cargo 3')).toBeFocused()
  await desfazer(page).focus()
  await page.keyboard.press('Enter')
  await expect(link(page, 'Cargo 2')).toBeFocused()
  expect(guardado.mudancas).toEqual(['PATCH 2', 'DELETE 2'])
  await page.keyboard.press('Enter')
  await expect(aberta(page).getByRole('heading', { level: 2 })).toBeFocused()
  await voltar(page).focus()
  await page.keyboard.press('Enter')
  await expect(link(page, 'Cargo 2')).toBeFocused()
})

for (const esquema of ['light', 'dark'] as const) {
  test(`no tema ${esquema}, o foco do teclado em "Virou entrevista" é preto sobre o cartão`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    await abrir(page)
    await link(page, 'Cargo 1').focus()
    await page.keyboard.press('Tab')
    await expect(virou(page, 1)).toBeFocused()
    await expect(virou(page, 1)).toHaveCSS('outline-color', 'rgb(17, 17, 17)')
    await expect(virou(page, 1)).toHaveCSS('outline-style', 'solid')
  })
}

test('no computador, fechar a que não existe leva o foco para o primeiro grupo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await abrir(page, DOZE, `/#candidaturas/${idDaCandidatura(99)}`)
  await expect(page.getByRole('heading', { name: 'Esta candidatura não existe.' })).toBeVisible()
  await voltar(page).first().click()
  await expect(page.getByRole('heading', { level: 2, name: 'Me candidatei 12' })).toBeFocused()
})

test('quando o último sai do grupo, o foco vai para o título dele', async ({ page }) => {
  await abrir(page, [candidatura(1)])
  await virou(page, 1).click()
  await expect(page.getByText('Nenhuma esperando resposta.')).toBeVisible()
  await expect(
    ehLarga(page) ? page.getByRole('heading', { level: 2, name: 'Me candidatei 0' }) : page.getByRole('radio', { name: 'Me candidatei 0' }),
  ).toBeFocused()
})

/**
 * Quem passa da borda, e quanto. Dentro do cartão, 1 px é do desenho da letra: no Linux, a linha de uma palavra partida sai até 1 px
 * mais larga que a caixa do texto, e cabe no espaço em volta dele. O cartão e a página não têm essa folga.
 */
const passaDaBorda = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('header, main, main article, main article *')]
      .filter((e) => e.clientWidth > 0 && !e.classList.contains('sr-only'))
      .flatMap((e) => {
        const porDentro = e.scrollWidth - e.clientWidth - (e.parentElement?.closest('article') ? 1 : 0)
        const daTela = e.getBoundingClientRect().right - innerWidth
        return Math.max(porDentro, daTela) > 0 ? [`${e.tagName} "${e.textContent?.slice(0, 30)}": ${porDentro} por dentro, ${daTela} da tela`] : []
      }),
  )
const temTamanhoDeDedo = async (alvo: Locator) => {
  const medida = await alvo.boundingBox()
  expect(Math.min(medida?.width ?? 0, medida?.height ?? 0)).toBeGreaterThanOrEqual(44)
}

for (const esquema of ['light', 'dark'] as const) {
  test(`no tema ${esquema}, em 360px e no tamanho do aparelho, nada passa da borda, nem palavra de 300 letras`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    const compridas = { cidade: COMPRIDA, salario: COMPRIDA, descricao: COMPRIDA, nota: 10 }
    const lista = [
      candidatura(1, { cargo: COMPRIDA, empresa: COMPRIDA, plataforma: COMPRIDA }, compridas),
      candidatura(2),
      { ...emEntrevista(3, compridas), cargo: `${COMPRIDA}s` },
    ]
    const tamanho = page.viewportSize() ?? { width: 1280, height: 720 }
    for (const viewport of [tamanho, { width: 360, height: 740 }, ...(ehLarga(page) ? [{ width: 1024, height: 768 }] : [])]) {
      await page.setViewportSize(viewport)
      await abrir(page, lista)
      await expect(link(page, COMPRIDA)).toBeVisible()
      await expect.poll(() => passaDaBorda(page), `grupos em ${viewport.width}`).toEqual([])
      await temTamanhoDeDedo(virou(page, 2))
      if (!ehLarga(page)) {
        for (const opcao of await opcoes(page).all()) await temTamanhoDeDedo(opcao)
        await opcoes(page).nth(1).click()
        await expect(link(page, `${COMPRIDA}s`)).toBeVisible()
        await expect.poll(() => passaDaBorda(page), `Entrevista em ${viewport.width}`).toEqual([])
        await opcoes(page).nth(0).click()
      }
      await link(page, COMPRIDA).click()
      await expect(aberta(page).getByRole('link')).toBeVisible()
      await expect.poll(() => passaDaBorda(page), `vaga em ${viewport.width}`).toEqual([])
      await temTamanhoDeDedo(voltar(page))
      await temTamanhoDeDedo(aberta(page).getByRole('link'))
      await page.goto('about:blank')
    }
  })
}

test('em 360px o aviso não cobre o menu, e no fim da lista não tapa o último botão', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await abrir(page)
  await virou(page, 1).click()
  await expect(desfazer(page)).toBeVisible()
  const caixa = await aviso(page).locator('> *').boundingBox()
  const abas = await page.getByRole('navigation', { name: 'Abas' }).boundingBox()
  expect((caixa?.y ?? 0) + (caixa?.height ?? 0)).toBeLessThanOrEqual(abas?.y ?? 0)
  await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight))
  const ultimo = await virou(page, 12).boundingBox()
  expect((ultimo?.y ?? 0) + (ultimo?.height ?? 0)).toBeLessThanOrEqual(caixa?.y ?? 0)
})
