import type { Locator, Page } from '@playwright/test'
import { expect, problema, simular, simularPerfil, simularVagas, test } from './api'

const dono = { id: '1', email: 'marina@exemplo.com', dono: true, criada_em: '2026-12-14T00:00:00Z' }
const convidado = { id: '2', email: 'joao.um-endereco-bem-comprido-para-quebrar-a-linha@exemplo.com', dono: false, criada_em: '2026-12-15T00:00:00Z' }
const convite = { id: 'c1', email: 'lia@exemplo.com', criado_em: '2026-12-22T17:10:00Z', expira_em: '2026-12-23T17:10:00Z' }
const LINK = 'http://localhost:4180/#convite/codigo-de-exemplo'
const SEM_CONVITES = { status: 200, json: { pessoas: [dono, convidado], convites: [] } }
const COM_CONVITE = { status: 200, json: { pessoas: [dono, convidado], convites: [convite] } }

const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome })
const cabeNaTela = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

async function gerarCopiarECancelar(page: Page, abrirATela: () => Promise<void>) {
  // O WebKit do Playwright só conhece a permissão de leitura; a escrita pelo clique ele já aceita.
  const soChromium = page.context().browser()?.browserType().name() === 'chromium' ? ['clipboard-write'] : []
  await page.context().grantPermissions(['clipboard-read', ...soChromium])
  await simular(page, '/v1/account', { status: 200, json: dono })
  // A lista acompanha o que foi feito: em desenvolvimento o React pede duas vezes, então a ordem das respostas não serve.
  let pendente = false
  await page.route('**/v1/guests', (rota) => rota.fulfill(pendente ? COM_CONVITE : SEM_CONVITES))
  const gerados: unknown[] = []
  await page.route('**/v1/invites', (rota) => {
    gerados.push(rota.request().postDataJSON())
    pendente = true
    return rota.fulfill({ status: 201, json: { ...convite, link: LINK } })
  })
  const cancelados: string[] = []
  await page.route('**/v1/invites/c1', (rota) => {
    cancelados.push(rota.request().method())
    pendente = false
    return rota.fulfill({ status: 204 })
  })

  await simularPerfil(page)
  await simularVagas(page)
  await page.goto('/#perfil')
  await abrirATela()
  await expect(titulo(page, 'Pessoas')).toBeVisible()
  await page.getByLabel('E-mail da pessoa').fill(convite.email)
  await page.getByRole('button', { name: 'Gerar convite' }).dblclick()

  await expect(titulo(page, 'Convite pronto')).toBeVisible()
  await expect(page.getByLabel('Link', { exact: true })).toHaveValue(LINK)
  await page.getByRole('button', { name: 'Copiar link' }).click()
  await expect(page.getByText('Copiado')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINK)
  expect(gerados).toEqual([{ email: convite.email }])
  await cabeNaTela(page)

  await page.getByRole('button', { name: `Cancelar convite: ${convite.email}` }).click()

  await expect(titulo(page, 'Convites pendentes')).toHaveCount(0)
  await expect(page.getByLabel('Link', { exact: true })).toHaveCount(0)
  expect(cancelados).toEqual(['DELETE'])
}

test('o dono gera, copia e cancela um convite', async ({ page }) => {
  // Menu lateral no computador; no celular, as abas.
  const menu = page.getByRole('navigation', { name: /^(Principal|Abas)$/ })
  await gerarCopiarECancelar(page, () => menu.getByRole('link', { name: 'Convidados' }).click())
})

test('o e-mail que já tem conta avisa no campo', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: dono })
  await simular(page, '/v1/guests', SEM_CONVITES)
  await simular(page, '/v1/invites', problema(409, 'Este e-mail já tem conta. Nenhum convite foi gerado.'))

  await simularVagas(page)

  await page.goto('/#convidados')
  await page.getByLabel('E-mail da pessoa').fill(convidado.email)
  await page.getByRole('button', { name: 'Gerar convite' }).click()

  await expect(page.getByRole('alert')).toContainText('Este e-mail já tem conta. Nenhum convite foi gerado.')
  await expect(page.getByLabel('E-mail da pessoa')).toHaveValue(convidado.email)
  await expect(titulo(page, 'Convite pronto')).toHaveCount(0)
})

// O pedido da lista não é simulado: se a tela do convidado o fizesse, o teste cairia.
test('o convidado que abre #convidados vê as Vagas', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: { ...convidado, email: 'joao@exemplo.com' } })

  await simularVagas(page)

  await page.goto('/#convidados')

  await expect(page.getByRole('heading', { level: 1, name: 'Vagas' })).toBeVisible()
  await expect(page).toHaveURL(/#vagas$/)
  await expect(page.getByRole('link', { name: 'Convidados' })).toHaveCount(0)
  await expect(titulo(page, 'Convidar alguém')).toHaveCount(0)
})

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('o dono chega pela aba e gera, copia e cancela um convite', async ({ page }) => {
    await gerarCopiarECancelar(page, () => page.getByRole('navigation', { name: 'Abas' }).getByRole('link', { name: 'Convidados' }).click())
  })

  // Com menos de 16px, o iPhone dá zoom ao tocar no campo.
  test('o e-mail tem texto de 16px e a tela estreita não rola para o lado', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await simular(page, '/v1/account', { status: 200, json: dono })
    await simular(page, '/v1/guests', COM_CONVITE)

    await simularVagas(page)

    await page.goto('/#convidados')

    await expect(page.getByLabel('E-mail da pessoa')).toHaveCSS('font-size', '16px')
    await expect(titulo(page, 'Pessoas')).toBeVisible()
    await cabeNaTela(page)
  })
})

const EMAIL = convidado.email
const botaoDaLinha = (page: Page, acao: string) => page.getByRole('button', { name: `${acao}: ${EMAIL}` })
const pergunta = (page: Page) => page.getByRole('dialog', { name: `Bloquear ${EMAIL}?` })

/** O painel da pergunta, medido depois da animação: embaixo no celular, no meio no computador. */
async function painelNoLugar(page: Page) {
  const { width, height } = page.viewportSize() as { width: number; height: number }
  const painel = pergunta(page).locator('div:has(> div > div > div > h2)')
  await expect(async () => {
    const caixa = (await painel.boundingBox()) as { x: number; y: number; width: number; height: number }
    if (width < 1024) {
      expect([caixa.x, caixa.width]).toEqual([0, width])
      expect(Math.round(caixa.y + caixa.height)).toBe(height)
    } else {
      expect(caixa.width).toBe(460)
      expect(Math.abs(caixa.x + caixa.width / 2 - width / 2)).toBeLessThanOrEqual(1)
      expect(Math.abs(caixa.y + caixa.height / 2 - height / 2)).toBeLessThanOrEqual(1)
    }
  }).toPass()
  // O e-mail comprido quebra a linha em vez de sair do painel.
  expect(
    await pergunta(page)
      .getByRole('heading')
      .evaluate((h) => h.scrollWidth - h.clientWidth),
  ).toBeLessThanOrEqual(0)
}

async function alturaDeToque(botao: Locator) {
  expect((await botao.boundingBox())?.height).toBeGreaterThanOrEqual(44)
}

test('o dono desiste, bloqueia e desbloqueia uma pessoa', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: dono })
  let bloqueada = false
  await page.route('**/v1/guests', (rota) =>
    rota.fulfill({
      json: {
        pessoas: [
          { ...dono, bloqueada: false },
          { ...convidado, bloqueada },
        ],
        convites: [],
      },
    }),
  )
  const pedidos: string[] = []
  await page.route('**/v1/guests/2/block', (rota) => {
    pedidos.push(rota.request().method())
    bloqueada = rota.request().method() === 'PUT'
    return rota.fulfill({ status: 204 })
  })

  await simularVagas(page)

  await page.goto('/#convidados')
  const bloquear = botaoDaLinha(page, 'Bloquear')
  await alturaDeToque(bloquear)
  // O botão fica dentro da tela, mesmo com o e-mail comprido.
  const caixa = (await bloquear.boundingBox()) as { x: number; width: number }
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(page.viewportSize()?.width as number)

  const desistir = [() => page.keyboard.press('Escape'), () => page.mouse.click(5, 5), () => pergunta(page).getByRole('button', { name: 'Cancelar' }).click()]
  for (const fechar of desistir) {
    await bloquear.click()
    await expect(pergunta(page).getByRole('button', { name: 'Cancelar' })).toBeFocused()
    await painelNoLugar(page)
    await fechar()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(bloquear).toBeFocused()
  }
  expect(pedidos).toEqual([])

  await bloquear.click()
  const confirmar = pergunta(page).getByRole('button', { name: 'Bloquear', exact: true })
  await alturaDeToque(confirmar)
  await alturaDeToque(pergunta(page).getByRole('button', { name: 'Cancelar' }))
  await confirmar.click()

  await expect(page.getByRole('list', { name: 'Pessoas' }).getByText('Acesso bloqueado')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(titulo(page, 'Pessoas')).toBeFocused()
  expect(pedidos).toEqual(['PUT'])

  await alturaDeToque(botaoDaLinha(page, 'Desbloquear'))
  // Passa do tempo de um toque duplo: aqui são duas ações.
  await page.waitForTimeout(500)
  await botaoDaLinha(page, 'Desbloquear').click()

  await expect(botaoDaLinha(page, 'Bloquear')).toBeVisible()
  await expect(titulo(page, 'Pessoas')).toBeFocused()
  expect(pedidos).toEqual(['PUT', 'DELETE'])
})

/** Toca de novo assim que o botão destrava. Sai de dentro da página, para não depender da velocidade do Playwright. */
const tocarAoDestravar = (botao: Locator) =>
  botao.evaluate(
    (alvo: HTMLButtonElement) =>
      new Promise<void>((pronto, falhar) => {
        const limite = setTimeout(() => falhar(new Error('o botão não travou e destravou')), 3000)
        let travou = false
        const observador = new MutationObserver(() => {
          if (alvo.disabled) travou = true
          else if (travou) {
            observador.disconnect()
            clearTimeout(limite)
            alvo.click()
            pronto()
          }
        })
        observador.observe(alvo, { attributeFilter: ['disabled'] })
        alvo.click()
      }),
  )

test('um segundo toque logo depois da resposta não gera outro link', async ({ page }) => {
  await simular(page, '/v1/account', { status: 200, json: dono })
  await simular(page, '/v1/guests', SEM_CONVITES)
  const gerados = await simular(page, '/v1/guests/2/password-reset', {
    status: 201,
    json: { link: 'http://localhost:4180/#nova-senha/codigo-de-exemplo', expira_em: '2026-12-22T18:10:00Z' },
  })
  await simularVagas(page)
  await page.goto('/#convidados')
  const gerar = botaoDaLinha(page, 'Link de nova senha')

  // Na primeira vez o cartão abre; na segunda, ele já está aberto e nada se move na tela.
  for (const total of [1, 2]) {
    await tocarAoDestravar(gerar)
    await expect(titulo(page, 'Link de nova senha pronto')).toBeVisible()
    // Passa do tempo de um toque duplo, e um pedido a mais já teria saído.
    await page.waitForTimeout(700)
    expect(gerados).toHaveLength(total)
  }
})

for (const largura of [null, 320, 360]) {
  test(`o dono gera, copia e fecha o link de nova senha${largura ? `, em ${largura}px` : ''}`, async ({ page }) => {
    if (largura) await page.setViewportSize({ width: largura, height: 740 })
    const linkDeSenha = 'http://localhost:4180/#nova-senha/codigo-de-exemplo'
    const soChromium = page.context().browser()?.browserType().name() === 'chromium' ? ['clipboard-write'] : []
    await page.context().grantPermissions(['clipboard-read', ...soChromium])
    await simular(page, '/v1/account', { status: 200, json: dono })
    await simular(page, '/v1/guests', SEM_CONVITES)
    const gerados = await simular(page, '/v1/guests/2/password-reset', { status: 201, json: { link: linkDeSenha, expira_em: '2026-12-22T18:10:00Z' } })

    await simularVagas(page)

    await page.goto('/#convidados')
    const gerar = botaoDaLinha(page, 'Link de nova senha')
    await expect(gerar).toBeVisible()
    await cabeNaTela(page)
    for (const botao of [gerar, botaoDaLinha(page, 'Bloquear')]) {
      await alturaDeToque(botao)
      const caixa = (await botao.boundingBox()) as { x: number; width: number }
      expect(caixa.x).toBeGreaterThanOrEqual(0)
      expect(caixa.x + caixa.width).toBeLessThanOrEqual(page.viewportSize()?.width as number)
    }
    await gerar.dblclick()

    await expect(titulo(page, 'Link de nova senha pronto')).toBeFocused()
    await expect(page.getByLabel('Link', { exact: true })).toHaveValue(linkDeSenha)
    await page.getByRole('button', { name: 'Copiar link' }).click()
    await expect(page.getByText('Copiado')).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(linkDeSenha)
    await cabeNaTela(page)
    expect(gerados).toHaveLength(1)

    await page.getByRole('button', { name: 'Fechar' }).click()
    await expect(titulo(page, 'Convidar alguém')).toBeVisible()
    await expect(gerar).toBeFocused()
  })
}
