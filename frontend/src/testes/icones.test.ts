import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const PUBLICO = 'public'
const pagina = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')
const links = [...pagina.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')].map(
  (link) => link.getAttribute('href') ?? '',
)

describe('ícones do site', () => {
  it('o logo é o bumerangue no ciano da paleta', () => {
    const logo = readFileSync(join(PUBLICO, 'assets', 'logo.svg'), 'utf8').toLowerCase()
    const ciano = /--marca-ciano-vivo: (#\w+)/.exec(readFileSync('src/index.css', 'utf8'))?.[1]
    expect(logo).toContain(`fill="${ciano}"`)
    expect(logo).toContain('aria-label="aplicaai"')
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
    const { icons } = JSON.parse(readFileSync(manifesto, 'utf8')) as { icons: { src: string; sizes: string }[] }
    expect(icons).toHaveLength(2)
    for (const { src, sizes } of icons) {
      const png = readFileSync(join(dirname(manifesto), src))
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes)
    }
  })
})
