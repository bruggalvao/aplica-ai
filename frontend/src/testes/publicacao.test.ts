import { existsSync, readFileSync } from 'node:fs'

const ler = () => readFileSync('../vercel.json', 'utf8')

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
})
