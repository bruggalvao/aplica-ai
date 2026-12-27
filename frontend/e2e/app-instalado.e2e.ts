import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { idDaVaga, SALVO, vaga } from './api'
import { expect, type Site, test } from './site'

const CODIGO = 'codigo-que-ninguem-pode-guardar'
const SENHA = 'senha de exemplo'
const lia = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const bia = { ...lia, id: '2', email: 'bia@exemplo.com' }
const SO_A_PAGINA = ['/sem-internet.html']

const semInternet = (page: Page) => page.getByRole('heading', { name: 'Você está sem internet' })
const portal = (page: Page) => page.getByRole('navigation', { name: /^(Principal|Abas)$/ })
const irPara = (page: Page, tela: string) => portal(page).getByRole('link', { name: tela }).click()
const linhaDeInstalar = (page: Page) => page.getByRole('listitem').filter({ hasText: 'AplicaAi na tela inicial' })

/** Abre o site e espera o service worker cuidar da página. */
async function abrirComServiceWorker(page: Page, site: Site, endereco = '/') {
  await page.goto(site.url + endereco)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
}
const nomesDosCaches = (page: Page) => page.evaluate(() => caches.keys())
/** O caminho de tudo que está guardado. Não use durante a troca de versão: abrir o cache antigo o traz de volta. */
const guardados = (page: Page) =>
  page.evaluate(async () => {
    const caminhos: string[] = []
    for (const nome of await caches.keys()) for (const { url } of await (await caches.open(nome)).keys()) caminhos.push(url.replace(location.origin, ''))
    return caminhos
  })
/** Põe outro `sw.js` no ar e faz o navegador ver. */
async function publicarServiceWorker(page: Page, site: Site, codigo: string) {
  site.trocados.set('/sw.js', codigo)
  await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())?.update()))
}
const dentro = (site: Site, conta = lia) => site.api.set('GET /v1/account', { status: 200, json: conta })

async function entrar(page: Page, email: string) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(portal(page)).toBeVisible()
}

test('sem internet, os links de convite e de senha mostram a tela própria e voltam no mesmo endereço', async ({ page, context, site }) => {
  site.api.set('POST /v1/invites/check', { status: 200, json: { email: lia.email, primeiro_acesso: false } })
  await abrirComServiceWorker(page, site)
  for (const [link, campo] of [
    ['convite', 'Crie uma senha'],
    ['nova-senha', /senha/i],
  ] as const) {
    await site.desligar()
    const aba = await context.newPage()
    const endereco = `${site.url}/#${link}/${CODIGO}`
    await aba.goto(endereco)
    await expect(semInternet(aba)).toBeVisible()
    await expect(aba.getByText('Suas vagas aparecem quando a conexão voltar.')).toBeVisible()
    // Ainda sem rede, tentar de novo não sai do lugar.
    await aba.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(semInternet(aba)).toBeVisible()
    await expect(aba).toHaveURL(endereco)

    await site.ligar()
    await aba.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(aba.getByLabel(campo).first()).toBeVisible()
    await expect(aba).toHaveURL(endereco)
    expect(await guardados(aba)).toEqual(SO_A_PAGINA)
    await aba.close()
  }
  expect(JSON.stringify(site.pedidos)).not.toContain(CODIGO)
})

test('sem internet duas vezes no mesmo minuto, a tela ainda não aberta cai na tela própria, e não em branco', async ({ page, site }) => {
  dentro(site)
  await abrirComServiceWorker(page, site)
  for (const tela of ['Candidaturas', 'Perfil']) {
    await expect(portal(page)).toBeVisible()
    await site.desligar()
    await irPara(page, tela)
    await expect(semInternet(page)).toBeVisible()
    await site.ligar()
    await page.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(page.getByRole('heading', { level: 1, name: tela })).toBeVisible()
  }
})

test('entrar, usar, sair e entrar com outra conta só deixa a página sem internet guardada', async ({ page, site }) => {
  site.api.set('POST /v1/invites/check', { status: 200, json: { email: lia.email, primeiro_acesso: false } })
  site.api.set('POST /v1/accounts', { status: 201, json: lia })
  site.api.set('POST /v1/auth/login', { status: 200, json: bia })
  site.api.set('GET /v1/profile', { status: 200, json: SALVO })
  await abrirComServiceWorker(page, site, `/#convite/${CODIGO}`)
  await page.getByLabel('Crie uma senha').fill(SENHA)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  for (const tela of ['Vagas', 'Candidaturas', 'Perfil']) {
    await irPara(page, tela)
    await expect(page.getByRole('heading', { level: 1, name: tela })).toBeVisible()
  }
  await page.getByRole('listitem').getByRole('button', { name: 'Sair' }).click()
  await entrar(page, bia.email)
  await expect(page.getByRole('button', { name: `${bia.email}, abrir menu da conta` })).toBeVisible()

  expect(await guardados(page)).toEqual(SO_A_PAGINA)
  // O código só vai no corpo do pedido: nunca no endereço nem em cabeçalho.
  expect(JSON.stringify(site.pedidos)).not.toContain(CODIGO)
})

test('sem internet, a API falha: nada dela é respondido pelo aparelho', async ({ page, site }) => {
  dentro(site)
  site.api.set('GET /v1/profile', { status: 200, json: SALVO })
  await abrirComServiceWorker(page, site, '/#perfil')
  await expect(page.getByLabel(/^Cidade/)).toHaveValue(SALVO.cidade)
  await site.desligar()
  for (const endereco of ['/v1/profile', '/v1/account']) {
    expect(await page.evaluate((e) => fetch(e).then(String, () => 'falhou'), endereco)).toBe('falhou')
    expect(await page.evaluate(async (e) => (await caches.match(e)) === undefined, endereco)).toBe(true)
  }
  await page.reload()
  await expect(semInternet(page)).toBeVisible()
  expect(await guardados(page)).toEqual(SO_A_PAGINA)
  await site.ligar()
})

for (const { nome, codigo, caches } of [
  {
    nome: 'uma versão nova do service worker troca o cache',
    codigo: readFileSync('public/sw.js', 'utf8').replace(/aplicaai-\w+/, 'aplicaai-versao-nova'),
    caches: ['aplicaai-versao-nova'],
  },
  { nome: 'o sw-desligar.js tira o service worker e o cache', codigo: readFileSync('sw-desligar.js', 'utf8'), caches: [] },
])
  test(`${nome}, sem recarregar nem apagar o que foi escrito, em duas abas`, async ({ page, context, site }) => {
    await abrirComServiceWorker(page, site)
    const outra = await context.newPage()
    await abrirComServiceWorker(outra, site)
    for (const aba of [page, outra]) {
      await aba.getByLabel('E-mail').fill('estou-escrevendo@exemplo.com')
      await aba.evaluate(() => Object.assign(window, { mesmaPagina: true }))
    }
    await publicarServiceWorker(page, site, codigo)
    await expect.poll(() => nomesDosCaches(page)).toEqual(caches)
    if (caches.length === 0) await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
    for (const aba of [page, outra]) {
      await expect(aba.getByLabel('E-mail')).toHaveValue('estou-escrevendo@exemplo.com')
      expect(await aba.evaluate(() => 'mesmaPagina' in window)).toBe(true)
    }
  })

test('uma tela que sumiu na publicação recarrega o app uma vez, sem volta infinita', async ({ page, site }) => {
  dentro(site)
  await page.goto(site.url)
  await expect(page.getByRole('heading', { level: 1, name: 'Vagas' })).toBeVisible()
  site.sumidos = /\/Candidaturas-.*\.js$/
  await irPara(page, 'Candidaturas')
  await expect.poll(() => site.quantos('GET /')).toBe(2)
  // Continua sumida: a segunda falha não recarrega de novo.
  await page.waitForLoadState('networkidle')
  expect(site.quantos('GET /')).toBe(2)
  await expect(page).toHaveURL(/#candidaturas$/)

  site.sumidos = null
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Candidaturas' })).toBeVisible()
})

test('nenhum pedido sai do site, e as duas fontes são as dele', async ({ page, site }) => {
  const fora: string[] = []
  page.on('request', (pedido) => {
    if (!pedido.url().startsWith(`${site.url}/`)) fora.push(pedido.url())
  })
  dentro(site)
  await page.goto(`${site.url}/#perfil`)
  await expect(page.getByLabel(/^Cidade/)).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => [...document.fonts].filter((fonte) => fonte.status === 'loaded').map((fonte) => fonte.family.replaceAll('"', ''))))
    .toEqual(expect.arrayContaining(['Geist', 'Outfit']))
  expect(fora).toEqual([])
})

test.describe('instalar pelo Perfil', () => {
  const fingirStandalone = (page: Page, valor: boolean) =>
    page.addInitScript((standalone) => Object.defineProperty(Navigator.prototype, 'standalone', { value: standalone, configurable: true }), valor)
  async function abrirPerfil(page: Page, site: Site) {
    dentro(site)
    await page.goto(`${site.url}/#perfil`)
    await expect(page.getByLabel(/^Cidade/)).toBeVisible()
  }

  test('quando o navegador oferece, um toque abre a confirmação dele e a linha some', async ({ page, site }) => {
    await abrirPerfil(page, site)
    await expect(linhaDeInstalar(page)).toHaveCount(0)
    await page.evaluate(() => {
      const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
        prompt: async () => Object.assign(window, { confirmou: true }),
      })
      dispatchEvent(evento)
    })
    await linhaDeInstalar(page).getByRole('button', { name: 'Instalar' }).click()
    await expect(linhaDeInstalar(page)).toHaveCount(0)
    expect(await page.evaluate(() => 'confirmou' in window)).toBe(true)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('no navegador do iPhone, abre o passo a passo, que cabe na tela', async ({ page, site }) => {
    await fingirStandalone(page, false)
    await abrirPerfil(page, site)
    const botao = linhaDeInstalar(page).getByRole('button', { name: 'Instalar' })
    await botao.click()
    const passos = page.getByRole('dialog', { name: 'AplicaAi na tela inicial' })
    await expect(passos.locator('[data-rest]')).toBeVisible()
    await expect(passos.getByRole('listitem')).toHaveCount(3)
    const fechar = passos.getByRole('button', { name: 'Fechar' })
    expect(await fechar.boundingBox()).toMatchObject({ width: 44, height: 44 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await fechar.click()
    await expect(passos).toHaveCount(0)
    await expect(botao).toBeFocused()
  })

  test('dentro do app instalado, a linha não aparece', async ({ page, site }) => {
    await fingirStandalone(page, true)
    await abrirPerfil(page, site)
    await expect(linhaDeInstalar(page)).toHaveCount(0)
  })
})

test('nada fica embaixo do recorte nem da barra do aparelho', async ({ page, context, site }, { project }) => {
  test.skip(project.name !== 'android', 'só o Chrome deixa simular a área segura')
  const cdp = await context.newCDPSession(page)
  const recorte = (insets: object) => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets })
  const emPe = { top: 59, bottom: 34, left: 0, right: 0 }
  const deitado = { top: 0, bottom: 21, left: 59, right: 59 }
  const telaEmPe = page.viewportSize() ?? { width: 0, height: 0 }

  // O botão de tema de Entrar, no formulário e no recado, em pé e deitado.
  const tema = page.getByRole('button', { name: /^Usar tema/ })
  await page.goto(site.url)
  for (const recado of [false, true]) {
    if (recado) await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
    await recorte(emPe)
    await expect.poll(async () => (await tema.boundingBox())?.y).toBeGreaterThanOrEqual(59)
    await page.setViewportSize({ width: 852, height: 393 })
    await recorte(deitado)
    await expect.poll(async () => tema.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(852 - 59)
    await page.setViewportSize(telaEmPe)
  }

  await recorte(emPe)
  dentro(site)
  await page.addInitScript(() => localStorage.setItem('aplicaai:tutorial-arrastar', '1'))
  const itens = Array.from({ length: 12 }, (_, n) => vaga(n + 1))
  site.api.set('GET /v1/jobs', { status: 200, json: { itens, total: itens.length, tem_mais: false } })
  site.api.set(`GET /v1/jobs/${idDaVaga(1)}`, { status: 200, json: vaga(1) })
  site.api.set(`POST /v1/jobs/${idDaVaga(1)}/seen`, { status: 204 })
  await page.goto(site.url)
  const caixa = async (seletor: string) => {
    const c = await page.locator(seletor).evaluate((el) => el.getBoundingClientRect().toJSON())
    return c as DOMRect
  }
  const abas = 'nav[aria-label="Abas"]'
  await expect(page.getByText('Cargo 12')).toBeAttached()
  expect((await caixa('header h1')).top).toBeGreaterThanOrEqual(59)
  expect((await caixa(abas)).bottom).toBe(telaEmPe.height - 34)
  // Rolado até o fim, o último cartão para acima das abas.
  await page.locator('main').evaluate((el) => el.scrollTo(0, el.scrollHeight))
  expect((await caixa('main')).bottom).toBeLessThanOrEqual((await caixa(abas)).top)
  expect(await page.locator('#avisos').evaluate((el) => getComputedStyle(el).top)).toBe('59px')
  await page.locator('#avisos').evaluate((el) => el.setAttribute('data-embaixo', 'lista'))
  expect(await page.locator('#avisos').evaluate((el) => getComputedStyle(el).bottom)).toBe(`${88 + 34}px`)

  // Deitado, o recorte fica dos lados.
  await page.setViewportSize({ width: 852, height: 393 })
  await recorte(deitado)
  expect((await caixa('header a')).left).toBeGreaterThanOrEqual(59)
  expect((await caixa(abas)).left).toBe(59)
  expect((await caixa(abas)).right).toBe(852 - 59)
  await page.getByRole('link', { name: 'Cargo 1', exact: true }).click()
  await expect.poll(async () => (await page.getByRole('button', { name: 'Voltar para Vagas' }).boundingBox())?.x).toBeGreaterThanOrEqual(59)
})
