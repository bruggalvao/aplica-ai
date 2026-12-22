// Os docs do robô (AGENTS.md, README.md e docs/) descrevem o produto, sem herança do uso pessoal: node --test docs.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = fileURLToPath(new URL('.', import.meta.url))
const ler = (...partes) => readFileSync(join(AQUI, ...partes), 'utf8')
const agents = ler('AGENTS.md')
const docs = [
  ['AGENTS.md', agents],
  ['README.md', ler('README.md')],
  ...readdirSync(join(AQUI, 'docs'))
    .filter((nome) => nome.endsWith('.md'))
    .map((nome) => [`docs/${nome}`, ler('docs', nome)]),
]

/** @type {Array<[RegExp, string]>} */
const HERANCA = [
  [/04-Bracos|02-Habilidades/, 'caminho do vault pessoal'],
  [/\/opt\/second-brain|second brain|\bvault\b/i, 'serviço do uso pessoal'],
  [/applika|whatsapp|tailscale|sa[ií]da residencial|vagas-casa/i, 'rotina pessoal'],
  [/\[\[[^\]]+\]\]/, 'link de nota do vault'],
  [/\b(?!127\.)\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, 'endereço IP fora do localhost'],
]

test('docs do robô sem caminho, serviço ou rotina do uso pessoal', () => {
  for (const [nome, texto] of docs) for (const [padrao, motivo] of HERANCA) assert.doesNotMatch(texto, padrao, `${nome}: ${motivo}`)
})

test('AGENTS.md sem histórico de candidaturas reais (datas e envios de pessoa)', () => {
  assert.doesNotMatch(agents, /\b20\d\d-\d\d-\d\d\b/)
  assert.doesNotMatch(agents, /^## Histórico/m)
  assert.doesNotMatch(agents, /\bdo usuário\b|\bele mora\b|\bele tem\b/i)
})

test('AGENTS.md mantém as regras de segurança do robô', () => {
  for (const regra of [/captcha quem resolve é a pessoa/i, /sem envio duplicado/i, /dado pessoal/i, /nunca inventar/i, /empresa bloqueada/i])
    assert.match(agents, regra)
})

test('AGENTS.md ensina o básico: buscar vagas e rodar os testes', () => {
  for (const comando of ['npm install', 'npm test', 'vagas/vagas.mjs buscar', 'cp .env.example .env']) assert.ok(agents.includes(comando), comando)
})
