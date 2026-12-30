import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const ler = () => readFileSync('../vercel.json', 'utf8')
type Regra = { source: string; headers: { key: string; value: string }[] }
/** Os cabeçalhos de um endereço, um por nome: com o mesmo nome em duas regras, valeria a ordem da Vercel. */
function cabecalhosDe(endereco: string) {
  const todos = (JSON.parse(ler()).headers as Regra[]).filter(({ source }) => new RegExp(`^${source}$`).test(endereco)).flatMap(({ headers }) => headers)
  expect(new Set(todos.map(({ key }) => key.toLowerCase())).size, endereco).toBe(todos.length)
  return Object.fromEntries(todos.map(({ key, value }) => [key, value]))
}
/** O resumo de cada bloco escrito na página. O navegador calcula sobre o texto com quebra de linha LF. */
const resumos = (arquivo: string, bloco: 'script' | 'style') =>
  [
    ...readFileSync(arquivo, 'utf8')
      .replaceAll('\r\n', '\n')
      .matchAll(new RegExp(`<${bloco}>([^]*?)</${bloco}>`, 'g')),
  ].map(([, texto]) => `'sha256-${createHash('sha256').update(texto).digest('base64')}'`)

describe('vercel.json', () => {
  it('roda em São Paulo, perto do banco', () => {
    expect(JSON.parse(ler()).regions).toEqual(['gru1'])
  })
  it('manda /v1 para a API antes da regra geral: depois dela, a API nunca responderia', () => {
    expect(JSON.parse(ler()).rewrites).toEqual([
      { source: '/v1/(.*)', destination: { service: 'api' } },
      { source: '/(.*)', destination: { service: 'portal' } },
    ])
  })
  it('monta o portal e a API a partir das pastas certas', () => {
    expect(JSON.parse(ler()).services).toEqual({
      portal: { root: 'frontend/', framework: 'vite' },
      api: { root: 'backend/', framework: 'go' },
    })
  })
  it('não repassa nada para fora: um servidor de fora receberia as senhas e os cookies', () => {
    expect(ler().match(/(https?:)?\/\/[^"]+/g)).toEqual(['https://openapi.vercel.sh/vercel.json'])
  })
  it('é o único: um segundo arquivo na pasta do portal valeria só para ele', () => {
    expect(existsSync('vercel.json')).toBe(false)
  })
  it('só a main publica: qualquer outra branch fica sem publicação', () => {
    expect(JSON.parse(ler()).git).toEqual({ deploymentEnabled: { '**': false, main: true } })
  })
  it('a CSP só deixa rodar o que é do próprio site e os blocos escritos nas duas páginas', () => {
    const daEntrada = resumos('index.html', 'script')
    const semInternet = resumos('public/sem-internet.html', 'script')
    const estilos = resumos('public/sem-internet.html', 'style')
    expect([daEntrada.length, semInternet.length, estilos.length]).toEqual([1, 1, 1])
    expect(cabecalhosDe('/')['Content-Security-Policy']?.split('; ')).toEqual([
      "default-src 'self'",
      `script-src 'self' ${daEntrada} ${semInternet}`,
      `style-src 'self' ${estilos}`,
      "img-src 'self' data:",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ])
  })
  it.each(['/', '/index.html', '/sw.js', '/sem-internet.html', '/assets/index-abc123.js', '/v1/account'])(
    '%s sai com as proteções do navegador',
    (endereco) => {
      expect(cabecalhosDe(endereco)).toMatchObject({
        'Content-Security-Policy': cabecalhosDe('/')['Content-Security-Policy'],
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
      })
    },
  )
  it.each([
    ['/', 'public, max-age=0, must-revalidate'],
    ['/index.html', 'public, max-age=0, must-revalidate'],
    ['/sw.js', 'public, max-age=0, must-revalidate'],
    ['/sem-internet.html', 'public, max-age=0, must-revalidate'],
    ['/assets/site.webmanifest', 'public, max-age=0, must-revalidate'],
    ['/assets/logo.svg', 'public, max-age=0, must-revalidate'],
    ['/v1/account', 'no-store'],
    ['/v1/jobs/1', 'no-store'],
  ])('%s sai com o cache certo: a versão nova chega logo, e nada da API fica guardado', (endereco, cache) => {
    expect(cabecalhosDe(endereco)['Cache-Control']).toBe(cache)
  })
})
