import type { Locator, Page } from '@playwright/test'
import { expect, idDaVaga, simular, simularCandidaturas, simularVagas, test, tutorialVisto, vaga } from './api'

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

const CSS: Record<string, string> = {
  igual: '',
  geometrico: '*{text-rendering:geometricPrecision !important}',
  semKerning: '*{font-kerning:none !important}',
  sistema: '*{font-family:sans-serif !important}',
  google: 'GOOGLE',
}
test('TEMPORARIO medir', async ({ page }, { project }) => {
  test.skip(project.name !== 'android')
  const saida: string[] = []
  for (const [nome, css] of Object.entries(CSS)) {
    await page.goto('about:blank')
    await page.setViewportSize({ width: 412, height: 839 })
    await abrir(page)
    await expect(page.locator('main article').nth(5)).toBeAttached()
    const r = await page.evaluate(async (regra) => {
      let texto = regra
      if (regra === 'GOOGLE') {
        const css = await (await fetch('https://fonts.googleapis.com/css2?family=Geist:wght@400..600&display=swap')).text()
        texto = `${css.replaceAll("'Geist'", "'GeistG'")} *{font-family:GeistG !important}`
      }
      const estilo = document.createElement('style')
      estilo.textContent = texto
      document.head.append(estilo)
      await new Promise((r) => setTimeout(r, 1500))
      await document.fonts.ready
      const medir = (e: Element) => {
        const alcance = document.createRange()
        alcance.selectNodeContents(e)
        const caixa = e.getBoundingClientRect()
        const linhas = [...alcance.getClientRects()].map((l) => +(l.right - caixa.right).toFixed(3))
        return { d: Math.max(e.scrollWidth - e.clientWidth, caixa.right - innerWidth), t: e.tagName, c: String(e.getAttribute('class')).slice(0, 90), x: (e.textContent ?? '').slice(0, 30), cw: e.clientWidth, sw: e.scrollWidth, w: caixa.width, l: caixa.left, maiorLinha: Math.max(...linhas) }
      }
      return {
        fontes: [...document.fonts].map((f) => `${f.family} ${f.status}`).join(),
        passam: [...document.querySelectorAll('header, main, main article, main article *')].filter((e) => e.clientWidth > 0 && !e.classList.contains('sr-only')).map(medir).filter((m) => m.d > 0),
      }
    }, css)
    saida.push(`${nome}: ${JSON.stringify(r)}`)
  }
  throw new Error(`MEDIDAS\n${saida.join('\n')}`)
})
