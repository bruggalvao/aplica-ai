import { enderecoSeguro } from '@/lib/endereco'

// O endereço da vaga vem de um site de fora: só o que abre uma página comum vira link.
describe('endereço da vaga', () => {
  it.each([
    ['https://exemplo.com/vagas/1?a=1', 'https://exemplo.com/vagas/1?a=1'],
    ['http://exemplo.com/', 'http://exemplo.com/'],
    ['HTTPS://exemplo.com/', 'https://exemplo.com/'],
  ])('%s vira link', (url, link) => {
    expect(enderecoSeguro(url)).toBe(link)
  })
  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'java\nscript:alert(1)',
    '\u0001javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///C:/segredo.txt',
    'blob:https://exemplo.com/1',
    'mailto:a@exemplo.com',
    '/vagas/1',
    '//exemplo.com/vagas/1',
    'exemplo.com',
    '#vagas',
    '',
    '   ',
  ])('%j não vira link', (url) => {
    expect(enderecoSeguro(url)).toBeNull()
  })
})
