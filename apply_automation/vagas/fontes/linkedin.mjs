#!/usr/bin/env node
// Fonte LinkedIn das vagas: busca pela API guest pública (sem login) só de vagas remotas com Candidatura
// simplificada (Easy Apply) e envio pelo navegador (`nav linkedin`, perfil persistente logado).
// Procedimento: AGENTS.md. Contrato das fontes: nome, buscar, serve, enviar, empresaBloqueada.
//
// Uso direto (dados em VAGAS_DIR, padrão /dados/vagas):
//   node fontes/linkedin.mjs buscar [--dias 3] [--limite 40]   vagas novas (JSON)
//   node fontes/linkedin.mjs enviar <id|url> --pdf <curriculo.pdf> [--seco] [< respostas.json]
//   node fontes/linkedin.mjs placar                            envios de hoje contra o teto diário
//
// Regras: nunca se candidata às empresas de bloqueadas.json: a
// checagem vale no buscar e de novo no enviar, lendo a empresa da própria página logo antes do clique final.
// Nunca inventa resposta: pergunta obrigatória sem resposta conhecida devolve "erro-campos" com a lista.
// Teto diário baixo (LINKEDIN_TETO, padrão 15) contado em linkedin-envios.json, para não arriscar a conta.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cargoConfigurado, empresaBloqueada, normalizarEmpresa, lerBloqueadas as lerBloqueadasComum, lerCargos as lerCargosComum } from './comum.mjs'

export const nome = 'linkedin'
export const TETO_DIA = Number(process.env.LINKEDIN_TETO || 15)
const NAV = process.env.NAV_BIN || '/dados/flow/bin/nav'
const SERVICO = process.env.LINKEDIN_NAV_SERVICO || 'linkedin'
const TEMPO_MS = 20000
const DESCRICAO_MAX = 6000
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36'
const BASE = 'https://www.linkedin.com/jobs-guest/jobs/api'

const dir = () => process.env.VAGAS_DIR || '/dados/vagas'
const dormirPadrao = (ms) => new Promise((ok) => setTimeout(ok, ms))

// ---------- Empresas bloqueadas ----------

// Normalização e bloqueio (slugs de bloqueadas.json) vêm de comum.mjs, iguais em todas as fontes.
export { normalizarEmpresa, empresaBloqueada } from './comum.mjs'

function lerJson(nomeArquivo, padrao) {
  const caminho = join(dir(), nomeArquivo)
  if (!existsSync(caminho)) return padrao
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'))
  } catch {
    return padrao
  }
}

function gravarJson(nomeArquivo, dados) {
  mkdirSync(dir(), { recursive: true })
  const caminho = join(dir(), nomeArquivo)
  const tmp = `${caminho}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(dados, null, 2)}\n`)
  renameSync(tmp, caminho)
}

export const lerBloqueadas = () => lerBloqueadasComum(dir())
export const lerCargos = () => lerCargosComum(dir())

// ---------- Identificação ----------

export function serve(url) {
  return (
    /^linkedin:/i.test(String(url ?? '')) ||
    /linkedin\.com\/(?:jobs\/view\/|jobs\/(?:search|collections)[^#]*currentJobId=|jobs-guest\/jobs\/api\/jobPosting\/)/i.test(String(url ?? ''))
  )
}

// "linkedin:acme:4482617482", "https://br.linkedin.com/jobs/view/dev-at-acme-4482617482?…" ou "…currentJobId=448…".
export function jobIdDe(entrada) {
  const texto = typeof entrada === 'object' && entrada ? (entrada.id ?? entrada.url ?? '') : String(entrada ?? '')
  let m = texto.match(/^linkedin:[^:]*:(\d+)$/i)
  if (m) return m[1]
  m = texto.match(/currentJobId=(\d+)/i) || texto.match(/jobPosting[/:](\d+)/i) || texto.match(/\/jobs\/view\/(?:[^/?#]*?-)?(\d{6,})(?:[/?#]|$)/i)
  if (m) return m[1]
  if (typeof entrada === 'object' && entrada?.url && entrada.url !== texto) return jobIdDe(entrada.url)
  return null
}

export const urlDaVaga = (jobId) => `https://www.linkedin.com/jobs/view/${jobId}/`

function slugDoNome(nomeEmpresa) {
  return String(nomeEmpresa ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// ---------- HTML da API guest ----------

function decodificar(texto) {
  return String(texto ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
}

function semTags(html) {
  return decodificar(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|div|h\d)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

function textoDaClasse(html, classe) {
  const m = String(html).match(new RegExp(`class="[^"]*\\b${classe}\\b[^"]*"[^>]*>([\\s\\S]*?)</(?:h\\d|span|a|div|time)>`))
  return m ? semTags(m[1]).replace(/\s+/g, ' ').trim() : ''
}

function slugDoHref(html) {
  const m = String(html).match(/linkedin\.com\/company\/([^/?"&#]+)/)
  if (!m) return ''
  let slug = m[1]
  try {
    slug = decodeURIComponent(slug)
  } catch {}
  return slug
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

// Cartões da busca (seeMoreJobPostings): jobId, título, empresa, slug, local, data e salário.
export function parseBusca(html) {
  const cartoes = []
  for (const pedaco of String(html ?? '')
    .split(/<li[\s>]/)
    .slice(1)) {
    const jobId = pedaco.match(/urn:li:jobPosting:(\d+)/)?.[1]
    if (!jobId) continue
    const sub = pedaco.match(/class="[^"]*base-search-card__subtitle[^"]*"[^>]*>([\s\S]*?)<\/h4>/)?.[1] ?? ''
    cartoes.push({
      jobId,
      titulo: textoDaClasse(pedaco, 'base-search-card__title'),
      empresa: semTags(sub).replace(/\s+/g, ' ').trim(),
      slug: slugDoHref(sub),
      local: textoDaClasse(pedaco, 'job-search-card__location'),
      data: pedaco.match(/<time[^>]*datetime="([^"]+)"/)?.[1] ?? null,
      salario: textoDaClasse(pedaco, 'job-search-card__salary-info') || null,
    })
  }
  return cartoes
}

// Página da vaga (jobPosting/<id>): descrição, empresa, Easy Apply (onsite) ou candidatura externa (offsite).
export function parseVaga(html) {
  const texto = String(html ?? '')
  const inicio = texto.search(/class="[^"]*show-more-less-html__markup/)
  let descricao = ''
  if (inicio >= 0) {
    const abre = texto.indexOf('>', inicio) + 1
    const fins = [texto.indexOf('show-more-less-html__button', abre), texto.indexOf('</section>', abre)].filter((i) => i > 0)
    descricao = semTags(texto.slice(abre, fins.length ? Math.min(...fins) : abre + 40000).replace(/<button[\s\S]*$/, ''))
  }
  const org = texto.match(/<a[^>]*class="[^"]*topcard__org-name-link[^"]*"[^>]*>([\s\S]*?)<\/a>/)
  const criterios = {}
  for (const m of texto.matchAll(/description__job-criteria-subheader"?[^>]*>([\s\S]*?)<\/h3>[\s\S]*?description__job-criteria-text[^>]*>([\s\S]*?)<\/span>/g))
    criterios[semTags(m[1])] = semTags(m[2])
  return {
    descricao: descricao.slice(0, DESCRICAO_MAX),
    empresa: org ? semTags(org[1]).replace(/\s+/g, ' ').trim() : '',
    slug: org ? slugDoHref(org[0]) : '',
    titulo: textoDaClasse(texto, 'top-card-layout__title') || textoDaClasse(texto, 'topcard__title'),
    easyApply: /apply-link-onsite/.test(texto) ? true : /apply-link-offsite/.test(texto) ? false : null,
    fechada: /no longer accepting applications|n[aã]o (?:est[aá] )?aceita(?:ndo)? mais candidaturas/i.test(texto),
    salario: textoDaClasse(texto, 'compensation__salary') || null,
    criterios,
  }
}

// ---------- Busca ----------

// Pré-filtro barato pelo título (o filtro fino de cargo e região é o do vagas.mjs): evita baixar a página de
// vagas claramente fora (vendas, QA, liderança, estágio, dados sem engenharia).
const CARGO_PROVAVEL = /\b(engineer|engineering|developer|dev|swe|programmer|engenheir[oa]s?|desenvolvedor(?:a|es)?|programador(?:a)?)\b/i
const CARGO_FORA =
  /\b(staff|principal|distinguished|lead|tech lead|l[ií]der|lideran[cç]a|manager|gerente|head|director|diretor(?:a)?|vp|intern|internship|est[aá]gi[oa]|estagi[aá]ri[oa]|trainee|apprentice|jovem aprendiz|qa|quality|tester|test|testes|sdet|sales|vendas|comercial|support|suporte|customer|designer|recruit\w*|recrutador(?:a)?|data scien\w*|cientista|hardware|mechanical|mec[aâ]nic[oa]|electrical|el[eé]tric[oa]|civil|firmware|embedded|sap|salesforce|mainframe|cobol)\b/i

// Com cargos.json (lerCargos), valem só os cargos e os termos "fora" da pessoa; sem ele, o padrão acima.
export function cargoProvavel(titulo, cargos = null) {
  if (cargos) return cargoConfigurado(titulo, cargos)
  return CARGO_PROVAVEL.test(String(titulo ?? '')) && !CARGO_FORA.test(String(titulo ?? ''))
}

// Cargos padrão da busca, quando a pessoa não tem cargos.json.
const CARGOS_EN = ['software engineer', 'backend engineer', 'full stack engineer', 'AI engineer', 'python developer', 'node.js developer']
const CARGOS_PT = [
  'engenheiro de software',
  'desenvolvedor backend',
  'desenvolvedor full stack',
  'engenheiro de IA',
  'desenvolvedor python',
  'desenvolvedor node',
]
// Brasil (geoId 106057199) com cargos em pt e en; mundo (92000000) só em inglês. f_WT=2 remoto, f_AL Easy Apply.
// Com cargos.json, os cargos da pessoa nos dois locais.
export function buscasDaRodada(cargos = null) {
  const buscas = []
  const brasil = cargos?.cargos ?? [...CARGOS_EN, ...CARGOS_PT]
  const mundo = cargos?.cargos ?? CARGOS_EN
  for (const termo of brasil) buscas.push({ termo, local: 'Brazil', geoId: '106057199' })
  for (const termo of mundo) buscas.push({ termo, local: 'Worldwide', geoId: '92000000' })
  return buscas
}

export function urlDaBusca({ termo, local, geoId }, { dias = 3, inicio = 0 } = {}) {
  const p = new URLSearchParams({
    keywords: termo,
    location: local,
    geoId,
    f_AL: 'true',
    f_WT: '2',
    f_TPR: `r${Math.max(1, Math.round(dias * 86400))}`,
    sortBy: 'DD',
    start: String(inicio),
  })
  return `${BASE}/seeMoreJobPostings/search?${p}`
}

// GET com pausa e tolerância a 429/999 (o "devagar" do LinkedIn): espera crescente e tenta de novo.
async function pegar(url, { fetchFn = fetch, dormir = dormirPadrao, esperaBase = 8000, tentativas = 4 } = {}) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const resposta = await fetchFn(url, {
        signal: AbortSignal.timeout(TEMPO_MS),
        headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9,pt-BR;q=0.8', accept: 'text/html,*/*' },
      })
      if (resposta.status === 404 || resposta.status === 410) return null
      if (resposta.ok) return await resposta.text()
      if (resposta.status !== 429 && resposta.status !== 999 && resposta.status < 500) return null
    } catch {}
    await dormir(esperaBase * 2 ** i + Math.floor(Math.random() * 1000))
  }
  return null
}

export function publicadaIso(data, agora = Date.now()) {
  if (!data) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(data)) return new Date(Math.min(Date.parse(`${data}T12:00:00-03:00`), agora)).toISOString()
  const quando = Date.parse(data)
  return Number.isFinite(quando) ? new Date(quando).toISOString() : null
}

export const ultimaBusca = {}

// Vagas remotas com Easy Apply no formato do vagas.mjs. Pula as já vistas (vistas.json) e as bloqueadas,
// no cartão da busca e de novo na página da vaga. Com `externas: true`, devolve também as de candidatura
// externa, com `aplicar: "externo"`.
export async function buscar({
  dias = 3,
  limite = 40,
  paginas = 2,
  externas = false,
  pausaMs = [1200, 2600],
  fetchFn = fetch,
  dormir = dormirPadrao,
  esperaBase = 8000,
  cargos = lerCargos(),
  buscas = buscasDaRodada(cargos),
} = {}) {
  const bloqueadas = lerBloqueadas()
  const vistas = lerJson('vistas.json', {})
  const pausa = () => dormir(pausaMs[0] + Math.floor(Math.random() * Math.max(0, pausaMs[1] - pausaMs[0])))
  const opcoes = { fetchFn, dormir, esperaBase }
  const estat = { buscas: 0, cartoes: 0, candidatas: 0, detalhadas: 0, bloqueadas: 0, externas: 0, fechadas: 0, falhas: 0, vagas: 0 }
  const candidatas = new Map()
  for (const busca of buscas) {
    for (let pagina = 0; pagina < paginas; pagina++) {
      const html = await pegar(urlDaBusca(busca, { dias, inicio: pagina * 10 }), opcoes)
      estat.buscas++
      await pausa()
      const cartoes = html ? parseBusca(html) : []
      if (!html) estat.falhas++
      estat.cartoes += cartoes.length
      for (const cartao of cartoes) {
        if (candidatas.has(cartao.jobId)) continue
        if (empresaBloqueada(cartao.empresa, bloqueadas) || empresaBloqueada(cartao.slug, bloqueadas)) {
          estat.bloqueadas++
          continue
        }
        if (!cartaoServe(cartao, vistas, cargos)) continue
        candidatas.set(cartao.jobId, cartao)
      }
      if (cartoes.length < 10) break
    }
  }
  estat.candidatas = candidatas.size
  const vagas = []
  const corte = Date.now() - (dias + 1) * 864e5
  for (const cartao of candidatas.values()) {
    if (limite && vagas.length >= limite) break
    const html = await pegar(`${BASE}/jobPosting/${cartao.jobId}`, opcoes)
    await pausa()
    if (!html) {
      estat.falhas++
      continue
    }
    estat.detalhadas++
    const pagina = parseVaga(html)
    const empresa = pagina.empresa || cartao.empresa
    const slug = pagina.slug || cartao.slug || slugDoNome(empresa)
    if (empresaBloqueada(empresa, bloqueadas) || empresaBloqueada(slug, bloqueadas) || empresaBloqueada(cartao.empresa, bloqueadas)) {
      estat.bloqueadas++
      continue
    }
    if (pagina.fechada) {
      estat.fechadas++
      continue
    }
    if (pagina.easyApply === false) {
      estat.externas++
      if (!externas) continue
    }
    const publicada = publicadaIso(cartao.data)
    if (publicada && Date.parse(publicada) < corte) continue
    const url = urlDaVaga(cartao.jobId)
    vagas.push({
      id: `linkedin:${slug || 'empresa'}:${cartao.jobId}`,
      ats: 'linkedin',
      empresa,
      slug,
      titulo: pagina.titulo || cartao.titulo,
      local: cartao.local,
      remoto: true,
      publicada,
      url,
      aplicar: pagina.easyApply === false ? 'externo' : url,
      salario: pagina.salario || cartao.salario || null,
      descricao: pagina.descricao,
    })
  }
  estat.vagas = vagas.length
  Object.assign(ultimaBusca, estat)
  return vagas
}

function cartaoServe(cartao, vistas, cargos) {
  if (!cartao.titulo || !cargoProvavel(cartao.titulo, cargos)) return false
  const url = urlDaVaga(cartao.jobId)
  if (vistas[url]) return false
  // O id leva o slug, que pode mudar entre o cartão e a página: confere pelo número da vaga também.
  return !Object.keys(vistas).some((chave) => chave.startsWith('linkedin:') && chave.endsWith(`:${cartao.jobId}`))
}

// ---------- Respostas do formulário (Easy Apply) ----------

const limparRotulo = (texto) =>
  String(texto ?? '')
    .replace(/\*+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
const normal = (texto) => normalizarEmpresa(limparRotulo(texto))

function simNao(valor) {
  if (typeof valor === 'boolean') return valor ? 'yes' : 'no'
  const t = String(valor ?? '')
    .trim()
    .toLowerCase()
  if (/^(yes|sim|y|true)\b/.test(t)) return 'yes'
  if (/^(no|n[aã]o|n|false)\b/.test(t)) return 'no'
  return null
}

// A opção que corresponde ao valor ("Yes" → "Sim"; "Brasil" → "Brasil (+55)").
export function escolherOpcao(opcoes, valor) {
  const lista = (opcoes ?? []).filter(Boolean)
  const sn = simNao(valor)
  if (sn) {
    const achada = lista.find((o) => simNao(o) === sn && String(o).trim().split(/\s+/).length <= 3)
    if (achada) return achada
  }
  const alvo = normal(valor)
  if (!alvo) return null
  return (
    lista.find((o) => normal(o) === alvo) ??
    lista.find((o) => normal(o).startsWith(alvo)) ??
    lista.find((o) => alvo.length > 2 && normal(o).includes(alvo)) ??
    null
  )
}

function telefoneNacional(telefone) {
  const digitos = String(telefone ?? '').replace(/\D/g, '')
  return digitos.startsWith('55') && digitos.length >= 12 ? digitos.slice(2) : digitos
}

// Resposta para um campo: primeiro as `respostas` da vaga (chave = rótulo ou trecho dele), depois o perfil
// (respostas.json). Sem resposta conhecida: null (nunca inventa). Salário e anos de experiência só pelas respostas.
/**
 * @param {any} campo
 * @param {{ respostas?: Record<string, any>, perfil?: Record<string, any> }} opcoes
 */
export function resolverResposta(campo, { respostas = {}, perfil = {} } = {}) {
  const rotulo = limparRotulo(campo.rotulo)
  const chaveRotulo = normal(rotulo)
  const pares = Object.entries(respostas ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
  const exata = pares.find(([k]) => normal(k) === chaveRotulo)
  const parcial = pares.filter(([k]) => normal(k).length >= 4 && chaveRotulo.includes(normal(k))).sort((a, b) => normal(b[0]).length - normal(a[0]).length)[0]
  const daVaga = exata ?? parcial
  if (daVaga) return adequar(campo, daVaga[1])
  const r = rotulo.toLowerCase()
  const opcoes = campo.opcoes ?? []
  if (/salary|sal[aá]rio|pretens[aã]o|compensation|remunera|expected pay|ctc/.test(r)) return null
  if (/years? of|anos de|quantos anos|how many years|experi[eê]ncia (com|em)/.test(r)) return null
  if (/c[oó]digo do pa[ií]s|country code|phone country/.test(r))
    return escolherOpcao(opcoes, 'Brasil (+55)') ?? escolherOpcao(opcoes, 'Brazil (+55)') ?? opcoes.find((o) => /\(\+55\)/.test(o)) ?? null
  if (/e-?mail/.test(r)) return adequar(campo, perfil.email)
  if (/phone|telefone|celular|whatsapp|mobile/.test(r)) return adequar(campo, telefoneNacional(perfil.telefone))
  if (/^(first name|primeiro nome|nome|given name)$/.test(r)) return adequar(campo, perfil.primeiro_nome)
  if (/^(last name|sobrenome|surname|family name)$/.test(r)) return adequar(campo, perfil.sobrenome)
  if (/full name|nome completo|^name$/.test(r)) return adequar(campo, perfil.nome)
  if (/linkedin/.test(r)) return adequar(campo, perfil.linkedin)
  if (/github|gitlab/.test(r)) return adequar(campo, perfil.github)
  if (/portf[oó]lio|website|site pessoal|personal site/.test(r)) return adequar(campo, perfil.portfolio)
  if (/sponsor|visa\b|visto/.test(r)) return adequar(campo, simNao(perfil.precisa_de_visto_ou_sponsorship) ?? null)
  if (/(authori[sz]ed|legally|eligible|autoriza[cç][aã]o|autorizad[oa]|permiss[aã]o)/.test(r)) {
    if (/(united states|\bu\.?s\.?a?\b|eua|estados unidos|america)/.test(r)) return adequar(campo, simNao(perfil.autorizado_a_trabalhar_eua))
    if (/(\beu\b|european|europe|uni[aã]o europeia|united kingdom|\buk\b|reino unido)/.test(r))
      return adequar(campo, simNao(perfil.autorizado_a_trabalhar_ue_reino_unido))
    if (/(brazil|brasil)/.test(r) && /brazil|brasil/i.test(perfil.pais ?? '')) return adequar(campo, 'yes')
    return null
  }
  if (/english|ingl[eê]s/.test(r)) {
    if (!/c1|c2|fluent|fluente|nativ|proficien/i.test(perfil.ingles ?? '')) return null
    if (campo.tipo === 'radio' || campo.tipo === 'select') {
      const sim = escolherOpcao(opcoes, 'yes')
      if (sim && opcoes.length <= 3) return sim
      for (const padrao of [/native|nativo|bil[ií]ngue|bilingual/i, /fluent|fluente/i, /c2/i, /proficien|profici[eê]ncia/i, /advanced|avan[cç]ado/i]) {
        const achada = opcoes.find((o) => padrao.test(o))
        if (achada) return achada
      }
      return null
    }
    return /level|n[ií]vel|proficiency/.test(r) ? adequar(campo, perfil.ingles) : null
  }
  if (/contract|contractor|\bpj\b|pessoa jur[ií]dica|freelanc/.test(r)) return adequar(campo, simNao(perfil.aceita_contractor))
  if (/remot/.test(r) && /(comfortable|willing|open to|ok with|confort[aá]vel|aceita|disposto|prefer)/.test(r))
    return adequar(campo, perfil.so_vagas_remotas ? 'yes' : null)
  if (/notice period|aviso pr[eé]vio|start date|when can you start|data de in[ií]cio|dispon[ií]vel para come[cç]ar|quando (voc[eê] )?pode come[cç]ar/.test(r)) {
    if (/\b(days?|dias)\b/.test(r) && /2 weeks|2 semanas/i.test(perfil.aviso_previo_ou_inicio ?? '')) return adequar(campo, '14')
    if (/\b(weeks?|semanas)\b/.test(r) && /2 weeks|2 semanas/i.test(perfil.aviso_previo_ou_inicio ?? '')) return adequar(campo, '2')
    return adequar(campo, perfil.aviso_previo_ou_inicio)
  }
  if (/hear about|how did you (find|discover)|como (voc[eê] )?(soube|conheceu|encontrou)/.test(r)) return adequar(campo, 'LinkedIn')
  if (/relative|family member|parente|familiar|know anyone|conhece algu[eé]m/.test(r)) return adequar(campo, simNao(perfil.parentes_na_empresa))
  if (
    /\b(gender|g[eê]nero|race|ra[cç]a|ethnic\w*|etnia|veteran|disabilit\w*|defici[eê]ncia|sexual orientation|orienta[cç][aã]o sexual|pronouns?|pronomes?|lgbt\w*)\b/.test(
      r,
    )
  ) {
    return opcoes.find((o) => /decline|prefer not|don.?t wish|rather not|prefiro n[aã]o|n[aã]o (desejo|quero) (informar|responder|declarar)/i.test(o)) ?? null
  }
  if (campo.tipo === 'checkbox' && /(i agree|i accept|acknowledge|consent|concordo|aceito|li e |privacy|privacidade|terms|termos)/.test(r))
    return opcoes.length ? [opcoes[0]] : null
  if (/^(city|cidade|location|localiza[cç][aã]o|location \(city\)|current location)/.test(r)) return adequar(campo, perfil.cidade)
  return null
}

// Converte o valor para o tipo do campo; opção inexistente vira null (o campo segue sem resposta).
function adequar(campo, valor) {
  if (valor === undefined || valor === null || valor === '') return null
  if (campo.tipo === 'radio' || campo.tipo === 'select') return escolherOpcao(campo.opcoes, valor)
  if (campo.tipo === 'checkbox')
    return []
      .concat(valor)
      .map((v) => escolherOpcao(campo.opcoes, v))
      .filter(Boolean)
  return String(valor)
}

function vazio(valor) {
  return valor === undefined || valor === null || valor === '' || (Array.isArray(valor) && !valor.length)
}

// ---------- Navegador ----------

// Scripts lidos na página; o comentário inicial (/*sb:...*/) identifica cada um nos testes.
export const SCRIPT_EMPRESA = `/*sb:empresa*/(() => {
  const vis = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length))
  const limpa = (t) => String(t || '').replace(/\\s+/g, ' ').trim()
  const nomes = []
  for (const d of document.querySelectorAll('dialog[open], [role="dialog"]')) {
    const h = d.querySelector('h1, h2, h3')
    const m = limpa(h && h.innerText).match(/^(?:candidate-se (?:à|a) (?:empresa )?|candidatar-se (?:à|a) (?:empresa )?|apply to )(.+)$/i)
    if (m) nomes.push(m[1])
  }
  const partes = document.title.split('|').map(limpa)
  if (partes.length >= 3 && /linkedin/i.test(partes[partes.length - 1])) nomes.push(partes[partes.length - 2])
  const link = [...document.querySelectorAll('main a[href*="/company/"], a[href*="/company/"]')].find((a) => vis(a) && limpa(a.innerText))
  if (link) nomes.push(limpa(link.innerText).split(/\\n/)[0])
  const slug = link ? ((link.getAttribute('href') || '').match(/\\/company\\/([^/?#]+)/) || [])[1] || '' : ''
  return { nomes: [...new Set(nomes.filter(Boolean))], slug, url: location.href, titulo: document.title }
})()`

export const SCRIPT_BOTOES = `/*sb:botoes*/(() => {
  const vis = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length))
  const limpa = (t) => String(t || '').replace(/\\s+/g, ' ').trim()
  const texto = limpa(document.body.innerText).slice(0, 5000)
  const url = location.href
  const semLogin = /\\/(login|authwall|uas\\/login|signup)/i.test(url) || (!document.querySelector('nav, header') && /sign in|entrar/i.test(texto.slice(0, 300)))
  const captcha = /\\/checkpoint\\//i.test(url) || !![...document.querySelectorAll('iframe')].find((f) => /captcha|arkose|funcaptcha|challenge/i.test(f.src || ''))
  const els = [...document.querySelectorAll('button, a')].filter(vis)
  const rot = (el) => limpa(el.innerText) + ' | ' + limpa(el.getAttribute('aria-label'))
  const easy = els.find((el) => /candidatura simplificada|easy apply/i.test(rot(el)))
  let seletor = null
  if (easy) { easy.setAttribute('data-sb-easy', '1'); seletor = '[data-sb-easy="1"]' }
  const ext = !easy && els.find((el) => /^(candidatar-se|apply|candidate-se)\\b/i.test(limpa(el.innerText)) || /no site da empresa|on company website/i.test(el.getAttribute('aria-label') || ''))
  let externa = null
  if (ext) {
    const href = ext.getAttribute('href') || ''
    const m = href.match(/[?&]url=([^&]+)/)
    externa = m ? decodeURIComponent(m[1]) : href || 'externa'
  }
  const jaCandidatou = /candidatou-se|candidatura enviada|you applied|applied \\d|application submitted/i.test(texto) && !easy
  const fechada = /n[aã]o (est[aá] )?aceita(ndo)? mais candidaturas|no longer accepting applications/i.test(texto)
  return { url, semLogin, captcha, easy: seletor, externa, jaCandidatou, fechada }
})()`

export const SCRIPT_PASSO = `/*sb:passo*/(() => {
  const vis = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length))
  const limpa = (t) => String(t || '').replace(/\\s+/g, ' ').trim()
  const dialogos = [...document.querySelectorAll('dialog[open], [role="dialog"], .jobs-easy-apply-modal')].filter(vis)
  const raiz = dialogos.find((d) => /candidat|apply|enviar|submit|avan|next|revis|review|avaliar/i.test(d.innerText || '')) || dialogos[dialogos.length - 1]
  const texto = limpa((raiz || document.body).innerText).slice(0, 3000)
  const captcha = /\\/checkpoint\\//i.test(location.href) || !![...document.querySelectorAll('iframe')].find((f) => /captcha|arkose|funcaptcha|challenge/i.test(f.src || ''))
  const confirmada = /candidatura (foi )?enviada|sua candidatura foi enviada|application (was )?sent|your application was sent|application submitted/i.test(limpa(document.body.innerText).slice(0, 8000))
  if (!raiz) return { modal: false, url: location.href, captcha, confirmada, texto }
  const marca = (el) => { if (!el.getAttribute('data-sb-li')) el.setAttribute('data-sb-li', Math.random().toString(36).slice(2, 10)); return '[data-sb-li="' + el.getAttribute('data-sb-li') + '"]' }
  const rotuloDe = (el) => {
    const porFor = el.id ? raiz.querySelector('label[for="' + CSS.escape(el.id) + '"]') : null
    const fs = el.closest('fieldset')
    const leg = fs ? fs.querySelector('legend') : null
    return limpa((porFor && porFor.innerText) || el.getAttribute('aria-label') || (leg && leg.innerText) || (el.closest('label') && el.closest('label').innerText) || el.placeholder || '')
  }
  const obrig = (el, rot) => !!(el.required || el.getAttribute('aria-required') === 'true' || /\\*\\s*$/.test(rot) || /obrigat|required/i.test(rot))
  const campos = []
  const grupos = {}
  for (const el of raiz.querySelectorAll('input, select, textarea')) {
    const tipo = el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : (el.type || 'text')
    if (['hidden', 'submit', 'button', 'search', 'file'].includes(tipo)) continue
    if (tipo !== 'radio' && tipo !== 'checkbox' && !vis(el)) continue
    if (tipo === 'radio' || tipo === 'checkbox') {
      const fs = el.closest('fieldset')
      const chave = tipo + ':' + (el.name || (fs ? marca(fs) : marca(el)))
      const lab = el.id ? raiz.querySelector('label[for="' + CSS.escape(el.id) + '"]') : el.closest('label')
      // Desde 10/2026 o LinkedIn deixa o label vazio, põe a pergunta no aria-label do input e o texto da opção num <p>
      // ao lado: sobe do input até o bloco que tem texto e não contém outra opção do mesmo grupo.
      const textoOpcao = () => {
        let no = el.parentElement
        while (no && no !== fs && no !== raiz) {
          if ([...no.querySelectorAll('input[type="' + tipo + '"]')].some((x) => x !== el)) return ''
          if (limpa(no.innerText)) return limpa(no.innerText)
          no = no.parentElement
        }
        return ''
      }
      const ariaOpc = limpa(el.getAttribute('aria-label'))
      const opc = limpa((lab && lab.innerText) || (/\\.(pdf|docx?)$/i.test(ariaOpc) ? ariaOpc : '') || textoOpcao() || ariaOpc || el.value)
      if (!grupos[chave]) {
        const leg = fs ? fs.querySelector('legend') : null
        const aria = limpa(el.getAttribute('aria-label'))
        const bloco = fs && fs.parentElement ? limpa(fs.parentElement.innerText) : ''
        // Sem legend nem aria-label de pergunta (grupo de checkbox): a pergunta é o texto do bloco antes do fieldset.
        const antes = fs ? limpa(bloco.replace(limpa(fs.innerText), '')).replace(/[*]\\s*$/, '').trim() : ''
        const rot = limpa((leg && leg.innerText) || (fs && aria !== opc ? aria : '') || antes || (fs ? '' : opc))
        const asterisco = !!rot && (bloco.includes(rot + '*') || bloco.includes(rot + ' *'))
        grupos[chave] = { tipo, rotulo: rot, obrigatorio: obrig(el, rot) || asterisco || !!(fs && fs.getAttribute('aria-required') === 'true'), opcoes: [], alvos: {}, valor: tipo === 'checkbox' ? [] : '' }
        campos.push(grupos[chave])
      }
      const g = grupos[chave]
      g.opcoes.push(opc)
      g.alvos[opc] = lab ? marca(lab) : marca(el)
      if (el.checked) { if (tipo === 'checkbox') g.valor.push(opc); else g.valor = opc }
      continue
    }
    const rotulo = rotuloDe(el)
    const campo = { tipo, rotulo, obrigatorio: obrig(el, rotulo), seletor: marca(el) }
    if (tipo === 'select') {
      const opts = [...el.options]
      campo.opcoes = opts.map((o) => limpa(o.innerText)).filter((o, i) => o && !(i === 0 && /selecion|select an option|escolha/i.test(o)))
      const atual = el.selectedOptions[0]
      campo.valor = atual && atual.value !== '' && !/^(selecionar|selecione|select an option)/i.test(limpa(atual.innerText)) ? limpa(atual.innerText) : ''
    } else {
      campo.valor = el.value || ''
      campo.combobox = el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list'
    }
    campos.push(campo)
  }
  const curriculos = campos.filter((c) => c.tipo === 'radio' && c.opcoes.length && c.opcoes.every((o) => /\\.(pdf|docx?)$/i.test(o)))
  const carregar = [...raiz.querySelectorAll('button, label, [role="button"]')].find((b) => vis(b) && /carregar curr[ií]culo|upload resume|carregar|upload/i.test(limpa(b.innerText || b.getAttribute('aria-label'))))
  const erros = [...raiz.querySelectorAll('[role="alert"], .artdeco-inline-feedback--error')].filter(vis).map((e) => limpa(e.innerText)).filter(Boolean)
  const botoes = {}
  for (const b of raiz.querySelectorAll('button')) {
    if (!vis(b) || b.disabled) continue
    const t = limpa(b.innerText)
    const a = limpa(b.getAttribute('aria-label'))
    if (/enviar candidatura|submit application/i.test(t + ' ' + a)) botoes.enviar = marca(b)
    else if (/^(revisar|review|avaliar)$/i.test(t) || /revise sua candidatura|review your application/i.test(a)) botoes.revisar = marca(b)
    else if (/^(avançar|avancar|next|continuar|continue)$/i.test(t) || /pr[oó]xima etapa|next step/i.test(a)) botoes.avancar = marca(b)
    else if (/^(fechar|dismiss|close)$/i.test(a)) botoes.fechar = marca(b)
    else if (/^(concluído|concluido|done)$/i.test(t)) botoes.concluido = marca(b)
  }
  const cab = raiz.querySelector('h1, h2, h3')
  const seguirEl = [...raiz.querySelectorAll('input[type="checkbox"]')].find((c) => /seguir|follow/i.test(rotuloDe(c)))
  return {
    modal: true, url: location.href, captcha, confirmada,
    titulo: limpa(cab && cab.innerText),
    progresso: (texto.match(/\\d+ de \\d+ p[aá]ginas|\\d+ of \\d+|\\d+%/) || [''])[0],
    campos: campos.filter((c) => !(seguirEl && c.tipo === 'checkbox' && /seguir|follow/i.test(c.rotulo + ' ' + c.opcoes.join(' ')))),
    curriculo: curriculos.length ? { selecionado: curriculos[0].valor, opcoes: curriculos[0].opcoes } : null,
    podeCarregar: !!carregar, erros, botoes,
    seguir: seguirEl ? { marcado: seguirEl.checked, seletor: marca(seguirEl.closest('label') || (seguirEl.id && raiz.querySelector('label[for="' + CSS.escape(seguirEl.id) + '"]')) || seguirEl) } : null,
    texto,
  }
})()`

// O botão "Carregar currículo" cria o input de arquivo na hora e abre o seletor nativo: o script segura o
// input (sem abrir o seletor), deixa no DOM com data-sb-upload e o `upload` do navegador entrega o PDF.
export const SCRIPT_PREPARAR_UPLOAD = `/*sb:preparar-upload*/(() => {
  const segura = (el) => { el.setAttribute('data-sb-upload', '1'); if (!el.isConnected) { el.style.display = 'none'; document.body.appendChild(el) } }
  if (!window.__sbUpload) {
    window.__sbUpload = true
    const click = HTMLInputElement.prototype.click
    HTMLInputElement.prototype.click = function () { if (this.type === 'file') return segura(this); return click.call(this) }
    const picker = HTMLInputElement.prototype.showPicker
    if (picker) HTMLInputElement.prototype.showPicker = function () { if (this.type === 'file') return segura(this); return picker.call(this) }
  }
  document.querySelectorAll('[data-sb-upload]').forEach((e) => e.removeAttribute('data-sb-upload'))
  // O último diálogo nem sempre é o da candidatura (mensagens, avisos): fica com o que tem o botão de carregar.
  const dialogos = [...document.querySelectorAll('dialog[open], [role="dialog"]')]
  const d = dialogos.filter((x) => /carregar curr[ií]culo|upload resume/i.test(x.innerText || '')).pop() || dialogos.pop() || document
  const existente = d.querySelector('input[type="file"]')
  if (existente) { segura(existente); return { ok: true, input: true } }
  const b = [...d.querySelectorAll('button, label, [role="button"]')].find((x) => /carregar curr[ií]culo|upload resume|carregar|upload/i.test(x.innerText || x.getAttribute('aria-label') || ''))
  if (!b) return { ok: false, input: false }
  b.click()
  const inp = document.querySelector('[data-sb-upload]') || [...document.querySelectorAll('input[type="file"]')].pop()
  if (inp) segura(inp)
  return { ok: true, input: !!inp }
})()`

export const SCRIPT_DESCARTAR = `/*sb:descartar*/(() => {
  const vis = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length))
  const botoes = [...document.querySelectorAll('dialog[open] button, [role="dialog"] button, [role="alertdialog"] button')].filter(vis)
  const descartar = botoes.find((b) => /^(descartar|discard)$/i.test(b.innerText.trim()))
  if (descartar) { descartar.click(); return 'descartada' }
  const fechar = botoes.find((b) => /^(fechar|dismiss|close)$/i.test((b.getAttribute('aria-label') || '').trim()))
  if (fechar) { fechar.click(); return 'fechada' }
  return 'nada'
})()`

const scriptClicar = (seletor) =>
  `/*sb:clicar*/(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (!el) return false; el.click(); return true })()`
const SCRIPT_OPCAO = `/*sb:opcao*/(() => { const o = [...document.querySelectorAll('[role="listbox"] [role="option"], .basic-typeahead__selectable')].find((x) => x.offsetWidth || x.offsetHeight); if (!o) return false; o.click(); return true })()`

// "os error 11": o comando chegou ao daemon do nav, mas a resposta se perdeu (pode ou não ter rodado). Nos passos
// intermediários o loop relê a tela depois, então vale como resposta vazia; o clique final (`final: true`) segue estrito.
const RESPOSTA_PERDIDA = /os error 11|Resource temporarily unavailable/i

function navPadrao(args, { entrada = undefined, tolerante = false, tempo = 60000, final = false } = {}) {
  try {
    const saida = execFileSync(NAV, [SERVICO, '--json', ...args], {
      input: entrada,
      encoding: 'utf8',
      timeout: tempo,
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const dados = JSON.parse(saida.trim().split('\n').pop())
    if (!dados.success && !tolerante) throw new Error(dados.error || `falhou: ${args.join(' ')}`)
    return dados.data
  } catch (erro) {
    if (tolerante) return null
    let msg = erro.message
    try {
      msg =
        JSON.parse(
          String(erro.stdout || '')
            .trim()
            .split('\n')
            .pop(),
        ).error || msg
    } catch {}
    if (!final && RESPOSTA_PERDIDA.test(`${msg} ${erro.stderr ?? ''}`)) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000)
      return null
    }
    throw new Error(`nav ${args[0]}: ${msg}`)
  }
}

// ---------- Teto diário e histórico ----------

const ARQUIVO_ENVIOS = 'linkedin-envios.json'
const diaDe = (quando) => new Date(quando).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

// Contam no teto as que saíram ou podem ter saído (enviada, enviando, desconhecido).
export function contarHoje(envios, agora = Date.now()) {
  const hoje = diaDe(agora)
  return Object.values(envios ?? {}).filter((e) => e?.quando && ['enviada', 'enviando', 'desconhecido'].includes(e.estado) && diaDe(e.quando) === hoje).length
}

export function placar(agora = Date.now()) {
  const envios = lerJson(ARQUIVO_ENVIOS, {})
  const enviadas = contarHoje(envios, agora)
  return { data: diaDe(agora), enviadas, teto: TETO_DIA, podeEnviar: Math.max(0, TETO_DIA - enviadas) }
}

function registrar(id, dados) {
  const envios = lerJson(ARQUIVO_ENVIOS, {})
  envios[id] = { ...(envios[id] ?? {}), ...dados, quando: new Date().toISOString() }
  gravarJson(ARQUIVO_ENVIOS, envios)
}

// ---------- Envio ----------

function resolverVaga(vaga) {
  if (typeof vaga === 'string') {
    const jobId = jobIdDe(vaga)
    const slug = vaga.match(/^linkedin:([^:]*):/i)?.[1] ?? ''
    return { id: jobId ? `linkedin:${slug || 'empresa'}:${jobId}` : vaga, jobId, empresa: '', slug, url: jobId ? urlDaVaga(jobId) : vaga }
  }
  const jobId = jobIdDe(vaga)
  return { ...vaga, jobId, id: vaga?.id ?? (jobId ? `linkedin:${vaga?.slug || 'empresa'}:${jobId}` : null), url: jobId ? urlDaVaga(jobId) : vaga?.url }
}

function perfilPadrao() {
  return lerJson('respostas.json', {})
}

// Candidatura simplificada pelo navegador logado. Resultados: enviada | captcha | erro-campos | desconhecido |
// seco | recusada (empresa bloqueada, teto, duplicada, sem login, vaga fechada) | externa (candidatura no site da empresa).
export async function enviar(
  vaga,
  {
    respostas = {},
    curriculoPdf = undefined,
    perfil = undefined,
    seco = false,
    teto = TETO_DIA,
    nav = navPadrao,
    dormir = dormirPadrao,
    bloqueadas = lerBloqueadas(),
  } = {},
) {
  const alvo = resolverVaga(vaga)
  const screenshots = []
  const avaliar = (script) => nav(['eval', '--stdin'], { entrada: script })?.result
  const capturar = (etapa) => {
    const pasta = join(dir(), 'capturas')
    mkdirSync(pasta, { recursive: true })
    const caminho = join(pasta, `linkedin-${alvo.jobId}-${new Date().toISOString().replace(/[:.]/g, '-')}-${etapa}.png`)
    if (nav(['screenshot', caminho], { tolerante: true })) screenshots.push(caminho)
  }
  const pausa = () => dormir(700 + Math.floor(Math.random() * 900))
  const fim = (resultado, detalhes = {}, { registrarEnvio = !seco } = {}) => {
    if (registrarEnvio && alvo.id && !['recusada'].includes(resultado))
      registrar(alvo.id, { estado: resultado, empresa: alvo.empresa ?? '', titulo: alvo.titulo ?? '', url: alvo.url, detalhes, screenshots })
    return { resultado, detalhes, screenshots }
  }
  const descartar = () => {
    avaliar(SCRIPT_DESCARTAR)
    return dormir(1200).then(() => avaliar(SCRIPT_DESCARTAR))
  }

  // 1. Empresa bloqueada pelo que já se sabe da vaga (sem abrir o navegador).
  if (empresaBloqueada(alvo.empresa, bloqueadas) || empresaBloqueada(alvo.slug, bloqueadas))
    return fim('recusada', { motivo: `empresa bloqueada: ${alvo.empresa || alvo.slug}` })
  if (!alvo.jobId) return fim('erro-campos', { motivo: `não reconheço a vaga do LinkedIn: ${alvo.id ?? alvo.url}` }, { registrarEnvio: false })
  // 2. Duplicada e teto diário.
  const envios = lerJson(ARQUIVO_ENVIOS, {})
  const anterior = envios[alvo.id]
  if (anterior && ['enviada', 'enviando', 'desconhecido'].includes(anterior.estado))
    return fim('recusada', { motivo: `já tentada (${anterior.estado}) em ${anterior.quando}: confira antes de tentar de novo` })
  if (!seco && contarHoje(envios) >= teto) return fim('recusada', { motivo: `teto diário do LinkedIn atingido (${teto})` })
  if (!curriculoPdf || !existsSync(curriculoPdf))
    return fim('erro-campos', { motivo: 'sem currículo (curriculoPdf) para anexar', curriculoPdf: curriculoPdf ?? null }, { registrarEnvio: false })
  const dadosPerfil = perfil ?? perfilPadrao()

  // 3. Página da vaga: login, empresa, tipo de candidatura.
  if (!nav(['open', alvo.url], { tempo: 90000, tolerante: true })) {
    // o daemon do navegador às vezes não responde na primeira chamada (subindo ou fechado por ociosidade)
    await dormir(3000)
    nav(['open', alvo.url], { tempo: 90000 })
  }
  await dormir(3500)
  const botoes = avaliar(SCRIPT_BOTOES) ?? {}
  if (botoes.captcha) {
    capturar('captcha')
    return fim('captcha', { motivo: 'desafio do LinkedIn ao abrir a vaga', url: botoes.url })
  }
  if (botoes.semLogin)
    return fim('recusada', { motivo: 'perfil do navegador sem login no LinkedIn (nav linkedin)', url: botoes.url }, { registrarEnvio: false })
  const empresaPagina = avaliar(SCRIPT_EMPRESA) ?? {}
  const nomesPagina = empresaPagina.nomes ?? []
  if (!nomesPagina.length) return fim('recusada', { motivo: 'não consegui ler o nome da empresa na página: não envio às cegas' }, { registrarEnvio: false })
  const bloqueio = [...nomesPagina, empresaPagina.slug].find((n) => empresaBloqueada(n, bloqueadas))
  if (bloqueio) return fim('recusada', { motivo: `empresa bloqueada na página da vaga: ${bloqueio}` })
  if (botoes.fechada) return fim('recusada', { motivo: 'vaga não aceita mais candidaturas' }, { registrarEnvio: false })
  if (botoes.jaCandidatou) return fim('recusada', { motivo: 'o LinkedIn mostra que já houve candidatura a esta vaga' }, { registrarEnvio: false })
  if (!botoes.easy) {
    if (botoes.externa) return fim('externa', { aplicar: botoes.externa, empresa: nomesPagina[0] })
    capturar('sem-botao')
    return fim('desconhecido', { motivo: 'nem Candidatura simplificada nem botão externo na página' }, { registrarEnvio: false })
  }

  // 4. Modal da Candidatura simplificada, passo a passo.
  nav(['click', botoes.easy])
  await dormir(2500)
  const preenchidos = []
  let curriculoCarregado = false
  let esperouCurriculo = false
  let progressoAnterior = null
  for (let passo = 0; passo < 15; passo++) {
    const estado = avaliar(SCRIPT_PASSO) ?? avaliar(SCRIPT_PASSO) ?? {}
    if (estado.captcha) {
      capturar('captcha')
      return fim('captcha', { motivo: 'desafio do LinkedIn no meio da candidatura', passo })
    }
    if (!estado.modal) {
      capturar('sem-modal')
      return fim(
        'desconhecido',
        { motivo: 'o formulário da candidatura sumiu', passo, texto: String(estado.texto ?? '').slice(0, 300) },
        { registrarEnvio: false },
      )
    }
    // Currículo: sobe o PDF da vaga (camaleão) e confere que ele ficou selecionado.
    if ((estado.curriculo || estado.podeCarregar) && /curr[ií]culo|resume/i.test(estado.texto ?? '') && !curriculoCarregado) {
      // eval que perdeu a resposta volta null: tenta de novo antes de desistir.
      const preparo = avaliar(SCRIPT_PREPARAR_UPLOAD) ?? avaliar(SCRIPT_PREPARAR_UPLOAD) ?? {}
      if (!preparo.input) {
        capturar('curriculo')
        await descartar()
        return fim('erro-campos', { motivo: 'não achei onde carregar o currículo', passo }, { registrarEnvio: false })
      }
      // O daemon do nav às vezes devolve "os error 11" no upload (a resposta se perde, o comando pode ter rodado):
      // confere a seleção e, se não pegou, prepara de novo e tenta mais uma vez.
      nav(['upload', '[data-sb-upload="1"]', curriculoPdf], { tempo: 90000, tolerante: true })
      await dormir(5000)
      let depois = avaliar(SCRIPT_PASSO) ?? {}
      if (depois.curriculo?.selecionado !== basename(curriculoPdf) && avaliar(SCRIPT_PREPARAR_UPLOAD)?.input) {
        nav(['upload', '[data-sb-upload="1"]', curriculoPdf], { tempo: 90000, tolerante: true })
        await dormir(5000)
        depois = avaliar(SCRIPT_PASSO) ?? {}
      }
      if (depois.curriculo?.selecionado !== basename(curriculoPdf)) {
        capturar('curriculo')
        await descartar()
        return fim(
          'erro-campos',
          {
            motivo: 'o currículo não ficou selecionado depois do upload',
            selecionado: depois.curriculo?.selecionado ?? null,
            erros: depois.erros ?? [],
            passo,
          },
          { registrarEnvio: false },
        )
      }
      curriculoCarregado = true
      preenchidos.push(`currículo: ${basename(curriculoPdf)}`)
      continue
    }
    // Campos do passo.
    const faltando = []
    for (const campo of estado.campos ?? []) {
      if (estado.curriculo && campo.tipo === 'radio' && campo.opcoes.every((o) => /\.(pdf|docx?)$/i.test(o))) continue
      if (!vazio(campo.valor)) continue
      const valor = resolverResposta(campo, { respostas, perfil: dadosPerfil })
      if (vazio(valor)) {
        if (campo.obrigatorio) faltando.push({ rotulo: limparRotulo(campo.rotulo), tipo: campo.tipo, opcoes: campo.opcoes ?? undefined })
        continue
      }
      await preencher(campo, valor, { nav, avaliar, dormir })
      preenchidos.push(`${limparRotulo(campo.rotulo)}: ${[].concat(valor).join(', ')}`)
      await pausa()
    }
    if (faltando.length) {
      capturar('erro-campos')
      await descartar()
      return fim(
        'erro-campos',
        { motivo: 'perguntas obrigatórias sem resposta conhecida (passe em respostas, chave = rótulo)', faltando, preenchidos, passo },
        { registrarEnvio: false },
      )
    }
    // Formulário de uma página só: a seção do currículo às vezes carrega depois do botão de enviar. Nunca envia sem
    // subir o camaleão desta vaga (o selecionado pode ser o de outra, todos têm o mesmo nome de arquivo).
    if (estado.botoes?.enviar && !curriculoCarregado && /curr[ií]culo|resume/i.test(estado.texto ?? '')) {
      if (!esperouCurriculo) {
        esperouCurriculo = true
        await dormir(3000)
        continue
      }
      capturar('curriculo')
      await descartar()
      return fim('erro-campos', { motivo: 'o passo do currículo não foi reconhecido antes do envio', passo }, { registrarEnvio: false })
    }
    if (estado.botoes?.enviar) {
      // 5. Logo antes do clique final: a empresa de novo, lida da própria página.
      const final = avaliar(SCRIPT_EMPRESA) ?? {}
      const nomesFinal = final.nomes ?? []
      const bloqueioFinal = [...nomesFinal, final.slug].find((n) => empresaBloqueada(n, bloqueadas))
      if (bloqueioFinal || !nomesFinal.length) {
        await descartar()
        return fim('recusada', {
          motivo: bloqueioFinal ? `empresa bloqueada na checagem final: ${bloqueioFinal}` : 'não consegui ler a empresa antes de enviar',
        })
      }
      if (estado.seguir?.marcado) avaliar(scriptClicar(estado.seguir.seletor))
      capturar('antes')
      if (seco) {
        await descartar()
        return fim('seco', { empresa: nomesFinal[0], preenchidos, passos: passo + 1 }, { registrarEnvio: false })
      }
      registrar(alvo.id, { estado: 'enviando', empresa: nomesFinal[0], titulo: alvo.titulo ?? '', url: alvo.url })
      nav(['click', estado.botoes.enviar], { final: true })
      await dormir(5000)
      const depois = avaliar(SCRIPT_PASSO) ?? {}
      if (depois.confirmada) {
        capturar('enviada')
        if (depois.botoes?.concluido) nav(['click', depois.botoes.concluido], { tolerante: true })
        else if (depois.botoes?.fechar) nav(['click', depois.botoes.fechar], { tolerante: true })
        return fim('enviada', { empresa: nomesFinal[0], preenchidos })
      }
      capturar(depois.captcha ? 'captcha' : 'desconhecido')
      if (depois.captcha) return fim('captcha', { motivo: 'desafio depois do clique em enviar', empresa: nomesFinal[0] })
      return fim('desconhecido', {
        motivo: 'sem confirmação depois do clique em enviar: confira a tela',
        empresa: nomesFinal[0],
        erros: depois.erros ?? [],
        texto: String(depois.texto ?? '').slice(0, 300),
      })
    }
    const proximo = estado.botoes?.revisar || estado.botoes?.avancar
    if (!proximo) {
      capturar('sem-avancar')
      await descartar()
      return fim(
        'desconhecido',
        { motivo: 'passo sem botão de avançar, revisar ou enviar', passo, texto: String(estado.texto ?? '').slice(0, 300) },
        { registrarEnvio: false },
      )
    }
    const marcaPasso = `${estado.progresso}|${(estado.campos ?? []).map((c) => c.rotulo).join('|')}`
    if (marcaPasso === progressoAnterior && (estado.erros ?? []).length) {
      capturar('erro-campos')
      await descartar()
      return fim('erro-campos', { motivo: 'o LinkedIn recusou respostas deste passo', erros: estado.erros, preenchidos, passo }, { registrarEnvio: false })
    }
    progressoAnterior = marcaPasso
    nav(['click', proximo])
    await dormir(2500)
  }
  capturar('passos-demais')
  await descartar()
  return fim('desconhecido', { motivo: 'passos demais no formulário' }, { registrarEnvio: false })
}

async function preencher(campo, valor, { nav, avaliar, dormir }) {
  if (campo.tipo === 'radio') return avaliar(scriptClicar(campo.alvos[valor]))
  if (campo.tipo === 'checkbox') {
    for (const opcao of [].concat(valor)) if (campo.alvos[opcao]) avaliar(scriptClicar(campo.alvos[opcao]))
    return
  }
  if (campo.tipo === 'select') return nav(['select', campo.seletor, String(valor)])
  nav(['fill', campo.seletor, String(valor)], { tempo: 90000 })
  if (campo.combobox) {
    await dormir(1800)
    avaliar(SCRIPT_OPCAO)
  }
}

// ---------- CLI ----------

/** @param {string[]} argumentos */
async function principal([comando, alvo, ...resto]) {
  const opcao = (nomeOpcao, padrao) => {
    const todos = [alvo, ...resto]
    const i = todos.indexOf(`--${nomeOpcao}`)
    return i >= 0 ? todos[i + 1] : padrao
  }
  if (comando === 'buscar') {
    const vagas = await buscar({ dias: Number(opcao('dias', 3)), limite: Number(opcao('limite', 40)) })
    return { ...ultimaBusca, vagasNovas: vagas }
  }
  if (comando === 'placar') return placar()
  if (comando === 'enviar') {
    const entrada = process.stdin.isTTY ? '' : readFileSync(0, 'utf8')
    return enviar(alvo, { respostas: entrada.trim() ? JSON.parse(entrada) : {}, curriculoPdf: opcao('pdf'), seco: resto.includes('--seco') })
  }
  throw new Error('uso: linkedin.mjs buscar [--dias N] [--limite N] | enviar <id|url> --pdf <arquivo> [--seco] [< respostas.json] | placar')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal(process.argv.slice(2))
    .then((saida) => console.log(JSON.stringify(saida)))
    .catch((erro) => {
      console.error(erro.message)
      process.exit(1)
    })
}
