import assert from 'node:assert/strict'
import { test } from 'node:test'
import { conferirTexto, contatarRecrutador, decidirContato, montarMime } from './recrutador.mjs'

const vaga = { cargo: 'Backend Engineer', empresa: 'N26' }
const pdf = Buffer.from('%PDF-fake')
const corpus = 'Go, AWS, Pix, 2 anos de experiência'
const textoBom =
  'Olá, candidatei-me à vaga de Backend Engineer na N26. Tenho experiência com Go e AWS em pagamentos e acredito combinar com o time. Segue meu currículo em anexo. Obrigado pela atenção.'

test('sem contato publicado, não envia', () => {
  assert.deepEqual(decidirContato({ emailRecrutador: null, enviadosHoje: 0, tetoDiario: 10 }), {
    enviar: false,
    motivo: 'sem_contato_publicado',
  })
})

test('já contatado, teto do dia e teto não configurado barram o envio', () => {
  assert.equal(decidirContato({ emailRecrutador: 'a@b.com', jaContatado: true, enviadosHoje: 0, tetoDiario: 10 }).motivo, 'ja_contatado')
  assert.equal(decidirContato({ emailRecrutador: 'a@b.com', enviadosHoje: 10, tetoDiario: 10 }).motivo, 'teto_diario')
  assert.equal(decidirContato({ emailRecrutador: 'a@b.com', enviadosHoje: 0 }).motivo, 'sem_teto_configurado')
})

test('texto com emoji ou gíria é reprovado, Europa não é gíria', () => {
  assert.equal(conferirTexto({ texto: `${textoBom} 🚀`, ...vaga, corpus }).ok, false)
  assert.equal(conferirTexto({ texto: `Eae, ${textoBom}`, ...vaga, corpus }).ok, false)
  assert.equal(conferirTexto({ texto: `${textoBom} Quero trabalhar na Europa.`, ...vaga, corpus }).ok, true)
})

test('número fora do currículo é reprovado', () => {
  const texto = textoBom.replace('experiência', '10 anos de experiência')
  const conferencia = conferirTexto({ texto, ...vaga, corpus })
  assert.equal(conferencia.ok, false)
  assert.ok(conferencia.problemas.includes('numero_fora_do_curriculo'))
})

test('mime leva o PDF anexado', () => {
  const raw = montarMime({ para: 'a@b.com', assunto: 'Oi', texto: textoBom, pdf })
  const decodificado = Buffer.from(raw, 'base64url').toString('utf8')
  assert.match(decodificado, /application\/pdf/)
  assert.match(decodificado, /curriculo\.pdf/)
})

const fluxo = (fetchImpl) =>
  contatarRecrutador({
    vaga,
    emailRecrutador: 'recrutadora@n26.com',
    tetoDiario: 10,
    curriculoTexto: corpus,
    pdf,
    gerarTexto: async () => textoBom,
    pedirPermissao: async () => ({ permitido: true }),
    accessToken: 'token-local',
    fetchImpl,
  })

test('fluxo feliz envia uma vez pelo Gmail', async () => {
  let chamadas = 0
  const resultado = await fluxo(async () => {
    chamadas += 1
    return { ok: true, status: 200, json: async () => ({ id: 'msg-1' }) }
  })
  assert.equal(resultado.enviado, true)
  assert.equal(chamadas, 1)
})

test('rede caindo no envio vira desconhecido, sem reenvio', async () => {
  const resultado = await fluxo(async () => {
    throw new Error('rede caiu')
  })
  assert.deepEqual(resultado, { enviado: false, motivo: 'desconhecido' })
})

test('sem PDF, não envia', async () => {
  const resultado = await contatarRecrutador({
    vaga,
    emailRecrutador: 'recrutadora@n26.com',
    tetoDiario: 10,
    curriculoTexto: corpus,
    pdf: null,
    gerarTexto: async () => textoBom,
    pedirPermissao: async () => ({ permitido: true }),
    accessToken: 'token-local',
  })
  assert.deepEqual(resultado, { enviado: false, motivo: 'pdf_ausente' })
})
