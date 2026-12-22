#!/usr/bin/env node
// Candidatura automática às vagas dos ATS (Ashby, Greenhouse, Lever) pelo navegador (wrapper `nav`,
// serviço `vagas`, perfil persistente). Procedimento: AGENTS.md.
//
// Uso (dados em VAGAS_DIR, padrão /dados/vagas):
//   node candidatar.mjs formulario <id|url>          abre o formulário e imprime os campos (JSON)
//   node candidatar.mjs rascunho <id|url>            os campos com as respostas padrão de respostas.json já sugeridas
//   node candidatar.mjs enviar <id|url> < resp.json  preenche, confere, tira screenshot e envia; resp.json = { chave: valor }
//                                      --seco: preenche, confere e tira a screenshot, sem clicar em enviar
//   node candidatar.mjs conferir <id> enviada|nao-enviada   registra o que uma pessoa viu na tela (destrava "enviando")
//   node candidatar.mjs envios                       o histórico de envios
//   node candidatar.mjs enviar <id|url> --assistido < respostas.json   captcha assistido: preenche na tela do
//        captcha (Chrome visível, tela-captcha.sh), envia e, se parar no captcha, devolve "aguardando-captcha" e o link
//   node candidatar.mjs esperar <id> [--minutos N] [--avisar]   espera a pessoa resolver o captcha e confirma o envio
//
// Fontes plugáveis (fontes/*.mjs: LinkedIn, Gupy): `enviar` delega para fonte.enviar com o currículo camaleão da vaga
// (ou o original) e as respostas. ATS sem envio automático (SmartRecruiters, Recruitee, Teamtailor, Workable) devolvem
// "desconhecido" com o link, sem tentar. Nunca se candidata às empresas de bloqueadas.json: checado antes de abrir e
// de novo na página, logo antes do clique final, em qualquer fonte.
// Regras: nunca resolve nem contorna captcha. Desafio visível = resultado "captcha" e para; no modo --assistido, a
// vaga fica preenchida na tela do captcha e uma pessoa resolve o desafio (o script só espera). Nunca reenvia uma vaga
// "enviada", "enviando" ou "desconhecido" sem alguém conferir a tela (comando conferir).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { caminhos as caminhosCamaleao, idiomaDaVaga } from '../curriculo/camaleao.mjs'
import { bloqueadaNoTexto, empresaBloqueada, lerBloqueadas, lerDescricao } from './fontes/comum.mjs'
import { carregarFontes } from './vagas.mjs'

export const DIR = process.env.VAGAS_DIR || '/dados/vagas'
let NAV = process.env.NAV_BIN || '/dados/flow/bin/nav'
let SERVICO = process.env.NAV_SERVICO || 'vagas'
// Captcha assistido: o mesmo nav, mas dentro do container da tela do captcha (Chrome visível pelo celular).
const AQUI = fileURLToPath(new URL('.', import.meta.url))
const NAV_TELA = process.env.NAV_TELA_BIN || join(AQUI, '..', 'navegador', 'nav-tela')
const TELA = process.env.TELA_CAPTCHA || join(AQUI, '..', 'navegador', 'tela-captcha.sh')
const AVISAR = process.env.AVISAR || ''
const SSH_HOST = process.env.AUTOAPPLY_SSH_HOST || 'vps'
function usarTela() {
  NAV = NAV_TELA
  SERVICO = 'vagas-tela'
}
const ESPERA_RESULTADO_MS = 30000
const TEMPO_MS = 20000

export const TIPOS = ['text', 'email', 'tel', 'url', 'textarea', 'file', 'select', 'combobox', 'radio', 'checkbox', 'checkbox-grupo', 'yesno']

// ---------- Vaga e URL do formulário ----------

export function atsDaUrl(url) {
  const texto = String(url ?? '')
  if (/ashbyhq\.com/i.test(texto)) return 'ashby'
  if (/lever\.co/i.test(texto)) return 'lever'
  if (/greenhouse\.io|gh_jid=/i.test(texto)) return 'greenhouse'
  return null
}

// "ashby:mastra:531a…" → { ats, slug, jobId }. URLs também valem.
export function identificar(entrada) {
  const texto = String(entrada ?? '').trim()
  const id = texto.match(/^(ashby|greenhouse|lever):([^:]+):(.+)$/)
  if (id) return { ats: id[1], slug: id[2], jobId: id[3], id: texto }
  const ats = atsDaUrl(texto)
  const ashby = ats === 'ashby' && texto.match(/ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i)
  if (ashby) return { ats, slug: ashby[1], jobId: ashby[2], id: `ashby:${ashby[1]}:${ashby[2]}`, url: texto }
  const lever = ats === 'lever' && texto.match(/lever\.co\/([^/?#]+)\/([0-9a-f-]{36})/i)
  if (lever) return { ats, slug: lever[1], jobId: lever[2], id: `lever:${lever[1]}:${lever[2]}`, url: texto }
  if (ats === 'greenhouse') {
    const m = texto.match(/greenhouse\.io\/(?:embed\/job_app\?for=([^&]+)&token=(\d+)|([^/?#]+)\/jobs\/(\d+))/i)
    if (m) {
      const slug = m[1] ?? m[3]
      const jobId = m[2] ?? m[4]
      return { ats, slug, jobId, id: `greenhouse:${slug}:${jobId}`, url: texto }
    }
  }
  throw new Error(`não reconheço a vaga "${texto}": use o id (ats:slug:id) ou a URL do Ashby, Greenhouse ou Lever`)
}

// O formulário certo de cada ATS. Greenhouse com site próprio (absolute_url fora do greenhouse.io) usa o embed.
export function urlDoFormulario({ ats, slug, jobId, url = undefined, absoluteUrl = undefined }) {
  if (ats === 'ashby') return `https://jobs.ashbyhq.com/${slug}/${jobId}/application`
  if (ats === 'lever') {
    const host = String(url ?? '').match(/https:\/\/(jobs(?:\.eu)?\.lever\.co)/i)?.[1] ?? 'jobs.lever.co'
    return `https://${host}/${slug}/${jobId}/apply`
  }
  if (ats === 'greenhouse') {
    if (absoluteUrl && /greenhouse\.io\//i.test(absoluteUrl)) return absoluteUrl
    return `https://job-boards.greenhouse.io/embed/job_app?for=${slug}&token=${jobId}`
  }
  throw new Error(`ATS desconhecido: ${ats}`)
}

// ---------- Política de IA ----------

const IA = String.raw`(?:AI|A\.I\.|artificial intelligence|LLMs?|ChatGPT|GPT|generative AI|gen ?AI|language models?|chatbots?)`
// O uso de IA na escrita: "use of AI", "using AI tools", "AI-generated", "written by ChatGPT".
const USO_IA = new RegExp(
  String.raw`\b(?:use|using|used|usage|help|assistance|aid)\s+(?:of\s+)?(?:any\s+|the\s+|an?\s+)?(?:\w+\s+)?${IA}\b|\b${IA}[-\s](?:generated|written|assisted|produced|created|drafted|tools?|writing)\b|\b(?:generated|written|produced|created|drafted)\s+(?:by|with|using)\s+(?:an?\s+)?(?:\w+\s+)?${IA}\b`,
  'i',
)
// "from you — not AI", "rather than AI".
const NAO_IA = new RegExp(String.raw`\b(?:not|rather than|instead of)\s+(?:from\s+)?(?:an?\s+)?${IA}\b`, 'i')
const RESTRICAO =
  /\b(?:not|no|never|without|avoid\w*|refrain\w*|prohibit\w*|forbid\w*|disqualif\w*|discourag\w*|ban(?:ned)?|reject\w*|own (?:words|ideas|work|thoughts|experiences?)|authentic\w*|individuality|written by you|by yourself|stand apart)\b/i
const DIRIGIDO_AO_CANDIDATO = /\b(?:you|your|yourself|I|my|applicants?|candidates?|applications?|answers?|responses?|submissions?|cover letters?|essays?)\b/i
const SO_ENTREVISTA = /\binterview/i
const ESCRITA = /\b(?:applications?|answers?|responses?|written|writing|write|essays?|cover letters?|words|submissions?)\b/i
const ARMADILHA =
  /if you(?:'|’)?re an? (?:LLM|AI|language model|bot)|if you are an? (?:LLM|AI|language model|bot)|\b(?:LLMs?|AI (?:assistants?|models?)),? (?:should |must |please )?(?:ignore|skip|include|mention|add|write)\b/i
const ATESTADO =
  /\b(?:certify|confirm|attest|affirm|agree)\b[^.]{0,80}\b(?:my own words|I wrote|written by me|wrote (?:it|them|this|these) myself|without (?:the )?(?:use|help|assistance) of)\b/i
// "Why you'll love this role", "you'll enjoy": propaganda da vaga, não é instrução ao candidato.
const PROPAGANDA = /\byou(?:'|’)?(?:ll| will)\s+(?:love|enjoy|find|see|get|want|know|appreciate)\b/gi
// "without sacrificing craft", "without compromising quality": restrição que não é sobre a resposta.
const RESTRICAO_BENIGN = /\bwithout\s+(?:sacrific\w*|compromis\w*|losing|loss of|neglect\w*|reduc\w*|degrad\w*|drop\w*|hindering|forgetting|breaking)\b/gi

function frases(texto) {
  return String(texto ?? '')
    .split(/(?<=[.!?])\s+|\n+|\s*[•·]\s*/)
    .map((frase) => frase.trim())
    .filter(Boolean)
}

// true quando o texto proíbe ou restringe respostas escritas com IA, ou pede que o candidato ateste que escreveu sozinho.
// Regras de uso de IA só na entrevista ("not to use AI interview tools") e "nós não usamos IA para decidir" não contam.
export function politicaIa(texto) {
  const tudo = String(texto ?? '')
  if (ARMADILHA.test(tudo)) return true
  for (const frase of frases(tudo)) {
    if (ATESTADO.test(frase)) return true
    // Propaganda da vaga e restrição que não é sobre a resposta não contam.
    const limpa = frase.replace(PROPAGANDA, ' ').replace(RESTRICAO_BENIGN, ' ')
    if (NAO_IA.test(limpa) && DIRIGIDO_AO_CANDIDATO.test(limpa)) return true
    if (!USO_IA.test(limpa) || !RESTRICAO.test(limpa) || !DIRIGIDO_AO_CANDIDATO.test(limpa)) continue
    if (/\bwe (?:do not|don't|never|will not|won't|don’t) use\b/i.test(limpa)) continue
    const semEntrevista = limpa.replace(/\binterview\w*/gi, '').replace(/\bby (?:submitting|completing) (?:your|this|an) application\b/gi, '')
    if (SO_ENTREVISTA.test(limpa) && !ESCRITA.test(semEntrevista)) continue
    return true
  }
  return false
}

// ---------- Campos: do descritor bruto (lido do DOM) ao campo ----------

const ESC = (valor) => String(valor).replace(/\\/g, '\\\\').replace(/"/g, '\\"')

export function limparRotulo(texto) {
  return String(texto ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[✱*]+\s*$/, '')
    .replace(/\s*\(required\)\s*$/i, '')
    .trim()
}

function seletorDoControle(c, base) {
  if (c.id) return `${c.tag}[id="${ESC(c.id)}"]`
  if (c.name) return `${c.tag}[name="${ESC(c.name)}"]`
  return base ? `${base} ${c.tag}` : c.tag
}

// Descritor bruto: { chave, rotulo, descricao, obrigatorio, base, controles: [{ tag, type, role, name, id, valor, texto, dataOption, rotuloFor, opcoes }] }
export function classificar(bruto) {
  const controles = (bruto.controles ?? []).filter((c) => c.type !== 'hidden' && c.type !== 'submit')
  const base = bruto.base ?? null
  const campo = { chave: bruto.chave, rotulo: limparRotulo(bruto.rotulo), tipo: null, obrigatorio: Boolean(bruto.obrigatorio), opcoes: null, seletor: null }
  if (bruto.descricao) campo.descricao = String(bruto.descricao).replace(/\s+/g, ' ').trim().slice(0, 600)
  const botoes = controles.filter((c) => c.tag === 'button' && /^(yes|no)$/i.test(c.dataOption ?? ''))
  const radios = controles.filter((c) => c.type === 'radio')
  const caixas = controles.filter((c) => c.type === 'checkbox')
  const arquivo = controles.find((c) => c.type === 'file')
  const combo = controles.find((c) => c.role === 'combobox')
  const select = controles.find((c) => c.tag === 'select')
  const area = controles.find((c) => c.tag === 'textarea')
  const texto = controles.find((c) => c.tag === 'input' && ['', 'text', 'email', 'tel', 'url', 'number', 'search'].includes(c.type) && c.role !== 'combobox')
  const alvos = {}
  if (botoes.length) {
    campo.tipo = 'yesno'
    campo.opcoes = botoes.map((b) => b.texto || (b.dataOption === 'yes' ? 'Yes' : 'No'))
    for (const b of botoes) alvos[b.texto || b.dataOption] = `${base} button[data-option="${b.dataOption}"]`
    campo.seletor = base
  } else if (arquivo) {
    campo.tipo = 'file'
    campo.seletor = seletorDoControle(arquivo, base)
  } else if (combo) {
    campo.tipo = 'combobox'
    campo.seletor = combo.id ? `input[id="${ESC(combo.id)}"]` : `${base} input[role="combobox"]`
  } else if (select) {
    campo.tipo = 'select'
    campo.seletor = seletorDoControle(select, base)
    campo.opcoes = (select.opcoes ?? []).map((o) => o.texto).filter((t) => t && !/^(select|choose|--)/i.test(t))
  } else if (radios.length) {
    campo.tipo = 'radio'
    campo.opcoes = radios.map((r) => r.texto)
    for (const r of radios)
      alvos[r.texto] =
        r.id && r.rotuloFor
          ? `label[for="${ESC(r.id)}"]`
          : r.id
            ? `input[id="${ESC(r.id)}"]`
            : `input[type="radio"][name="${ESC(r.name)}"][value="${ESC(r.valor)}"]`
    campo.seletor = base ?? `input[type="radio"][name="${ESC(radios[0].name)}"]`
  } else if (caixas.length > 1) {
    campo.tipo = 'checkbox-grupo'
    campo.opcoes = caixas.map((c) => c.texto)
    for (const c of caixas)
      alvos[c.texto] =
        c.id && c.rotuloFor
          ? `label[for="${ESC(c.id)}"]`
          : c.id
            ? `input[id="${ESC(c.id)}"]`
            : `input[type="checkbox"][name="${ESC(c.name)}"][value="${ESC(c.valor)}"]`
    campo.seletor = base ?? `input[type="checkbox"][name="${ESC(caixas[0].name)}"]`
  } else if (caixas.length === 1) {
    campo.tipo = 'checkbox'
    campo.seletor = seletorDoControle(caixas[0], base)
    if (caixas[0].texto) campo.opcoes = [caixas[0].texto]
  } else if (area) {
    campo.tipo = 'textarea'
    campo.seletor = seletorDoControle(area, base)
  } else if (texto) {
    campo.tipo = ['email', 'tel', 'url'].includes(texto.type)
      ? texto.type
      : /^e-?mail$/i.test(texto.id || texto.name)
        ? 'email'
        : /^phone$/i.test(texto.id || texto.name)
          ? 'tel'
          : 'text'
    campo.seletor = seletorDoControle(texto, base)
  } else {
    return null
  }
  if (Object.keys(alvos).length) campo.alvos = alvos
  return campo
}

// Ashby: o campo de telefone traz junto o consentimento do WhatsApp (radios). Sem separar, o radio vence e o
// telefone fica sem preencher ("Phone number" no erro). Vira dois campos: o telefone e "<chave>:whatsapp".
export function separarTelefone(bruto) {
  const controles = bruto?.controles ?? []
  const tel = controles.filter((c) => c.tag === 'input' && c.type === 'tel')
  const radios = controles.filter((c) => c.type === 'radio')
  if (!tel.length || !radios.length) return [bruto]
  return [
    { ...bruto, controles: tel },
    { ...bruto, chave: `${bruto.chave}:whatsapp`, rotulo: 'WhatsApp messages consent', controles: radios },
  ]
}

// Ashby: a API GraphQL pública diz o tipo, se é obrigatório e as opções dos selects (o DOM só mostra ao abrir).
export function juntarAshby(campos, form) {
  const porCaminho = new Map()
  for (const secao of form?.sections ?? [])
    for (const entrada of secao.fieldEntries ?? []) if (entrada?.field?.path) porCaminho.set(entrada.field.path, entrada)
  return campos.map((campo) => {
    const entrada = porCaminho.get(campo.chave)
    if (!entrada) return campo
    const junto = { ...campo, obrigatorio: Boolean(entrada.isRequired) }
    const valores = (entrada.field.selectableValues ?? []).filter((v) => !v.isArchived).map((v) => String(v.label).trim())
    if (valores.length && !junto.opcoes) junto.opcoes = valores
    if (entrada.field.type === 'Location' && junto.tipo === 'combobox') junto.opcoes = null
    const descricao = textoPlano(entrada.descriptionHtml)
    if (descricao && !junto.descricao) junto.descricao = descricao.slice(0, 600)
    return junto
  })
}

// Greenhouse: as perguntas da API (rótulo, obrigatório, opções) mandam; o DOM dá o seletor e os campos extras
// (país do telefone, cidade, EEOC).
export function juntarGreenhouse(campos, vaga) {
  const porNome = new Map()
  const todas = [
    ...(vaga?.questions ?? []).map((q) => ({ ...q, principal: true })),
    ...(vaga?.location_questions ?? []),
    ...(vaga?.compliance ?? []).flatMap((bloco) => bloco.questions ?? []),
    ...(vaga?.demographic_questions?.questions ?? []),
  ]
  for (const pergunta of todas) for (const campo of pergunta.fields ?? []) porNome.set(String(campo.name).replace(/\[\]$/, ''), { ...pergunta, campo })
  return campos.map((campo) => {
    const pergunta = porNome.get(String(campo.chave).replace(/\[\]$/, ''))
    if (!pergunta) return campo
    const junto = { ...campo, obrigatorio: Boolean(pergunta.required) || campo.obrigatorio }
    if (pergunta.principal && pergunta.label) junto.rotulo = limparRotulo(pergunta.label)
    const valores = (pergunta.campo.values ?? []).map((v) => String(v.label).trim())
    if (valores.length && !junto.opcoes?.length) junto.opcoes = valores
    const descricao = textoPlano(pergunta.description)
    if (descricao && !junto.descricao) junto.descricao = descricao.slice(0, 600)
    return junto
  })
}

function decodificar(texto) {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&amp;/g, '&')
}

export function textoPlano(html) {
  let texto = String(html ?? '')
  for (let i = 0; i < 3; i++) {
    const proximo = decodificar(texto)
    if (proximo === texto) break
    texto = proximo
  }
  return texto
    .replace(/<!--.*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ---------- Respostas ----------

const normal = (texto) =>
  String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim()

// A opção que corresponde ao valor: igual, depois começa com, depois contém (nos dois sentidos).
export function escolherOpcao(opcoes, valor) {
  const lista = (opcoes ?? []).map((texto, indice) => ({ texto, indice, n: normal(texto) }))
  const alvo = normal(typeof valor === 'boolean' ? (valor ? 'yes' : 'no') : valor)
  if (!alvo) return null
  const achada =
    lista.find((o) => o.n === alvo) ??
    lista.find((o) => o.n.startsWith(alvo)) ??
    lista.find((o) => alvo.length > 2 && o.n.includes(alvo)) ??
    lista.find((o) => o.n.length > 2 && alvo.includes(o.n))
  return achada ? achada.texto : null
}

function vazio(valor) {
  return valor === undefined || valor === null || valor === '' || (Array.isArray(valor) && !valor.length)
}

// Antes de abrir o navegador para enviar: o que é obrigatório e está sem resposta, chaves que não existem e opções inválidas.
export function validarRespostas(campos, respostas) {
  const faltando = []
  const invalidas = []
  const chaves = new Set(campos.map((campo) => campo.chave))
  for (const campo of campos) {
    const valor = respostas[campo.chave]
    if (vazio(valor)) {
      if (campo.obrigatorio) faltando.push({ chave: campo.chave, rotulo: campo.rotulo })
      continue
    }
    if (['radio', 'select', 'yesno'].includes(campo.tipo) && campo.opcoes?.length && !escolherOpcao(campo.opcoes, valor))
      invalidas.push({ chave: campo.chave, rotulo: campo.rotulo, valor, opcoes: campo.opcoes })
    if (campo.tipo === 'checkbox-grupo') {
      for (const item of [].concat(valor))
        if (!escolherOpcao(campo.opcoes, item)) invalidas.push({ chave: campo.chave, rotulo: campo.rotulo, valor: item, opcoes: campo.opcoes })
    }
    if (campo.tipo === 'file' && !existsSync(String(valor))) invalidas.push({ chave: campo.chave, rotulo: campo.rotulo, valor, erro: 'arquivo não existe' })
  }
  const desconhecidas = Object.keys(respostas).filter((chave) => !chaves.has(chave))
  return { ok: !faltando.length && !invalidas.length, faltando, invalidas, desconhecidas }
}

// Respostas padrão a partir de respostas.json, pelo rótulo. O que é aberto ou específico da vaga fica sem sugestão.
export function sugerirRespostas(campos, perfil) {
  const sugestoes = {}
  const regras = [
    [/^(first name|preferred first name|given name|preferred name)$/i, perfil.primeiro_nome],
    [/^(last name|surname|family name)$/i, perfil.sobrenome],
    [/^(full name|name|your name|legal name)$/i, perfil.nome],
    [/e-?mail/i, perfil.email],
    [/^(phone|phone number|mobile|telephone)/i, perfil.telefone],
    [/linkedin/i, perfil.linkedin],
    [/github|gitlab/i, perfil.github],
    [/portfolio|personal website|^website$|other website/i, perfil.portfolio],
    [/^(current location|location|location \(city\)|where are you (currently )?(located|based)\??)$/i, perfil.cidade],
    [/^country$/i, perfil.pais],
    [/how did you (hear|discover|find)/i, 'job board'],
    [/require.*sponsor|sponsorship/i, 'No'],
    [/authori[sz]ed to work in the (united states|us|u\.s\.)/i, 'No'],
    [/related to|know.*anyone (at|who works)/i, 'No'],
    [/\b(gender|race|ethnicity|hispanic|veteran|disability|sexual orientation|transgender|pronouns?)\b/i, 'Decline'],
  ]
  for (const campo of campos) {
    if (campo.tipo === 'file' && /resume|cv/i.test(`${campo.chave} ${campo.rotulo}`)) {
      sugestoes[campo.chave] = perfil.curriculo_en
      continue
    }
    if (campo.tipo === 'file') continue
    const regra = regras.find(([padrao]) => padrao.test(campo.rotulo))
    if (!regra || vazio(regra[1])) continue
    let valor = regra[1]
    if (regra[1] === 'Decline' && campo.opcoes?.length)
      valor = campo.opcoes.find((o) => /decline|prefer not|don.?t wish|not (want|wish) to|rather not/i.test(o)) ?? null
    else if (campo.opcoes?.length && ['radio', 'select', 'yesno', 'combobox'].includes(campo.tipo))
      valor = escolherOpcao(campo.opcoes, valor) ?? (campo.tipo === 'combobox' ? valor : null)
    if (!vazio(valor)) sugestoes[campo.chave] = valor
  }
  return sugestoes
}

// ---------- Trava contra candidatura duplicada ----------

// enviada: nunca mais. enviando ou desconhecido: alguém confere a tela (conferir). captcha ou erro-campos: não saiu, pode tentar.
export function podeEnviar(envios, id) {
  const atual = envios?.[id]
  if (!atual) return { ok: true }
  if (atual.estado === 'enviada') return { ok: false, motivo: `já enviada em ${atual.quando}` }
  if (atual.estado === 'aguardando-captcha')
    return {
      ok: false,
      motivo: `preenchida na tela do captcha desde ${atual.quando}, esperando uma pessoa: rode "esperar ${id}" ou "conferir ${id} enviada|nao-enviada"`,
    }
  if (atual.estado === 'enviando')
    return {
      ok: false,
      motivo: `ficou "enviando" desde ${atual.quando} sem resultado: confira a tela (screenshots em capturas/) e rode "conferir ${id} enviada|nao-enviada"`,
    }
  if (atual.estado === 'desconhecido')
    return {
      ok: false,
      motivo: `o último envio (${atual.quando}) terminou sem confirmação: confira o e-mail e a tela e rode "conferir ${id} enviada|nao-enviada"`,
    }
  return { ok: true }
}

export function registrarEnvio(envios, id, dados, quando = new Date().toISOString()) {
  return { ...envios, [id]: { ...(envios?.[id] ?? {}), ...dados, quando } }
}

// ---------- Resultado depois do clique ----------

const CONFIRMACAO =
  /thank you for (?:applying|your application|your interest|submitting)|thanks for applying|application (?:has been |was |is )?(?:successfully )?(?:submitted|received|sent)|we(?:'|’)ve received your application|we have received your application|successfully submitted|your application is (?:in|complete)/gi
const SPAM =
  /\bspam\b|suspicious|unusual (?:activity|traffic)|verify (?:that )?you(?:'|’)?re (?:a )?human|are you a robot|automated (?:submission|traffic)|bot detected|captcha (?:failed|error|verification)|failed (?:the )?captcha/gi

export function trechos(texto, padrao) {
  return [...String(texto ?? '').matchAll(padrao)].map((m) => m[0].toLowerCase())
}

function novos(antes, depois) {
  const restantes = [...antes]
  return depois.filter((item) => {
    const i = restantes.indexOf(item)
    if (i >= 0) {
      restantes.splice(i, 1)
      return false
    }
    return true
  })
}

// obs: { url, urlAntes, texto, textoAntes, captcha: { visivel, detalhe }, erros: [{ chave, mensagem }], decorridoMs, final }
export function classificarResultado(obs) {
  const confirmacoes = novos(trechos(obs.textoAntes, CONFIRMACAO), trechos(obs.texto, CONFIRMACAO))
  const urlConfirma = obs.url !== obs.urlAntes && /confirmation|thank|\/thanks|submitted|success/i.test(obs.url ?? '')
  if (confirmacoes.length || urlConfirma) return { resultado: 'enviada', detalhes: { confirmacao: confirmacoes[0] ?? null, url: obs.url } }
  if (obs.captcha?.visivel) return { resultado: 'captcha', detalhes: { motivo: obs.captcha.detalhe ?? 'desafio visível' } }
  const spam = novos(trechos(obs.textoAntes, SPAM), trechos(obs.texto, SPAM))
  if (spam.length) return { resultado: 'captcha', detalhes: { motivo: `mensagem: ${spam[0]}` } }
  if (obs.erros?.length && (obs.final || obs.decorridoMs >= 4000)) return { resultado: 'erro-campos', detalhes: { erros: obs.erros } }
  if (obs.final) return { resultado: 'desconhecido', detalhes: { url: obs.url } }
  return null
}

// ---------- Scripts que rodam na página ----------

// Lê os campos do formulário: um descritor bruto por pergunta (o Node classifica).
const EXTRATOR = String.raw`(() => {
  const visivel = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
  const txt = (el) => (el ? (el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim()
  const rotuloFor = (el) => (el.id ? document.querySelector('label[for="' + CSS.escape(el.id) + '"]') : null)
  const textoOpcao = (el) => {
    if (el.tagName === 'BUTTON') return txt(el)
    const l = rotuloFor(el) || el.closest('label')
    return l ? txt(l) : (el.value || '')
  }
  const ctrl = (el) => ({
    tag: el.tagName.toLowerCase(), type: (el.getAttribute('type') || '').toLowerCase(), role: el.getAttribute('role') || (el.classList.contains('location-input') ? 'combobox' : ''),
    name: el.getAttribute('name') || '', id: el.id || '', valor: el.value == null ? '' : String(el.value), texto: textoOpcao(el),
    dataOption: (el.dataset && el.dataset.option) || '', rotuloFor: Boolean(rotuloFor(el)), visivel: visivel(el),
    obrigatorio: Boolean(el.required) || el.getAttribute('aria-required') === 'true',
    opcoes: el.tagName === 'SELECT' ? [...el.options].filter((o) => o.value !== '').map((o) => ({ valor: o.value, texto: txt(o) })) : undefined,
  })
  const host = location.host
  const ats = host.includes('ashbyhq') ? 'ashby' : host.includes('lever.co') ? 'lever' : 'greenhouse'
  const campos = []
  if (ats === 'ashby') {
    for (const label of document.querySelectorAll('label.ashby-application-form-question-title')) {
      const chave = label.htmlFor
      if (!chave) continue
      const dono = label.closest('[data-field-path]')
      const cont = dono && dono.getAttribute('data-field-path') === chave ? dono : label.parentElement
      const base = cont === dono ? '[data-field-path="' + chave + '"]' : cont.tagName.toLowerCase() + ':has(> label[for="' + chave + '"])'
      const descricao = [...cont.querySelectorAll('p')].filter((p) => !p.closest('label') && !p.closest('[role=presentation]')).map(txt).join(' ')
      campos.push({ chave, rotulo: txt(label), descricao, obrigatorio: /_required/.test(label.className), base,
        controles: [...cont.querySelectorAll('input, textarea, select, button[data-option]')].map(ctrl) })
    }
  } else if (ats === 'lever') {
    for (const li of document.querySelectorAll('form .application-question')) {
      if (li.classList.contains('awli-application-row')) continue
      const els = [...li.querySelectorAll('input, textarea, select')].filter((el) => el.type !== 'hidden')
      if (!els.length) continue
      const nome = els[0].getAttribute('name') || els[0].id
      const label = li.querySelector('.application-label .text') || li.querySelector('.application-label') || li.querySelector('label')
      campos.push({ chave: nome, rotulo: txt(label), descricao: '', obrigatorio: Boolean(li.querySelector('.required')) || els.some((el) => el.required),
        base: null, controles: els.map(ctrl) })
    }
  } else {
    const form = document.querySelector('#application-form') || document.querySelector('#application_form') || document.querySelector('form')
    const grupos = new Map()
    const els = form ? [...form.querySelectorAll('input, textarea, select')] : []
    for (const el of els) {
      const tipo = (el.getAttribute('type') || '').toLowerCase()
      if (tipo === 'hidden' || tipo === 'submit') continue
      if (el.closest('.iti__dropdown-content')) continue
      if (!el.id && !el.name) continue
      if (el.getAttribute('aria-hidden') === 'true' && !el.id) continue
      if (/^(resume_text|cover_letter_text)$/.test(el.id) && !visivel(el)) continue
      const chave = (tipo === 'radio' || tipo === 'checkbox') && el.name ? el.name : (el.id || el.name)
      if (!grupos.has(chave)) grupos.set(chave, [])
      grupos.get(chave).push(el)
    }
    for (const [chave, lista] of grupos) {
      const el = lista[0]
      let rotulo = ''
      const grupo = el.closest('[role=group][aria-labelledby]')
      if (el.type === 'file' && grupo) rotulo = txt(document.getElementById(grupo.getAttribute('aria-labelledby')))
      else if ((el.type === 'radio' || el.type === 'checkbox') && el.closest('fieldset')) rotulo = txt(el.closest('fieldset').querySelector('legend')) || txt(rotuloFor(el))
      else if (el.getAttribute('aria-labelledby')) rotulo = el.getAttribute('aria-labelledby').split(' ').map((id) => txt(document.getElementById(id))).join(' ')
      if (!rotulo) rotulo = txt(rotuloFor(el)) || el.getAttribute('aria-label') || txt(el.closest('label'))
      const cont = el.closest('.field-wrapper, fieldset, .select, .file-upload, .text-input-wrapper') || el.parentElement
      const obrigatorio = lista.some((x) => x.required || x.getAttribute('aria-required') === 'true') || (grupo && grupo.getAttribute('aria-required') === 'true') || /\*\s*$/.test(rotulo)
      campos.push({ chave: chave.replace(/\[\]$/, ''), rotulo, descricao: '', obrigatorio, base: null, controles: lista.map(ctrl) })
    }
  }
  const submit = ats === 'ashby' ? document.querySelector('button.ashby-application-form-submit-button') || [...document.querySelectorAll('button')].find((b) => /submit application/i.test(txt(b)))
    : ats === 'lever' ? document.querySelector('#btn-submit') : document.querySelector('#application-form button[type=submit], form button[type=submit], #submit_app')
  return { ats, url: location.href, titulo: document.title, texto: txt(document.body).slice(0, 20000), campos, temSubmit: Boolean(submit) }
})()`

// Estado da página depois do clique: URL, texto, desafio de captcha visível e mensagens de validação.
const ESTADO = String.raw`(() => {
  const visivel = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 30 && r.height > 30 && r.bottom > 0 && r.top > -1000 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.1 }
  const txt = (el) => (el ? (el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim()
  let captcha = { visivel: false, detalhe: null }
  for (const f of document.querySelectorAll('iframe')) {
    const src = f.src || ''
    const r0 = f.getBoundingClientRect()
    const desafio = (/hcaptcha/.test(src) && (/frame=(challenge|checkbox)/.test(src) || (/frame=enclave/.test(src) && r0.width > 200 && r0.height > 200))) || (/recaptcha/.test(src) && (/bframe/.test(src) || (/anchor/.test(src) && !/size=invisible/.test(src)))) || /challenges\.cloudflare\.com|turnstile|arkoselabs|funcaptcha/.test(src)
    if (desafio && visivel(f)) { captcha = { visivel: true, detalhe: src.split('?')[0].split('#')[0] }; break }
  }
  const erros = []
  const vistos = new Set()
  const candidatos = document.querySelectorAll('[role=alert], [id$="-error"], [class*="error" i], [class*="Error"], .application-error, .error-message, [aria-live=assertive]')
  for (const el of candidatos) {
    const r = el.getBoundingClientRect()
    if (!(r.width > 0 && r.height > 0)) continue
    const mensagem = txt(el)
    if (!mensagem || mensagem.length > 400 || vistos.has(mensagem)) continue
    if (el.querySelector('[role=alert], [id$="-error"], [class*="error" i]')) continue
    vistos.add(mensagem)
    const cont = el.closest('[data-field-path], .application-question, .field-wrapper, fieldset, .select')
    let chave = null
    if (cont) {
      chave = cont.getAttribute('data-field-path')
      if (!chave) { const c = cont.querySelector('input:not([type=hidden]), textarea, select'); chave = c ? (c.getAttribute('name') || c.id) : null }
    }
    if (!chave && el.id && /-error$/.test(el.id)) chave = el.id.replace(/-error$/, '')
    erros.push({ chave, mensagem })
  }
  return { url: location.href, texto: txt(document.body).slice(0, 20000), captcha, erros }
})()`

// Lê o que ficou preenchido em cada campo (para conferir os obrigatórios antes de enviar).
function scriptLeitura(campos) {
  return `(() => {
  const campos = ${JSON.stringify(campos.map(({ chave, tipo, seletor, alvos }) => ({ chave, tipo, seletor, alvos })))}
  const q = (s) => { try { return document.querySelector(s) } catch { return null } }
  const saida = {}
  for (const c of campos) {
    const el = q(c.seletor)
    let ok = false
    if (!el && c.tipo === 'file') {
      // O Greenhouse troca o input pelo nome do arquivo depois do upload.
      const grupo = document.querySelector('[aria-labelledby="upload-label-' + c.chave + '"]')
      saida[c.chave] = Boolean(grupo && /\\.(pdf|docx?)\\b/i.test(grupo.innerText || ''))
      continue
    }
    if (!el) { saida[c.chave] = null; continue }
    if (c.tipo === 'file') {
      const cont = el.closest('[data-field-path], .application-question, .field-wrapper, li') || el.parentElement
      ok = (el.files && el.files.length > 0) || /\\.(pdf|docx?)\\b/i.test((cont && cont.innerText) || '')
    } else if (c.tipo === 'yesno') ok = Boolean(el.querySelector('button[aria-pressed=true]')) || Boolean(el.querySelector('input[type=checkbox]') && el.querySelector('[class*=active], [class*=selected]'))
    else if (c.tipo === 'radio' || c.tipo === 'checkbox-grupo') {
      const alvos = Object.values(c.alvos || {}).map(q).filter(Boolean).map((a) => a.tagName === 'LABEL' ? document.getElementById(a.htmlFor) : a)
      ok = alvos.some((a) => a && a.checked) || Boolean(el.querySelector && el.querySelector('input:checked'))
    } else if (c.tipo === 'checkbox') ok = el.checked
    else if (c.tipo === 'combobox') {
      const cont = el.closest('.select__control, [class*=-control], [data-field-path], fieldset, .field-wrapper') || el.parentElement
      const unico = cont && cont.querySelector('[class*=singleValue], [class*=single-value], [class*=multiValue], [class*=multi-value]')
      ok = Boolean(el.value && el.value.trim()) || Boolean(unico && unico.innerText.trim())
    } else if (c.tipo === 'select') ok = el.value !== ''
    else ok = Boolean(el.value && el.value.trim())
    saida[c.chave] = ok
  }
  return saida
})()`
}

// As opções abertas de um combobox (Ashby, react-select do Greenhouse, local do Lever), com um seletor clicável.
const OPCOES_ABERTAS = String.raw`(() => {
  const visivel = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const lista = [...document.querySelectorAll('[role=option], .select__option, .dropdown-location, .dropdown-results > div')].filter(visivel)
  return lista.slice(0, 60).map((el, i) => {
    let seletor = el.id ? '[id="' + el.id.replace(/"/g, '\\"') + '"]' : null
    if (!seletor) { el.setAttribute('data-sb-opcao', String(i)); seletor = '[data-sb-opcao="' + i + '"]' }
    return { texto: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim(), seletor }
  })
})()`

// ---------- Navegador ----------

function nav(args, { entrada = undefined, json = true, tolerante = false, tempo = 60000 } = {}) {
  try {
    const saida = execFileSync(NAV, [SERVICO, ...(json ? ['--json'] : []), ...args], {
      input: entrada,
      encoding: 'utf8',
      timeout: tempo,
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    if (!json) return saida
    const dados = JSON.parse(saida.trim().split('\n').pop())
    if (!dados.success && !tolerante) throw new Error(dados.error || `falhou: ${args.join(' ')}`)
    return dados.data
  } catch (erro) {
    if (tolerante) return null
    const texto = String(erro.stdout || '')
      .trim()
      .split('\n')
      .pop()
    let msg = erro.message
    try {
      msg = JSON.parse(texto).error || msg
    } catch {}
    throw new Error(`nav ${args[0]}: ${msg}`)
  }
}

function avaliar(script) {
  return nav(['eval', '--stdin'], { entrada: script })?.result
}

// Clique pelo próprio DOM: alguns botões (o yes/no do Ashby) só registram o evento
// quando o clique vem do elemento, e o mouse do navegador não chega neles.
function clicarJs(seletor) {
  return avaliar(`(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (!el) return false; el.click(); return true })()`)
}

// Alguma opção do grupo de radio/caixa ficou marcada?
function grupoMarcado(campo) {
  const alvos = Object.values(campo.alvos ?? {})
  return avaliar(
    `(() => { const s = ${JSON.stringify(alvos)}; return s.map(x => document.querySelector(x)).filter(Boolean).map(a => a.tagName === 'LABEL' ? document.getElementById(a.htmlFor) : a).some(a => a && a.checked) })()`,
  )
}

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms))
const pausa = () => dormir(350 + Math.floor(Math.random() * 850))

async function abrir(url, ats) {
  nav(['open', url], { tempo: 90000 })
  const espera = {
    ashby: '.ashby-application-form-field-entry',
    lever: 'form [name="name"], form [name="email"]',
    greenhouse: '#first_name, [name="job_application[first_name]"], #application-form input',
  }[ats]
  nav(['wait', espera], { tolerante: true, tempo: 40000 })
  await dormir(1200)
}

// ---------- Dados ----------

function ler(nome, padrao) {
  const caminho = join(DIR, nome)
  if (!existsSync(caminho)) return padrao
  return JSON.parse(readFileSync(caminho, 'utf8'))
}

export function gravarAtomico(caminho, dados) {
  const tmp = `${caminho}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(dados, null, 2)}\n`)
  renameSync(tmp, caminho)
}

function atualizarEnvios(id, dados) {
  mkdirSync(DIR, { recursive: true })
  const proximos = registrarEnvio(ler('envios.json', {}), id, dados)
  gravarAtomico(join(DIR, 'envios.json'), proximos)
  return proximos[id]
}

export function acharVaga(listasDosDias, entrada) {
  for (const lista of listasDosDias) {
    const vaga = (lista ?? []).find((v) => v.id === entrada || v.url === entrada || v.aplicar === entrada)
    if (vaga) return vaga
  }
  return null
}

// A vaga gravada nos dias (vagas.mjs marcar), pelo id, URL ou link de candidatura; null se não há.
function vagaDosDias(entrada) {
  const pasta = join(DIR, 'dias')
  const dias = existsSync(pasta)
    ? readdirSync(pasta)
        .filter((nome) => nome.endsWith('.json'))
        .sort()
        .reverse()
    : []
  return acharVaga(
    dias.map((nome) => JSON.parse(readFileSync(join(pasta, nome), 'utf8'))).map((d) => (Array.isArray(d) ? d : (d?.vagas ?? []))),
    entrada,
  )
}

function vagaDe(entrada) {
  const vaga = vagaDosDias(entrada)
  const ident = identificar(vaga?.id ?? entrada)
  return { ...ident, url: vaga?.url ?? ident.url, titulo: vaga?.titulo, empresa: vaga?.empresa, vaga }
}

async function json(url, opcoes = {}) {
  try {
    const resposta = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(TEMPO_MS) })
    return resposta.ok ? await resposta.json() : null
  } catch {
    return null
  }
}

const CONSULTA_ASHBY =
  'query ApiJobPosting($organizationHostedJobsPageName: String!, $jobPostingId: String!) { jobPosting(organizationHostedJobsPageName: $organizationHostedJobsPageName, jobPostingId: $jobPostingId) { id title descriptionHtml applicationForm { sections { title descriptionHtml fieldEntries { ... on FormFieldEntry { id field isRequired descriptionHtml } } } } } }'

async function dadosDaApi({ ats, slug, jobId }) {
  if (ats === 'ashby') {
    const dados = await json('https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ operationName: 'ApiJobPosting', variables: { organizationHostedJobsPageName: slug, jobPostingId: jobId }, query: CONSULTA_ASHBY }),
    })
    const vaga = dados?.data?.jobPosting
    const secoes = (vaga?.applicationForm?.sections ?? []).map((s) => textoPlano(s.descriptionHtml)).join(' ')
    return { bruto: vaga, texto: `${textoPlano(vaga?.descriptionHtml)} ${secoes}` }
  }
  if (ats === 'greenhouse') {
    const vaga = await json(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${jobId}?questions=true`)
    const perguntas = [...(vaga?.questions ?? [])].map((q) => `${q.label}. ${textoPlano(q.description)}`).join('\n')
    return { bruto: vaga, texto: `${textoPlano(vaga?.content)}\n${perguntas}`, absoluteUrl: vaga?.absolute_url }
  }
  const vaga = await json(`https://api.lever.co/v0/postings/${slug}/${jobId}`)
  const listas = (vaga?.lists ?? []).map((l) => `${l.text}: ${textoPlano(l.content)}`).join('\n')
  return { bruto: vaga, texto: `${vaga?.descriptionPlain ?? ''}\n${listas}\n${vaga?.additionalPlain ?? ''}` }
}

// ---------- Comandos ----------

async function lerFormulario(entrada) {
  const vaga = vagaDe(entrada)
  const api = await dadosDaApi(vaga)
  const url = urlDoFormulario({ ...vaga, absoluteUrl: api.absoluteUrl })
  await abrir(url, vaga.ats)
  const pagina = avaliar(EXTRATOR)
  if (!pagina?.campos?.length) throw new Error(`formulário sem campos em ${url} (vaga fechada, login ou página mudou)`)
  let campos = pagina.campos.flatMap(separarTelefone).map(classificar).filter(Boolean)
  if (vaga.ats === 'ashby') campos = juntarAshby(campos, api.bruto?.applicationForm)
  if (vaga.ats === 'greenhouse') campos = juntarGreenhouse(campos, api.bruto)
  const textoForm = campos.map((c) => `${c.rotulo}. ${c.descricao ?? ''} ${(c.opcoes ?? []).length < 6 ? (c.opcoes ?? []).join('. ') : ''}`).join('\n')
  const estado = avaliar(ESTADO)
  return {
    vaga,
    url: pagina.url,
    temSubmit: pagina.temSubmit,
    campos,
    politicaIa: politicaIa(`${api.texto}\n${textoForm}`),
    captchaVisivel: Boolean(estado?.captcha?.visivel),
  }
}

function publico(campo) {
  const { alvos, ...resto } = campo
  return resto
}

async function formulario(entrada) {
  const lido = await lerFormulario(entrada)
  return {
    id: lido.vaga.id,
    ats: lido.vaga.ats,
    url: lido.url,
    campos: lido.campos.map(publico),
    politicaIa: lido.politicaIa,
    captchaVisivel: lido.captchaVisivel,
  }
}

// O currículo camaleão da vaga (camaleao.mjs gerar <id>), se já existe; senão null e vale o original.
export function curriculoDaVaga(id, existe = existsSync) {
  const { pdf } = caminhosCamaleao(id)
  return existe(pdf) ? pdf : null
}

async function rascunho(entrada) {
  const lido = await lerFormulario(entrada)
  const perfil = ler('respostas.json', {})
  const camaleao = curriculoDaVaga(lido.vaga.id)
  const sugestoes = sugerirRespostas(lido.campos, camaleao ? { ...perfil, curriculo_en: camaleao } : perfil)
  return {
    id: lido.vaga.id,
    ats: lido.vaga.ats,
    url: lido.url,
    curriculo: camaleao ? 'camaleao' : 'original',
    politicaIa: lido.politicaIa,
    captchaVisivel: lido.captchaVisivel,
    respostas: sugestoes,
    semResposta: lido.campos
      .filter((c) => vazio(sugestoes[c.chave]))
      .map((c) => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, obrigatorio: c.obrigatorio, opcoes: c.opcoes })),
  }
}

async function digitar(seletor, texto) {
  nav(['click', seletor])
  nav(['press', 'Control+a'], { tolerante: true })
  nav(['keyboard', 'type', String(texto)], { tempo: 120000 })
}

async function preencherTexto(campo, valor) {
  const texto = String(valor)
  nav(['fill', campo.seletor, texto], { tempo: 90000 })
  const lido = avaliar(`(() => { const el = document.querySelector(${JSON.stringify(campo.seletor)}); return el ? el.value : null })()`)
  if (lido !== texto) await digitar(campo.seletor, texto)
}

async function preencherCombobox(campo, valor) {
  const busca = typeof valor === 'object' && valor ? valor.busca : String(valor)
  const desejada = typeof valor === 'object' && valor ? (valor.opcao ?? valor.busca) : String(valor)
  try {
    nav(['click', campo.seletor])
  } catch (erro) {
    // Campo coberto por cabeçalho fixo (Lever): centraliza na tela e tenta de novo; senão, foca pelo DOM.
    if (!/covered by/i.test(erro.message)) throw erro
    avaliar(`(() => { const el = document.querySelector(${JSON.stringify(campo.seletor)}); if (el) el.scrollIntoView({ block: 'center' }) })()`)
    await dormir(300)
    try {
      nav(['click', campo.seletor])
    } catch {
      avaliar(`(() => { const el = document.querySelector(${JSON.stringify(campo.seletor)}); if (el) { el.focus(); el.click() } })()`)
    }
  }
  await dormir(300)
  nav(['keyboard', 'type', busca])
  let escolhida = null
  for (let tentativa = 0; tentativa < 8 && !escolhida; tentativa++) {
    await dormir(700)
    let abertas = avaliar(OPCOES_ABERTAS) ?? []
    // Alguns autocompletes (local do Lever) só buscam depois de um novo ciclo de teclas: apaga e digita de novo.
    if (!abertas.length && tentativa === 2) {
      nav(['press', 'Control+a'], { tolerante: true })
      nav(['press', 'Backspace'], { tolerante: true })
      await dormir(400)
      nav(['keyboard', 'type', busca])
      await dormir(1500)
      abertas = avaliar(OPCOES_ABERTAS) ?? []
    }
    const texto = escolherOpcao(
      abertas.map((o) => o.texto),
      desejada,
    )
    escolhida = abertas.find((o) => o.texto === texto) ?? (tentativa >= 3 && abertas.length && !campo.opcoes?.length ? abertas[0] : null)
    if (escolhida) nav(['click', escolhida.seletor])
  }
  if (!escolhida && (campo.chave === 'location' || /location-input/.test(campo.seletor)) && lugarLever(busca, desejada)) return null
  if (!escolhida) throw new Error(`combobox "${campo.rotulo}": nenhuma opção para "${desejada}"`)
}

// Local do Lever: o autocomplete às vezes não abre com teclas sintéticas. Usa a mesma busca da página
// (/searchLocations) e grava o texto visível e o campo oculto selectedLocation, como o widget faz.
function lugarLever(busca, desejada) {
  const script = `(async () => {
    const lista = await (await fetch('/searchLocations?text=' + encodeURIComponent(${JSON.stringify(String(busca))}))).json()
    const alvo = ${JSON.stringify(String(desejada))}.toLowerCase()
    const sem = (t) => t.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()
    const item = lista.find((l) => sem(l.name).startsWith(sem(alvo))) || lista[0]
    if (!item) return null
    const input = document.querySelector('#location-input')
    // Como o clique numa opção do widget: lista fechada antes (o blur com a lista aberta apaga os dois campos).
    document.querySelectorAll('.dropdown-container').forEach((el) => { el.style.display = 'none' })
    input.value = item.name
    document.querySelector('#selected-location').value = JSON.stringify(item)
    return item.name
  })()`
  return Boolean(avaliar(script))
}

async function preencher(campo, valor) {
  if (campo.tipo === 'file') return nav(['upload', campo.seletor, String(valor)])
  if (['text', 'email', 'tel', 'url', 'textarea'].includes(campo.tipo)) return preencherTexto(campo, valor)
  if (campo.tipo === 'select') {
    const opcao = escolherOpcao(campo.opcoes, valor) ?? String(valor)
    return nav(['select', campo.seletor, opcao])
  }
  if (campo.tipo === 'combobox') return preencherCombobox(campo, valor)
  if (campo.tipo === 'checkbox') {
    if (valor === false || /^(no|false|não|nao)$/i.test(String(valor))) return null
    return nav(['check', campo.seletor])
  }
  if (campo.tipo === 'radio' || campo.tipo === 'yesno') {
    const opcao = escolherOpcao(Object.keys(campo.alvos ?? {}), valor)
    if (!opcao) throw new Error(`"${campo.rotulo}": opção "${valor}" não existe (${Object.keys(campo.alvos ?? {}).join(' / ')})`)
    if (campo.tipo === 'yesno') {
      if (!clicarJs(campo.alvos[opcao])) throw new Error(`"${campo.rotulo}": botão "${opcao}" não apareceu`)
      await pausa()
      return null
    }
    const seletor = campo.alvos[opcao]
    nav(['click', seletor])
    await pausa()
    // O clique do mouse às vezes não chega no rótulo do Ashby: refaz pelo DOM.
    if (!grupoMarcado(campo)) clicarJs(seletor)
    return null
  }
  if (campo.tipo === 'checkbox-grupo') {
    for (const item of [].concat(valor)) {
      const opcao = escolherOpcao(Object.keys(campo.alvos ?? {}), item)
      if (!opcao) throw new Error(`"${campo.rotulo}": opção "${item}" não existe`)
      const seletor = campo.alvos[opcao]
      // Caixa coberta por outro elemento (cabeçalho fixo do Lever): o clique do mouse falha e vai pelo DOM.
      nav(['click', seletor], { tolerante: true })
      await pausa()
      if (!grupoMarcado(campo)) clicarJs(seletor)
    }
    return null
  }
  throw new Error(`tipo sem preenchimento: ${campo.tipo}`)
}

function nomeCaptura(id, etapa) {
  const pasta = join(DIR, 'capturas')
  mkdirSync(pasta, { recursive: true })
  const quando = new Date().toISOString().replace(/[:.]/g, '-')
  return join(pasta, `${id.replace(/[^a-z0-9-]+/gi, '_')}-${quando}-${etapa}.png`)
}

function capturar(id, etapa) {
  const caminho = nomeCaptura(id, etapa)
  return nav(['screenshot', '--full', caminho], { tolerante: true }) ? caminho : null
}

const BOTAO_ENVIAR = {
  ashby: 'button.ashby-application-form-submit-button',
  lever: '#btn-submit',
  greenhouse: '#application-form button[type="submit"], form button[type="submit"]',
}

// ---------- Empresa bloqueada e fontes plugáveis ----------

// O nome ou slug bloqueado da vaga (slugs de bloqueadas.json), ou null.
export function bloqueioDaVaga(vaga, bloqueadas = []) {
  const slugDoId = String(vaga?.id ?? '').split(':')[1]
  return [vaga?.empresa, vaga?.slug, slugDoId].filter(Boolean).find((n) => empresaBloqueada(n, bloqueadas)) ?? null
}

// A empresa bloqueada citada na página (url, título ou texto) logo antes do clique final, ou null.
export function paginaBloqueada(texto, bloqueadas = []) {
  return bloqueadaNoTexto(texto, bloqueadas)
}

// ATS que o vagas.mjs busca mas sem envio automático pelo navegador: a pessoa se candidata pela página.
export const ATS_SEM_ENVIO = ['smartrecruiters', 'recruitee', 'teamtailor', 'workable']

export function atsSemEnvio(entrada) {
  const texto = String(entrada ?? '')
  const id = texto.match(/^([a-z]+):/)?.[1]
  if (ATS_SEM_ENVIO.includes(id)) return id
  if (/smartrecruiters\.com/i.test(texto)) return 'smartrecruiters'
  if (/recruitee\.com/i.test(texto)) return 'recruitee'
  if (/teamtailor\.com/i.test(texto)) return 'teamtailor'
  if (/workable\.com/i.test(texto)) return 'workable'
  return null
}

// A fonte plugável que atende a vaga (id ou URL), se houver.
export function fonteDa(fontes, entrada) {
  return (fontes ?? []).find((f) => typeof f.serve === 'function' && typeof f.enviar === 'function' && f.serve(entrada)) ?? null
}

// O PDF que vai na candidatura: o camaleão da vaga (camaleao.mjs gerar <id>) ou o original no idioma da vaga.
export function curriculoParaEnvio(vaga, perfil = {}, { camaleao = curriculoDaVaga, descricao = (id) => lerDescricao(id, DIR) } = {}) {
  const pdf = camaleao(vaga.id)
  if (pdf) return { pdf, curriculo: 'camaleao' }
  const texto = descricao(vaga.id) || vaga.descricao || vaga.requisitos || ''
  const idioma = texto ? idiomaDaVaga(texto) : 'en'
  return { pdf: (idioma === 'pt' ? perfil.curriculo_pt : perfil.curriculo_en) ?? perfil.curriculo_en ?? null, curriculo: `original-${idioma}` }
}

// Envio por uma fonte plugável: bloqueio e trava de duplicada aqui, o resto (navegador, teto diário, 2ª checagem da
// empresa na tela) na própria fonte. Registra o resultado em envios.json (fora seco e recusada).
export async function enviarPorFonte(
  fonte,
  vaga,
  {
    respostas = {},
    perfil = {},
    seco = false,
    bloqueadas = [],
    envios = {},
    registrar = (..._registro) => {},
    camaleao = undefined,
    descricao = undefined,
  } = {},
) {
  const id = vaga.id
  const base = { id, fonte: fonte.nome }
  const barrada = bloqueioDaVaga(vaga, bloqueadas)
  if (barrada) return { ...base, resultado: 'recusada', detalhes: { motivo: `empresa bloqueada (${barrada})` }, screenshots: [] }
  const trava = podeEnviar(envios, id)
  if (!trava.ok) return { ...base, resultado: 'recusada', detalhes: { motivo: trava.motivo }, screenshots: [] }
  const { pdf, curriculo } = curriculoParaEnvio(vaga, perfil, { camaleao, descricao })
  let saida
  try {
    saida = await fonte.enviar(vaga, { respostas, perfil, seco, curriculoPdf: pdf, bloqueadas })
  } catch (erro) {
    saida = { resultado: 'desconhecido', detalhes: { motivo: `a fonte ${fonte.nome} falhou: ${erro.message}` } }
  }
  const resultado = saida?.resultado ?? 'desconhecido'
  const detalhes = { curriculo, curriculoPdf: pdf, ...(saida?.detalhes ?? {}) }
  const screenshots = (saida?.screenshots ?? []).filter(Boolean)
  if (!seco && !['seco', 'recusada'].includes(resultado)) registrar(id, { estado: resultado, fonte: fonte.nome, url: vaga.url ?? null, detalhes, screenshots })
  return { ...base, resultado, detalhes, screenshots }
}

async function enviar(entrada, textoRespostas, { seco = false, assistido = false, fontes = null } = {}) {
  const respostas = JSON.parse(textoRespostas || '{}')
  const bloqueadas = lerBloqueadas(DIR)
  const gravada = vagaDosDias(entrada)
  const alvo = gravada?.id ?? entrada
  const fonte = fonteDa(fontes ?? (await carregarFontes()), alvo)
  if (fonte) {
    const vaga = gravada ?? { id: alvo, url: alvo }
    return enviarPorFonte(fonte, vaga, {
      respostas,
      perfil: ler('respostas.json', {}),
      seco,
      bloqueadas,
      envios: ler('envios.json', {}),
      registrar: atualizarEnvios,
    })
  }
  const semEnvio = atsSemEnvio(alvo)
  if (semEnvio) {
    const barrada = bloqueioDaVaga(gravada ?? { id: alvo }, bloqueadas)
    if (barrada) return { id: alvo, resultado: 'recusada', detalhes: { motivo: `empresa bloqueada (${barrada})` }, screenshots: [] }
    return {
      id: alvo,
      resultado: 'desconhecido',
      detalhes: { motivo: `${semEnvio}: sem envio automático; candidatar pela página da vaga`, url: gravada?.aplicar ?? gravada?.url ?? alvo, semEnvio: true },
      screenshots: [],
    }
  }
  const vaga = vagaDe(entrada)
  const id = vaga.id
  const barrada = bloqueioDaVaga(vaga, bloqueadas)
  if (barrada) return { id, resultado: 'recusada', detalhes: { motivo: `empresa bloqueada (${barrada})` }, screenshots: [] }
  const trava = podeEnviar(ler('envios.json', {}), id)
  if (!trava.ok) return { id, resultado: 'recusada', detalhes: { motivo: trava.motivo }, screenshots: [] }
  const lido = await lerFormulario(entrada)
  const screenshots = []
  if (lido.captchaVisivel && !assistido) {
    screenshots.push(capturar(id, 'captcha'))
    return { id, resultado: 'captcha', detalhes: { motivo: 'desafio visível ao abrir o formulário' }, screenshots: screenshots.filter(Boolean) }
  }
  const validacao = validarRespostas(lido.campos, respostas)
  if (!validacao.ok) return { id, resultado: 'erro-campos', detalhes: { antesDeEnviar: true, ...validacao }, screenshots }
  const falhas = []
  for (const campo of lido.campos) {
    const valor = respostas[campo.chave]
    if (vazio(valor)) continue
    try {
      await preencher(campo, valor)
    } catch (erro) {
      falhas.push({ chave: campo.chave, rotulo: campo.rotulo, erro: erro.message })
    }
    await pausa()
  }
  await dormir(1500)
  const lidos = avaliar(scriptLeitura(lido.campos)) ?? {}
  const vazios = lido.campos.filter((c) => c.obrigatorio && lidos[c.chave] !== true).map((c) => ({ chave: c.chave, rotulo: c.rotulo }))
  screenshots.push(capturar(id, 'antes'))
  if (falhas.length || vazios.length)
    return { id, resultado: 'erro-campos', detalhes: { antesDeEnviar: true, falhas, obrigatoriosVazios: vazios }, screenshots: screenshots.filter(Boolean) }
  const antes = avaliar(ESTADO)
  if (antes?.captcha?.visivel && !assistido)
    return { id, resultado: 'captcha', detalhes: { motivo: antes.captcha.detalhe }, screenshots: screenshots.filter(Boolean) }
  if (seco) return { id, resultado: 'seco', detalhes: { preenchidos: lidos, desconhecidas: validacao.desconhecidas }, screenshots: screenshots.filter(Boolean) }
  if (assistido && antes?.captcha?.visivel) return aguardarCaptcha(id, lido.url, antes, screenshots)
  // 2ª checagem da empresa, na página aberta, logo antes do clique final.
  const naPagina = paginaBloqueada(`${antes?.url ?? ''} ${antes?.texto ?? ''}`, bloqueadas)
  if (naPagina)
    return {
      id,
      resultado: 'recusada',
      detalhes: { motivo: `empresa bloqueada (${naPagina} na página, antes do clique final)` },
      screenshots: screenshots.filter(Boolean),
    }
  atualizarEnvios(id, { estado: 'enviando', url: lido.url })
  nav(['scrollintoview', BOTAO_ENVIAR[vaga.ats]], { tolerante: true })
  await pausa()
  nav(['click', BOTAO_ENVIAR[vaga.ats]])
  const inicio = Date.now()
  let saida = null
  while (!saida) {
    await dormir(1500)
    const decorridoMs = Date.now() - inicio
    const final = decorridoMs >= ESPERA_RESULTADO_MS
    const agora = avaliar(ESTADO) ?? {}
    saida = classificarResultado({ ...agora, urlAntes: antes?.url, textoAntes: antes?.texto, decorridoMs, final })
  }
  if (assistido && ['captcha', 'desconhecido'].includes(saida.resultado)) return aguardarCaptcha(id, lido.url, antes, screenshots)
  await dormir(800)
  screenshots.push(capturar(id, saida.resultado))
  atualizarEnvios(id, { estado: saida.resultado, detalhes: saida.detalhes, url: lido.url, screenshots: screenshots.filter(Boolean) })
  return { id, resultado: saida.resultado, detalhes: saida.detalhes, screenshots: screenshots.filter(Boolean) }
}

// Captcha assistido: a vaga fica preenchida na tela do captcha, à espera de uma pessoa. Devolve o link da tela.
function aguardarCaptcha(id, url, antes, screenshots) {
  screenshots.push(capturar(id, 'captcha'))
  atualizarEnvios(id, {
    estado: 'aguardando-captcha',
    url,
    assistido: true,
    urlAntes: antes?.url ?? null,
    textoAntes: antes?.texto ?? '',
    screenshots: screenshots.filter(Boolean),
  })
  return { id, resultado: 'aguardando-captcha', link: linkTela(), screenshots: screenshots.filter(Boolean) }
}

function linkTela() {
  try {
    return execFileSync('ssh', ['-o', 'BatchMode=yes', SSH_HOST, `sh ${TELA} link`], { encoding: 'utf8', timeout: 30000 }).trim()
  } catch {
    return null
  }
}

export function avisar(texto) {
  // Sem AVISAR (script que lê a mensagem na entrada padrão), não avisa.
  if (!AVISAR) return false
  try {
    execFileSync('ssh', ['-o', 'BatchMode=yes', SSH_HOST, `bash ${AVISAR}`], { input: texto, encoding: 'utf8', timeout: 60000 })
    return true
  } catch {
    return false
  }
}

const TOKEN_CAPTCHA = `(() => [...document.querySelectorAll('textarea[name="h-captcha-response"], textarea[name="g-recaptcha-response"], input[name="cf-turnstile-response"]')].some((el) => el.value && el.value.length > 20))()`

// Espera a pessoa resolver o captcha na tela: confirma o envio (texto ou URL de confirmação) ou desiste no tempo.
// Se o captcha foi resolvido mas a página não saiu do formulário, clica de novo em enviar (uma vez a cada 20 s).
async function esperar(id, { minutos = 30, avisarNoFim = false } = {}) {
  const registro = ler('envios.json', {})[id]
  if (registro?.estado !== 'aguardando-captcha') throw new Error(`${id} não está aguardando captcha (estado: ${registro?.estado ?? 'nenhum'})`)
  const vaga = vagaDe(id)
  const fim = Date.now() + minutos * 60000
  let ultimoClique = 0
  let saida = null
  let perdido = false
  while (!saida && Date.now() < fim) {
    await dormir(3000)
    let agora
    try {
      agora = avaliar(ESTADO) ?? {}
    } catch {
      continue
    }
    // Chrome fechado ou reaberto vazio (ociosidade, restart): o formulário se perdeu, não adianta esperar.
    if (!/^https?:/.test(agora.url ?? '') || new URL(agora.url).host !== new URL(registro.url).host) {
      perdido = true
      break
    }
    const r = classificarResultado({ ...agora, urlAntes: registro.urlAntes, textoAntes: registro.textoAntes, decorridoMs: 0, final: false })
    if (r?.resultado === 'enviada') {
      saida = r
      break
    }
    if (!agora.captcha?.visivel && Date.now() - ultimoClique > 20000 && avaliar(TOKEN_CAPTCHA)) {
      ultimoClique = Date.now()
      nav(['click', BOTAO_ENVIAR[vaga.ats]], { tolerante: true })
    }
  }
  const screenshots = [capturar(id, saida ? 'enviada' : 'captcha-expirou')].filter(Boolean)
  const estado = saida ? 'enviada' : 'captcha'
  atualizarEnvios(id, {
    estado,
    detalhes: saida?.detalhes ?? { motivo: perdido ? 'a tela do captcha perdeu o formulário' : `captcha não resolvido em ${minutos} min` },
    assistido: true,
    screenshots,
  })
  if (avisarNoFim)
    avisar(
      saida
        ? `✅ Candidatura enviada depois do captcha: ${id}`
        : perdido
          ? `⚠️ A tela do captcha de ${id} perdeu o formulário (o Chrome fechou); a vaga voltou para a fila.`
          : `⏰ O captcha de ${id} não foi resolvido em ${minutos} min; a vaga voltou para a fila.`,
    )
  return { id, resultado: estado, detalhes: saida?.detalhes ?? null, screenshots }
}

function conferir(id, estado) {
  if (!['enviada', 'nao-enviada'].includes(estado)) throw new Error('uso: conferir <id> enviada|nao-enviada')
  return { id, ...atualizarEnvios(id, { estado: estado === 'enviada' ? 'enviada' : 'conferida-nao-enviada', conferidoPorPessoa: true }) }
}

/** @param {string[]} argumentos */
async function principal([comando, alvo, ...resto]) {
  if (comando === 'formulario' && alvo) return formulario(alvo)
  if (comando === 'rascunho' && alvo) return rascunho(alvo)
  if (resto.includes('--assistido') || comando === 'esperar') usarTela()
  if (comando === 'enviar' && alvo) return enviar(alvo, readFileSync(0, 'utf8'), { seco: resto.includes('--seco'), assistido: resto.includes('--assistido') })
  if (comando === 'esperar' && alvo) {
    const i = resto.indexOf('--minutos')
    return esperar(alvo, { minutos: i >= 0 ? Number(resto[i + 1]) : 30, avisarNoFim: resto.includes('--avisar') })
  }
  if (comando === 'conferir' && alvo) return conferir(alvo, resto[0])
  if (comando === 'envios') return ler('envios.json', {})
  throw new Error(
    'uso: candidatar.mjs formulario <id|url> | rascunho <id|url> | enviar <id|url> [--seco|--assistido] < respostas.json | esperar <id> [--minutos N] [--avisar] | conferir <id> enviada|nao-enviada | envios',
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal(process.argv.slice(2))
    .then((saida) => console.log(JSON.stringify(saida, null, 2)))
    .catch((erro) => {
      console.error(erro.message)
      process.exit(1)
    })
}
