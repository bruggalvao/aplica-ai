import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { recarregarUmaVez } from '@/lib/recarga'

const ler = (arquivo: string) => readFileSync(arquivo, 'utf8').replaceAll('\r\n', '\n')
const semComentarios = (codigo: string) => codigo.replace(/^\s*\/\/.*$/gm, '')

describe('sw.js', () => {
  const sw = semComentarios(ler('public/sw.js'))

  it('o nome do cache acompanha a página sem internet: sem isso, quem já tem o app fica com a antiga', () => {
    const esperado = createHash('sha256').update(ler('public/sem-internet.html')).digest('hex').slice(0, 8)
    expect(/'aplicaai-(\w+)'/.exec(sw)?.[1]).toBe(esperado)
  })
  it('não escreve em lugar nenhum: o endereço que chega nele traz o código dos links', () => {
    expect(sw).not.toMatch(/console|\.put\(|postMessage|addAll|clients\.(matchAll|openWindow)/)
    expect(sw.match(/request\.url/g)).toHaveLength(1)
    expect(sw.match(/cache\.add\(/g)).toHaveLength(1)
  })
  it.each([
    ['/', 'navigate', true],
    ['/v1/account', 'navigate', false],
    ['/v1/account', 'cors', false],
    ['/assets/index.js', 'no-cors', false],
  ])('só responde à abertura de página, e nunca à API (%s, %s)', (caminho, mode, responde) => {
    const ouvintes = new Map<string, (evento: object) => void>()
    const self = { addEventListener: (nome: string, ouvinte: (evento: object) => void) => ouvintes.set(nome, ouvinte) }
    runInNewContext(sw, { self, URL, caches: {}, fetch: () => Promise.resolve() })
    const respondWith = vi.fn()
    ouvintes.get('fetch')?.({ request: { mode, url: `https://exemplo.com${caminho}` }, respondWith })
    expect(respondWith).toHaveBeenCalledTimes(responde ? 1 : 0)
  })
  it('o que o desliga está pronto e fora da publicação', () => {
    expect(existsSync('sw-desligar.js')).toBe(true)
    expect(existsSync('public/sw-desligar.js')).toBe(false)
  })
  it('a página sem internet não busca nada fora dela', () => {
    // `url(#...)` aponta para dentro da própria página: são os degradês da logo.
    const deFora = /https?:|\ssrc=|<link|url\((?!#)/
    for (const endereco of ['url(/x.png)', 'url("/x.png")', 'url(https://x)', 'url(//x)', 'url( /x.png)']) expect(endereco).toMatch(deFora)
    expect(ler('public/sem-internet.html')).not.toMatch(deFora)
  })
})

describe('recarregar quando uma tela sumiu na publicação', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.useFakeTimers({ now: new Date('2026-12-27T12:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('recarrega uma vez, e só de novo depois de mais de 1 minuto', () => {
    const recarregar = vi.fn()
    recarregarUmaVez(recarregar)
    recarregarUmaVez(recarregar)
    vi.advanceTimersByTime(60_000)
    recarregarUmaVez(recarregar)
    expect(recarregar).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    recarregarUmaVez(recarregar)
    expect(recarregar).toHaveBeenCalledTimes(2)
  })
  it('sem onde guardar a hora, não recarrega: a volta não teria fim', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cheio')
    })
    const recarregar = vi.fn()
    recarregarUmaVez(recarregar)
    expect(recarregar).not.toHaveBeenCalled()
  })
})
