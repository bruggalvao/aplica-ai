import type { CDPSession, Page } from '@playwright/test'
import { expect, idDaVaga, simular, simularVagas, test, tutorialVisto, vaga } from './api'

const conta = { id: '1', email: 'lia@exemplo.com', dono: false, criada_em: '2026-12-22T00:00:00Z' }
const outra = { ...conta, id: '2', email: 'rui@exemplo.com' }
const VAGAS = Array.from({ length: 12 }, (_, i) => vaga(i + 1, { nova: i === 0, favorita: i === 2 }))

/** No projeto do computador, repetir estes testes só repetiria o motor do Android. */
const soNoCelular = () => test.skip(({ isMobile }) => !isMobile, 'só no celular')
/** O navegador toma o gesto, e o cartão volta. */
const interromper = (page: Page) =>
  page.evaluate(() => dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7, isPrimary: true, pointerType: 'touch' })))
const cartao = (page: Page, n: number) => page.getByRole('link', { name: `Cargo ${n}`, exact: true })
const oCartao = (page: Page, n: number) => page.locator('main li').filter({ has: page.locator(`[data-vaga="${idDaVaga(n)}"]`) })
const aviso = (page: Page) => page.locator('#avisos')
const desfazer = (page: Page) => aviso(page).getByRole('button', { name: 'Desfazer' })
const todas = (page: Page) => page.locator('main [role="radio"]').nth(1)
const tutorial = (page: Page) => page.getByRole('dialog', { name: 'Arraste para escolher' })
const entendi = (page: Page) => tutorial(page).getByRole('button', { name: 'Entendi' })
/** Onde o cartão está em relação ao lugar dele, em pixels. */
const deslocado = (page: Page, n: number) =>
  oCartao(page, n).evaluate((li) => Math.round((li.lastElementChild as HTMLElement).getBoundingClientRect().left - li.getBoundingClientRect().left))
const noLugar = (page: Page, n: number) => expect.poll(() => deslocado(page, n)).toBe(0)
/** O bastante para uma marca indevida chegar à API simulada. */
const darTempo = (page: Page) => page.waitForTimeout(500)

async function abrir(page: Page, vagas = VAGAS) {
  await simular(page, '/v1/account', { status: 200, json: conta })
  const guardado = await simularVagas(page, vagas)
  await page.goto('/#vagas')
  return guardado
}
/** Entra com uma conta e devolve como trocar por outra, como se outra aba tivesse entrado. */
async function abrirComTroca(page: Page) {
  let dentro = conta
  await page.route('**/v1/account', (rota) => rota.fulfill({ status: 200, json: dentro }))
  const guardado = await simularVagas(page, VAGAS)
  await page.goto('/#vagas')
  const trocar = async (nova: typeof conta) => {
    dentro = nova
    const chegou = page.waitForResponse('**/v1/account')
    await page.evaluate((id) => new BroadcastChannel('aplicaai:conta').postMessage(id), nova.id)
    await chegou
  }
  return { guardado, trocar }
}
async function abrirLista(page: Page, vagas = VAGAS) {
  await tutorialVisto(page)
  const guardado = await abrir(page, vagas)
  await expect(cartao(page, 1)).toBeVisible()
  return guardado
}

type Gesto = {
  /** Quanto o dedo anda, em pixels. Vários valores são paradas seguidas, contadas do começo. */
  dx: number | number[]
  dy?: number
  /** Onde o dedo encosta. */
  de?: number
  rapido?: boolean
  /** O dedo fica parado antes de soltar. O gesto lento sempre para. */
  parado?: boolean
  tipo?: string
  fim?: 'pointerup' | 'pointercancel' | 'nenhum'
  /** O toque que o navegador manda depois de soltar. */
  comClique?: boolean
  segundoDedo?: boolean
}
/** O dedo no cartão, com eventos criados na página. O navegador não disputa a rolagem aqui. */
const arrastar = (page: Page, n: number, gesto: Gesto) =>
  cartao(page, n).evaluate(
    async (link, { dx, dy = 0, de, rapido = false, parado = !rapido, tipo = 'touch', fim = 'pointerup', comClique = false, segundoDedo = false }) => {
      const caixa = (link.closest('li') as HTMLElement).getBoundingClientRect()
      const x0 = de ?? caixa.left + caixa.width / 2
      const y0 = caixa.top + 20
      const quadro = () => new Promise((pronto) => requestAnimationFrame(pronto))
      const esperar = (ms: number) => new Promise((pronto) => setTimeout(pronto, ms))
      const mandar = (nome: string, x: number, y: number, pointerId = 7) =>
        link.dispatchEvent(
          new PointerEvent(nome, {
            bubbles: true,
            cancelable: true,
            pointerType: tipo,
            pointerId,
            isPrimary: pointerId === 7,
            clientX: x0 + x,
            clientY: y0 + y,
          }),
        )
      mandar('pointerdown', 0, 0)
      let x = 0
      for (const parada of [dx].flat()) {
        const de = x
        // O rápido corre em uma tarefa só: a demora do computador não o deixa lento.
        const passos = rapido ? 1 : 12
        for (let i = 1; i <= passos; i++) {
          await (rapido ? Promise.resolve() : quadro())
          for (const ate = performance.now() + (rapido ? 40 : 0); performance.now() < ate; );
          x = de + ((parada - de) * i) / passos
          mandar('pointermove', x, (dy * i) / passos)
        }
      }
      if (parado) await esperar(150)
      if (segundoDedo) {
        mandar('pointerdown', -40, 30, 8)
        await quadro()
        mandar('pointerup', -40, 30, 8)
      }
      if (fim !== 'nenhum') mandar(fim, x, dy)
      if (comClique) link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x0 + x, clientY: y0 }))
      await quadro()
    },
    gesto,
  )

test.describe('no celular', () => {
  soNoCelular()

  test('para a direita favorita: o cartão volta, a etiqueta aparece, "Nova" fica, e "Desfazer" funciona', async ({ page }) => {
    const guardado = await abrirLista(page)
    await arrastar(page, 1, { dx: 130, comClique: true })
    await expect(aviso(page)).toContainText('Vaga favoritada')
    await noLugar(page, 1)
    await expect(oCartao(page, 1).locator('article')).toContainText('Favorita')
    await expect(oCartao(page, 1).locator('article')).toContainText('Nova')
    await expect(page).toHaveURL(/#vagas$/)
    expect(guardado.vistas).toEqual([])
    await desfazer(page).click()
    await expect.poll(() => guardado.marcas).toEqual(['PUT favorite 1', 'DELETE favorite 1'])
    await expect(oCartao(page, 1).locator('article')).not.toContainText('Favorita')
  })

  test('para a esquerda descarta: o cartão sai, e "Desfazer" o devolve ao mesmo lugar, inteiro e com o foco', async ({ page }) => {
    const guardado = await abrirLista(page)
    const antes = await oCartao(page, 2).boundingBox()
    await arrastar(page, 2, { dx: -130, comClique: true })
    await expect(aviso(page)).toContainText('Vaga descartada')
    await expect(oCartao(page, 2)).toHaveCount(0)
    await expect(todas(page)).toHaveText('Todas 11')
    await expect(page).toHaveURL(/#vagas$/)
    await desfazer(page).click()
    await expect(page.locator('main li').nth(1)).toContainText('Cargo 2')
    await expect(cartao(page, 2)).toBeFocused()
    expect(await oCartao(page, 2).boundingBox()).toEqual(antes)
    await noLugar(page, 2)
    await expect.poll(() => guardado.marcas).toEqual(['PUT discard 2', 'DELETE discard 2'])
  })

  test('antes do limite, na borda, desistindo ou parando o dedo: o cartão volta e nada muda', async ({ page }) => {
    const guardado = await abrirLista(page)
    const largura = page.viewportSize()?.width ?? 0
    const gestos: Gesto[] = [
      { dx: 100 },
      { dx: -100 },
      { dx: 200, de: 20 },
      { dx: -200, de: largura - 20 },
      // Foi longe e voltou.
      { dx: [-160, -20] },
      // Correu e parou: já não é um gesto rápido.
      { dx: -70, rapido: true, parado: true },
      { dx: 30, rapido: true },
      // Rolando na vertical, o dedo também anda de lado.
      { dx: -150, dy: 300 },
    ]
    for (const gesto of gestos) {
      await arrastar(page, 2, gesto)
      await noLugar(page, 2)
    }
    await darTempo(page)
    expect(guardado.marcas).toEqual([])
    await expect(aviso(page)).not.toContainText('Vaga')
  })

  test('gesto rápido vale com menos distância', async ({ page }) => {
    const guardado = await abrirLista(page)
    await arrastar(page, 1, { dx: 70, rapido: true })
    await expect(aviso(page)).toContainText('Vaga favoritada')
    await arrastar(page, 2, { dx: -70, rapido: true })
    await expect(aviso(page)).toContainText('Vaga descartada')
    await expect.poll(() => guardado.marcas).toEqual(['PUT favorite 1', 'PUT discard 2'])
  })

  test('quando o navegador assume a rolagem, o gesto não marca, por mais longe que tenha ido', async ({ page }) => {
    const guardado = await abrirLista(page)
    for (const dx of [-200, 200]) {
      await arrastar(page, 2, { dx, rapido: true, fim: 'pointercancel' })
      await noLugar(page, 2)
    }
    await darTempo(page)
    expect(guardado.marcas).toEqual([])
  })

  test('um segundo dedo não conclui o gesto do primeiro', async ({ page }) => {
    const guardado = await abrirLista(page)
    await arrastar(page, 2, { dx: -200, segundoDedo: true, fim: 'nenhum' })
    await darTempo(page)
    expect(guardado.marcas).toEqual([])
    expect(await deslocado(page, 2)).toBe(-200)
  })

  test('o toque de um dedo que treme abre a vaga, e o clique no fim de um arraste não', async ({ page }) => {
    await abrirLista(page)
    await arrastar(page, 2, { dx: 60, comClique: true })
    await noLugar(page, 2)
    await expect(page).toHaveURL(/#vagas$/)
    await arrastar(page, 2, { dx: 13, comClique: true })
    await expect(page).toHaveURL(new RegExp(`#vagas/${idDaVaga(2)}$`))
  })

  test('mouse e caneta não arrastam', async ({ page }) => {
    const guardado = await abrirLista(page)
    for (const tipo of ['mouse', 'pen']) await arrastar(page, 2, { dx: -200, tipo })
    await darTempo(page)
    expect(guardado.marcas).toEqual([])
  })

  test('a faixa diz o que vai acontecer', async ({ page }) => {
    await abrirLista(page)
    const faixa = (n: number, texto: string) => oCartao(page, n).locator('> [aria-hidden]').getByText(texto, { exact: true })
    await expect(faixa(2, 'Favoritar')).toBeHidden()
    await expect(faixa(2, 'Descartar')).toBeHidden()
    await arrastar(page, 2, { dx: 60, fim: 'nenhum' })
    await expect(faixa(2, 'Favoritar')).toBeVisible()
    await expect(faixa(2, 'Descartar')).toBeHidden()
    await interromper(page)
    await noLugar(page, 2)
    await arrastar(page, 2, { dx: -60, fim: 'nenhum' })
    await expect(faixa(2, 'Descartar')).toBeVisible()
    await expect(faixa(2, 'Favoritar')).toBeHidden()
  })

  test('na que já é favorita, a direita diz "Favorita", volta e não pede nada', async ({ page }) => {
    const guardado = await abrirLista(page)
    const faixa = oCartao(page, 3).locator('> [aria-hidden]').getByText('Favorita', { exact: true })
    await arrastar(page, 3, { dx: 150, fim: 'nenhum' })
    await expect(faixa).toBeVisible()
    await page.reload()
    await arrastar(page, 3, { dx: 150 })
    await noLugar(page, 3)
    await darTempo(page)
    expect(guardado.marcas).toEqual([])
    await expect(oCartao(page, 3).locator('article')).toContainText('Favorita')
  })

  test('o cartão que está saindo não aceita mais toque nem foco', async ({ page }) => {
    await abrirLista(page)
    const travou = oCartao(page, 2).evaluate(
      (li) =>
        new Promise<boolean>((pronto) => {
          new MutationObserver(() => pronto((li as HTMLElement).inert && li.isConnected)).observe(li, { attributeFilter: ['inert'] })
        }),
    )
    await arrastar(page, 2, { dx: -150 })
    expect(await travou).toBe(true)
  })

  test('se a API recusar, mesmo com o cartão ainda saindo, ele volta inteiro e a pessoa é avisada', async ({ page }) => {
    await abrirLista(page)
    const antes = await oCartao(page, 2).boundingBox()
    // Mais rápida que a simulação comum: a recusa chega no meio da saída, que dura 200 ms.
    await page.route('**/v1/jobs/*/discard', async (rota) => {
      await new Promise((pronto) => setTimeout(pronto, 60))
      return rota.fulfill({ status: 500, json: {} })
    })
    await arrastar(page, 2, { dx: -150 })
    await expect(aviso(page)).toContainText('Não deu para descartar. Tente de novo.')
    await expect(oCartao(page, 2)).toHaveCount(1)
    await noLugar(page, 2)
    await expect.poll(() => oCartao(page, 2).boundingBox()).toEqual(antes)
    await cartao(page, 2).click()
    await expect(page.getByRole('article', { name: 'Vaga aberta' })).toBeVisible()
  })

  test('sem internet o cartão volta, e a pessoa é avisada', async ({ page, context }) => {
    const guardado = await abrirLista(page)
    await context.setOffline(true)
    // Já é favorita: não havia nada a salvar, e não há o que avisar.
    await arrastar(page, 3, { dx: 150 })
    await noLugar(page, 3)
    await expect(aviso(page)).not.toContainText('sem internet')
    for (const dx of [-150, 150]) {
      await arrastar(page, 2, { dx })
      await expect(aviso(page)).toContainText('Você está sem internet. Nada mudou.')
      await noLugar(page, 2)
    }
    await context.setOffline(false)
    expect(guardado.marcas).toEqual([])
  })

  test('a conta muda com o dedo no cartão: soltar não marca na conta nova', async ({ page }) => {
    await tutorialVisto(page)
    const { guardado, trocar } = await abrirComTroca(page)
    await arrastar(page, 2, { dx: -200, fim: 'nenhum' })
    await trocar(outra)
    await expect.poll(() => deslocado(page, 2)).toBe(0)
    await page.evaluate(() => dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, isPrimary: true, pointerType: 'touch', clientX: 1, clientY: 200 })))
    await darTempo(page)
    expect(guardado.marcas).toEqual([])
    await expect(cartao(page, 2)).toBeVisible()
  })

  test('com "reduzir movimento", favorita e descarta sem animação', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const guardado = await abrirLista(page)
    await arrastar(page, 1, { dx: 130 })
    await noLugar(page, 1)
    await arrastar(page, 2, { dx: -130 })
    await expect(oCartao(page, 2)).toHaveCount(0)
    await expect.poll(() => guardado.marcas).toEqual(['PUT favorite 1', 'PUT discard 2'])
  })
})

test.describe('com toque de verdade', () => {
  soNoCelular()
  // O Playwright não sabe mandar um arraste de dedo ao WebKit.
  test.skip(({ browserName }) => browserName !== 'chromium', 'só o Chrome aceita toque de verdade no teste')

  type Ponto = { x: number; y: number }
  async function tocar(cdp: CDPSession, de: Ponto, para: Ponto, passos = 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [de] })
    for (let i = 1; i <= passos; i++) {
      const touchPoints = [{ x: de.x + ((para.x - de.x) * i) / passos, y: de.y + ((para.y - de.y) * i) / passos }]
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const meio = async (page: Page, n: number) => {
    const caixa = await oCartao(page, n).boundingBox()
    if (!caixa) throw new Error('sem cartão')
    return { x: caixa.x + caixa.width / 2, y: caixa.y + 30 }
  }

  test('rolar na vertical e na diagonal rola a lista e não marca', async ({ page, context }) => {
    const guardado = await abrirLista(page)
    const cdp = await context.newCDPSession(page)
    const rolagem = () => page.locator('main').evaluate((main) => main.scrollTop)
    for (const dx of [0, -90, 90]) {
      await page.locator('main').evaluate((main) => main.scrollTo(0, 0))
      const de = await meio(page, 3)
      await tocar(cdp, de, { x: de.x + dx, y: de.y - 250 })
      await expect.poll(rolagem).toBeGreaterThan(100)
    }
    await darTempo(page)
    expect(guardado.marcas).toEqual([])
    await expect(page).toHaveURL(/#vagas$/)
  })

  test('arrastar de lado marca sem abrir a vaga, também começando em "Candidatar"', async ({ page, context }) => {
    const guardado = await abrirLista(page)
    const cdp = await context.newCDPSession(page)
    const de = await meio(page, 1)
    await tocar(cdp, de, { x: de.x + 150, y: de.y + 5 })
    await expect(aviso(page)).toContainText('Vaga favoritada')
    const candidatar = await page.getByRole('link', { name: 'Candidatar: Cargo 2, abre o site da vaga' }).boundingBox()
    if (!candidatar) throw new Error('sem botão')
    const botao = { x: candidatar.x + candidatar.width / 2, y: candidatar.y + 20 }
    await tocar(cdp, botao, { x: botao.x - 150, y: botao.y })
    await expect(aviso(page)).toContainText('Vaga descartada')
    await expect.poll(() => guardado.marcas).toEqual(['PUT favorite 1', 'PUT discard 2'])
    await darTempo(page)
    expect(context.pages()).toHaveLength(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/#vagas$/)
  })

  for (const tremida of [5, 9, 13])
    test(`o toque de um dedo que treme ${tremida} px ainda abre a vaga`, async ({ page, context }) => {
      await abrirLista(page)
      const cdp = await context.newCDPSession(page)
      const de = await meio(page, 2)
      await tocar(cdp, de, { x: de.x + tremida, y: de.y }, 2)
      await expect(page).toHaveURL(new RegExp(`#vagas/${idDaVaga(2)}$`))
    })
})

test.describe('tutorial', () => {
  const marca = (page: Page) => page.evaluate(() => localStorage.getItem('aplicaai:tutorial-arrastar'))
  /** A janela ignora o fechamento no primeiro meio segundo. */
  const passarDoToqueDuplo = (page: Page) => page.waitForTimeout(600)

  test('no computador não aparece, e arrastar com o mouse não marca', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const guardado = await abrir(page)
    await expect(cartao(page, 2)).toBeVisible()
    await arrastar(page, 2, { dx: -200, tipo: 'mouse' })
    await arrastar(page, 2, { dx: -200 })
    await darTempo(page)
    await expect(tutorial(page)).toHaveCount(0)
    expect(guardado.marcas).toEqual([])
    expect(await marca(page)).toBeNull()
  })

  test.describe('no celular', () => {
    soNoCelular()

    const FECHAR: Record<string, (page: Page) => Promise<unknown>> = {
      'em "Entendi"': (page) => entendi(page).click(),
      'tocando fora': (page) => page.mouse.click(100, 20),
      'com Esc': (page) => page.keyboard.press('Escape'),
    }
    for (const [como, fechar] of Object.entries(FECHAR))
      test(`fecha ${como} e não volta naquele aparelho`, async ({ page }) => {
        await abrir(page)
        await expect(entendi(page)).toBeFocused()
        await passarDoToqueDuplo(page)
        expect(await marca(page)).toBeNull()
        await fechar(page)
        await expect(tutorial(page)).toHaveCount(0)
        expect(await marca(page)).toBe('1')
        await expect(page).toHaveURL(/#vagas$/)
        await page.reload()
        await expect(cartao(page, 1)).toBeVisible()
        await darTempo(page)
        await expect(tutorial(page)).toHaveCount(0)
      })

    test('toque duplo em "Entendi" não abre a vaga que está embaixo', async ({ page }) => {
      // Sem animação a janela some na hora, e o segundo toque chega à lista.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await abrir(page)
      await expect(entendi(page)).toBeVisible()
      await passarDoToqueDuplo(page)
      await entendi(page).dblclick()
      await expect(tutorial(page)).toHaveCount(0)
      await darTempo(page)
      await expect(page).toHaveURL(/#vagas$/)
    })

    test('sem vaga na lista espera sem se gastar', async ({ page }) => {
      await abrir(page, [])
      await expect(page.getByRole('heading', { name: 'Ainda não há vagas.' })).toBeVisible()
      await darTempo(page)
      await expect(tutorial(page)).toHaveCount(0)
      expect(await marca(page)).toBeNull()
    })

    test('com a vaga aberta pelo endereço espera, e aparece ao voltar à lista', async ({ page }) => {
      await simular(page, '/v1/account', { status: 200, json: conta })
      await simularVagas(page, VAGAS)
      await page.goto(`/#vagas/${idDaVaga(2)}`)
      await expect(page.getByText('Descrição 2')).toBeVisible()
      await darTempo(page)
      await expect(tutorial(page)).toHaveCount(0)
      await page.getByRole('button', { name: 'Voltar para Vagas' }).click()
      await expect(tutorial(page)).toBeVisible()
    })

    test('a conta muda com ele aberto: não conta como visto e aparece para a próxima; depois de visto, não aparece para mais ninguém', async ({ page }) => {
      const { trocar } = await abrirComTroca(page)
      await expect(tutorial(page)).toBeVisible()
      await trocar(outra)
      await expect(tutorial(page)).toBeVisible()
      expect(await marca(page)).toBeNull()
      await passarDoToqueDuplo(page)
      await entendi(page).click()
      await expect(tutorial(page)).toHaveCount(0)
      await trocar(conta)
      await expect(cartao(page, 1)).toBeVisible()
      await darTempo(page)
      await expect(tutorial(page)).toHaveCount(0)
    })

    test('com o celular deitado, o título e "Entendi" aparecem juntos', async ({ page }) => {
      await page.setViewportSize({ width: 844, height: 390 })
      await abrir(page)
      await expect(entendi(page)).toBeFocused()
      await expect(tutorial(page).getByRole('heading')).toBeInViewport({ ratio: 1 })
      await expect(entendi(page)).toBeInViewport({ ratio: 1 })
      await passarDoToqueDuplo(page)
      await entendi(page).click()
      await expect(tutorial(page)).toHaveCount(0)
    })

    for (const largura of [320, 360, 390])
      test(`em ${largura} px, a faixa e o tutorial cabem nos dois temas`, async ({ page }) => {
        const nosDoisTemas = async (conferir: () => Promise<void>) => {
          for (const colorScheme of ['light', 'dark'] as const) {
            await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
            await conferir()
          }
        }
        await page.setViewportSize({ width: largura, height: 640 })
        await abrir(page)
        await expect(tutorial(page)).toBeVisible()
        await passarDoToqueDuplo(page)
        await nosDoisTemas(async () => {
          const sobra = await tutorial(page).evaluate((janela) =>
            // A caixa do diálogo tem 4 px de folga de propósito: conta o que está dentro dela.
            [...janela.querySelectorAll('.grid, .grid *')]
              .filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible')
              .map((e) => e.className),
          )
          expect(sobra).toEqual([])
          const alvo = await entendi(page).boundingBox()
          expect(alvo?.height).toBeGreaterThanOrEqual(44)
          expect((alvo?.y ?? 0) + (alvo?.height ?? 0)).toBeLessThanOrEqual(640)
        })
        await entendi(page).click()
        await expect(tutorial(page)).toHaveCount(0)
        for (const [dx, texto] of [
          [110, 'Favoritar'],
          [-110, 'Descartar'],
        ] as const) {
          await arrastar(page, 2, { dx, fim: 'nenhum' })
          await nosDoisTemas(async () => {
            const rotulo = await oCartao(page, 2).locator('> [aria-hidden]').getByText(texto, { exact: true }).boundingBox()
            const li = await oCartao(page, 2).boundingBox()
            if (!rotulo || !li) throw new Error('sem faixa')
            // O rótulo inteiro aparece no espaço que o cartão abriu.
            expect(dx > 0 ? rotulo.x + rotulo.width : li.x + li.width - rotulo.x).toBeLessThanOrEqual(dx > 0 ? li.x + 110 : 110)
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
          })
          await interromper(page)
          await noLugar(page, 2)
        }
      })
  })
})
