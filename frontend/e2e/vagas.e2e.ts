import { readdirSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { expect, idDaVaga, simular, simularCandidaturas, simularVagas, test, tutorialVisto, vaga } from './api'
import { MONTADO } from './publicado'

const conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const COMPRIDA = 'Desenvolvimento'.repeat(20)
const CODIGO = '<script>window.invadido = true</script><img src="x" onerror="window.invadido = true">'
const DESCRICAO = Array.from({ length: 60 }, (_, i) => `Linha ${i + 1} da descrição.`).join('\n')

const VAGAS = [
  vaga(1, { cargo: 'Pessoa Desenvolvedora Backend', empresa: 'Ipê Dados', nova: true, descricao: DESCRICAO, encontrada_em: new Date().toISOString() }),
  vaga(2, { cargo: 'Engenheira de Dados', modalidade: 'hibrido', cidade: 'São Paulo', nivel: 'senior', nova: true, favorita: true, nota: 8 }),
  vaga(3, { cargo: 'Backend Developer', exterior: true, nivel: null, nova: true }),
  vaga(4, { cargo: CODIGO, empresa: CODIGO, descricao: `${CODIGO}\n${COMPRIDA}`, salario: CODIGO }),
  vaga(5, { cargo: COMPRIDA, empresa: COMPRIDA, cidade: COMPRIDA, modalidade: null, nivel: null, salario: COMPRIDA, url: 'javascript:window.invadido=true' }),
  ...Array.from({ length: 25 }, (_, i) => vaga(i + 6)),
]

const ehLarga = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024
const cartao = (page: Page, nome: string) => page.getByRole('link', { name: nome, exact: true })
const aberta = (page: Page) => page.getByRole('article', { name: 'Vaga aberta' })
const filtro = (page: Page, nome: string) => page.getByRole('radio', { name: new RegExp(`^${nome}`) })
// No computador é a lateral; no celular, a barra de abas.
const menu = (page: Page) => page.getByRole('navigation', { name: /^(Principal|Abas)$/ })
const voltar = (page: Page) => page.getByRole('button', { name: 'Voltar para Vagas' })
const rolagem = (page: Page) => page.locator('main').evaluate((main) => main.scrollTop)
/** O que passa da borda some sem deixar rolar: mede cada bloco por dentro. */
const passaDaBorda = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll('header, main, main article, main article *')]
        .filter((e) => e.clientWidth > 0 && !e.classList.contains('sr-only'))
        .flatMap((e) => [e.scrollWidth - e.clientWidth, e.getBoundingClientRect().right - innerWidth]),
    ),
  )
const invadido = (page: Page) => page.evaluate(() => 'invadido' in window)

async function abrir(page: Page, endereco = '/#vagas', vagas = VAGAS) {
  await tutorialVisto(page)
  await simular(page, '/v1/account', { status: 200, json: conta })
  const guardado = await simularVagas(page, vagas)
  await simularCandidaturas(page)
  await page.goto(endereco)
  return guardado
}

test('da lista à vaga inteira: a etiqueta sai, o número cai e o cartão fica no filtro Novas', async ({ page }) => {
  const guardado = await abrir(page)
  await expect(menu(page).getByRole('link', { name: 'Vagas' })).toContainText('3 novas')
  await filtro(page, 'Novas').click()
  await expect(cartao(page, 'Cargo 6')).toHaveCount(0)
  await cartao(page, 'Pessoa Desenvolvedora Backend').click()

  await expect(page).toHaveURL(new RegExp(`#vagas/${idDaVaga(1)}$`))
  await expect(aberta(page).getByText('Linha 60 da descrição.')).toBeAttached()
  await expect(aberta(page)).toContainText('Hoje, no Gupy')
  await expect(aberta(page).getByRole('heading', { level: 2 })).toBeFocused()
  // Em desenvolvimento o React abre duas vezes; só a que ficou na tela vira vista.
  await expect.poll(() => guardado.vistas).toEqual([idDaVaga(1)])

  if (!ehLarga(page)) await voltar(page).click()
  await expect(filtro(page, 'Novas')).toHaveText('Novas 2')
  await expect(menu(page).getByRole('link', { name: 'Vagas' })).toContainText('2 novas')
  const lido = page.getByRole('article').filter({ has: cartao(page, 'Pessoa Desenvolvedora Backend') })
  await expect(lido).toBeVisible()
  await expect(lido.getByText('Nova', { exact: true })).toHaveCount(0)
})

test('"Mostrar mais" traz o resto sem repetir', async ({ page }) => {
  await abrir(page)
  const cartoes = page.locator('main li')
  await expect(cartoes).toHaveCount(20)
  await page.getByRole('button', { name: 'Mostrar mais' }).click()
  await expect(cartoes).toHaveCount(30)
  await expect(page.getByRole('button', { name: 'Mostrar mais' })).toHaveCount(0)
  await expect(cartao(page, 'Cargo 21')).toBeFocused()
})

test('recarregar com a vaga aberta abre a mesma, e o endereço errado mostra a lista', async ({ page }) => {
  await abrir(page, `/#vagas/${idDaVaga(6)}`)
  await expect(aberta(page).getByText('Descrição 6')).toBeVisible()
  await page.reload()
  await expect(aberta(page).getByText('Descrição 6')).toBeVisible()

  await page.goto('/#vagas/nao-e-uma-vaga')
  await expect(page).toHaveURL(/#vagas$/)
  await expect(aberta(page)).toHaveCount(0)
  await expect(cartao(page, 'Cargo 6')).toBeVisible()
})

test('o site da vaga abre em outra aba, sem acesso a esta e sem saber de onde a pessoa veio', async ({ page, context }) => {
  const origens: (string | undefined)[] = []
  await context.route('https://site-da-vaga.exemplo/**', async (rota) => {
    origens.push((await rota.request().allHeaders()).referer)
    return rota.fulfill({ contentType: 'text/html', body: '<title>Site da vaga</title>' })
  })
  await abrir(page, `/#vagas/${idDaVaga(6)}`)
  const chegou = context.waitForEvent('page')
  await aberta(page).getByRole('link', { name: 'Candidatar: Cargo 6, abre o site da vaga' }).click()
  const site = await chegou
  await expect(site).toHaveTitle('Site da vaga')
  await expect(site).toHaveURL('https://site-da-vaga.exemplo/vagas/6')
  expect(await site.evaluate(() => window.opener)).toBeNull()
  expect(origens).toEqual([undefined])
  await expect(page).toHaveURL(new RegExp(`#vagas/${idDaVaga(6)}$`))
})

test('código que vem na vaga aparece como texto e não roda', async ({ page }) => {
  await abrir(page, `/#vagas/${idDaVaga(4)}`)
  await expect(aberta(page).getByRole('heading', { level: 2 })).toHaveText(CODIGO)
  await expect(aberta(page).locator('h3 + p')).toContainText(CODIGO)
  await expect(page.locator('main img, main script')).toHaveCount(0)
  expect(await invadido(page)).toBe(false)
})

for (const esquema of ['light', 'dark'] as const) {
  test(`no tema ${esquema}, em 360px e no tamanho do aparelho, nada passa da borda, nem palavra de 300 letras`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema })
    const tamanho = page.viewportSize() ?? { width: 1280, height: 720 }
    for (const viewport of [tamanho, { width: 360, height: 740 }, ...(ehLarga(page) ? [{ width: 1024, height: 768 }] : [])]) {
      await page.setViewportSize(viewport)
      await abrir(page)
      await expect(cartao(page, COMPRIDA)).toBeAttached()
      await expect.poll(() => passaDaBorda(page), `lista em ${viewport.width}`).toBeLessThanOrEqual(0)
      // Uma linha só, com o que não cabe ao alcance da rolagem.
      const filtros = await page
        .getByRole('radio')
        .evaluateAll((todos) => todos.map((f) => f.getBoundingClientRect()).map(({ top, height }) => ({ top, height })))
      expect(new Set(filtros.map(({ top }) => top)).size).toBe(1)
      expect(Math.min(...filtros.map(({ height }) => height))).toBeGreaterThanOrEqual(44)
      const candidatar = await page
        .getByRole('link', { name: /^Candidatar/ })
        .first()
        .boundingBox()
      expect(candidatar?.height).toBeGreaterThanOrEqual(44)

      await cartao(page, COMPRIDA).click({ position: { x: 5, y: 5 } })
      await expect(aberta(page).getByText('O link desta vaga não é válido.')).toBeVisible()
      await expect.poll(() => passaDaBorda(page), `vaga em ${viewport.width}`).toBeLessThanOrEqual(0)
      expect(await invadido(page)).toBe(false)
      await page.goto('about:blank')
    }
  })
}

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  const cobreATela = async (page: Page) => {
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
    await expect.poll(() => aberta(page).boundingBox()).toEqual({ x: 0, y: 0, width, height })
  }

  test('a vaga cobre a tela, e Voltar devolve a lista no mesmo ponto', async ({ page }) => {
    await abrir(page)
    await cartao(page, 'Cargo 15').scrollIntoViewIfNeeded()
    const antes = await rolagem(page)
    expect(antes).toBeGreaterThan(500)

    for (const volta of [() => page.goBack(), () => voltar(page).click()]) {
      await cartao(page, 'Cargo 15').click()
      await expect(aberta(page).getByText('Descrição 15')).toBeVisible()
      await cobreATela(page)
      // O que fica atrás sai do teclado e do leitor de tela.
      await expect(page.getByRole('navigation')).toHaveCount(0)
      await expect(page.getByRole('radio')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0)
      await volta()
      await expect(aberta(page)).toHaveCount(0)
      await expect(page).toHaveURL(/#vagas$/)
      await expect(cartao(page, 'Cargo 15')).toBeFocused()
      expect(await rolagem(page)).toBe(antes)
    }
  })

  test('"Candidatar" fica fixo embaixo, e o fim da descrição não some atrás dele', async ({ page }) => {
    await abrir(page, `/#vagas/${idDaVaga(1)}`)
    const candidatar = aberta(page).getByRole('link', { name: /^Candidatar/ })
    await expect(candidatar).toBeInViewport({ ratio: 1 })
    const antes = await candidatar.boundingBox()
    await aberta(page).evaluate((camada) => camada.scrollTo(0, camada.scrollHeight))
    expect(await candidatar.boundingBox()).toEqual(antes)
    const fim = await aberta(page)
      .locator('h3 + p')
      .evaluate((p) => {
        const texto = document.createRange()
        texto.selectNodeContents(p)
        return texto.getBoundingClientRect().bottom
      })
    expect(fim).toBeLessThan(antes?.y ?? 0)
  })

  test('direto pelo endereço ou vindo de outra tela, a camada também cobre tudo', async ({ page }) => {
    await abrir(page, `/#vagas/${idDaVaga(6)}`)
    await cobreATela(page)
    await page.evaluate(() => {
      location.hash = 'candidaturas'
    })
    await expect(page.getByText('Nenhuma candidatura ainda.')).toBeVisible()
    await page.goBack()
    await expect(aberta(page).getByText('Descrição 6')).toBeVisible()
    await cobreATela(page)
    await voltar(page).click()
    await expect(cartao(page, 'Cargo 6')).toBeVisible()
  })
})

test.describe('no computador', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('lista e vaga ficam lado a lado, cada uma com a sua rolagem', async ({ page }) => {
    const guardado = await abrir(page)
    await expect(page.getByText('Escolha uma vaga para ler.')).toBeVisible()
    expect(guardado.vistas).toEqual([])
    await cartao(page, 'Cargo 15').click()
    await expect(aberta(page).getByText('Descrição 15')).toBeVisible()
    await expect(cartao(page, 'Cargo 15')).toBeInViewport()
    await expect(cartao(page, 'Cargo 15')).toHaveAttribute('aria-current', 'true')
    await expect(voltar(page)).toHaveCount(0)
    expect(await rolagem(page)).toBe(0)

    await cartao(page, 'Pessoa Desenvolvedora Backend').click()
    await aberta(page).getByText('Linha 60 da descrição.').scrollIntoViewIfNeeded()
    await aberta(page).evaluate((coluna) => coluna.scrollTo(0, coluna.scrollHeight))
    await expect(cartao(page, 'Pessoa Desenvolvedora Backend')).toBeInViewport()
  })

  test('só com o teclado: filtro, cartão e a vaga', async ({ page, browserName }) => {
    // O iPhone simulado não passa por links com o Tab. Nele, só a ordem do Tab fica sem prova; setas, Enter e foco valem.
    const tabAte = async (alvo: Locator) => {
      if (browserName === 'webkit') await alvo.focus()
      else await page.keyboard.press('Tab')
      await expect(alvo).toBeFocused()
    }
    await abrir(page)
    await filtro(page, 'Todas').focus()
    await page.keyboard.press('ArrowRight')
    await expect(filtro(page, 'Favoritas')).toBeFocused()
    await expect(page.locator('main li')).toHaveCount(1)
    await tabAte(cartao(page, 'Engenheira de Dados'))
    await tabAte(page.locator('main li').getByRole('link', { name: /^Candidatar/ }))
    await cartao(page, 'Engenheira de Dados').focus()
    await page.keyboard.press('Enter')
    await expect(aberta(page).getByRole('heading', { level: 2 })).toBeFocused()
    await expect(aberta(page).getByText('Descrição 2')).toBeVisible()
    await tabAte(aberta(page).getByRole('link', { name: /^Candidatar/ }))
  })
})

// O fundo da opção escolhida e o contorno da vaga aberta já esconderam o foco: quem usa teclado não via onde estava.
test('o foco do teclado aparece no filtro escolhido, no cartão da vaga aberta e em "Candidatar"', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: 'light' })
  await abrir(page)
  const contorno = (alvo: Locator, parte?: string) =>
    alvo.evaluate((e, pseudo) => {
      const { outlineStyle, outlineWidth, outlineOffset, outlineColor } = getComputedStyle(e, pseudo)
      return { outlineStyle, outlineWidth, outlineOffset, outlineColor }
    }, parte)
  const FOCO = 'rgb(10, 138, 175)'

  await filtro(page, 'Todas').focus()
  await page.keyboard.press('ArrowRight')
  await expect(filtro(page, 'Favoritas')).toBeFocused()
  // Desenhado por cima do fundo da opção, em preto, porque ela é clara nos dois temas.
  expect(await contorno(filtro(page, 'Favoritas'), '::after')).toEqual({
    outlineStyle: 'solid',
    outlineWidth: '2px',
    outlineOffset: '-4px',
    outlineColor: 'rgb(17, 17, 17)',
  })
  expect((await contorno(filtro(page, 'Todas'), '::after')).outlineStyle).toBe('none')

  await cartao(page, 'Engenheira de Dados').focus()
  await page.keyboard.press('Enter')
  await expect(aberta(page).getByText('Descrição 2')).toBeVisible()
  await cartao(page, 'Engenheira de Dados').focus()
  // Por dentro do contorno de 2px que marca a vaga aberta, sem encostar nele.
  expect(await contorno(cartao(page, 'Engenheira de Dados'), '::after')).toEqual({
    outlineStyle: 'solid',
    outlineWidth: '2px',
    outlineOffset: '-6px',
    outlineColor: FOCO,
  })
  const candidatar = aberta(page).getByRole('link', { name: /^Candidatar/ })
  await candidatar.focus()
  await expect.poll(async () => (await contorno(candidatar)).outlineColor).toBe(FOCO)
  expect((await contorno(candidatar)).outlineStyle).not.toBe('none')
})

test('sem internet, avisa e carrega quando a conexão volta', async ({ page, context }) => {
  await abrir(page, '/#candidaturas')
  await expect(page.getByText('Nenhuma candidatura ainda.')).toBeVisible()
  // A tela é baixada antes de a conexão cair; os pedidos simulados não passam pela rede.
  const tela = readdirSync(`${MONTADO}/assets`).find((arquivo) => /^Vagas-.*\.js$/.test(arquivo))
  expect(tela).toBeDefined()
  await page.evaluate((endereco) => import(endereco), `/assets/${tela}`)
  await context.setOffline(true)
  const semRede = (rota: { abort(motivo: string): Promise<void> }) => rota.abort('internetdisconnected')
  await page.route('**/v1/jobs?*', semRede)
  await menu(page).getByRole('link', { name: 'Vagas' }).click()
  await expect(page.getByRole('heading', { name: 'Você está sem internet' })).toBeVisible()
  await page.unroute('**/v1/jobs?*', semRede)
  await context.setOffline(false)
  await expect(cartao(page, 'Pessoa Desenvolvedora Backend')).toBeVisible()
})
