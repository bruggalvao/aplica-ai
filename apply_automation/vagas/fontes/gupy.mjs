// Fonte Gupy: busca vagas remotas de desenvolvimento no portal público da Gupy (portal.gupy.io, a mesma API que
// a página de busca usa, sem login) e envia candidaturas pelo navegador com o perfil persistente da Gupy
// (`nav gupy`, logado pela própria pessoa). Procedimento: AGENTS.md.
//
// Contrato das fontes (fontes/*.mjs):
//   nome                         'gupy'
//   buscar({ dias, limite })     vagas no formato do vagas.mjs (id 'gupy:<empresaSlug>:<jobId>')
//   serve(url)                   true para URL de vaga da Gupy (ou id 'gupy:...')
//   enviar(vaga, { respostas, perfil, seco })   { resultado, detalhes, screenshots }
//   empresaBloqueada(nome, bloqueadas)
//
// Uso direto (dados em VAGAS_DIR, padrão /dados/vagas):
//   node fontes/gupy.mjs buscar [--dias 3] [--limite 20]
//   node fontes/gupy.mjs enviar <id|url> [--seco] < respostas.json
//
// Regras: na Gupy o currículo é o perfil do candidato (o PDF não é enviado). Pergunta da empresa sem resposta em
// `respostas` nem fato do perfil = 'erro-campos' com a lista (nunca inventa). Teste (perfil, lógica, inglês) dentro
// do cadastro = 'erro-campos' com a etapa em detalhes: teste quem faz é o candidato. Nunca candidata às empresas de
// bloqueadas.json: checado na busca e de novo antes de cada clique que pode concluir.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cargoConfigurado, empresaBloqueada, lerBloqueadas as lerBloqueadasComum, lerCargos as lerCargosComum } from './comum.mjs'

export const nome = 'gupy'

const API = 'https://portal.gupy.io/api/job-search/jobs'
// Termos padrão da busca, quando a pessoa não tem cargos.json (com ele, os cargos dela viram os termos).
export const TERMOS = [
  'desenvolvedor',
  'desenvolvedora',
  'programador',
  'developer',
  'backend',
  'back-end',
  'full stack',
  'fullstack',
  'python',
  'node',
  'engenheiro de software',
  'engenharia de software',
  'software',
  'inteligência artificial',
  'IA',
  'engenheiro de IA',
  'AI engineer',
]
const POR_PAGINA = 100
const PAGINAS_MAX = 5
const TEMPO_MS = 20000
const DESCRICAO_MAX = 6000
export const TETO_DIARIO = Number(process.env.GUPY_TETO || 15)
const NAV = process.env.NAV_BIN || '/dados/flow/bin/nav'
const SERVICO = process.env.GUPY_NAV_SERVICO || 'gupy'
const dir = () => process.env.VAGAS_DIR || '/dados/vagas'

// ---------- Bloqueio de empresa ----------

// Normalização e bloqueio (slugs de bloqueadas.json) vêm de comum.mjs, iguais em todas as fontes.
export { normalizarEmpresa, empresaBloqueada } from './comum.mjs'
export const lerBloqueadas = () => lerBloqueadasComum(dir())
export const lerCargos = () => lerCargosComum(dir())

// Algum dos nomes (nome da página de carreira, subdomínio, nome lido da tela) é de empresa bloqueada?
export function algumBloqueado(nomes, bloqueadas) {
  return (
    []
      .concat(nomes)
      .filter(Boolean)
      .find((n) => empresaBloqueada(n, bloqueadas)) ?? null
  )
}

// ---------- Busca ----------

// Cargo de desenvolvimento em português ou inglês; fora estágio, gestão, áreas sem relação e outras engenharias.
const CARGO =
  /desenvolvedor|desenvolvedora|developer|programador|programadora|engenheir[oa]|engineer|engenharia de software|back[\s-]?end|full[\s-]?stack|\bsoftware\b|\bdev\b/i
const CARGO_FORA =
  /est[aá]gi|aprendiz|trainee|j[uú]nior aprendiz|gerente|coordenador|diretor|\bhead\b|tech lead|l[ií]der|\blead\b|principal|\bstaff\b|vendas|comercial|suporte|\bqa\b|quality|tester|\btestes?\b|analista de dados|cientista de dados|engenh\w* de dados|data engineer|designer|recrutador|professor|instrutor|banco de talentos|\brpa\b|\bsap\b|abap|mainframe|cobol|salesforce|\bios\b|android|civil|el[eé]tric|mec[aâ]nic|qu[ií]mic|produ[cç][aã]o|ambiental|seguran[cç]a|agr[oô]nom|florestal|minas|processos|manuten[cç][aã]o|infraestrutura|redes|telecom|automa[cç][aã]o industrial/i
const TIPOS_FORA = new Set([
  'vacancy_type_internship',
  'vacancy_type_apprentice',
  'vacancy_type_trainee',
  'vacancy_type_talent_pool',
  'vacancy_type_lecturer',
  'vacancy_type_summer',
])

// Com cargos.json (lerCargos), valem só os cargos e os termos "fora" da pessoa; sem ele, o padrão acima.
export function cargoGupy(titulo, cargos = null) {
  if (cargos) return cargoConfigurado(titulo, cargos)
  return CARGO.test(String(titulo ?? '')) && !CARGO_FORA.test(String(titulo ?? ''))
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

export function textoPlano(html) {
  let texto = String(html ?? '')
  for (let i = 0; i < 3; i++) {
    const proximo = decodificar(texto)
    if (proximo === texto) break
    texto = proximo
  }
  return texto
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
    .slice(0, DESCRICAO_MAX)
}

// "https://zenvia.gupy.io/job/eyJqb2JJZCI6...?jobBoardSource=..." ou ".../jobs/12730085" → { slug, jobId }.
export function identificar(entrada) {
  const texto = String(entrada?.id ?? entrada?.url ?? entrada ?? '').trim()
  let m = texto.match(/^gupy:([^:]+):(\d+)$/)
  if (m) return { slug: m[1], jobId: m[2], id: texto }
  m = texto.match(/^https?:\/\/([a-z0-9-]+)\.gupy\.io\/(?:[a-z]{2}\/)?(?:candidates\/)?jobs\/(\d+)/i)
  if (m) return { slug: m[1].toLowerCase(), jobId: m[2], id: `gupy:${m[1].toLowerCase()}:${m[2]}` }
  m = texto.match(/^https?:\/\/([a-z0-9-]+)\.gupy\.io\/job\/([A-Za-z0-9_=-]+)/i)
  if (m) {
    try {
      const jobId = String(JSON.parse(Buffer.from(m[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')).jobId ?? '')
      if (/^\d+$/.test(jobId)) return { slug: m[1].toLowerCase(), jobId, id: `gupy:${m[1].toLowerCase()}:${jobId}` }
    } catch {}
  }
  throw new Error(`não reconheço a vaga da Gupy "${texto}": use o id (gupy:empresa:id) ou a URL <empresa>.gupy.io/jobs/<id>`)
}

const RESERVADOS = new Set(['portal', 'login', 'www', 'private-api', 'api', 'employability-portal', 'suporte-candidatos', 'pravoce', 'attachments'])

export function serve(url) {
  const texto = String(url ?? '')
  if (/^gupy:[^:]+:\d+$/.test(texto)) return true
  const m = texto.match(/^https?:\/\/([a-z0-9-]+)\.gupy\.io\/(?:[a-z]{2}\/)?(candidates\/jobs\/\d+|jobs\/\d+|job\/[A-Za-z0-9_=-]+)/i)
  return Boolean(m && !RESERVADOS.has(m[1].toLowerCase()))
}

// Um item da API do portal → vaga no formato do vagas.mjs (null se não der para identificar).
export function normalizarGupy(item) {
  let ident
  try {
    ident = identificar(item?.jobUrl ?? '')
  } catch {
    return null
  }
  if (String(item.id) !== ident.jobId) ident = { ...ident, jobId: String(item.id), id: `gupy:${ident.slug}:${item.id}` }
  const remoto = item.workplaceType === 'remote' || item.isRemoteWork === true
  const lugar = [item.city, item.state].filter(Boolean).join(', ')
  return {
    id: ident.id,
    ats: 'gupy',
    empresa: String(item.careerPageName ?? ident.slug).trim(),
    slug: ident.slug,
    titulo: String(item.name ?? '').trim(),
    local: remoto ? `Remoto - Brasil${lugar ? ` (${lugar})` : ''}` : lugar || 'Brasil',
    remoto,
    publicada: item.publishedDate ? new Date(item.publishedDate).toISOString() : null,
    url: `https://${ident.slug}.gupy.io/jobs/${ident.jobId}`,
    aplicar: `https://${ident.slug}.gupy.io/candidates/jobs/${ident.jobId}/apply`,
    salario: null,
    descricao: textoPlano(item.description),
    tipo: item.type ?? null,
  }
}

// Filtro da fonte: remoto, publicada nos últimos `dias`, cargo, tipo de vaga e empresa bloqueada; sem repetir id.
export function filtrarGupy(itens, { dias = 3, agora = Date.now(), bloqueadas = [], cargos = null } = {}) {
  const limite = agora - dias * 24 * 60 * 60 * 1000
  const vistas = new Set()
  const saida = []
  for (const item of itens) {
    const vaga = normalizarGupy(item)
    if (!vaga || vistas.has(vaga.id)) continue
    vistas.add(vaga.id)
    if (!vaga.remoto || TIPOS_FORA.has(vaga.tipo)) continue
    const quando = Date.parse(vaga.publicada ?? '')
    if (!Number.isFinite(quando) || quando < limite) continue
    if (!cargoGupy(vaga.titulo, cargos)) continue
    if (algumBloqueado([vaga.empresa, vaga.slug], bloqueadas)) continue
    delete vaga.tipo
    saida.push(vaga)
  }
  return saida.sort((a, b) => Date.parse(b.publicada) - Date.parse(a.publicada))
}

async function pagina(termo, offset, buscarJson) {
  const url = `${API}?jobName=${encodeURIComponent(termo)}&workplaceType=remote&limit=${POR_PAGINA}&offset=${offset}`
  return buscarJson(url)
}

async function jsonDaRede(url) {
  try {
    const resposta = await fetch(url, {
      headers: {
        accept: 'application/json',
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(TEMPO_MS),
    })
    return resposta.ok ? await resposta.json() : null
  } catch {
    return null
  }
}

// A API devolve as vagas da mais nova para a mais antiga: pagina até sair da janela de `dias`.
export async function buscar({
  dias = 3,
  limite = undefined,
  cargos = lerCargos(),
  termos = cargos?.cargos ?? TERMOS,
  agora = Date.now(),
  bloqueadas = lerBloqueadas(),
  buscarJson = jsonDaRede,
} = {}) {
  const corte = agora - dias * 24 * 60 * 60 * 1000
  const itens = []
  for (const termo of termos) {
    for (let p = 0; p < PAGINAS_MAX; p++) {
      const dados = await pagina(termo, p * POR_PAGINA, buscarJson)
      const lista = Array.isArray(dados?.data) ? dados.data : []
      itens.push(...lista)
      const ultima = Date.parse(lista.at(-1)?.publishedDate ?? '')
      if (lista.length < POR_PAGINA || !Number.isFinite(ultima) || ultima < corte) break
    }
  }
  const vagas = filtrarGupy(itens, { dias, agora, bloqueadas, cargos })
  return Number.isFinite(limite) && limite > 0 ? vagas.slice(0, limite) : vagas
}

// ---------- Respostas às perguntas ----------

export function normalizarTexto(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// "1. Qual sua expectativa salarial? (use somente números)  *" → "Qual sua expectativa salarial? (use somente números)".
export function limparRotulo(texto) {
  return String(texto ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^\s*\d+\s*[.)-]\s*/, '')
    .replace(/[\s*✱]+$/, '')
    .replace(/\s*\(opcional\)\s*$/i, '')
    .trim()
}

const SINONIMOS = { yes: 'sim', no: 'nao', true: 'sim', false: 'nao' }

// A opção da lista que corresponde ao valor: igual, começa com, ou contém (ignorando acento e caixa).
export function escolherOpcao(opcoes, valor) {
  const lista = (opcoes ?? []).map((o) => (typeof o === 'string' ? o : o.texto))
  let alvo = normalizarTexto(valor)
  alvo = SINONIMOS[alvo] ?? alvo
  if (!alvo) return null
  const norm = lista.map(normalizarTexto)
  let i = norm.indexOf(alvo)
  if (i < 0) i = norm.findIndex((o) => o.startsWith(`${alvo} `) || o.startsWith(alvo))
  if (i < 0 && alvo.length >= 4) i = norm.findIndex((o) => o.includes(alvo) || (o.length >= 4 && alvo.includes(o)))
  return i >= 0 ? lista[i] : null
}

// Fatos do perfil que respondem perguntas padrão da Gupy. Tudo o que é específico da vaga fica para `respostas`.
function regrasDoPerfil(perfil = {}) {
  const nao = (v) => (/^(no|nao|não|false)$/i.test(String(v ?? '').trim()) ? 'Não' : v)
  return [
    [/indicou voce|indicad[oa] por|alguem .*indicou|indicacao/, 'Não'],
    [/voce (trabalha|atua) (na|nesta|para a) empresa|e (funcionari|colaborador)[oa]? (atual|ativo)/, 'Não'],
    [/parente|familiar|conjuge/, nao(perfil.parentes_na_empresa)],
    [/(reside|mora|residencia).*(brasil|pais)|(brasil|pais).*(reside|mora)/, 'Brasil'],
    [/linkedin/, perfil.linkedin],
    [/github|gitlab/, perfil.github],
    [/portfolio|site pessoal/, perfil.portfolio],
    [/^(seu )?e ?mail/, perfil.email],
    [/^(seu )?(telefone|celular|whatsapp)/, perfil.telefone],
    [/^(seu )?nome completo/, perfil.nome],
    [/^(em que |qual (a |sua )?)?cidade/, perfil.cidade],
  ]
}

// Resolve a resposta de cada campo: `respostas` (pela chave, pelo rótulo exato ou normalizado), depois os fatos do
// perfil. Campo já marcado na página (padrão da Gupy) e campo opcional sem resposta ficam como estão.
export function resolverRespostas(campos, respostas = {}, perfil = {}) {
  const porRotulo = new Map(Object.entries(respostas ?? {}).map(([chave, valor]) => [normalizarTexto(limparRotulo(chave)), valor]))
  const regras = regrasDoPerfil(perfil)
  const plano = []
  const faltando = []
  const invalidas = []
  for (const campo of campos) {
    const rotulo = normalizarTexto(campo.rotulo)
    let valor = respostas?.[campo.chave] ?? respostas?.[campo.rotulo] ?? porRotulo.get(rotulo)
    if (valor === undefined) {
      const parecido = [...porRotulo.entries()].find(([chave]) => chave.length >= 12 && (rotulo.includes(chave) || chave.includes(rotulo)))
      if (parecido) valor = parecido[1]
    }
    let origem = 'respostas'
    if (valor === undefined || valor === null || valor === '') {
      origem = 'perfil'
      const regra = regras.find(([padrao]) => padrao.test(rotulo))
      valor = regra && regra[1] !== undefined && regra[1] !== null && regra[1] !== '' ? regra[1] : undefined
    }
    if (valor === undefined) {
      if (campo.preenchido) continue
      if (campo.obrigatorio)
        faltando.push({ chave: campo.chave, rotulo: limparRotulo(campo.rotulo), tipo: campo.tipo, opcoes: (campo.opcoes ?? []).map((o) => o.texto) })
      continue
    }
    if (['radio', 'select', 'checkbox'].includes(campo.tipo) && campo.opcoes?.length) {
      const valores = [].concat(valor)
      const escolhidas = valores.map((v) => escolherOpcao(campo.opcoes, v))
      if (escolhidas.some((e) => !e)) {
        // Fato do perfil que não bate com nenhuma opção não vale: a pergunta fica em aberto.
        if (origem === 'perfil' && campo.preenchido) continue
        if (origem === 'perfil' && !campo.obrigatorio) continue
        if (origem === 'perfil')
          faltando.push({ chave: campo.chave, rotulo: limparRotulo(campo.rotulo), tipo: campo.tipo, opcoes: campo.opcoes.map((o) => o.texto) })
        else invalidas.push({ chave: campo.chave, rotulo: limparRotulo(campo.rotulo), valor, opcoes: campo.opcoes.map((o) => o.texto) })
        continue
      }
      plano.push({ campo, valor: campo.tipo === 'checkbox' ? escolhidas : escolhidas[0], origem })
      continue
    }
    plano.push({ campo, valor: String(valor), origem })
  }
  return { ok: !faltando.length && !invalidas.length, plano, faltando, invalidas }
}

// ---------- Telas do fluxo de candidatura ----------

const BOTAO_FINAL = /^(concluir|finalizar|enviar|confirmar)( (minha )?candidatura)?$|^(concluir|finalizar|enviar) inscri[cç][aã]o$|^quero me candidatar$/i
const BOTAO_AVANCAR =
  /^(salvar e continuar|salvar e avan[cç]ar|continuar|avan[cç]ar|pr[oó]xim[oa]( etapa)?|seguir|ir para a pr[oó]xima etapa|come[cç]ar|iniciar candidatura|candidatar-se|responder agora)$/i
const IRREVERSIVEL = /n[aã]o poder[aã]o ser editadas|n[aã]o ser[aá] poss[ií]vel (editar|alterar)|respostas (s[aã]o )?definitivas/i
const CONCLUIDA =
  /candidatura (foi )?(conclu[ií]da|enviada|realizada|finalizada|efetuada)|inscri[cç][aã]o (foi )?(conclu[ií]da|realizada)|parab[eé]ns[^.]{0,80}candidat|voc[eê] concluiu (a etapa de cadastro|sua candidatura)|cadastro conclu[ií]do/i
const JA_CANDIDATO = /voc[eê] j[aá] (se candidatou|est[aá] participando|est[aá] inscrit)|candidatura j[aá] (foi )?realizada/i
const ENCERRADA = /candidaturas (para essa vaga )?(est[aã]o )?encerradas|vaga (foi )?encerrada|n[aã]o est[aá] mais dispon[ií]vel|inscri[cç][oõ]es encerradas/i
const TESTE =
  /teste (de |do )?(perfil|personalidade|l[oó]gica|racioc[ií]nio|conhecimentos?|ingl[eê]s|cultura|fit cultural|t[eé]cnico)|iniciar (o )?teste|fazer (o )?teste|come[cç]ar (o )?teste|desafio t[eé]cnico|gamifica/i
const LOGIN = /login\.gupy\.io\/candidates\/signin|\/signin|\/login/i

// O que a tela pede, a partir do estado lido do navegador.
export function classificarTela(estado, { clicouFinal = false } = {}) {
  const url = String(estado?.url ?? '')
  const texto = `${estado?.h1 ?? ''} ${estado?.texto ?? ''}`
  const botoes = (estado?.botoes ?? []).filter((b) => !b.desabilitado)
  if (url && !/\.gupy\.io/i.test(new URL(url, 'https://x.gupy.io').hostname)) return { tela: 'externa' }
  if (LOGIN.test(url) || (/fazer login|entrar com|sign in/i.test(texto) && !(estado?.campos ?? []).length && /login/i.test(url))) return { tela: 'login' }
  if (estado?.captcha) return { tela: 'captcha' }
  if (CONCLUIDA.test(texto)) return { tela: clicouFinal ? 'concluida' : 'ja-candidatado' }
  if (JA_CANDIDATO.test(texto)) return { tela: 'ja-candidatado' }
  if (ENCERRADA.test(texto)) return { tela: 'encerrada' }
  // Diálogo "Perguntas opcionais não respondidas": confirma o envio sem as opcionais.
  const semOpcionais = botoes.find((b) => /^enviar assim mesmo$/i.test(b.texto))
  if (semOpcionais) return { tela: 'avancar', botao: semOpcionais }
  const final = botoes.find((b) => BOTAO_FINAL.test(b.texto))
  const avancar = botoes.find((b) => BOTAO_AVANCAR.test(b.texto))
  if (TESTE.test(`${estado?.h1 ?? ''} ${botoes.map((b) => b.texto).join(' ')}`) && !(estado?.campos ?? []).length)
    return { tela: 'teste', botao: final ?? avancar ?? null }
  if (/\/jobs\/\d+/.test(url) && !/\/candidates\//.test(url)) return { tela: 'vaga' }
  if ((estado?.campos ?? []).length)
    return { tela: 'formulario', botao: final ?? avancar ?? null, final: Boolean(final), irreversivel: IRREVERSIVEL.test(texto) }
  if (final) return { tela: 'final', botao: final, final: true }
  // Tela de aviso ("as respostas não poderão ser editadas") só abre o formulário: o aviso vale para a tela das perguntas.
  if (avancar) return { tela: 'avancar', botao: avancar }
  return { tela: 'desconhecida' }
}

// ---------- Teto diário e histórico ----------

export function hoje(agora = new Date()) {
  return agora.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
}

const arquivoEnvios = () => join(dir(), 'gupy-envios.json')

export function lerEnvios() {
  try {
    const dados = JSON.parse(readFileSync(arquivoEnvios(), 'utf8'))
    return dados && typeof dados === 'object' ? dados : {}
  } catch {
    return {}
  }
}

export function enviadasHoje(envios, dia = hoje()) {
  return Object.values(envios ?? {}).filter((e) => e?.estado === 'enviada' && hoje(new Date(e.quando)) === dia).length
}

function registrar(id, dados) {
  mkdirSync(dir(), { recursive: true })
  const envios = lerEnvios()
  envios[id] = { ...(envios[id] ?? {}), ...dados, quando: new Date().toISOString() }
  const tmp = `${arquivoEnvios()}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(envios, null, 2)}\n`)
  renameSync(tmp, arquivoEnvios())
}

// ---------- Navegador (nav gupy) ----------

const LEITURA = String.raw`(() => {
  const txt = (el) => ((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim()
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && (r.width > 0 || r.height > 0) }
  window.__sbGupy = window.__sbGupy || 0
  const marca = (el) => { if (!el.getAttribute('data-sb-gupy')) el.setAttribute('data-sb-gupy', 'g' + (window.__sbGupy++)); return '[data-sb-gupy="' + el.getAttribute('data-sb-gupy') + '"]' }
  const raiz = document.querySelector('main') || document.body
  const temControle = (x) => x.matches('input,textarea,select') || x.querySelector('input,textarea,select,[role="combobox"]')
  const antes = (x, el) => x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
  const ruido = (t) => t.length < 3 || /^m[aá]x\.|caracteres$|^\*$/i.test(t)
  const rotuloDe = (el) => {
    if (el.id) { try { const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (l && !l.querySelector('input') && txt(l)) return txt(l) } catch (e) {} }
    const por = el.getAttribute('aria-labelledby'); if (por) { const t = por.split(/\s+/).map((i) => txt(document.getElementById(i))).join(' ').trim(); if (t) return t }
    let a = el.parentElement
    for (let i = 0; i < 8 && a && a !== document.body; i++, a = a.parentElement) {
      for (const sel of ['h1,h2,h3,h4,h5,h6,legend,label,p', 'span,div,strong']) {
        const c = [...a.querySelectorAll(sel)].filter((x) => !temControle(x) && !(x.closest('label') && x.closest('label').querySelector('input')) && antes(x, el) && !ruido(txt(x)))
        if (c.length) return txt(c[c.length - 1])
      }
    }
    return el.getAttribute('aria-label') || el.placeholder || el.name || ''
  }
  const grupos = new Map()
  for (const el of raiz.querySelectorAll('input, textarea, select, [role="combobox"]')) {
    const tipo = (el.getAttribute('type') || '').toLowerCase()
    if (['hidden', 'submit', 'button', 'file', 'search', 'image', 'reset'].includes(tipo)) continue
    const alvo = el.closest('label') || el
    if (!vis(alvo) && !vis(el)) continue
    if (el.matches('input') && el.closest('[role="combobox"]')) continue
    const chave = (tipo === 'radio' || tipo === 'checkbox') && el.name ? tipo + ':' + el.name : marca(el)
    if (!grupos.has(chave)) grupos.set(chave, [])
    grupos.get(chave).push(el)
  }
  const campos = []
  for (const [chave, els] of grupos) {
    const el = els[0]
    const tipo = (el.getAttribute('type') || '').toLowerCase()
    const bruto = rotuloDe(el)
    const obrigatorio = !/\(opcional\)/i.test(bruto) && (els.some((x) => x.required || x.getAttribute('aria-required') === 'true') || /\*\s*$/.test(bruto))
    if (tipo === 'radio' || tipo === 'checkbox') {
      const opcoes = els.map((x) => ({ texto: txt(x.closest('label')) || x.value || x.getAttribute('aria-label') || '', seletor: marca(x.closest('label') || x), marcado: x.checked }))
      const marcadas = opcoes.filter((o) => o.marcado).map((o) => o.texto)
      campos.push({ chave: el.name || chave, rotulo: bruto, obrigatorio, tipo: tipo, opcoes, preenchido: marcadas.length > 0, valor: tipo === 'radio' ? (marcadas[0] || null) : marcadas })
    } else if (el.tagName === 'SELECT') {
      campos.push({ chave: el.name || el.id || chave, rotulo: bruto, obrigatorio, tipo: 'select', seletor: marca(el), opcoes: [...el.options].filter((o) => o.value).map((o) => ({ texto: txt(o) || o.value })), preenchido: Boolean(el.value), valor: el.value || null })
    } else if (el.getAttribute('role') === 'combobox' && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') {
      const valor = txt(el)
      campos.push({ chave: el.id || chave, rotulo: bruto, obrigatorio, tipo: 'combobox', seletor: marca(el), opcoes: [], preenchido: Boolean(valor), valor })
    } else {
      campos.push({ chave: el.name || el.id || chave, rotulo: bruto, obrigatorio, tipo: el.getAttribute('role') === 'combobox' ? 'combobox' : 'texto', seletor: marca(el), opcoes: [], preenchido: Boolean(el.value), valor: el.value || '' })
    }
  }
  const botoes = [...document.querySelectorAll('button, a[role="button"], a[href], input[type="submit"]')].filter(vis).map((b) => ({ texto: (txt(b) || b.value || b.getAttribute('aria-label') || '').slice(0, 80), seletor: marca(b), desabilitado: b.disabled || b.getAttribute('aria-disabled') === 'true' })).filter((b) => b.texto)
  const empresas = []
  for (const i of document.querySelectorAll('img[alt]')) if (/logo/i.test(i.alt)) empresas.push(i.alt.replace(/\s*logo\s*$/i, ''))
  for (const a of document.querySelectorAll('a[aria-label], a')) { const t = a.getAttribute('aria-label') || txt(a); if (/\blogo$/i.test(t)) empresas.push(t.replace(/\s*logo\s*$/i, '')) }
  const corpo = txt(document.body)
  const m = corpo.match(/na empresa (.{2,80}?)\s*\./i); if (m) empresas.push(m[1])
  try { const d = JSON.parse(document.getElementById('__NEXT_DATA__').textContent); const j = d.props.pageProps.job; if (j && j.careerPage) empresas.push(j.careerPage.name) } catch (e) {}
  if (document.title) empresas.push(document.title)
  empresas.push(location.hostname.split('.')[0])
  const captcha = [...document.querySelectorAll('iframe')].some((f) => /recaptcha|hcaptcha|captcha|turnstile/i.test((f.src || '') + ' ' + (f.title || '')) && vis(f) && f.getBoundingClientRect().height > 30)
  const h1 = txt(document.querySelector('h1'))
  return { url: location.href, titulo: document.title, h1, texto: corpo.slice(0, 4000), campos, botoes, empresas: [...new Set(empresas.map((e) => String(e).trim()).filter(Boolean))], captcha }
})()`

const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms))

function nav(args, { entrada = undefined, tolerante = false, tempo = 60000 } = {}) {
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

const avaliar = (script) => nav(['eval', '--stdin'], { entrada: script })?.result

function nomeCaptura(id, etapa) {
  const pasta = join(dir(), 'capturas')
  mkdirSync(pasta, { recursive: true })
  const quando = new Date().toISOString().replace(/[:.]/g, '-')
  return join(pasta, `${id.replace(/[^a-z0-9-]+/gi, '_')}-${quando}-${etapa}.png`)
}

// O navegador real. enviar() aceita outro com a mesma interface (testes).
export function navegadorReal() {
  return {
    async abrir(url) {
      nav(['open', url], { tempo: 90000 })
      nav(['wait', '--load', 'networkidle'], { tolerante: true, tempo: 30000 })
      await dormir(1500)
    },
    async ler() {
      return avaliar(LEITURA)
    },
    async clicar(seletor) {
      try {
        nav(['click', seletor])
      } catch {
        avaliar(`(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (el) { el.scrollIntoView({ block: 'center' }); el.click() } })()`)
      }
      nav(['wait', '--load', 'networkidle'], { tolerante: true, tempo: 30000 })
      await dormir(2000)
    },
    async preencher(campo, valor) {
      if (campo.tipo === 'texto') {
        nav(['fill', campo.seletor, String(valor)], { tempo: 90000 })
        const lido = avaliar(`(() => { const el = document.querySelector(${JSON.stringify(campo.seletor)}); return el ? el.value : null })()`)
        if (lido !== String(valor)) {
          nav(['click', campo.seletor])
          nav(['press', 'Control+a'], { tolerante: true })
          nav(['keyboard', 'type', String(valor)], { tempo: 120000 })
        }
        return
      }
      if (campo.tipo === 'radio' || campo.tipo === 'checkbox') {
        for (const texto of [].concat(valor)) {
          const opcao = campo.opcoes.find((o) => o.texto === texto)
          if (!opcao || opcao.marcado) continue
          try {
            nav(['click', opcao.seletor])
          } catch (erro) {
            if (!/covered by/i.test(String(erro?.message))) throw erro
          }
          await dormir(300)
          // O cabeçalho fixo da Gupy pode cobrir a opção e o clique cair nele: confere e clica pelo DOM.
          const sel = JSON.stringify(opcao.seletor)
          avaliar(
            `(() => { const el = document.querySelector(${sel}); if (!el) return; const inp = el.matches('input') ? el : el.querySelector('input') || document.getElementById(el.getAttribute('for') || ''); if (inp && !inp.checked) { el.scrollIntoView({ block: 'center' }); el.click() } })()`,
          )
          await dormir(300)
        }
        return
      }
      if (campo.tipo === 'select') return void nav(['select', campo.seletor, String(valor)])
      if (campo.tipo === 'combobox') {
        nav(['click', campo.seletor])
        await dormir(400)
        nav(['keyboard', 'type', String(valor)])
        await dormir(1200)
        const opcoes =
          avaliar(
            `[...document.querySelectorAll('[role="option"]')].map((o, i) => { o.setAttribute('data-sb-gupy-op', String(i)); return { texto: (o.innerText || '').trim(), seletor: '[data-sb-gupy-op="' + i + '"]' } })`,
          ) ?? []
        const texto = escolherOpcao(opcoes, valor)
        const escolhida = opcoes.find((o) => o.texto === texto)
        if (!escolhida) throw new Error(`combobox "${campo.rotulo}": nenhuma opção para "${valor}"`)
        nav(['click', escolhida.seletor])
      }
    },
    // Fecha o Chrome do perfil ao fim: a ponte tem teto de processos e o perfil só abre num Chrome por vez.
    async fechar() {
      nav(['close'], { tolerante: true })
    },
    async capturar(id, etapa) {
      const caminho = nomeCaptura(id, etapa)
      return nav(['screenshot', '--full', caminho], { tolerante: true }) ? caminho : null
    },
    // Candidaturas já feitas (API interna do portal, com a sessão do perfil).
    async candidaturas() {
      const dados = avaliar(
        `fetch('https://private-api.gupy.io/selection-process/candidate/applications', { credentials: 'include' }).then((r) => r.ok ? r.json() : null).catch(() => null)`,
      )
      return Array.isArray(dados?.results) ? dados.results : null
    },
    // Etapas do processo (página pública da vaga, sem login): testes e entrevistas depois do cadastro.
    async etapas({ slug, jobId }) {
      try {
        const html = await (await fetch(`https://${slug}.gupy.io/jobs/${jobId}`, { signal: AbortSignal.timeout(TEMPO_MS) })).text()
        const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
        const job = JSON.parse(m[1]).props.pageProps.job
        return {
          empresa: job.careerPage?.name ?? null,
          titulo: job.name ?? null,
          status: job.status,
          etapas: (job.jobSteps ?? []).map((e) => ({ nome: e.name, tipo: e.type, categoria: e.category })),
        }
      } catch {
        return null
      }
    },
  }
}

// ---------- Envio ----------

const RESPOSTAS_SALARIO = /pretens[aã]o|expectativa salarial|sal[aá]rio/i

// Fluxo da Gupy: abrir a candidatura, passar pelas telas (dados adicionais, perguntas da empresa), conferir a
// empresa de novo e clicar no botão que conclui. seco=true para antes de qualquer clique que conclui ou que grava
// respostas que não podem ser editadas depois.
export async function enviar(
  vaga,
  { respostas = {}, curriculoPdf = null, perfil = null, seco = false, teto = TETO_DIARIO, bloqueadas = lerBloqueadas(), navegador = null, passosMax = 14 } = {},
) {
  const ident = identificar(vaga)
  const id = ident.id
  let empresaDaVaga = vaga?.empresa ?? null
  const screenshots = []
  const detalhes = { id, curriculo: 'perfil da Gupy (o PDF não é enviado)', telas: [] }
  if (curriculoPdf) detalhes.curriculoPdfIgnorado = curriculoPdf
  const fim = (resultado, extra = {}) => {
    Object.assign(detalhes, extra)
    if (!seco && !['seco'].includes(resultado))
      registrar(id, { estado: resultado, empresa: empresaDaVaga, titulo: vaga?.titulo ?? null, motivo: detalhes.motivo ?? null })
    return { resultado, detalhes, screenshots: screenshots.filter(Boolean) }
  }

  // 1ª checagem: a empresa da vaga (nome e subdomínio), antes de abrir qualquer coisa.
  const bloqueio = algumBloqueado([empresaDaVaga, ident.slug], bloqueadas)
  if (bloqueio) return fim('recusada', { motivo: `empresa bloqueada (${bloqueio})` })

  const envios = lerEnvios()
  if (envios[id]?.estado === 'enviada') return { resultado: 'recusada', detalhes: { ...detalhes, motivo: `já enviada em ${envios[id].quando}` }, screenshots }
  if (!seco && enviadasHoje(envios) >= teto)
    return { resultado: 'recusada', detalhes: { ...detalhes, motivo: `teto diário da Gupy (${teto}) atingido` }, screenshots }

  const perfilUsado =
    perfil ??
    (() => {
      try {
        return JSON.parse(readFileSync(join(dir(), 'respostas.json'), 'utf8'))
      } catch {
        return {}
      }
    })()
  const nav = navegador ?? navegadorReal()
  const confere = (estado, quando) => {
    const nome = algumBloqueado([empresaDaVaga, ident.slug, ...(estado?.empresas ?? [])], bloqueadas)
    return nome ? { motivo: `empresa bloqueada (${nome}) na tela, ${quando}` } : null
  }

  const info = await nav.etapas?.(ident)
  if (info) {
    if (!vaga?.titulo && info.titulo) vaga = { ...vaga, titulo: info.titulo }
    if (!empresaDaVaga && info.empresa) empresaDaVaga = info.empresa
    detalhes.etapas = info.etapas
    const extras = (info.etapas ?? []).filter((e) => /test/i.test(`${e.tipo} ${e.categoria}`) || TESTE.test(e.nome))
    if (extras.length) detalhes.etapasExtras = extras.map((e) => e.nome)
    if (algumBloqueado([info.empresa], bloqueadas)) return fim('recusada', { motivo: `empresa bloqueada (${info.empresa}) na página da vaga` })
    if (info.status && info.status !== 'published') return fim('recusada', { motivo: `vaga ${info.status}` })
  }

  // Candidatura já existente (passou do cadastro) não se refaz; a que parou no cadastro continua.
  try {
    await nav.abrir('https://portal.gupy.io/my/applications')
    const lista = await nav.candidaturas?.()
    const titulo = normalizarTexto(vaga?.titulo)
    const atual = (lista ?? []).find((c) => c.careerPageSubdomain === ident.slug && titulo && normalizarTexto(c.jobName) === titulo)
    if (atual && Number(atual.jobStepCurrent) >= 1)
      return fim('recusada', { motivo: `já candidatado (etapa ${atual.jobStepCurrent}/${atual.jobStepCount}, ${atual.applicationStatus})` })
    if (atual) detalhes.cadastroEmAndamento = atual.applicationId
  } catch {}

  let clicouFinal = false
  const preenchidos = []
  try {
    await nav.abrir(`https://${ident.slug}.gupy.io/candidates/jobs/${ident.jobId}/apply`)
    for (let passo = 0; passo < passosMax; passo++) {
      const estado = await nav.ler()
      const tela = classificarTela(estado, { clicouFinal })
      detalhes.telas.push({ tela: tela.tela, h1: estado?.h1 ?? '', url: estado?.url ?? '' })
      if (tela.tela === 'externa') return fim('externa', { motivo: 'a candidatura saiu da Gupy', url: estado.url })
      if (tela.tela === 'login') {
        screenshots.push(await nav.capturar(id, 'login'))
        return fim('desconhecido', { motivo: 'sessão da Gupy caiu: renovar o login (nav gupy, ver docs/navegador.md)' })
      }
      if (tela.tela === 'captcha') {
        screenshots.push(await nav.capturar(id, 'captcha'))
        return fim('captcha', { motivo: 'desafio visível' })
      }
      if (tela.tela === 'concluida') {
        screenshots.push(await nav.capturar(id, 'enviada'))
        return fim('enviada', { preenchidos })
      }
      if (tela.tela === 'ja-candidatado') return fim('recusada', { motivo: 'já candidatado (a Gupy mostra a candidatura concluída)' })
      if (tela.tela === 'encerrada') return fim('recusada', { motivo: 'vaga encerrada' })
      if (tela.tela === 'vaga') {
        await nav.abrir(`https://${ident.slug}.gupy.io/candidates/jobs/${ident.jobId}/apply`)
        continue
      }
      if (tela.tela === 'teste') {
        screenshots.push(await nav.capturar(id, 'teste'))
        return fim('erro-campos', {
          motivo: 'etapa de teste dentro da candidatura: quem faz é o candidato',
          teste: estado.h1 || estado.texto.slice(0, 300),
          preenchidos,
        })
      }
      if (tela.tela === 'desconhecida' || !tela.botao) {
        screenshots.push(await nav.capturar(id, 'desconhecido'))
        return fim('desconhecido', { motivo: 'tela sem botão conhecido', texto: String(estado?.texto ?? '').slice(0, 800), preenchidos })
      }
      if (tela.tela === 'formulario') {
        const { ok, plano, faltando, invalidas } = resolverRespostas(estado.campos, respostas, perfilUsado)
        if (!ok) {
          screenshots.push(await nav.capturar(id, 'campos'))
          return fim('erro-campos', {
            motivo: 'perguntas sem resposta',
            faltando,
            invalidas,
            salario: faltando.some((f) => RESPOSTAS_SALARIO.test(f.rotulo)) || undefined,
            preenchidos,
          })
        }
        for (const { campo, valor, origem } of plano) {
          await nav.preencher(campo, valor)
          preenchidos.push({ rotulo: limparRotulo(campo.rotulo), valor, origem })
        }
        // Confere o que ficou na tela: obrigatório vazio = não envia.
        const depois = await nav.ler()
        const vazios = (depois?.campos ?? []).filter((c) => c.obrigatorio && !c.preenchido).map((c) => limparRotulo(c.rotulo))
        if (vazios.length) {
          screenshots.push(await nav.capturar(id, 'campos'))
          return fim('erro-campos', { motivo: 'obrigatórios vazios depois de preencher', obrigatoriosVazios: vazios, preenchidos })
        }
      }
      // Antes de todo clique: a empresa lida da tela (2ª checagem), o seco e o teto.
      const atual = tela.tela === 'formulario' ? ((await nav.ler()) ?? estado) : estado
      const barrada = confere(atual, tela.final ? 'antes do clique final' : 'antes de avançar')
      if (barrada) {
        screenshots.push(await nav.capturar(id, 'recusada'))
        return fim('recusada', barrada)
      }
      const conclui = tela.final || tela.irreversivel
      if (seco && conclui) {
        screenshots.push(await nav.capturar(id, 'seco'))
        return fim('seco', {
          parouEm: tela.final ? `botão final "${tela.botao.texto}"` : `respostas definitivas ("${tela.botao.texto}")`,
          empresaNaTela: atual?.empresas ?? [],
          preenchidos,
        })
      }
      if (tela.final) {
        screenshots.push(await nav.capturar(id, 'antes'))
        clicouFinal = true
      }
      // Respostas definitivas também podem concluir a candidatura: depois delas, "concluída" vale como enviada.
      if (tela.irreversivel) clicouFinal = true
      const antesUrl = atual?.url
      await nav.clicar(tela.botao.seletor)
      const depois = await nav.ler()
      if (
        depois?.url === antesUrl &&
        JSON.stringify(depois?.campos ?? []) === JSON.stringify(atual?.campos ?? []) &&
        (depois?.h1 ?? '') === (atual?.h1 ?? '') &&
        passo > 0 &&
        !clicouFinal
      ) {
        // Mesma tela depois do clique: erro de validação da página.
        const erros = String(depois?.texto ?? '').match(/[^.]*(obrigat[oó]ri|inv[aá]lid|preencha|selecione)[^.]*\./gi)
        if (erros?.length) {
          screenshots.push(await nav.capturar(id, 'campos'))
          return fim('erro-campos', { motivo: 'a página recusou as respostas', erros: erros.slice(0, 5), preenchidos })
        }
      }
    }
    screenshots.push(await nav.capturar(id, 'desconhecido'))
    return fim('desconhecido', { motivo: `fluxo não terminou em ${passosMax} telas`, preenchidos })
  } catch (erro) {
    try {
      screenshots.push(await nav.capturar(id, 'erro'))
    } catch {}
    return fim(clicouFinal ? 'desconhecido' : 'erro-campos', { motivo: `falha no navegador: ${erro.message}`, preenchidos })
  } finally {
    if (!navegador || navegador.fechar) await nav.fechar?.()
  }
}

// ---------- CLI ----------

function argumento(args, nomeArg, padrao) {
  const i = args.indexOf(`--${nomeArg}`)
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : padrao
}

async function principal(args) {
  const [comando, alvo] = args
  if (comando === 'buscar') {
    const vagas = await buscar({ dias: Number(argumento(args, 'dias', 3)), limite: Number(argumento(args, 'limite', 0)) || undefined })
    return console.log(JSON.stringify(vagas, null, 2))
  }
  if (comando === 'enviar' && alvo) {
    const entrada = process.stdin.isTTY ? '{}' : readFileSync(0, 'utf8').trim() || '{}'
    const vaga = serve(alvo) ? { id: identificar(alvo).id } : { id: alvo }
    const saida = await enviar(vaga, { respostas: JSON.parse(entrada), seco: args.includes('--seco') })
    return console.log(JSON.stringify(saida, null, 2))
  }
  console.error('uso: gupy.mjs buscar [--dias 3] [--limite 20] | enviar <id|url> [--seco] < respostas.json')
  process.exitCode = 2
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal(process.argv.slice(2)).catch((erro) => {
    console.error(erro.message)
    process.exitCode = 1
  })
}
