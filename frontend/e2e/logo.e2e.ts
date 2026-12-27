import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, simular, simularCandidaturas, simularPerfil, simularVagas, test, tutorialVisto, vaga } from './api'
import { test as comSite } from './site'

const conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const semSessao = { status: 401, json: { status: 401, detail: 'Entre para continuar.', codigo: 'sem_sessao' } }

declare global {
  interface Window {
    /** Onde cada animação à vista começou: "portal" ou "acesso". */
    comecos: string[]
  }
}

const animacao = (page: Page) => page.locator('img[src^="/assets/logo-animada.svg"]')
/** A do menu lateral ou a do topo, a que couber na tela. */
const logoDoPortal = (page: Page) => page.locator('aside, header').locator('img[src^="data:image/svg+xml"]').filter({ visible: true })
const comecos = (page: Page) => page.evaluate(() => window.comecos)
const irPara = async (page: Page, tela: string) => {
  await page
    .getByRole('navigation', { name: /^(Principal|Abas)$/ })
    .getByRole('link', { name: tela })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: tela })).toBeVisible()
}

/** Anota cada começo. Olhar a tela na hora certa falharia num computador lento: a animação só dura 2,4 s. */
async function anotar(page: Page) {
  await page.addInitScript(() => {
    window.comecos = []
    const anotarSeAparecer = ({ target }: Event) => {
      if (!(target instanceof HTMLImageElement) || !target.src.includes('/logo-animada.svg')) return
      const onde = target.closest('aside, header') ? 'portal' : 'acesso'
      // Quadro a quadro, até ela sair: o React só mostra a imagem um pouco depois que ela chega.
      const olhar = () => {
        if (target.checkVisibility({ visibilityProperty: true })) window.comecos.push(onde)
        else if (target.isConnected) requestAnimationFrame(olhar)
      }
      olhar()
    }
    document.addEventListener('load', anotarSeAparecer, true)
  })
}

async function simularTudo(page: Page) {
  await anotar(page)
  await tutorialVisto(page)
  await simularPerfil(page)
  await simularVagas(page, [vaga(1)])
  await simularCandidaturas(page)
}

test('quem já está na conta vê a animação no portal, e de novo só ao recarregar', async ({ page }) => {
  await simularTudo(page)
  // A conta só chega depois que a animação do "Carregando..." começou: é ela que não pode gastar a do portal.
  await page.route('**/v1/account', async (rota) => {
    await expect.poll(() => comecos(page)).toContain('acesso')
    await rota.fulfill({ status: 200, json: conta })
  })
  await page.goto('/#vagas')

  for (const abertura of ['abrir', 'recarregar']) {
    if (abertura === 'recarregar') await page.reload()
    await expect.poll(() => comecos(page), abertura).toEqual(['acesso', 'portal'])
    await expect(animacao(page), abertura).toHaveCount(0)
    await expect(logoDoPortal(page), abertura).toHaveCount(1)
  }
})

test('depois do fim, trocar de tela, sair e entrar não repete', async ({ page }) => {
  await simularTudo(page)
  await simular(page, '/v1/account', { status: 200, json: conta })
  await simular(page, '/v1/auth/logout', { status: 204 })
  await simular(page, '/v1/auth/login', { status: 200, json: conta })
  await page.goto('/#vagas')
  await expect.poll(() => comecos(page)).toContain('portal')
  await expect(animacao(page)).toHaveCount(0)
  const antes = await comecos(page)

  await irPara(page, 'Perfil')
  await irPara(page, 'Vagas')
  await irPara(page, 'Perfil')
  await page.getByRole('listitem').getByRole('button', { name: 'Sair' }).click()
  await page.getByLabel('E-mail').fill(conta.email)
  await page.getByLabel('Senha', { exact: true }).fill('senha de exemplo')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(logoDoPortal(page)).toHaveCount(1)

  await expect(animacao(page)).toHaveCount(0)
  expect(await comecos(page)).toEqual(antes)
})

test('em Entrar, anima ao abrir, e "Esqueci minha senha" não repete', async ({ page }) => {
  await anotar(page)
  await simular(page, '/v1/account', semSessao)
  await page.goto('/')
  await expect.poll(() => comecos(page)).toContain('acesso')
  await expect(page.getByLabel('E-mail')).toBeVisible()
  await expect(animacao(page)).toHaveCount(0)
  const antes = await comecos(page)

  await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
  await expect(page.getByLabel('E-mail')).toHaveCount(0)
  await expect(animacao(page)).toHaveCount(0)
  expect(await comecos(page)).toEqual(antes)
})

test('com "reduzir movimento", a logo fica sempre parada', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await simularTudo(page)
  await simular(page, '/v1/account', { status: 200, json: conta })
  const chegou = page.waitForResponse(/logo-animada\.svg/)
  await page.goto('/#vagas')
  await chegou
  await expect(logoDoPortal(page)).toHaveCount(1)
  // Some no fim, como sempre. Até lá, nenhuma apareceu.
  await expect(animacao(page)).toHaveCount(0)
  expect(await comecos(page)).toEqual([])
})

comSite('com o app aberto e sem internet, a logo do recado continua carregada', async ({ page, context, site }) => {
  // No site montado, como no app instalado: o servidor do teste não liga o service worker.
  site.api.set('GET /v1/account', { status: 200, json: conta })
  site.api.set('GET /v1/jobs', { status: 200, json: { itens: [vaga(1)], total: 1, tem_mais: false } })
  await tutorialVisto(page)
  await page.goto(`${site.url}/#vagas`)
  // Com ele no comando, o Safari pediria a logo de novo se ela viesse por endereço.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await expect(page.getByRole('link', { name: 'Cargo 1', exact: true })).toBeVisible()
  await context.setOffline(true)
  await site.desligar()
  await page.getByRole('radio', { name: /^Com nota/ }).click()

  await expect(page.getByRole('heading', { name: 'Você está sem internet' })).toBeVisible()
  const logo = page.getByRole('main').locator('img[src^="data:image/svg+xml"]')
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
})

test.describe('ícones', () => {
  test.beforeEach(({ browserName }, { project }) => {
    test.skip(project.name !== 'computador', `os arquivos são os mesmos em todo aparelho (${browserName})`)
  })

  const ler = (nome: string) => readFileSync(`public/assets/${nome}`)
  const ico = ler('favicon.ico')
  const doIco = Array.from({ length: ico.readUInt16LE(4) }, (_, n) => {
    const inicio = ico.readUInt32LE(6 + 16 * n + 12)
    return { nome: `favicon.ico, ${ico[6 + 16 * n]}px`, lado: ico[6 + 16 * n], png: ico.subarray(inicio, inicio + ico.readUInt32LE(6 + 16 * n + 8)) }
  })
  const imagens = [
    ...doIco,
    { nome: 'icon-192.png', lado: 192, png: ler('icon-192.png') },
    { nome: 'icon-512.png', lado: 512, png: ler('icon-512.png') },
    { nome: 'apple-touch-icon.png', lado: 180, png: ler('apple-touch-icon.png') },
    { nome: 'icon-maskable-512.png', lado: 512, png: ler('icon-maskable-512.png') },
  ]
  /** A cor em um ponto (de 0 a 1) e a maior distância do centro, também de 0 a 1, onde ainda há desenho forte. */
  const medir = (page: Page, png: Buffer) =>
    page.evaluate(
      async (endereco) => {
        const img = Object.assign(new Image(), { src: endereco })
        await img.decode()
        const { naturalWidth: lado } = img
        const tela = Object.assign(document.createElement('canvas'), { width: lado, height: lado }).getContext('2d') as CanvasRenderingContext2D
        tela.drawImage(img, 0, 0)
        const cor = (x: number, y: number) => [...tela.getImageData(Math.floor(x * lado), Math.floor(y * lado), 1, 1).data]
        const { data } = tela.getImageData(0, 0, lado, lado)
        let alcance = 0
        for (let i = 0; i < lado * lado; i++)
          if ((data[i * 4 + 1] as number) > 200)
            alcance = Math.max(alcance, Math.hypot((i % lado) + 0.5 - lado / 2, Math.floor(i / lado) + 0.5 - lado / 2) / lado)
        return { lado, bloco: cor(0.5, 0.05), rosto: cor(0.49, 0.67), alcance }
      },
      `data:image/png;base64,${png.toString('base64')}`,
    )

  test('todos têm o robozinho ciano no bloco preto, no tamanho certo', async ({ page }) => {
    expect(doIco.map(({ lado }) => lado)).toEqual([16, 32, 48])
    for (const { nome, lado, png } of imagens) {
      const medida = await medir(page, png)
      expect(medida.lado, nome).toBe(lado)
      // O ícone antigo era ciano neste ponto.
      expect(medida.bloco, nome).toEqual([17, 17, 17, 255])
      const [vermelho, verde, azul] = medida.rosto as [number, number, number]
      expect(vermelho, nome).toBeLessThan(100)
      expect(Math.min(verde, azul), nome).toBeGreaterThan(200)
    }
  })

  test('no Android, o corte em círculo não pega o robozinho', async ({ page }) => {
    // O aparelho só garante o círculo de raio 40%.
    expect((await medir(page, ler('icon-maskable-512.png'))).alcance).toBeLessThanOrEqual(0.4)
  })
})
