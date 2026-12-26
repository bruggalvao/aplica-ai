import type { Locator, Page } from '@playwright/test'
import { candidatura, emEntrevista, expect, idDaCandidatura, idDaVaga, simular, simularMarcas, test, tutorialVisto, vaga } from './api'

const conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const DESCRICAO = Array.from({ length: 60 }, (_, i) => `Linha ${i + 1} da descrição.`).join('\n')
const VAGAS = Array.from({ length: 12 }, (_, i) => vaga(i + 1, { descricao: `Descrição ${i + 1}\n${DESCRICAO}` }))
const COMPRIDA = 'Desenvolvimento'.repeat(20)

const ehLarga = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024
const cartao = (page: Page, nome: string) => page.getByRole('link', { name: nome, exact: true })
const aberta = (page: Page) => page.getByRole('article', { name: 'Vaga aberta' })
const botao = (page: Page, nome: string) => aberta(page).getByRole('button', { name: nome, exact: true })
const candidatar = (onde: Page | Locator, n: number) => onde.getByRole('link', { name: `Candidatar: Cargo ${n}, abre o site da vaga` })
const pergunta = (page: Page) => page.getByRole('dialog', { name: 'Você se candidatou?' })
const confirmacao = (page: Page) => page.getByRole('dialog', { name: 'Apagar esta candidatura?' })
const sim = (page: Page) => pergunta(page).getByRole('button', { name: 'Sim, me candidatei' })
const apagar = (page: Page) => confirmacao(page).getByRole('button', { name: 'Apagar candidatura' })
const situacao = (page: Page) => aberta(page).getByRole('region', { name: 'Situação' })
const aviso = (page: Page) => page.locator('#avisos')
const desfazer = (page: Page) => aviso(page).getByRole('button', { name: 'Desfazer' })
const todas = (page: Page) => page.locator('main [role="radio"]').nth(1)

/** Dois toques em menos de meio segundo contam como um, e a janela não aceita resposta no primeiro meio segundo. */
const passarDoToqueDuplo = (page: Page) => page.waitForTimeout(600)

async function abrir(page: Page, endereco = '/#vagas', vagas = VAGAS, candidaturas: Parameters<typeof simularMarcas>[2] = []) {
  await page.context().route('https://site-da-vaga.exemplo/**', (rota) => rota.fulfill({ contentType: 'text/html', body: '<title>Site da vaga</title>' }))
  await tutorialVisto(page)
  await simular(page, '/v1/account', { status: 200, json: conta })
  const guardado = await simularMarcas(page, vagas, candidaturas)
  await page.goto(endereco)
  return guardado
}
/** Toca em "Candidatar", vê o site em outra aba e volta. */
async function irAoSite(page: Page, alvo: Locator) {
  const chegou = page.context().waitForEvent('page')
  await alvo.click()
  const site = await chegou
  await expect(site).toHaveTitle('Site da vaga')
  expect(await site.evaluate(() => window.opener)).toBeNull()
  await site.close()
  await expect(pergunta(page)).toBeVisible()
  await passarDoToqueDuplo(page)
}
/** Uma candidatura já em entrevista, com a vaga dela no banco. */
const EM_ENTREVISTA = emEntrevista(1, { id: idDaVaga(1), nota: 9, descricao: DESCRICAO })
const NA_CANDIDATURA = `/#candidaturas/${idDaCandidatura(1)}`

test('vai ao site, volta, responde "Sim": a vaga passa para Candidaturas, e "Desfazer" a devolve ao mesmo lugar', async ({ page }) => {
  const guardado = await abrir(page)
  await irAoSite(page, candidatar(page, 2))
  await expect(pergunta(page)).toContainText('Cargo 2, em Empresa 2. A candidatura é feita no site da vaga.')
  await expect(pergunta(page).getByRole('button', { name: 'Ainda não' })).toBeFocused()
  await sim(page).click()
  await expect(pergunta(page)).toHaveCount(0)
  await expect(aviso(page)).toContainText('Vaga em Candidaturas')
  await expect(cartao(page, 'Cargo 2')).toHaveCount(0)
  await expect(cartao(page, 'Cargo 3')).toBeFocused()
  await expect(todas(page)).toHaveText('Todas 11')
  await expect(page).toHaveURL(/#vagas$/)

  await passarDoToqueDuplo(page)
  await desfazer(page).click()
  await expect(aviso(page)).toContainText('A vaga voltou para Vagas')
  await expect(page.locator('main li').nth(1)).toContainText('Cargo 2')
  await expect(cartao(page, 'Cargo 2')).toBeFocused()
  await expect(todas(page)).toHaveText('Todas 12')
  expect(guardado.pedidos).toEqual(['PUT 2', 'DELETE 2'])
})

test('"Ainda não", Esc e tocar fora não mudam nada, e o foco volta ao link', async ({ page }) => {
  const guardado = await abrir(page)
  const respostas = [
    () => pergunta(page).getByRole('button', { name: 'Ainda não' }).click(),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(10, 10),
  ]
  for (const responder of respostas) {
    await irAoSite(page, candidatar(page, 1))
    await responder()
    await expect(pergunta(page)).toHaveCount(0)
    await expect(candidatar(page, 1)).toBeFocused()
    await passarDoToqueDuplo(page)
  }
  await expect(todas(page)).toHaveText('Todas 12')
  await expect(aviso(page)).not.toContainText('Vaga')
  expect(guardado.pedidos).toEqual([])
})

test('toque duplo: "Candidatar" abre uma aba só, e "Sim" marca uma vez, sem abrir o que está embaixo', async ({ page }) => {
  const guardado = await abrir(page)
  let abas = 0
  page.context().on('page', () => abas++)
  await candidatar(page, 1).dblclick()
  await expect(pergunta(page)).toBeVisible()
  await passarDoToqueDuplo(page)
  await expect.poll(() => abas).toBe(1)
  expect(guardado.pedidos).toEqual([])
  await sim(page).dblclick()
  await expect(aviso(page)).toContainText('Vaga em Candidaturas')
  await page.waitForTimeout(600)
  expect(guardado.pedidos).toEqual(['PUT 1'])
  await expect(page).toHaveURL(/#vagas$/)
  expect(abas).toBe(1)
})

test('"Me candidatei" na vaga aberta: toque duplo marca só ela, e abre a próxima ou volta à lista', async ({ page }) => {
  const guardado = await abrir(page)
  await cartao(page, 'Cargo 5').click()
  await expect(aberta(page).getByText('Descrição 5')).toBeVisible()
  await botao(page, 'Me candidatei').dblclick()
  await expect(aviso(page)).toContainText('Vaga em Candidaturas')
  if (ehLarga(page)) await expect(aberta(page).getByRole('heading', { level: 2, name: 'Cargo 6' })).toBeFocused()
  else {
    await expect(aberta(page)).toHaveCount(0)
    await expect(cartao(page, 'Cargo 6')).toBeFocused()
  }
  await page.waitForTimeout(600)
  expect(guardado.pedidos).toEqual(['PUT 5'])
  await expect(todas(page)).toHaveText('Todas 11')
})

test('marca, vira entrevista, e corrigir pergunta antes de apagar; a vaga volta com a favorita e a nota', async ({ page }) => {
  const guardado = await abrir(
    page,
    '/#vagas',
    VAGAS.map((v, i) => (i ? v : { ...v, favorita: true, nota: 9 })),
  )
  await cartao(page, 'Cargo 1').click()
  await botao(page, 'Me candidatei').click()
  await expect(aviso(page)).toContainText('Vaga em Candidaturas')
  await page.goto('/#candidaturas')
  await passarDoToqueDuplo(page)
  await page.getByRole('button', { name: 'Virou entrevista: Cargo 1, Empresa 1' }).click()
  await expect(aviso(page)).toContainText('Virou entrevista')
  await page.goto(NA_CANDIDATURA)
  await expect(situacao(page)).toContainText('Entrevista')
  await passarDoToqueDuplo(page)

  await botao(page, 'Não me candidatei').click()
  await expect(confirmacao(page).getByRole('listitem')).toHaveText(['A marca de entrevista'])
  await expect(confirmacao(page).getByRole('button', { name: 'Cancelar' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(confirmacao(page)).toHaveCount(0)
  await expect(botao(page, 'Não me candidatei')).toBeFocused()
  expect(guardado.pedidos).toEqual(['PUT 1'])

  await passarDoToqueDuplo(page)
  await botao(page, 'Não me candidatei').click()
  await expect(confirmacao(page)).toBeVisible()
  await passarDoToqueDuplo(page)
  await apagar(page).dblclick()
  await expect(aviso(page)).toContainText('A vaga voltou para Vagas')
  await expect(page).toHaveURL(/#candidaturas$/)
  await expect(page.getByText('Nenhuma candidatura ainda.')).toBeVisible()
  expect(guardado.pedidos).toEqual(['PUT 1', 'DELETE 1'])

  await page.goto('/#vagas')
  const volta = page.locator('main li').first()
  await expect(volta).toContainText('Cargo 1')
  await expect(volta).toContainText('Favorita')
  await expect(volta).toContainText('Sua nota 9')
  await expect(todas(page)).toHaveText('Todas 12')
})

test('avançou em outro aparelho: "Desfazer" pergunta o que some, e toque duplo não confirma', async ({ page }) => {
  const guardado = await abrir(page)
  await irAoSite(page, candidatar(page, 1))
  await sim(page).click()
  await expect(aviso(page)).toContainText('Vaga em Candidaturas')
  Object.assign(guardado.deCandidaturas.candidaturas[0] ?? {}, { notas: 'Escrita no outro aparelho' })
  guardado.entrevistas.push({ cancelada: true }, {})
  await passarDoToqueDuplo(page)
  // O segundo toque sai de dentro da página, assim que o botão aparece: de fora, com o computador ocupado, já teria passado o meio segundo.
  await page.evaluate(() => {
    const vigia = new MutationObserver(() => {
      const alvo = [...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === 'Apagar candidatura')
      if (!alvo) return
      vigia.disconnect()
      document.body.dataset.tocou = 'sim'
      alvo.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }))
    })
    vigia.observe(document.body, { childList: true, subtree: true, attributes: true })
  })
  await desfazer(page).click()
  await expect(confirmacao(page).getByRole('listitem')).toHaveText(['Suas anotações', '2 entrevistas marcadas'])
  await expect(page.locator('body')).toHaveAttribute('data-tocou', 'sim')
  await confirmacao(page).getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmacao(page)).toHaveCount(0)
  expect(guardado.pedidos).toEqual(['PUT 1'])
  await expect(todas(page)).toHaveText('Todas 11')
})

test('se não der para conferir ou apagar, nada muda e a tela diz', async ({ page }) => {
  const guardado = await abrir(page, NA_CANDIDATURA, VAGAS, [EM_ENTREVISTA])
  guardado.falhas.set('interviews', 500)
  await botao(page, 'Não me candidatei').click()
  await expect(situacao(page).getByRole('alert')).toHaveText('Não deu para conferir esta candidatura. Nada mudou.')
  await expect(confirmacao(page)).toHaveCount(0)
  guardado.falhas.clear()
  guardado.falhas.set('DELETE', 500)
  await passarDoToqueDuplo(page)
  await botao(page, 'Não me candidatei').click()
  await expect(confirmacao(page)).toBeVisible()
  await passarDoToqueDuplo(page)
  await apagar(page).click()
  await expect(confirmacao(page).getByRole('alert')).toHaveText('Não deu para corrigir. Tente de novo.')
  await expect(situacao(page)).toContainText('Entrevista')
  expect(guardado.deCandidaturas.candidaturas).toHaveLength(1)
})

test('toque duplo em "Ainda não é entrevista" só volta a etapa: o botão que apaga sobe para baixo do dedo', async ({ page }) => {
  const guardado = await abrir(page, NA_CANDIDATURA, VAGAS, [EM_ENTREVISTA])
  await botao(page, 'Ainda não é entrevista').dblclick()
  await expect(situacao(page)).toContainText('Esperando resposta')
  await expect(situacao(page)).toBeFocused()
  await page.waitForTimeout(600)
  expect(guardado.deCandidaturas.mudancas).toEqual(['DELETE 1'])
  expect(guardado.pedidos).toEqual([])
})

test('a vaga que já está em Candidaturas leva até lá', async ({ page }) => {
  await abrir(page, `/#vagas/${idDaVaga(1)}`, VAGAS, [EM_ENTREVISTA])
  await expect(situacao(page)).toContainText('Esta vaga está em Candidaturas.')
  await expect(botao(page, 'Me candidatei')).toHaveCount(0)
  await situacao(page).getByRole('link', { name: 'Ver em Candidaturas' }).click()
  await expect(page).toHaveURL(new RegExp(`#candidaturas/${idDaCandidatura(1)}$`))
  await expect(botao(page, 'Não me candidatei')).toBeVisible()
})

test('só com o teclado: marca, desfaz e corrige', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const guardado = await abrir(page)
  await cartao(page, 'Cargo 1').click()
  await expect(aberta(page).getByText('Descrição 1')).toBeVisible()
  await botao(page, 'Me candidatei').focus()
  await page.keyboard.press('Enter')
  await expect(desfazer(page)).toBeFocused()
  await expect(aberta(page).getByRole('heading', { level: 2 })).toHaveText('Cargo 2')
  await page.keyboard.press('Enter')
  await expect(cartao(page, 'Cargo 1')).toBeFocused()
  expect(guardado.pedidos).toEqual(['PUT 1', 'DELETE 1'])

  await candidatar(page.locator('main li'), 3).focus()
  const site = page.context().waitForEvent('page')
  await page.keyboard.press('Enter')
  // A aba nova pode levar o foco do navegador, e as teclas seguintes são desta.
  await (await site).close()
  await expect(pergunta(page).getByRole('button', { name: 'Ainda não' })).toBeFocused()
  await passarDoToqueDuplo(page)
  await page.keyboard.press('Shift+Tab')
  await expect(sim(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(desfazer(page)).toBeFocused()
  expect(guardado.pedidos).toEqual(['PUT 1', 'DELETE 1', 'PUT 3'])
})

const passaDaBorda = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main article, main article *, dialog[open] .grid, dialog[open] .grid *')]
      .filter((e) => e.clientWidth > 0 && !e.classList.contains('sr-only') && !(e instanceof SVGElement))
      .flatMap((e) => {
        // No Linux, a linha de uma palavra partida sai até 1 px mais larga que a caixa do texto.
        const porDentro = e.scrollWidth - e.clientWidth - 1
        const daTela = e.getBoundingClientRect().right - innerWidth
        return Math.max(porDentro, daTela) > 0 ? [`${e.tagName} "${e.textContent?.slice(0, 30)}": ${porDentro} por dentro, ${daTela} da tela`] : []
      }),
  )
const temTamanhoDeDedo = async (alvo: Locator) => {
  const medida = await alvo.boundingBox()
  expect(Math.min(medida?.width ?? 0, medida?.height ?? 0)).toBeGreaterThanOrEqual(44)
}

for (const esquema of ['light', 'dark'] as const) {
  test(`no tema ${esquema}, em 360px e no tamanho do aparelho, tudo cabe e tem 44px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    const longa = vaga(1, { cargo: COMPRIDA, empresa: COMPRIDA })
    const { candidatura: _, ...daLonga } = longa
    const marcada = { ...emEntrevista(1, { ...daLonga, nota: 10 }), cargo: COMPRIDA, empresa: COMPRIDA, notas: 'x' }
    const tamanho = page.viewportSize() ?? { width: 1280, height: 720 }
    for (const viewport of [tamanho, { width: 360, height: 740 }, ...(ehLarga(page) ? [{ width: 1024, height: 768 }] : [])]) {
      await page.setViewportSize(viewport)
      await abrir(page, `/#vagas/${idDaVaga(2)}`, [longa, vaga(2)], [marcada])
      const tres = ['Descartar', 'Me candidatei', 'Favoritar'].map((nome) => botao(page, nome))
      for (const alvo of tres) await temTamanhoDeDedo(alvo)
      if (viewport.width < 1024) {
        const alturas = await Promise.all(tres.map(async (alvo) => (await alvo.boundingBox())?.y))
        expect(new Set(alturas).size, 'os três na mesma linha').toBe(1)
      }
      await expect.poll(() => passaDaBorda(page), `vaga em ${viewport.width}`).toEqual([])
      await page.goto(`/#vagas/${idDaVaga(1)}`)
      await expect(situacao(page)).toBeVisible()
      await temTamanhoDeDedo(situacao(page).getByRole('link'))
      await expect.poll(() => passaDaBorda(page), `já marcada em ${viewport.width}`).toEqual([])
      await page.goto(NA_CANDIDATURA)
      await expect(botao(page, 'Ainda não é entrevista')).toBeVisible()
      for (const nome of ['Ainda não é entrevista', 'Não me candidatei']) await temTamanhoDeDedo(botao(page, nome))
      await expect.poll(() => passaDaBorda(page), `candidatura em ${viewport.width}`).toEqual([])
      await botao(page, 'Não me candidatei').click()
      await expect(confirmacao(page)).toBeVisible()
      await passarDoToqueDuplo(page)
      await temTamanhoDeDedo(apagar(page))
      await expect.poll(() => passaDaBorda(page), `confirmação em ${viewport.width}`).toEqual([])
      // Com um nome enorme a janela rola, e os botões continuam ao alcance.
      await apagar(page).scrollIntoViewIfNeeded()
      await expect(apagar(page)).toBeInViewport()
      await page.goto('about:blank')
    }
  })
}

test('na janela que apaga, o contorno do foco tem contraste de 3 para 1 nos dois temas', async ({ page }) => {
  await abrir(page, NA_CANDIDATURA, VAGAS, [EM_ENTREVISTA])
  await botao(page, 'Não me candidatei').click()
  const cancelar = confirmacao(page).getByRole('button', { name: 'Cancelar' })
  await expect(cancelar).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const contraste = () =>
      cancelar.evaluate((botao) => {
        const luz = (cor: string) => {
          const tela = document.createElement('canvas').getContext('2d')
          if (!tela) return 0
          tela.fillStyle = cor
          tela.fillRect(0, 0, 1, 1)
          const [r = 0, g = 0, b = 0] = [...tela.getImageData(0, 0, 1, 1).data].map((c) =>
            c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4,
          )
          return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
        }
        const fundo = document.querySelector('dialog[open] [class*="bg-superficie-cartao"]')
        const [a, b] = [luz(getComputedStyle(botao).outlineColor), luz(fundo ? getComputedStyle(fundo).backgroundColor : '')]
        return Math.max(a, b) / Math.min(a, b)
      })
    await expect.poll(contraste, colorScheme).toBeGreaterThanOrEqual(3)
  }
})

test('no computador, uma descrição curta fica junto do título "Sobre a vaga"', async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport)
    await abrir(page, NA_CANDIDATURA, VAGAS, [emEntrevista(1, { id: idDaVaga(1), descricao: 'Curta.' })])
    const titulo = await aberta(page).getByRole('heading', { name: 'Sobre a vaga' }).boundingBox()
    const texto = await aberta(page).getByText('Curta.').boundingBox()
    expect((texto?.y ?? 999) - (titulo?.y ?? 0), `${viewport.width}`).toBeLessThan(40)
    await page.goto('about:blank')
  }
})

test('no celular, "Abrir vaga no site" fica fixo embaixo, com 56px, e não tapa o fim da descrição nem o aviso', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await abrir(page, '/#candidaturas', VAGAS, [candidatura(1, {}, { id: idDaVaga(1), descricao: DESCRICAO })])
  await page.getByRole('button', { name: /^Virou entrevista/ }).click()
  await expect(desfazer(page)).toBeVisible()
  await page.goto(NA_CANDIDATURA)
  const site = aberta(page).getByRole('link', { name: /^Abrir vaga no site/ })
  await expect(site).toBeInViewport({ ratio: 1 })
  const lugar = await site.boundingBox()
  expect(lugar?.height).toBe(56)
  const doAviso = await aviso(page).locator('> *').boundingBox()
  expect((doAviso?.y ?? 0) + (doAviso?.height ?? 0)).toBeLessThan(lugar?.y ?? 0)
  await aberta(page).evaluate((folha) => folha.scrollTo(0, folha.scrollHeight))
  expect(await site.boundingBox()).toEqual(lugar)
  const texto = await aberta(page).locator('h3 + p').boundingBox()
  expect((texto?.y ?? 0) + (texto?.height ?? 0)).toBeLessThan((lugar?.y ?? 0) - 14)
})
