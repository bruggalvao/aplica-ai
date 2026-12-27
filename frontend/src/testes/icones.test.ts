import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const PUBLICO = 'public'
const MARCA = '../design/marca'
/** Os degradês do robozinho. */
const DESENHO = ['ic-metal', 'ic-luz', 'ic-halo', 'ic-reflexo']
const pagina = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')
const links = [...pagina.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')].map(
  (link) => link.getAttribute('href') ?? '',
)

describe('ícones do site', () => {
  it('o logo é o robozinho, igual à fonte em design/marca', () => {
    // O logo.svg tem duas cópias: a do ícone da aba e a que vai dentro do código, para existir sem internet.
    for (const copia of [join(PUBLICO, 'assets', 'logo.svg'), join(PUBLICO, 'assets', 'logo-animada.svg'), join('src', 'componentes', 'logo.svg')]) {
      const svg = readFileSync(copia, 'utf8')
      expect(svg, copia).toBe(readFileSync(join(MARCA, basename(copia)), 'utf8'))
      expect(svg, copia).toContain('aria-label="AplicaAi"')
    }
    const logo = readFileSync(join(PUBLICO, 'assets', 'logo.svg'), 'utf8')
    for (const id of DESENHO) expect(logo).toContain(`id="${id}"`)
  })

  it('a tela sem internet traz o robozinho inteiro, sem id repetido', () => {
    const tela = new DOMParser().parseFromString(readFileSync(join(PUBLICO, 'sem-internet.html'), 'utf8'), 'text/html')
    const ids = [...tela.querySelectorAll('[id]')].map(({ id }) => id)
    expect(ids.sort()).toEqual([...DESENHO].sort())
  })

  it('a logo antiga não volta', () => {
    const arquivos = ['src', PUBLICO, MARCA].flatMap((pasta) =>
      readdirSync(pasta, { recursive: true, withFileTypes: true })
        .filter((item) => item.isFile())
        .map((item) => join(item.parentPath, item.name)),
    )
    const conferidos = [...arquivos.filter((arquivo) => !arquivo.startsWith(join('src', 'testes'))), '../docs/DESIGN.md']
    expect(conferidos.length).toBeGreaterThan(50)
    // O último é o começo do traço antigo.
    const antiga = /bumerangue|boomerang|0\.32 34\.92/i
    expect(conferidos.filter((arquivo) => antiga.test(arquivo) || antiga.test(readFileSync(arquivo, 'utf8')))).toEqual([])
  })

  it('a aba e o app instalado se chamam AplicaAi', () => {
    expect(pagina.title).toBe('AplicaAi')
    const manifesto = join(PUBLICO, links.find((href) => href.endsWith('.webmanifest')) ?? '')
    expect(JSON.parse(readFileSync(manifesto, 'utf8'))).toMatchObject({ name: 'AplicaAi', short_name: 'AplicaAi' })
  })

  it('a página aponta para arquivos que existem', () => {
    expect(links).toHaveLength(4)
    for (const href of links) expect(existsSync(join(PUBLICO, href)), href).toBe(true)
  })

  it('o manifesto tem os ícones no tamanho que promete', () => {
    const manifesto = join(PUBLICO, links.find((href) => href.endsWith('.webmanifest')) ?? '')
    const { icons } = JSON.parse(readFileSync(manifesto, 'utf8')) as { icons: { src: string; sizes: string; purpose: string }[] }
    expect(icons.map(({ purpose }) => purpose)).toEqual(['any', 'any', 'maskable'])
    for (const { src, sizes } of icons) {
      const png = readFileSync(join(dirname(manifesto), src))
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes)
    }
  })

  it('o do iPhone e o maskable são opacos: o aparelho corta o canto, e a transparência viraria preto', () => {
    for (const nome of ['apple-touch-icon.png', 'icon-maskable-512.png']) {
      const png = readFileSync(join(PUBLICO, 'assets', nome))
      // O byte 25 é o tipo de cor do PNG. 2 é RGB, sem canal de transparência.
      expect(png[25], nome).toBe(2)
      expect(png.includes('tRNS'), nome).toBe(false)
    }
  })

  it('o app instalado abre em tela cheia, com o fundo do portal e a mesma identidade de sempre', () => {
    const manifesto = JSON.parse(readFileSync(join(PUBLICO, 'assets', 'site.webmanifest'), 'utf8'))
    const fundo = /--superficie-fundo: light-dark\((#\w+)/.exec(readFileSync('src/index.css', 'utf8'))?.[1]
    expect(manifesto).toMatchObject({ id: '/', start_url: '../', scope: '../', display: 'standalone', background_color: fundo })
  })
})
