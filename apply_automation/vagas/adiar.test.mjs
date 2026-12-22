import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'adiar-'))
process.env.VAGAS_DIR = dir
mkdirSync(join(dir, 'dias'))
writeFileSync(
  join(dir, 'dias', '2026-10-20.json'),
  JSON.stringify([{ id: 'lever:acme:1', empresa: 'acme', titulo: 'AI Engineer', aplicar: 'https://jobs.lever.co/acme/1/apply', nota: 8 }]),
)
const { adiar, contar, hoje } = await import('./adiar.mjs')

test('hoje usa o fuso de Brasília', () => {
  assert.equal(hoje(new Date('2026-10-21T02:00:00Z')), '2026-10-20')
})

test('acrescenta a vaga uma vez só, com link e respostas', () => {
  const r = adiar('lever:acme:1', { name: 'X', email: 'x@y', 'cards[a][field0]': 'Yes', location: { opcao: 'Jundiaí' } }, '2026-10-20')
  assert.equal(r.novo, true)
  assert.equal(adiar('lever:acme:1', {}, '2026-10-20').novo, false)
  const md = readFileSync(r.arquivo, 'utf8')
  assert.match(md, /## acme — AI Engineer/)
  assert.match(md, /jobs\.lever\.co\/acme\/1\/apply/)
  assert.match(md, /Jundiaí/)
  assert.doesNotMatch(md, /x@y/)
  assert.equal(contar('2026-10-20'), 1)
})

test('usa o rótulo da pergunta quando vem', () => {
  const r = adiar('lever:acme:2', { 'cards[b][field0]': 'Less than 2 years' }, '2026-10-21', { 'cards[b][field0]': 'Years with LLMs?' })
  assert.match(readFileSync(r.arquivo, 'utf8'), /\*Years with LLMs\?:\* Less than 2 years/)
})
