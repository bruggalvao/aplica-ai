#!/usr/bin/env node
// Busca diária de vagas remotas direto nos ATS (Ashby, Greenhouse, Lever, Workable, SmartRecruiters, Recruitee e
// Teamtailor), pelas APIs públicas de cada empresa, sem login e sem busca no Google, mais as fontes plugáveis de
// fontes/*.mjs (LinkedIn, Gupy...). Procedimento: AGENTS.md.
//
// Uso (dados em VAGAS_DIR, padrão /dados/vagas):
//   node vagas.mjs empresas [--ats workable,recruitee]  atualiza empresas.json (Who is hiring do HN, YC, agregadores de
//                                      vagas remotas e extras.json); com --ats, só palpites desses ATS (os outros ficam como estão)
//   node vagas.mjs buscar [--dias 3] [--limite 200] [--sem-fontes]  imprime as vagas novas que passam no filtro (JSON),
//                                      sem marcar nada; inclui as fontes plugáveis (fontes/*.mjs) e guarda a descrição
//                                      de cada vaga nova em descricoes/ (para o camaleão)
//   node vagas.mjs marcar < lista.json grava as avaliadas: [{"id", "url", ..., "estado": "entregue"|"descartada"}];
//                                      as entregues entram, numeradas, na lista do dia
//   node vagas.mjs dia [AAAA-MM-DD]    a lista entregue no dia (para "aplica 3")
//   node vagas.mjs aplicada <id>       marca a vaga como aplicada
//   node vagas.mjs pular <id> <motivo> não aplica (política de IA, emprego só nos EUA, presencial...)
//   node vagas.mjs fila [--dias 7]     as entregues dos últimos dias ainda sem envio nem pulo, melhores primeiro
//   node vagas.mjs descobrir [--buscas 12]  acha empresas novas nos ATS pela busca Exa (mcporter) e junta ao empresas.json
//   node vagas.mjs placar              candidaturas enviadas hoje contra a meta (20) e o teto (30), e o tamanho da fila
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { caminhoDescricao, cargoConfigurado, empresaBloqueada, lerBloqueadas, lerCargos, normalizarEmpresa } from './fontes/comum.mjs'

export const DIR = process.env.VAGAS_DIR || '/dados/vagas'
const HN_MESES = 12
const CONCORRENCIA = 8
const TEMPO_MS = 20000
const DESCRICAO_MAX = 6000
const TRECHO_MAX = 700
export const USER_AGENT = 'FastApply/0.1'

export function ehRemoto(local, flags = {}) {
  if (flags.isRemote === true || /remote/i.test(flags.workplaceType ?? '')) return true
  return /remote|anywhere|worldwide|distributed/i.test(local ?? '')
}

// Cargos padrão, quando a pessoa não tem cargos.json: software, backend e AI/ML engineer (e variações próximas); fora
// gestão, níveis muito acima e áreas sem relação.
const CARGO =
  /\b(software|back[\s-]?end|front[\s-]?end|full[\s-]?stack|react(?: native)?|typescript|node(?:\.js)?|javascript|mobile|platform|product|ai|a\.i\.|ml|machine learning|llm|genai|generative ai|applied ai|python|agent(?:s|ic)?)\b.*\b(engineer|developer|engineering)\b|\b(engineer|developer)\b.*\b(ai|ml|llm|back[\s-]?end|python|agents?)\b/i
// Também os técnicos próximos (pedido de 2026-10-25): Forward Deployed, Data, DevOps/SRE/Plataforma/Cloud, Integration e
// Solutions Engineer (o de pré-venda, "Sales Engineer", e o de cliente seguem fora).
const CARGO_TECNICO =
  /\b(forward[\s-]deployed|data|dev[\s-]?ops|site reliability|sre|cloud|infrastructure|integrations?|solutions)\b.*\b(engineer|developer|engineering)\b/i
// Títulos em português (Gupy, LinkedIn Brasil).
const CARGO_PT =
  /\b(desenvolvedor(?:a|\(a\))?|engenheir[oa](?:\(a\))?|programador(?:a|\(a\))?)\b.*\b(software|back[\s-]?end|front[\s-]?end|full[\s-]?stack|python|node(?:\.?js)?|react(?: native)?|typescript|javascript|ia|intelig[eê]ncia artificial|machine learning|dados|devops|plataforma|integra[cç](?:[aã]o|[oõ]es))\b|\b(back[\s-]?end|front[\s-]?end|full[\s-]?stack|python|node(?:\.?js)?|react|typescript)\b.*\b(desenvolvedor(?:a)?|engenheir[oa])\b/i
const CARGO_FORA =
  /\b(staff|principal|distinguished|director|manager|head of|vp|vice president|lead|intern|internship|apprentice|recruit\w*|sales|support|customer|success|security|hardware|mechanical|electrical|firmware|embedded|ios|android|swift|kotlin|qa|test|sdet|data analyst|designer|devrel|advocate|writer|talent|people|partner|est[aá]gio|estagi[aá]ri[oa]|aprendiz|trainee|gerente|coordenador(?:a)?|diretor(?:a)?|l[ií]der|vendas|comercial|suporte|seguran[cç]a|testes?)\b/i
// Remoto só para EUA ou Canadá: do Brasil não dá. Com vários locais ("Remote - US | Remote - Brazil"), vale o melhor.
const LATAM =
  /brazil|brasil|são paulo|sao paulo|latam|latin america|south america|americas|argentina|buenos aires|\barg\b|mexico|méxico|colombia|bogot[aá]|chile|santiago|uruguay|montevideo|peru|lima/i
const ABERTA = /anywhere|worldwide|global|international|distributed/i
const EUROPA =
  /emea|europe|\beu\b|\buk\b|united kingdom|england|london|germany|berlin|portugal|lisbon|spain|madrid|netherlands|amsterdam|ireland|dublin|france|paris|poland|romania/i
const AMERICA_DO_NORTE =
  /\b(us|usa|u\.s\.?|united states|canada|north america|washington|d\.c\.|new york|nyc|san francisco|sf|bay area|california|seattle|boston|austin|chicago|toronto|vancouver)\b/i
const SIGLA_DE_ESTADO = /,\s*[A-Z]{2}\b/

function regiaoDe(parte) {
  const texto = parte.trim()
  if (!texto || /^(remote|remoto|fully remote|100% remote)$/i.test(texto)) return 'aberta'
  if (LATAM.test(texto)) return 'latam'
  if (ABERTA.test(texto)) return 'aberta'
  if (EUROPA.test(texto)) return 'europa'
  if (AMERICA_DO_NORTE.test(texto) || SIGLA_DE_ESTADO.test(texto)) return 'eua'
  return 'outra'
}

const ORDEM = { latam: 0, aberta: 1, europa: 2, outra: 3, eua: 4 }

export function regiao(local) {
  const partes = String(local ?? '').split(/\s*[|;]\s*/)
  return partes.map(regiaoDe).sort((a, b) => ORDEM[a] - ORDEM[b])[0]
}

// Com cargos.json (lerCargos), valem só os cargos e os termos "fora" da pessoa; sem ele, o padrão acima.
export function cargoServe(titulo, cargos = null) {
  if (cargos) return cargoConfigurado(titulo, cargos)
  return (CARGO.test(titulo) || CARGO_TECNICO.test(titulo) || CARGO_PT.test(titulo)) && !CARGO_FORA.test(titulo)
}

function decodificar(texto) {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

// O Greenhouse manda o HTML escapado (às vezes duas vezes): decodifica até estabilizar e tira as tags.
function textoPlano(html) {
  let texto = String(html ?? '')
  for (let i = 0; i < 3; i++) {
    const proximo = decodificar(texto)
    if (proximo === texto) break
    texto = proximo
  }
  return texto
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, DESCRICAO_MAX)
}

// Anos de experiência pedidos ("5+ years of experience", "3-5 years"): o maior número citado perto de "experience".
export function anosPedidos(texto) {
  const anos = [
    ...String(texto ?? '').matchAll(
      /(\d{1,2})\s*(?:\+|-\s*\d{1,2}|–\s*\d{1,2}|to\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)\b[^.]{0,60}?\b(?:experience|exp\b|building|working|professional|industry|software|engineering)/gi,
    ),
  ]
    .map((m) => Number(m[1]))
    .filter((n) => n > 0 && n < 21)
  return anos.length ? Math.max(...anos) : null
}

// O trecho de requisitos (onde a descrição costuma dizer o que exige), para avaliar sem ler a apresentação da empresa.
export function trechoDeRequisitos(texto) {
  const plano = String(texto ?? '')
  const inicio = plano.search(
    /requirements|qualifications|what you(?:'|’)ll (?:need|bring)|you (?:have|bring|are)|about you|what we(?:'|’)re looking for|must[- ]haves?|skills|experience with/i,
  )
  return plano.slice(Math.max(inicio, 0), Math.max(inicio, 0) + TRECHO_MAX)
}

function comResumo(vaga) {
  return { ...vaga, anos: anosPedidos(vaga.descricao), requisitos: trechoDeRequisitos(vaga.descricao), descricao: undefined }
}

// Normalizam a resposta de cada ATS no mesmo formato.
export function normalizarAshby(slug, dados) {
  return (dados?.jobs ?? []).map((vaga) => ({
    id: `ashby:${slug}:${vaga.id ?? vaga.jobUrl}`,
    ats: 'ashby',
    empresa: dados.organizationName || slug,
    slug,
    titulo: vaga.title,
    local: [vaga.location, ...(vaga.secondaryLocations ?? []).map((outro) => outro.location)].filter(Boolean).join(' | '),
    remoto: ehRemoto(vaga.location, vaga),
    publicada: vaga.publishedAt,
    url: vaga.jobUrl,
    aplicar: vaga.applyUrl || vaga.jobUrl,
    salario: vaga.compensation?.compensationTierSummary || null,
    descricao: textoPlano(vaga.descriptionPlain || vaga.descriptionHtml),
  }))
}

export function normalizarGreenhouse(slug, dados) {
  return (dados?.jobs ?? []).map((vaga) => ({
    id: `greenhouse:${slug}:${vaga.id}`,
    ats: 'greenhouse',
    empresa: vaga.company_name || slug,
    slug,
    titulo: vaga.title,
    local: vaga.location?.name ?? '',
    remoto: ehRemoto(vaga.location?.name),
    publicada: vaga.first_published || vaga.updated_at,
    url: vaga.absolute_url,
    aplicar: vaga.absolute_url,
    salario: null,
    descricao: textoPlano(vaga.content),
  }))
}

export function normalizarLever(slug, dados) {
  return (Array.isArray(dados) ? dados : []).map((vaga) => ({
    id: `lever:${slug}:${vaga.id}`,
    ats: 'lever',
    empresa: slug,
    slug,
    titulo: vaga.text,
    local: (vaga.categories?.allLocations ?? [vaga.categories?.location]).filter(Boolean).join(' | '),
    remoto: ehRemoto(vaga.categories?.location, { workplaceType: vaga.workplaceType }),
    publicada: vaga.createdAt ? new Date(vaga.createdAt).toISOString() : null,
    url: vaga.hostedUrl,
    aplicar: vaga.applyUrl || vaga.hostedUrl,
    salario: vaga.salaryRange ? `${vaga.salaryRange.min}–${vaga.salaryRange.max} ${vaga.salaryRange.currency ?? ''}`.trim() : null,
    descricao: textoPlano(vaga.descriptionPlain || vaga.description),
  }))
}

// Workable: o widget público (apply.workable.com/api/v1/widget/accounts/<slug>?details=true) traz tudo de uma vez.
export function normalizarWorkable(slug, dados) {
  return (dados?.jobs ?? []).map((vaga) => {
    const locais = (vaga.locations?.length ? vaga.locations : [{ city: vaga.city, region: vaga.state, country: vaga.country }])
      .map((l) => [l.city, l.country].filter(Boolean).join(', '))
      .filter(Boolean)
    return {
      id: `workable:${slug}:${vaga.shortcode}`,
      ats: 'workable',
      empresa: dados.name || slug,
      slug,
      titulo: vaga.title,
      local: [...new Set(locais)].join(' | '),
      remoto: vaga.telecommuting === true || ehRemoto(vaga.title),
      publicada: vaga.published_on || vaga.created_at ? new Date(vaga.published_on || vaga.created_at).toISOString() : null,
      url: vaga.url || vaga.shortlink || `https://apply.workable.com/${slug}/j/${vaga.shortcode}/`,
      aplicar: vaga.application_url || `https://apply.workable.com/${slug}/j/${vaga.shortcode}/apply/`,
      salario: null,
      descricao: textoPlano(vaga.description),
    }
  })
}

// SmartRecruiters: a lista não traz a descrição (vem do detalhe, só para as vagas que passam no filtro).
export function normalizarSmartRecruiters(slug, dados) {
  return (dados?.content ?? []).map((vaga) => ({
    id: `smartrecruiters:${slug}:${vaga.id}`,
    ats: 'smartrecruiters',
    empresa: vaga.company?.name || slug,
    slug,
    titulo: vaga.name,
    local:
      vaga.location?.remote && !/remote/i.test(vaga.location?.fullLocation ?? '')
        ? `Remote, ${vaga.location?.fullLocation ?? ''}`
        : (vaga.location?.fullLocation ?? ''),
    remoto: vaga.location?.remote === true,
    publicada: vaga.releasedDate ?? null,
    url: `https://jobs.smartrecruiters.com/${vaga.company?.identifier || slug}/${vaga.id}`,
    aplicar: `https://jobs.smartrecruiters.com/${vaga.company?.identifier || slug}/${vaga.id}`,
    salario: null,
    descricao: '',
  }))
}

export function descricaoSmartRecruiters(detalhe) {
  const secoes = detalhe?.jobAd?.sections ?? {}
  return textoPlano(['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription'].map((nome) => secoes[nome]?.text ?? '').join(' '))
}

// Recruitee: <slug>.recruitee.com/api/offers/ ("2026-10-22 12:11:23 UTC" vira ISO).
export function normalizarRecruitee(slug, dados) {
  return (dados?.offers ?? []).map((vaga) => {
    const quando = String(vaga.published_at || vaga.created_at || '')
      .replace(' ', 'T')
      .replace(/\s*UTC$/, 'Z')
    const locais = (vaga.locations ?? []).map((l) => [l.city, l.country].filter(Boolean).join(', ')).filter(Boolean)
    const salario =
      vaga.salary?.min || vaga.salary?.max
        ? `${vaga.salary.min ?? ''}–${vaga.salary.max ?? ''} ${vaga.salary.currency ?? ''}/${vaga.salary.period ?? ''}`.trim()
        : null
    return {
      id: `recruitee:${slug}:${vaga.id}`,
      ats: 'recruitee',
      empresa: vaga.company_name || slug,
      slug,
      titulo: vaga.title,
      local: (locais.length ? [...new Set(locais)].join(' | ') : vaga.location) || '',
      remoto: vaga.remote === true,
      publicada: Number.isFinite(Date.parse(quando)) ? new Date(quando).toISOString() : null,
      url: vaga.careers_url,
      aplicar: vaga.careers_apply_url || vaga.careers_url,
      salario,
      descricao: textoPlano(`${vaga.description ?? ''} ${vaga.requirements ?? ''}`),
    }
  })
}

// Teamtailor: o feed RSS público de <slug>.teamtailor.com/jobs.rss (remoteStatus: none, hybrid, temporary, fully).
function tagXml(bloco, nome) {
  const m = String(bloco).match(new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`))
  return m ? decodificar(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '')).trim() : ''
}

export function normalizarTeamtailor(slug, xml) {
  const texto = String(xml ?? '')
  const empresa = tagXml(texto.split('<item>')[0], 'title') || slug
  return [...texto.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const link = tagXml(item, 'link')
    const locais = [...item.matchAll(/<tt:location>([\s\S]*?)<\/tt:location>/g)]
      .map(([, l]) => [tagXml(l, 'tt:city'), tagXml(l, 'tt:country')].filter(Boolean).join(', '))
      .filter(Boolean)
    const status = tagXml(item, 'remoteStatus')
    const quando = Date.parse(tagXml(item, 'pubDate'))
    return {
      id: `teamtailor:${slug}:${link.match(/\/jobs\/(\d+)/)?.[1] ?? tagXml(item, 'guid')}`,
      ats: 'teamtailor',
      empresa,
      slug,
      titulo: tagXml(item, 'title'),
      local: [...new Set(locais)].join(' | '),
      remoto: status === 'fully',
      publicada: Number.isFinite(quando) ? new Date(quando).toISOString() : null,
      url: link,
      aplicar: link ? `${link.replace(/\/$/, '')}/applications/new` : link,
      salario: null,
      descricao: textoPlano(tagXml(item, 'description')),
    }
  })
}

// SmartRecruiters: até 5 páginas de 100 (as mais recentes primeiro); leve = só a primeira, para validar o quadro.
async function lerSmartRecruiters(slug, { leve = false } = {}) {
  const conteudo = []
  for (let pagina = 0; pagina < (leve ? 1 : 5); pagina++) {
    const dados = await json(`https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=${leve ? 1 : 100}&offset=${pagina * 100}`)
    if (!dados?.content?.length) break
    conteudo.push(...dados.content)
    if (conteudo.length >= (dados.totalFound ?? 0)) break
  }
  return conteudo.length ? { content: conteudo } : null
}

export const ATS_TODOS = ['ashby', 'greenhouse', 'lever', 'workable', 'smartrecruiters', 'recruitee', 'teamtailor']

const FONTES = {
  ashby: { url: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`, normalizar: normalizarAshby },
  greenhouse: {
    url: (slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`,
    urlLeve: (slug) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`,
    normalizar: normalizarGreenhouse,
  },
  lever: { url: (slug) => `https://api.lever.co/v0/postings/${slug}?mode=json`, normalizar: normalizarLever },
  // O Workable devolve 429 com muitas conexões ao mesmo tempo: no máximo 2 por vez.
  workable: {
    url: (slug) => `https://apply.workable.com/api/v1/widget/accounts/${slug}?details=true`,
    urlLeve: (slug) => `https://apply.workable.com/api/v1/widget/accounts/${slug}`,
    normalizar: normalizarWorkable,
    concorrencia: 2,
  },
  smartrecruiters: {
    concorrencia: 4,
    ler: lerSmartRecruiters,
    normalizar: normalizarSmartRecruiters,
    detalhar: async (vaga) =>
      descricaoSmartRecruiters(await json(`https://api.smartrecruiters.com/v1/companies/${vaga.slug}/postings/${vaga.id.split(':')[2]}`)),
  },
  recruitee: { url: (slug) => `https://${slug}.recruitee.com/api/offers/`, normalizar: normalizarRecruitee },
  teamtailor: { url: (slug) => `https://${slug}.teamtailor.com/jobs.rss`, formato: 'xml', normalizar: normalizarTeamtailor },
}

// Lê o quadro de uma empresa no ATS (JSON ou o RSS do Teamtailor). leve: o mínimo para saber se o quadro existe.
async function lerQuadro(ats, slug, { leve = false } = {}) {
  const fonte = FONTES[ats]
  if (!fonte) return null
  return naVez(ats, fonte.concorrencia ?? Infinity, () => {
    if (fonte.ler) return fonte.ler(slug, { leve })
    const url = leve && fonte.urlLeve ? fonte.urlLeve(slug) : fonte.url(slug)
    return fonte.formato === 'xml' ? texto(url) : json(url, fonte.concorrencia ? 3 : 2)
  })
}

// Limite de conexões simultâneas por ATS (a vez passa direto para o próximo da fila, sem furar o limite).
const VEZ = {}
async function naVez(chave, limite, tarefa) {
  if (!Number.isFinite(limite)) return tarefa()
  VEZ[chave] ??= { ativos: 0, espera: [] }
  const fila = VEZ[chave]
  if (fila.ativos < limite) fila.ativos++
  else await new Promise((ok) => fila.espera.push(ok))
  try {
    return await tarefa()
  } finally {
    const proximo = fila.espera.shift()
    if (proximo) proximo()
    else fila.ativos--
  }
}

// Filtro do dia: cargo, remoto, região possível do Brasil, publicada nos últimos `dias` e nunca vista.
// Agregadores e intermediários que republicam vagas de terceiros: candidatura por eles não chega à empresa.
const INTERMEDIARIOS = new Set(['jobgether', 'bjakcareer', 'true-talent-solutions-partners', 'remotehunter', 'jobot', 'crossover'])
// Os mesmos pelo nome normalizado (em qualquer fonte: LinkedIn e Gupy não têm o slug do ATS). BJAK: "remoto" preso a
// uma lista de países, republicado aos montes (541 de 1.081 inéditas no funil de 2026-10-25).
const INTERMEDIARIOS_NOME = ['jobgether', 'bjak', 'truetalentsolutions', 'remotehunter', 'jobot']

export function intermediario(vaga) {
  const nome = normalizarEmpresa(vaga?.empresa)
  return INTERMEDIARIOS.has(String(vaga?.slug ?? '').toLowerCase()) || INTERMEDIARIOS_NOME.some((parte) => nome.includes(parte))
}
export const POR_EMPRESA = 3
// Sufixo de local no título ("Software Engineer - Austin, TX, USA", "Backend Engineer (Remote, LATAM)").
// Hífen dentro de nome de cidade ("Winston-Salem") faz parte do local; " - " separa.
const SUFIXO_DE_LOCAL =
  /\s*(?:[-–—|,]\s*|\()(?:(?:[^-–—|()]|(?<=\w)-(?=\w))*,(?:[^-–—|()]|(?<=\w)-(?=\w))*|remote|remoto|anywhere|worldwide|global|latam|emea|apac|americas|europe|usa?|uk|canada|brazil|brasil|india|germany|mexico|argentina|colombia|portugal|spain|poland)\)?\s*$/i

export function tituloBase(titulo) {
  let base = String(titulo ?? '').trim()
  for (let i = 0; i < 3; i++) {
    const proximo = base.replace(SUFIXO_DE_LOCAL, '').trim()
    if (proximo === base || !proximo) break
    base = proximo
  }
  return base.toLowerCase().replace(/\s+/g, ' ')
}

// A empresa da vaga: o nome normalizado (o mesmo em qualquer ATS ou fonte); sem nome, o slug.
function chaveEmpresa(vaga) {
  return normalizarEmpresa(vaga.empresa) || normalizarEmpresa(vaga.slug)
}

// Filtro do dia: cargo, remoto, região possível do Brasil, publicada nos últimos `dias`, nunca vista, sem
// intermediário nem empresa bloqueada (pelo nome e pelo slug, de bloqueadas.json), a mesma vaga em várias cidades ou
// países vale uma (título base + empresa, em qualquer fonte), e no máximo `porEmpresa` por empresa. `cargos`: os de
// cargos.json (null usa o padrão).
export function filtrar(vagas, { vistas = {}, dias = 3, agora = Date.now(), porEmpresa = POR_EMPRESA, bloqueadas = [], cargos = null } = {}) {
  const limite = agora - dias * 24 * 60 * 60 * 1000
  const unicas = new Map()
  for (const vaga of vagas) {
    if (!vaga.titulo || !vaga.url || vistas[vaga.id] || vistas[vaga.url]) continue
    if (intermediario(vaga) || empresaBloqueada(vaga.empresa, bloqueadas) || empresaBloqueada(vaga.slug, bloqueadas)) continue
    if (!cargoServe(vaga.titulo, cargos) || !vaga.remoto) continue
    const quando = Date.parse(vaga.publicada ?? '')
    if (!Number.isFinite(quando) || quando < limite) continue
    const onde = regiao(vaga.local)
    if (onde === 'eua') continue
    // A mesma vaga repetida em vários locais fica uma só, a da melhor região.
    const chave = `${chaveEmpresa(vaga)}:${tituloBase(vaga.titulo)}`
    const atual = unicas.get(chave)
    if (!atual || ORDEM[onde] < ORDEM[atual.regiao]) unicas.set(chave, { ...vaga, regiao: onde })
  }
  const ordenadas = [...unicas.values()].sort((a, b) => ORDEM[a.regiao] - ORDEM[b.regiao] || Date.parse(b.publicada) - Date.parse(a.publicada))
  const porSlug = {}
  return ordenadas.filter((vaga) => {
    const slug = chaveEmpresa(vaga)
    porSlug[slug] = (porSlug[slug] ?? 0) + 1
    return porSlug[slug] <= porEmpresa
  })
}

// Empresas citadas num texto (threads "Ask HN: Who is hiring?", busca Exa) com link de um dos ATS.
const NAO_SLUG = new Set([
  'embed',
  'jobs',
  'api',
  'j',
  'oneclick-ui',
  'www',
  'app',
  'apply',
  'careers',
  'help',
  'support',
  'blog',
  'ni',
  'static',
  'cdn',
  'assets',
])
export function slugsDoTexto(texto) {
  const limpo = String(texto ?? '')
    .replace(/&#x2F;/g, '/')
    .replace(/&amp;/g, '&')
  const achados = []
  for (const m of limpo.matchAll(
    /(jobs\.ashbyhq\.com|job-boards\.(?:eu\.)?greenhouse\.io|boards\.(?:eu\.)?greenhouse\.io|jobs\.(?:eu\.)?lever\.co|apply\.workable\.com|(?:jobs|careers)\.smartrecruiters\.com)\/([A-Za-z0-9_.-]+)/g,
  )) {
    const ats = m[1].includes('ashby')
      ? 'ashby'
      : m[1].includes('lever')
        ? 'lever'
        : m[1].includes('workable')
          ? 'workable'
          : m[1].includes('smartrecruiters')
            ? 'smartrecruiters'
            : 'greenhouse'
    // O SmartRecruiters diferencia maiúsculas no slug ("BoschGroup"); os outros não.
    const slug = (ats === 'smartrecruiters' ? m[2] : m[2].toLowerCase()).replace(/[.]+$/, '')
    if (slug && !NAO_SLUG.has(slug.toLowerCase())) achados.push({ ats, slug })
  }
  for (const m of limpo.matchAll(/\b([a-z0-9][a-z0-9-]*)\.(recruitee|teamtailor)\.com\b/gi)) {
    const slug = m[1].toLowerCase()
    if (!NAO_SLUG.has(slug)) achados.push({ ats: m[2].toLowerCase(), slug })
  }
  return achados
}

export function temVagas(dados) {
  if (typeof dados === 'string') return /<item>/.test(dados)
  return Boolean((Array.isArray(dados) && dados.length) || dados?.jobs?.length || dados?.offers?.length || dados?.content?.length)
}

async function pedir(url, tentativas, ler) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const resposta = await fetch(url, { signal: AbortSignal.timeout(TEMPO_MS), headers: { 'user-agent': USER_AGENT } })
      if (resposta.status === 404) return null
      if (resposta.ok) return await ler(resposta)
      // Limite de requisições (Workable, SmartRecruiters): espera e tenta de novo.
      if (resposta.status === 429)
        await new Promise((ok) => setTimeout(ok, Math.min(30000, Number(resposta.headers.get('retry-after')) * 1000 || 3000 * (i + 1))))
    } catch {}
  }
  return null
}

function json(url, tentativas = 2) {
  return pedir(url, tentativas, (resposta) => resposta.json())
}

function texto(url, tentativas = 2) {
  return pedir(url, tentativas, (resposta) => resposta.text())
}

async function emLotes(itens, tratar, concorrencia = CONCORRENCIA) {
  const saida = []
  let proximo = 0
  await Promise.all(
    Array.from({ length: concorrencia }, async () => {
      while (proximo < itens.length) {
        const item = itens[proximo++]
        saida.push(await tratar(item))
      }
    }),
  )
  return saida
}

function ler(nome, padrao) {
  const caminho = join(DIR, nome)
  if (!existsSync(caminho)) return padrao
  return JSON.parse(readFileSync(caminho, 'utf8'))
}

function gravar(nome, dados) {
  mkdirSync(DIR, { recursive: true })
  const caminho = join(DIR, nome)
  writeFileSync(`${caminho}.tmp`, `${JSON.stringify(dados, null, 2)}\n`)
  renameSync(`${caminho}.tmp`, caminho)
}

function hoje() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
}

export const META_DIA = 20
export const TETO_DIA = 30

// Buscas da descoberta: cargo × região × ATS, em rodízio pelo dia do ano para variar os resultados. Os cargos são os
// de cargos.json; sem ele, estes.
const CARGOS_BUSCA = [
  'AI engineer',
  'LLM engineer',
  'machine learning engineer',
  'backend engineer',
  'software engineer',
  'full stack engineer',
  'python developer',
  'product engineer',
  'platform engineer',
]
const REGIOES_BUSCA = ['remote LATAM', 'remote worldwide', 'remote Brazil', 'remote Americas', 'fully remote']
const ATS_BUSCA = [
  'jobs.ashbyhq.com',
  'job-boards.greenhouse.io',
  'jobs.lever.co',
  'apply.workable.com',
  'jobs.smartrecruiters.com',
  'recruitee.com',
  'teamtailor.com',
]

export function buscasDoDia(dia, quantas, cargos = null) {
  const todas = []
  for (const cargo of cargos?.cargos ?? CARGOS_BUSCA)
    for (const regiao of REGIOES_BUSCA) for (const ats of ATS_BUSCA) todas.push(`${regiao} ${cargo} job opening on ${ats}`)
  const inicio = (dia * quantas) % todas.length
  return Array.from({ length: quantas }, (_, i) => todas[(inicio + i) % todas.length])
}

const executar = promisify(execFile)

async function buscaExa(consulta) {
  try {
    const { stdout } = await executar('mcporter', ['call', `exa.web_search_exa(query: ${JSON.stringify(consulta)}, numResults: 25)`], {
      timeout: 120000,
      maxBuffer: 20 * 1024 * 1024,
    })
    return stdout
  } catch {
    return ''
  }
}

// Empresas novas pela busca na web (a ideia do reel: "site:" nos ATS), validadas na API antes de entrar.
async function descobrir(quantas) {
  const dia = Math.floor(Date.now() / 864e5)
  const consultas = buscasDoDia(dia, quantas, lerCargos(DIR))
  const textos = await emLotes(consultas, buscaExa, 3)
  const atual = ler('empresas.json', { empresas: [] })
  const conhecidas = new Set((atual.empresas ?? []).map((empresa) => `${empresa.ats}:${empresa.slug}`))
  const novas = new Map()
  for (const texto of textos)
    for (const empresa of slugsDoTexto(texto)) if (!conhecidas.has(`${empresa.ats}:${empresa.slug}`)) novas.set(`${empresa.ats}:${empresa.slug}`, empresa)
  const validas = (
    await emLotes(
      [...novas.values()],
      async (empresa) => (temVagas(await lerQuadro(empresa.ats, empresa.slug, { leve: true })) ? { ats: empresa.ats, slug: empresa.slug } : null),
      8,
    )
  ).filter(Boolean)
  if (validas.length)
    gravar('empresas.json', {
      ...atual,
      empresas: [...(atual.empresas ?? []), ...validas].sort((a, b) => `${a.ats}:${a.slug}`.localeCompare(`${b.ats}:${b.slug}`)),
    })
  return { buscas: consultas.length, encontradas: novas.size, novas: validas.length, total: (atual.empresas ?? []).length + validas.length }
}

// Placar do dia: enviadas hoje (envios.json do candidatar.mjs) contra a meta e o teto.
export function contarPlacar(envios, data, fila) {
  const deHoje = Object.values(envios).filter(
    (envio) => String(envio.quando ?? '').length && new Date(envio.quando).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) === data,
  )
  const enviadas = deHoje.filter((envio) => envio.estado === 'enviada').length
  return {
    data,
    enviadas,
    meta: META_DIA,
    teto: TETO_DIA,
    faltamParaMeta: Math.max(0, META_DIA - enviadas),
    podeEnviar: Math.max(0, TETO_DIA - enviadas),
    captchas: deHoje.filter((envio) => envio.estado === 'captcha').length,
    fila,
  }
}

async function atualizarEmpresas(atsPedidos = ATS_TODOS) {
  const so = new Set(atsPedidos)
  const parcial = so.size < ATS_TODOS.length
  const busca = await json(`https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&query=who%20is%20hiring&hitsPerPage=${HN_MESES + 6}`)
  const threads = (busca?.hits ?? []).filter((hit) => /who is hiring/i.test(hit.title)).slice(0, HN_MESES)
  const achados = []
  for (const thread of threads) {
    const item = await json(`https://hn.algolia.com/api/v1/items/${thread.objectID}`)
    for (const comentario of item?.children ?? []) achados.push(...slugsDoTexto(comentario.text))
  }
  const extras = ler('extras.json', [])
  const anteriores = ler('empresas.json', {}).empresas ?? []
  // Com --ats, os quadros dos outros ATS ficam como estão (sem revalidar) e só os pedidos recebem palpites.
  const mantidas = parcial ? anteriores.filter((empresa) => !so.has(empresa.ats)) : []
  const candidatos = [...anteriores, ...achados, ...extras, ...(await empresasDaYc(atsPedidos)), ...(await empresasDosAgregadores(atsPedidos))].filter(
    (empresa) => so.has(empresa.ats),
  )
  const unicos = new Map(candidatos.map((empresa) => [`${empresa.ats}:${empresa.slug}`, empresa]))
  // Fica só quem tem quadro ativo na API.
  const validas = (
    await emLotes(
      [...unicos.values()],
      async (empresa) => (temVagas(await lerQuadro(empresa.ats, empresa.slug, { leve: true })) ? { ats: empresa.ats, slug: empresa.slug } : null),
      16,
    )
  ).filter(Boolean)
  const todas = [...mantidas, ...validas].sort((a, b) => `${a.ats}:${a.slug}`.localeCompare(`${b.ats}:${b.slug}`))
  gravar('empresas.json', { atualizado: new Date().toISOString(), threads: threads.map((thread) => thread.title), empresas: todas })
  return {
    threads: threads.length,
    encontradas: unicos.size,
    ativas: todas.length,
    novas: validas.filter((empresa) => !anteriores.some((outra) => outra.ats === empresa.ats && outra.slug === empresa.slug)).length,
    porAts: contar(todas.map((empresa) => empresa.ats)),
  }
}

// Empresas ativas da Y Combinator (yc-oss): o quadro costuma ter o slug da YC ou o nome do domínio.
// Cada palpite vira um candidato em cada ATS; a validação abaixo deixa só os que existem e têm vagas.
export function palpitesYc(empresas, ats = ['ashby', 'greenhouse', 'lever']) {
  const palpites = []
  for (const empresa of empresas) {
    if (empresa.status !== 'Active' || (empresa.team_size ?? 0) < 5) continue
    const dominio = String(empresa.website ?? '')
      .replace(/^https?:\/\/(www\.)?/i, '')
      .split(/[./]/)[0]
    for (const slug of new Set([empresa.slug, dominio].filter(Boolean).map((nome) => nome.toLowerCase()))) {
      if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) continue
      for (const nome of ats) palpites.push({ ats: nome, slug, origem: 'yc' })
    }
  }
  return palpites
}

// Nome da empresa → palpites de slug ("Acme Labs, Inc." → acmelabs e acme-labs).
export function slugsDoNome(nome) {
  const base = String(nome ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[,.]?\s*\b(inc|llc|ltd|gmbh|corp|co|sa|s\.a)\.?$/, '')
    .trim()
  return [...new Set([base.replace(/[^a-z0-9]/g, ''), base.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')])].filter(Boolean)
}

// Agregadores de vagas remotas (APIs públicas): não mostram o link do ATS, mas dizem quem contrata remoto.
async function empresasDosAgregadores(ats = ATS_TODOS) {
  const nomes = new Set()
  const remotive = await json('https://remotive.com/api/remote-jobs')
  for (const vaga of remotive?.jobs ?? []) nomes.add(vaga.company_name)
  const jobicy = await json('https://jobicy.com/api/v2/remote-jobs?count=100')
  for (const vaga of jobicy?.jobs ?? []) nomes.add(vaga.companyName)
  const remoteok = await json('https://remoteok.com/api')
  for (const vaga of (Array.isArray(remoteok) ? remoteok : []).slice(1)) nomes.add(vaga.company)
  for (let inicio = 0; inicio < 1000; inicio += 20) {
    const pagina = await json(`https://himalayas.app/jobs/api?limit=20&offset=${inicio}`)
    if (!pagina?.jobs?.length) break
    for (const vaga of pagina.jobs) nomes.add(vaga.companyName)
  }
  return [...nomes].filter(Boolean).flatMap((nome) => slugsDoNome(nome).flatMap((slug) => ats.map((nomeAts) => ({ ats: nomeAts, slug }))))
}

async function empresasDaYc(ats = ATS_TODOS) {
  const todas = await json('https://yc-oss.github.io/api/companies/all.json')
  return Array.isArray(todas) ? palpitesYc(todas, ats) : []
}

function contar(lista) {
  const total = {}
  for (const chave of lista) total[chave] = (total[chave] ?? 0) + 1
  return total
}

// Fontes plugáveis: cada fontes/<nome>.mjs (fora comum.mjs e testes) exporta nome, buscar, serve, enviar e
// empresaBloqueada. Arquivo que não carrega fica de fora, com aviso no stderr; pasta sem fontes: lista vazia.
const AQUI = fileURLToPath(new URL('.', import.meta.url))
export const PASTA_FONTES = process.env.VAGAS_FONTES_DIR || join(AQUI, 'fontes')
const FONTE_TEMPO_MS = Number(process.env.VAGAS_FONTE_TEMPO_MS) || 15 * 60 * 1000

export async function carregarFontes(pasta = PASTA_FONTES) {
  if (!existsSync(pasta)) return []
  const fontes = []
  for (const arquivo of readdirSync(pasta)
    .filter((nome) => nome.endsWith('.mjs') && !nome.endsWith('.test.mjs') && nome !== 'comum.mjs')
    .sort()) {
    try {
      const modulo = await import(pathToFileURL(join(pasta, arquivo)).href)
      if (modulo.nome && typeof modulo.buscar === 'function') fontes.push(modulo)
      else console.error(`fonte ${arquivo}: sem "nome" ou "buscar", ignorada`)
    } catch (erro) {
      console.error(`fonte ${arquivo} não carregou: ${erro.message}`)
    }
  }
  return fontes
}

// Roda cada fonte plugável com limite de tempo: a que falha (ou demora) não derruba as outras nem os ATS.
export async function buscarNasFontes(fontes, { dias, limite }, tempo = FONTE_TEMPO_MS) {
  const vagas = []
  const relatorio = {}
  await Promise.all(
    fontes.map(async (fonte) => {
      let relogio
      try {
        const prazo = new Promise((_, falhar) => {
          relogio = setTimeout(() => falhar(new Error(`passou de ${Math.round(tempo / 1000)} s`)), tempo)
        })
        const lista = await Promise.race([fonte.buscar({ dias, limite }), prazo])
        const validas = (Array.isArray(lista) ? lista : []).filter((vaga) => vaga?.id && vaga?.url && vaga?.titulo)
        vagas.push(...validas.map((vaga) => ({ ...vaga, ats: vaga.ats || fonte.nome })))
        relatorio[fonte.nome] = { vagas: validas.length }
      } catch (erro) {
        relatorio[fonte.nome] = { erro: String(erro?.message ?? erro).slice(0, 300) }
      } finally {
        clearTimeout(relogio)
      }
    }),
  )
  return { vagas, relatorio }
}

export function fonteDaVaga(vaga) {
  return String(vaga?.id ?? '').split(':')[0] || vaga?.ats
}

// Guarda a descrição de cada vaga nova em descricoes/<id>.txt: o camaleão a usa quando o ATS não tem API de detalhe.
function guardarDescricoes(vagas) {
  for (const vaga of vagas) {
    if (!vaga.descricao) continue
    const caminho = caminhoDescricao(vaga.id, DIR)
    try {
      mkdirSync(join(caminho, '..'), { recursive: true })
      writeFileSync(caminho, `${vaga.empresa ?? ''} — ${vaga.titulo ?? ''}\n${vaga.local ?? ''}\n\n${String(vaga.descricao).slice(0, 20000)}\n`)
    } catch {}
  }
}

async function buscar(dias, { limite = 200, comFontes = true } = {}) {
  const bloqueadas = lerBloqueadas(DIR)
  const cargos = lerCargos(DIR)
  const { empresas = [] } = ler('empresas.json', {})
  if (!empresas.length) throw new Error('empresas.json vazio: rode "node vagas.mjs empresas" antes')
  const [respostas, plugaveis] = await Promise.all([
    emLotes(empresas, async ({ ats, slug }) => {
      try {
        const dados = await lerQuadro(ats, slug)
        return dados ? FONTES[ats].normalizar(slug, dados) : []
      } catch {
        return []
      }
    }),
    comFontes ? carregarFontes().then((fontes) => buscarNasFontes(fontes, { dias, limite })) : { vagas: [], relatorio: {} },
  ])
  const todas = [...respostas.flat(), ...plugaveis.vagas]
  const filtradas = filtrar(todas, { vistas: ler('vistas.json', {}), dias, bloqueadas, cargos })
  // Descrição que a lista não traz (SmartRecruiters): busca o detalhe só das que passaram no filtro.
  await emLotes(
    filtradas.filter((vaga) => !vaga.descricao && FONTES[vaga.ats]?.detalhar),
    async (vaga) => {
      try {
        vaga.descricao = (await FONTES[vaga.ats].detalhar(vaga)) || ''
      } catch {}
    },
  )
  guardarDescricoes(filtradas)
  const novas = filtradas.map(comResumo)
  return {
    empresas: empresas.length,
    vagas: todas.length,
    novas: novas.length,
    porRegiao: contar(novas.map((vaga) => vaga.regiao)),
    porFonte: contar(novas.map(fonteDaVaga)),
    vagasPorFonte: contar(todas.map(fonteDaVaga)),
    fontes: plugaveis.relatorio,
    vagasNovas: novas,
  }
}

// As entregues entram no histórico (nunca voltam) e na lista numerada do dia.
export function marcarEntregues(vistas, lista, data) {
  const proximas = { ...vistas }
  for (const vaga of lista) {
    const estado = vaga.estado === 'descartada' ? 'descartada' : 'entregue'
    proximas[vaga.id] = { data, estado }
    if (vaga.url) proximas[vaga.url] = { data, estado }
  }
  return proximas
}

function marcar(entrada) {
  const lista = JSON.parse(entrada)
  if (!Array.isArray(lista) || lista.some((vaga) => !vaga.id || !vaga.url)) throw new Error('esperava uma lista de vagas com id e url')
  const data = hoje()
  gravar('vistas.json', marcarEntregues(ler('vistas.json', {}), lista, data))
  const anterior = ler(join('dias', `${data}.json`), [])
  const entregues = lista.filter((vaga) => vaga.estado !== 'descartada').map(({ estado, descricao, ...vaga }) => vaga)
  const numeradas = [...anterior, ...entregues.filter((vaga) => !anterior.some((outra) => outra.id === vaga.id))].map((vaga, indice) => ({
    ...vaga,
    n: indice + 1,
  }))
  mkdirSync(join(DIR, 'dias'), { recursive: true })
  gravar(join('dias', `${data}.json`), numeradas)
  return { data, entregues: numeradas.length, descartadas: lista.length - entregues.length }
}

function aplicada(id) {
  const vistas = ler('vistas.json', {})
  if (!vistas[id]) throw new Error(`vaga ${id} não está no histórico`)
  vistas[id] = { ...vistas[id], estado: 'aplicada', aplicadaEm: hoje() }
  gravar('vistas.json', vistas)
  return { id, estado: 'aplicada' }
}

function pular(id, motivo) {
  const vistas = ler('vistas.json', {})
  if (!vistas[id]) throw new Error(`vaga ${id} não está no histórico`)
  vistas[id] = { ...vistas[id], estado: 'pulada', motivo: motivo || 'sem motivo', puladaEm: hoje() }
  gravar('vistas.json', vistas)
  return { id, estado: 'pulada' }
}

// Fila de candidatura: entregues dos últimos dias que não têm registro em envios.json (do candidatar.mjs)
// nem foram aplicadas ou puladas. Nota maior e mais recente primeiro.
export function montarFila(dias, vistas, envios) {
  const vistasNaFila = new Set()
  const fila = []
  for (const lista of dias) {
    for (const vaga of lista) {
      if (vistasNaFila.has(vaga.id) || envios[vaga.id]) continue
      if (['aplicada', 'pulada'].includes(vistas[vaga.id]?.estado)) continue
      vistasNaFila.add(vaga.id)
      fila.push(vaga)
    }
  }
  return fila.sort((a, b) => (b.nota ?? 0) - (a.nota ?? 0) || Date.parse(b.publicada ?? 0) - Date.parse(a.publicada ?? 0))
}

function fila(diasAtras) {
  const datas = Array.from({ length: diasAtras }, (_, i) => new Date(Date.now() - i * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))
  const dias = datas.map((data) => ler(join('dias', `${data}.json`), []))
  return montarFila(dias, ler('vistas.json', {}), ler('envios.json', {}))
}

/** @param {string[]} argumentos */
async function principal([comando, ...resto]) {
  const opcao = (nome, padrao) => {
    const i = resto.indexOf(`--${nome}`)
    return i >= 0 ? resto[i + 1] : padrao
  }
  if (comando === 'empresas')
    return atualizarEmpresas(
      opcao('ats')
        ? opcao('ats')
            .split(',')
            .map((ats) => ats.trim())
            .filter((ats) => ATS_TODOS.includes(ats))
        : ATS_TODOS,
    )
  if (comando === 'buscar') return buscar(Number(opcao('dias', 3)), { limite: Number(opcao('limite', 200)), comFontes: !resto.includes('--sem-fontes') })
  if (comando === 'marcar') return marcar(readFileSync(0, 'utf8'))
  if (comando === 'dia') return ler(join('dias', `${resto[0] ?? hoje()}.json`), [])
  if (comando === 'aplicada') return aplicada(resto[0])
  if (comando === 'pular') return pular(resto[0], resto.slice(1).join(' '))
  if (comando === 'fila') return fila(Number(opcao('dias', 7)))
  if (comando === 'descobrir') return descobrir(Number(opcao('buscas', 12)))
  if (comando === 'placar') return contarPlacar(ler('envios.json', {}), hoje(), fila(7).length)
  throw new Error(
    'uso: vagas.mjs empresas [--ats a,b] | buscar [--dias N] [--limite N] [--sem-fontes] | marcar < lista.json | dia [AAAA-MM-DD] | aplicada <id> | pular <id> <motivo> | fila [--dias N] | descobrir [--buscas N] | placar',
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal(process.argv.slice(2))
    // Sai depois de escrever tudo: uma fonte plugável que passou do tempo não segura o processo aberto.
    .then((saida) => process.stdout.write(`${JSON.stringify(saida)}\n`, () => process.exit(0)))
    .catch((erro) => {
      console.error(erro.message)
      process.exit(1)
    })
}
