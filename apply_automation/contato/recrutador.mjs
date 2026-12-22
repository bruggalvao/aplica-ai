// Contato com o recrutador por e-mail (card #22).
//
// O e-mail sai da conta da própria pessoa, pelo agent local, usando a API do
// Gmail com permissão só de enviar. O token fica no computador dela e nunca
// sobe para a API do FastApply. O texto é escrito pela IA local e só sai se
// passar na conferência abaixo, que reaproveita a validação do camaleão para
// barrar número e termo vigiado fora do currículo e dos fatos.

import { numeros, vigiadasInventadas } from '../curriculo/camaleao.mjs'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const EMOJI_RE = /\p{Extended_Pictographic}/u
const GIRIAS = ['eae', 'opa', 'valeu', 'tmj', 'blz']
const MAX_TEXTO = 1200

const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

// Decide se o contato pode acontecer. Sem e-mail publicado, sem contato:
// nunca adivinhar endereço de recrutador. Sem teto configurado, também não
// envia: teto é decisão da pessoa, não valor que o código inventa.
/** @param {{ emailRecrutador: string | null, jaContatado?: boolean, enviadosHoje: number, tetoDiario?: number }} contato */
export function decidirContato({ emailRecrutador, jaContatado, enviadosHoje, tetoDiario }) {
  if (!emailRecrutador || !EMAIL_RE.test(emailRecrutador)) return { enviar: false, motivo: 'sem_contato_publicado' }
  if (jaContatado) return { enviar: false, motivo: 'ja_contatado' }
  if (typeof tetoDiario !== 'number' || !Number.isFinite(tetoDiario)) return { enviar: false, motivo: 'sem_teto_configurado' }
  if (enviadosHoje >= tetoDiario) return { enviar: false, motivo: 'teto_diario' }
  return { enviar: true, motivo: null }
}

// Prompt para a IA local escrever o texto. Só fato do currículo, nada inventado.
export function montarPrompt({ cargo, empresa, curriculoTexto }) {
  return [
    'Escreva um e-mail curto e formal para o recrutador da vaga abaixo.',
    `Cargo: ${cargo}`,
    `Empresa: ${empresa}`,
    'Regras: cite o cargo e a empresa, diga em uma frase por que a pessoa combina,',
    'use somente fatos presentes no currículo, sem gíria, sem emoji, no máximo',
    '1200 caracteres. Responda só com o texto do e-mail.',
    '',
    'Currículo:',
    curriculoTexto,
  ].join('\n')
}

// Conferência determinística antes de enviar. Qualquer falha barra o envio.
// Fato fora do currículo: número que não existe no corpus e termo vigiado
// inventado, com a mesma validação que o camaleão usa no currículo.
export function conferirTexto({ texto, cargo, empresa, corpus = '' }) {
  const problemas = []
  const corpo = String(texto ?? '').trim()
  if (!corpo) problemas.push('texto_vazio')
  if (corpo.length > MAX_TEXTO) problemas.push('texto_longo')
  if (EMOJI_RE.test(corpo)) problemas.push('emoji')
  const norm = normalizar(corpo)
  const palavras = new Set(norm.split(/[^a-z0-9]+/).filter(Boolean))
  if (GIRIAS.some((g) => palavras.has(g))) problemas.push('giria')
  if (cargo && !norm.includes(normalizar(cargo))) problemas.push('sem_cargo')
  if (empresa && !norm.includes(normalizar(empresa))) problemas.push('sem_empresa')
  const numsCorpus = new Set(numeros(`${corpus} ${cargo ?? ''} ${empresa ?? ''}`, { inteiro: true }).map((n) => n.replace(/,/g, '')))
  const numerosInventados = [...new Set(numeros(corpo, { inteiro: true }).filter((n) => !numsCorpus.has(n.replace(/,/g, ''))))]
  if (numerosInventados.length) problemas.push('numero_fora_do_curriculo')
  if (vigiadasInventadas(corpo, normalizar(corpus)).length) problemas.push('fato_fora_do_curriculo')
  return { ok: problemas.length === 0, problemas }
}

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Monta a mensagem MIME com o PDF do currículo camaleão anexado.
export function montarMime({ para, assunto, texto, pdf, nomePdf = 'curriculo.pdf' }) {
  const boundary = 'fastapply-boundary'
  const linhas = [
    `To: ${para}`,
    `Subject: ${assunto}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    texto,
    '',
    `--${boundary}`,
    `Content-Type: application/pdf; name="${nomePdf}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${nomePdf}"`,
    '',
    Buffer.from(pdf).toString('base64'),
    '',
    `--${boundary}--`,
  ]
  return base64url(linhas.join('\r\n'))
}

// Envia pelo Gmail da pessoa. fetchImpl e token entram por parâmetro para
// testar sem rede e para o token nunca morar neste módulo. Se a rede cair no
// meio, o resultado é desconhecido: pode ter saído, então ninguém reenvia.
export async function enviarEmailRecrutador({ para, cargo, empresa, texto, pdf, accessToken, fetchImpl = fetch }) {
  if (!pdf || pdf.length === 0) return { enviado: false, motivo: 'pdf_ausente' }
  const raw = montarMime({ para, assunto: `Candidatura: ${cargo} na ${empresa}`, texto, pdf })
  let resposta
  try {
    resposta = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw }),
    })
  } catch {
    return { enviado: false, motivo: 'desconhecido' }
  }
  if (!resposta.ok) return { enviado: false, motivo: `gmail_${resposta.status}` }
  const dados = await resposta.json()
  return { enviado: true, motivo: null, id: dados.id ?? null }
}

// Fluxo completo da tarefa contact_recruiter. gerarTexto é a IA local,
// pedirPermissao é a chamada para a API do FastApply.
export async function contatarRecrutador({
  vaga,
  emailRecrutador,
  jaContatado = false,
  enviadosHoje = 0,
  tetoDiario,
  curriculoTexto,
  pdf,
  gerarTexto,
  pedirPermissao,
  accessToken,
  fetchImpl = fetch,
}) {
  const decisao = decidirContato({ emailRecrutador, jaContatado, enviadosHoje, tetoDiario })
  if (!decisao.enviar) return { enviado: false, motivo: decisao.motivo }
  if (!pdf || pdf.length === 0) return { enviado: false, motivo: 'pdf_ausente' }

  const texto = await gerarTexto(montarPrompt({ cargo: vaga.cargo, empresa: vaga.empresa, curriculoTexto }))
  const conferencia = conferirTexto({ texto, cargo: vaga.cargo, empresa: vaga.empresa, corpus: curriculoTexto })
  if (!conferencia.ok) return { enviado: false, motivo: 'texto_reprovado', problemas: conferencia.problemas }

  const permissao = await pedirPermissao()
  if (!permissao?.permitido) return { enviado: false, motivo: permissao?.motivo ?? 'sem_permissao' }

  return enviarEmailRecrutador({ para: emailRecrutador, cargo: vaga.cargo, empresa: vaga.empresa, texto, pdf, accessToken, fetchImpl })
}
