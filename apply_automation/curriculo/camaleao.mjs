#!/usr/bin/env node
// Currículo camaleão: um currículo em LaTeX feito para cada vaga, a partir do currículo base da pessoa
// (CURRICULO_DIR/base, ou o repositório de CURRICULO_REPO) e só com fatos verdadeiros (CURRICULO_DIR/fatos.txt).
// Procedimento: AGENTS.md ("Currículo camaleão").
//
// Uso:
//   node camaleao.mjs sincronizar            baixa o currículo base de CURRICULO_REPO para CURRICULO_DIR/base
//   node camaleao.mjs gerar <id> [--forcar]  analisa a vaga, escreve o .tex com o agente, valida, compila e imprime
//                                            { id, tex, pdf, idioma, termos } (JSON). Já existe: devolve o que há.
//   node camaleao.mjs fila [--paralelo N]    gera para toda a fila de candidaturas (vagas.mjs fila) que ainda não tem
//   node camaleao.mjs pdf <id>               o caminho do PDF da vaga, se existir (sai com 1 se não existir)
//   node camaleao.mjs validar <arquivo.tex>  só a validação, sem agente nem compilação
//   node camaleao.mjs distancia <id>         só a distância entre a vaga e os fatos (anos pedidos, o que falta)
//   node camaleao.mjs testar <descricao.txt> --titulo "<cargo>" [--empresa X]
//                                            gera para uma vaga fictícia, em /tmp/camaleao-teste (nada em CURRICULO_DIR)
//
// Travas: empresas, cargos, datas e formação idênticos ao base; toda tecnologia em negrito ou na tabela de skills e
// todo número precisam existir no base ou nos fatos; nenhum tempo de experiência em anos ("N years"), nem o real;
// compila sem erro e não passa do número de páginas do base.
// Distância (perto, esticada, longe) é só informação: nenhuma vaga deixa de receber candidatura por causa da stack
// ou dos anos pedidos. Stack que a pessoa domina fora das empresas entra em fatos.txt.
// Com CAMALEAO_FERRAMENTAS, a tabela de skills sempre traz essas ferramentas em negrito (FERRAMENTAS_AGENTICAS).
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lerDescricao } from '../vagas/fontes/comum.mjs'

const AQUI = fileURLToPath(new URL('.', import.meta.url))
export const PASTA = process.env.CURRICULO_DIR || join(AQUI, '..', 'dados', 'curriculos')
export const SAIDA = process.env.CURRICULO_PDF_DIR || '/dados/curriculo/pdf'
const VAGAS_DIR = process.env.VAGAS_DIR || '/dados/vagas'
const TECTONIC = process.env.TECTONIC_BIN || '/dados/bin/tectonic'
const CACHE_TEX = process.env.TECTONIC_CACHE_DIR || '/dados/cache/tectonic'
const REPO = process.env.CURRICULO_REPO || ''
export const NOME_PDF = process.env.CURRICULO_PDF_NOME || 'Resume.pdf'
const TENTATIVAS = 2
// Anos de experiência da pessoa (CAMALEAO_ANOS_EXPERIENCIA), só para a distância informativa; padrão 3.
export const ANOS_MAX = Number(process.env.CAMALEAO_ANOS_EXPERIENCIA || 3)
export const ANOS_LONGE = ANOS_MAX + 4
// Ferramentas agênticas de código que a pessoa usa profissionalmente e quer sempre na tabela de skills, separadas
// por vírgula em CAMALEAO_FERRAMENTAS (ex.: "Claude Code, Codex"). Sem a variável, nenhuma é obrigatória.
export function ferramentasObrigatorias(env = process.env) {
  return String(env.CAMALEAO_FERRAMENTAS ?? '')
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)
}
export const FERRAMENTAS_AGENTICAS = ferramentasObrigatorias()

// Agente que reescreve o currículo: recebe o prompt na entrada padrão e devolve o .tex na saída padrão. Padrão:
// Claude Code sem ferramentas (CLAUDE_BIN e CAMALEAO_MODELO); outro agente com CAMALEAO_AGENTE e os argumentos
// dele em CAMALEAO_AGENTE_ARGS (lista JSON, ex.: ["exec", "-"]).
export function agenteDoCamaleao(env = process.env) {
  if (!env.CAMALEAO_AGENTE)
    return { comando: env.CLAUDE_BIN || 'claude', args: ['-p', '--model', env.CAMALEAO_MODELO || 'sonnet', '--tools', '', '--output-format', 'text'] }
  let args = []
  if (env.CAMALEAO_AGENTE_ARGS) {
    try {
      args = JSON.parse(env.CAMALEAO_AGENTE_ARGS)
    } catch {
      throw new Error('CAMALEAO_AGENTE_ARGS precisa ser uma lista JSON, ex.: ["exec", "-"]')
    }
    if (!Array.isArray(args)) throw new Error('CAMALEAO_AGENTE_ARGS precisa ser uma lista JSON, ex.: ["exec", "-"]')
  }
  return { comando: env.CAMALEAO_AGENTE, args: args.map(String) }
}

// ---------- Nomes ----------

export function nomeSeguro(id) {
  return String(id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120)
}

export function caminhos(id) {
  const nome = nomeSeguro(id)
  return { tex: join(PASTA, 'camaleoes', `${nome}.tex`), pdf: join(SAIDA, nome, NOME_PDF), pasta: join(SAIDA, nome) }
}

// ---------- Análise do LaTeX ----------

const normalizar = (texto) =>
  String(texto)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\\([#&%$_])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

export function secoes(tex) {
  return [...String(tex).matchAll(/\\header\{([^}]*)\}/g)].map((m) => m[1].trim())
}

// O corpo de uma seção: do \header{nome} até o próximo \header ou \end{document}.
export function corpoDaSecao(tex, nome) {
  const texto = String(tex)
  const inicio = texto.indexOf(`\\header{${nome}}`)
  if (inicio < 0) return ''
  const resto = texto.slice(inicio + nome.length + 9)
  const fim = resto.search(/\\header\{|\\end\{document\}/)
  return fim < 0 ? resto : resto.slice(0, fim)
}

// Linhas com \hfill (empresa | cargo ... datas; escola ... cidade) da seção, normalizadas.
export function linhasFixas(tex, nome) {
  return corpoDaSecao(tex, nome)
    .split('\n')
    .filter((l) => l.includes('\\hfill'))
    .map((l) =>
      normalizar(
        l
          .replace(/\\\\\s*$/, '')
          .replace(/\\(textbf|text|underline|emph)\{/g, '{')
          .replace(/[{}]/g, '')
          .replace(/\\(hfill|vspace\*?\{[^}]*\})/g, ' ')
          .replace(/[–—]|--/g, '-'),
      ),
    )
}

// Termos que o recrutador lê como competência: o que está em negrito e os itens da tabela de skills.
export function termos(tex) {
  const corpo = String(tex).split('\\begin{document}')[1] ?? ''
  const negrito = [...corpo.matchAll(/\\textbf\{([^{}]*)\}/g)].map((m) => m[1])
  const tabela = (corpo.match(/\\begin\{longtable\}[\s\S]*?\\end\{longtable\}/) ?? [''])[0]
  const itens = tabela
    .split('\n')
    .filter((l) => l.includes('&'))
    .flatMap((l) =>
      l
        .split(/(?<!\\)&/)
        .slice(1)
        .join(' ')
        .replace(/\\\\/g, '')
        .split(','),
    )
  return [...negrito, ...itens]
    .map((t) =>
      t
        .replace(/\\[a-z]+\{?/gi, ' ')
        .replace(/[{}.]+$/g, '')
        .replace(/[{}]/g, '')
        .trim(),
    )
    .filter((t) => t && /[a-z]/i.test(t))
}

export function numeros(tex, { inteiro = false } = {}) {
  const corpo = (inteiro ? String(tex) : (String(tex).split('\\begin{document}')[1] ?? ''))
    .replace(/\\(vspace|hspace)\*?\{[^}]*\}/g, '')
    .replace(/\\itemsep\s*-?\d+pt/g, '')
    .replace(/\{p\{\d+cm\}p\{\d+cm\}\}/g, '')
    .replace(/\\href\{[^}]*\}/g, '')
  return [...corpo.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => m[0])
}

// Palavras do corpus (base + fatos), para comparar palavra inteira: "Java" não pode passar por causa de "JavaScript".
export function palavrasDe(texto) {
  return new Set(
    normalizar(texto)
      .replace(/\\[a-z]+/g, ' ')
      .split(/[^a-z0-9#+]+/)
      .filter(Boolean),
  )
}

const VAZIAS = new Set([
  'and',
  'with',
  'the',
  'for',
  'of',
  'in',
  'on',
  'e',
  'com',
  'de',
  'da',
  'do',
  'em',
  'over',
  'using',
  'via',
  'to',
  'a',
  'an',
  'as',
  'by',
  'from',
  'into',
  'at',
  'na',
  'no',
  'os',
  'para',
  'por',
  'um',
  'uma',
])

// Termo coberto pelo base ou pelos fatos: todas as palavras significativas presentes como palavra inteira.
export function termoConhecido(termo, palavras) {
  const lista = normalizar(termo)
    .replace(/\\[a-z]+/g, ' ')
    .split(/[^a-z0-9#+]+/)
    .filter((p) => p && !VAZIAS.has(p))
  return lista.length === 0 || lista.every((p) => palavras.has(p) || /^\d+$/.test(p))
}

// Tecnologias e senioridade que costumam aparecer em vaga e que o candidato não tem: vigiadas no texto inteiro,
// não só no negrito. Só valem se estiverem no base ou nos fatos.
export const VIGIADAS = [
  'mlops',
  'kubernetes',
  'k8s',
  'kafka',
  'java',
  'scala',
  'spark',
  'hadoop',
  'airflow',
  'mlflow',
  'kubeflow',
  'vertex ai',
  'sagemaker',
  'terraform',
  'ansible',
  'gcp',
  'google cloud',
  'bigquery',
  'snowflake',
  'databricks',
  'dbt',
  'redis',
  'elasticsearch',
  'rabbitmq',
  'graphql',
  'grpc',
  'pytorch',
  'tensorflow',
  'keras',
  'scikit-learn',
  'hugging face',
  'langgraph',
  'llamaindex',
  'crewai',
  'autogen',
  'pinecone',
  'weaviate',
  'pgvector',
  'vector database',
  'fine-tuning',
  'fine-tuned',
  'rust',
  'ruby',
  'rails',
  'php',
  'laravel',
  'angular',
  'vue',
  'svelte',
  'flutter',
  'swift',
  'kotlin',
  'elixir',
  'c++',
  'spring',
  'dynamodb',
  'cassandra',
  'feature store',
  'feature stores',
  'chalk',
  'a/b testing',
  'recommendation system',
  'recommendation systems',
  'deep learning',
  'nlp',
  'senior',
  'sênior',
  'staff',
  'principal',
  'architect',
  'arquiteto',
  'tech lead',
  'team lead',
  'head of',
  'manager',
  'gerente',
]

function escaparRegex(texto) {
  return texto.replace(/[.*+?^$()|[\]\\/{}]/g, (c) => `\\${c}`)
}

function apareceComoPalavra(frase, texto) {
  const padrao = escaparRegex(frase).replace(/\s+/g, '\\s+')
  return new RegExp(`(^|[^a-z0-9#+])${padrao}($|[^a-z0-9#+])`, 'i').test(texto)
}

export function vigiadasInventadas(tex, corpusNormalizado) {
  const corpo = normalizar((String(tex).split('\\begin{document}')[1] ?? '').replace(/\\(textbf|text|emph|underline|textsc)\{/g, '{').replace(/[{}]/g, ' '))
  return VIGIADAS.filter((t) => apareceComoPalavra(normalizar(t), corpo) && !apareceComoPalavra(normalizar(t), corpusNormalizado))
}

// O subtítulo abaixo do nome só pode usar estas palavras (título coerente com os fatos, sem senioridade).
export const PALAVRAS_DO_TITULO = new Set([
  'software',
  'engineer',
  'developer',
  'full',
  'stack',
  'full-stack',
  'backend',
  'back-end',
  'back',
  'end',
  'frontend',
  'front-end',
  'front',
  'ai',
  'ia',
  'python',
  'applications',
  'application',
  'llm',
  'llms',
  'agents',
  'agent',
  'agentic',
  'mobile',
  'react',
  'native',
  'web',
  'platform',
  'generative',
  'genai',
  'product',
  'engenheiro',
  'engenheira',
  'desenvolvedor',
  'de',
  'e',
  'and',
  'em',
  'com',
  'automation',
  'automacao',
  'automations',
  'typescript',
  'node.js',
  'apis',
  'api',
  'cloud',
  'aws',
  'multi-agent',
  'systems',
  'sistemas',
  'integration',
  'integrations',
  'integracao',
])

export function subtitulo(tex) {
  const m = String(tex).match(/\\Huge[^\n]*\n[\s\S]*?\\\s\{([^}]*)\}/)
  return m ? m[1].trim() : null
}

const POR_EXTENSO = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  dois: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  doze: 12,
  quinze: 15,
  vinte: 20,
}

export function anosDeclarados(tex) {
  const corpo = normalizar(String(tex).split('\\begin{document}')[1] ?? '')
  const achados = []
  for (const m of corpo.matchAll(/(\d+|[a-z]+)\s*\+?\s*(?:years?|anos?|yrs?)\b/g)) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : POR_EXTENSO[m[1]]
    if (n) achados.push(m[0])
  }
  for (const m of corpo.matchAll(/\b(?:decades?|decadas?)\b/g)) achados.push(m[0])
  return achados
}

export function validar(tex, { base, fatos, paginas = null, paginasBase = null, ferramentas = FERRAMENTAS_AGENTICAS }) {
  const erros = []
  const texto = String(tex)
  if (!/^\s*(%.*\n\s*)*\\input\{preamble\}/.test(texto)) erros.push('o arquivo tem de começar com \\input{preamble} (comentários antes podem)')
  if (!texto.includes('\\begin{document}') || !texto.trim().endsWith('\\end{document}'))
    erros.push('falta \\begin{document} ou o arquivo não termina em \\end{document}')
  if (/\\usepackage|\\documentclass|\\newcommand|\\def\\/.test(texto.split('\\begin{document}')[0].replace('\\input{preamble}', '')))
    erros.push('não mude o preâmbulo: nada de \\usepackage, \\documentclass ou \\newcommand')
  const extras = new Set(['certifications', 'certificacoes', 'certificações'])
  const doBase = new Set(secoes(base).map(normalizar))
  for (const s of secoes(texto)) if (!doBase.has(normalizar(s)) && !extras.has(normalizar(s))) erros.push(`seção nova não permitida: ${s}`)
  for (const s of secoes(base)) if (/experi|educa|forma/i.test(s) && !secoes(texto).includes(s)) erros.push(`seção obrigatória ausente: ${s}`)
  for (const s of secoes(base).filter((n) => /experi|educa|forma/i.test(n))) {
    const nossas = linhasFixas(texto, s)
    const doBaseLinhas = linhasFixas(base, s)
    for (const linha of doBaseLinhas)
      if (!nossas.includes(linha)) erros.push(`em ${s}, a linha "${linha}" (empresa/cargo/datas ou formação) tem de ficar idêntica ao base`)
    for (const linha of nossas)
      if (!doBaseLinhas.includes(linha)) erros.push(`em ${s}, a linha "${linha}" não existe no base: não crie empresa, cargo ou formação`)
  }
  const corpusNormalizado = normalizar(`${base}\n${fatos}`)
  const palavras = palavrasDe(`${base}\n${fatos}`)
  const desconhecidos = [...new Set(termos(texto).filter((t) => !termoConhecido(t, palavras)))]
  if (desconhecidos.length) erros.push(`termos que não estão no currículo base nem nos fatos (não invente): ${desconhecidos.join('; ')}`)
  const vigiadas = vigiadasInventadas(texto, corpusNormalizado)
  if (vigiadas.length) erros.push(`o texto cita o que o candidato não tem (tire de todo o currículo, inclusive resumo e título): ${vigiadas.join(', ')}`)
  const titulo = subtitulo(texto)
  if (titulo != null) {
    const fora = normalizar(titulo)
      .split(/[^a-z0-9.+-]+/)
      .filter((p) => p && !PALAVRAS_DO_TITULO.has(p))
    if (fora.length)
      erros.push(
        `o subtítulo "${titulo}" usa palavras fora do permitido (${fora.join(', ')}); use algo como "AI Engineer", "Backend Engineer" ou "Full-Stack Developer", sem senioridade`,
      )
  }
  const numsCorpus = new Set(numeros(`${base}\n${fatos}`, { inteiro: true }).map((n) => n.replace(/,/g, '')))
  const inventados = [...new Set(numeros(texto).filter((n) => !numsCorpus.has(n.replace(/,/g, ''))))]
  if (inventados.length) erros.push(`números que não estão no base nem nos fatos: ${inventados.join(', ')}`)
  for (const a of anosDeclarados(texto)) erros.push(`"${a}": não declare tempo de experiência em anos (nem o real); mostre o que foi entregue`)
  const tabela = (texto.match(/\\begin\{longtable\}[\s\S]*?\\end\{longtable\}/) ?? [''])[0]
  const ausentes = ferramentas.filter((f) => !apareceComoPalavra(normalizar(f), normalizar(tabela.replace(/\\textbf\{/g, '{').replace(/[{}]/g, ''))))
  if (ausentes.length)
    erros.push(
      `a tabela de Skills precisa de uma linha de ferramentas agênticas de código em negrito com ${ferramentas.join(', ')}; faltou: ${ausentes.join(', ')}`,
    )
  if (paginas != null && paginasBase != null && paginas > paginasBase)
    erros.push(`o PDF ficou com ${paginas} páginas; o máximo é ${paginasBase}. Corte bullets menos relevantes.`)
  return erros
}

// ---------- Vaga ----------

const textoPlano = (html) =>
  String(html ?? '')
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()

export function vagaDoDia(id) {
  const pasta = join(VAGAS_DIR, 'dias')
  if (!existsSync(pasta)) return null
  for (const arquivo of readdirSync(pasta).sort().reverse()) {
    const lista = JSON.parse(readFileSync(join(pasta, arquivo), 'utf8'))
    const vaga = (Array.isArray(lista) ? lista : (lista.vagas ?? [])).find((v) => v.id === id)
    if (vaga) return vaga
  }
  return null
}

async function descricaoCompleta(id) {
  const [ats, slug, jobId] = String(id).split(':')
  try {
    if (ats === 'ashby') {
      const dados = await (await fetch(`https://api.ashbyhq.com/posting-api/job-board/${slug}`)).json()
      const vaga = (dados.jobs ?? []).find((j) => j.id === jobId)
      return vaga ? textoPlano(vaga.descriptionHtml || vaga.descriptionPlain) : null
    }
    if (ats === 'greenhouse') {
      const vaga = await (await fetch(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${jobId}`)).json()
      return vaga?.content ? textoPlano(textoPlano(vaga.content)) : null
    }
    if (ats === 'lever') {
      const vaga = await (await fetch(`https://api.lever.co/v0/postings/${slug}/${jobId}?mode=json`)).json()
      if (!vaga?.text) return null
      return textoPlano([vaga.description, ...(vaga.lists ?? []).map((l) => `<h3>${l.text}</h3>${l.content}`), vaga.additional].join('\n'))
    }
    if (ats === 'workable') {
      const vaga = await (await fetch(`https://apply.workable.com/api/v2/accounts/${slug}/jobs/${jobId}`)).json()
      return vaga?.description ? textoPlano([vaga.description, vaga.requirements, vaga.benefits].filter(Boolean).join('\n')) : null
    }
    if (ats === 'smartrecruiters') {
      const vaga = await (await fetch(`https://api.smartrecruiters.com/v1/companies/${slug}/postings/${jobId}`)).json()
      const secoes = vaga?.jobAd?.sections ?? {}
      const texto = ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription'].map((nome) => secoes[nome]?.text ?? '').join('\n')
      return texto.trim() ? textoPlano(texto) : null
    }
    if (ats === 'recruitee') {
      const vaga = (await (await fetch(`https://${slug}.recruitee.com/api/offers/${jobId}`)).json())?.offer
      return vaga?.description ? textoPlano(`${vaga.description}\n${vaga.requirements ?? ''}`) : null
    }
  } catch {}
  return null
}

export function idiomaDaVaga(texto) {
  const t = ` ${normalizar(texto)} `
  const pt = (t.match(/ (voce|experiencia|requisitos|conhecimento|desenvolvimento|vaga|nossa|para|com|sera) /g) ?? []).length
  const en = (t.match(/ (you|experience|requirements|knowledge|development|our|with|will|the|and) /g) ?? []).length
  return pt > en ? 'pt' : 'en'
}

// ---------- Distância entre a vaga e os fatos ----------

const SENIORIDADE = new Set(['senior', 'sênior', 'staff', 'principal', 'architect', 'arquiteto', 'tech lead', 'team lead', 'head of', 'manager', 'gerente'])

// Maior tempo de experiência pedido na descrição ("6+ years of experience", "10 anos de experiência").
export function anosPedidos(descricao) {
  const t = normalizar(descricao)
  let maior = 0
  for (const m of t.matchAll(/(\d+|[a-z]+)\s*\+?\s*(?:(?:-|to|a)\s*\d+\s*\+?\s*)?(?:years?|yrs?|anos?)\b([^.\n]{0,60})/g)) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : POR_EXTENSO[m[1]]
    if (n && n <= 25 && /experien|hands-on|working|professional|track record|industry|building|developing|de atuacao|atuando/.test(m[2]))
      maior = Math.max(maior, n)
  }
  return maior
}

// perto: dá para competir; esticada: falta algo; longe: a vaga gira em torno do que não está nos fatos. Só informa.
export function distancia({ titulo = '', descricao = '' }, corpus) {
  const corpusNormalizado = normalizar(corpus)
  const tecnologias = VIGIADAS.filter((t) => !SENIORIDADE.has(t))
  const falta = (texto) =>
    tecnologias.filter((t) => apareceComoPalavra(normalizar(t), normalizar(texto)) && !apareceComoPalavra(normalizar(t), corpusNormalizado))
  const anos = anosPedidos(descricao)
  const noTitulo = falta(titulo)
  const motivos = []
  if (noTitulo.length) motivos.push(`a vaga é de ${noTitulo.join(', ')}, que a pessoa não tem`)
  if (anos >= ANOS_LONGE) motivos.push(`pede ${anos}+ anos de experiência (a pessoa tem cerca de ${ANOS_MAX})`)
  const faltando = falta(descricao)
  const nivel = motivos.length ? 'longe' : anos > ANOS_MAX || faltando.length >= 3 ? 'esticada' : 'perto'
  return { nivel, anosPedidos: anos, faltando, motivo: motivos.join('; ') || null }
}

// ---------- Agente ----------

export function montarPrompt({ base, fatos, vaga, descricao, idioma, erros = [], anterior = '', ferramentas = FERRAMENTAS_AGENTICAS }) {
  const linhaFerramentas = ferramentas.length
    ? `\n- A tabela de Skills SEMPRE tem uma linha "AI Coding Agents:" (ou "Agentes de IA para código:" em português) com cada item em negrito: ${ferramentas.map((f) => `\\textbf{${f}}`).join(', ')} (e outras dos FATOS, se couber). Uso profissional, não é parágrafo, é só a linha.`
    : ''
  const regras = `Você é um especialista em currículos para ATS. Adapte o currículo LaTeX base do candidato para a vaga abaixo.

OBJETIVO: o currículo tem de atender, de forma clara e explícita, aos requisitos da vaga que o candidato realmente cumpre, e passar no filtro do ATS. Seja agressivo no destaque, nunca na invenção:
- Liste para você os requisitos da vaga, do mais importante ao menos, e marque os que o base ou os FATOS cobrem. São esses que mandam no currículo.
- Use os termos EXATOS da vaga, com a mesma grafia ("LLMs", "RAG", "REST APIs", "AWS"), sempre que descrevem algo verdadeiro do base ou dos FATOS. Cada requisito coberto aparece em negrito em pelo menos um bullet de experiência e também na tabela de Skills.
- O subtítulo e a primeira frase do Summary espelham o cargo da vaga (dentro do que os fatos sustentam) e citam as 3 ou 4 competências reais mais pedidas.
- Em cada experiência, o primeiro bullet é o que mais conversa com a vaga; encolha ou corte o que não conversa.
- Na tabela de Skills, a primeira linha traz as habilidades reais que a vaga pede; o rótulo da linha pode espelhar a vaga (ex.: "AI \\& LLMs:").${linhaFerramentas}
- Mostre profundidade pelo que foi entregue (escala, números e resultados que já estão no base ou nos FATOS), nunca por tempo de experiência.

PODE:
- Reescrever o Summary (3 a 4 linhas) mirando a vaga, com os termos dela.
- Trocar o subtítulo abaixo do nome (hoje "${subtitulo(base) ?? ''}") por um título que espelhe a vaga, desde que coerente com os fatos (ex.: AI Engineer, Backend Engineer, Software Engineer).
- Reescrever, reordenar, juntar ou cortar bullets das experiências, dando destaque ao que a vaga pede. Cada bullet continua verdadeiro e baseado no base ou nos FATOS.
- Reordenar e reagrupar a tabela de Skills (com a mesma estrutura longtable), pondo primeiro as da vaga; incluir só habilidades que estão no base ou nos FATOS; tirar as irrelevantes.
- Trocar ou incluir projetos dos FATOS na seção Projects quando servirem à vaga.
- Incluir uma seção \\header{Certifications} com itens dos FATOS, se a vaga valorizar.

NUNCA:
- Declarar tempo de experiência em anos ("N years", "N+ anos", "over a decade"), nem o real, nem por tecnologia.
- Inventar tecnologia, ferramenta, certificação, empresa, cargo, número, métrica ou tempo de experiência. Se a vaga pede algo que não está no base nem nos FATOS, NÃO coloque (nem como "familiar with" ou "exposure to").
- Mudar empresa, cargo, datas ou a formação: as linhas com \\hfill de Experience e de Education ficam idênticas ao base.
- Mudar o preâmbulo, a ordem das seções, os comandos (\\header, \\begin{itemize}, \\hfill, longtable) ou o bloco de contato (nome, e-mail, telefone, links).
- Passar de ${idioma === 'pt' ? 'duas páginas' : 'two pages'}.

FORMATO: responda SÓ com o arquivo .tex completo, começando em \\input{preamble} e terminando em \\end{document}, sem cercas de código nem comentários fora do LaTeX. Escape & % $ # _ no texto. Escreva em ${idioma === 'pt' ? 'português do Brasil' : 'inglês'}, no mesmo estilo do base.`
  const partes = [
    regras,
    `\n=== FATOS VERIFICADOS ===\n${fatos}`,
    `\n=== CURRÍCULO BASE (${idioma === 'pt' ? 'resume-ptbr.tex' : 'resume-en.tex'}) ===\n${base}`,
    `\n=== VAGA ===\nEmpresa: ${vaga.empresa ?? ''}\nCargo: ${vaga.titulo ?? ''}\nLocal: ${vaga.local ?? ''}\n\n${descricao}`,
  ]
  if (erros.length)
    partes.push(
      `\n=== SUA VERSÃO ANTERIOR FOI RECUSADA PELA VALIDAÇÃO ===\nCorrija estes pontos e devolva o arquivo inteiro de novo:\n- ${erros.join('\n- ')}\n\nVersão recusada:\n${anterior}`,
    )
  return partes.join('\n')
}

export function extrairTex(saida) {
  const texto = String(saida ?? '')
    .replace(/^\s*```(?:latex|tex)?\s*\n/i, '')
    .replace(/\n```\s*$/, '')
  const inicio = texto.search(/(%[^\n]*\n\s*)*\\input\{preamble\}/)
  const fim = texto.lastIndexOf('\\end{document}')
  if (inicio < 0 || fim < 0) return null
  return `${texto.slice(inicio, fim + '\\end{document}'.length).trim()}\n`
}

function chamarAgente(prompt) {
  const { comando, args } = agenteDoCamaleao()
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(comando, args, { cwd: '/tmp', stdio: ['pipe', 'pipe', 'pipe'] })
    let saida = ''
    let erro = ''
    const limite = setTimeout(() => filho.kill('SIGTERM'), 6 * 60 * 1000)
    filho.stdout.on('data', (d) => {
      saida += d
    })
    filho.stderr.on('data', (d) => {
      erro += d
    })
    filho.on('close', (codigo) => {
      clearTimeout(limite)
      codigo === 0 ? resolver(saida) : rejeitar(new Error(`${comando} saiu com ${codigo}: ${erro.slice(-400)}`))
    })
    filho.stdin.end(prompt)
  })
}

// ---------- Compilação ----------

// O XeTeX do Tectonic não desenha o travessão Unicode da fonte do base; "--" sai igual.
export function paraCompilar(tex) {
  return String(tex).replace(/–/g, '--').replace(/—/g, '---')
}

export function contarPaginas(pdf) {
  const bruto = readFileSync(pdf).toString('latin1')
  const kids = [...bruto.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)].map((m) => Number(m[1]))
  return kids.length ? Math.max(...kids) : (bruto.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length
}

export function compilar(tex, destinoPdf) {
  const tmp = join('/tmp', `camaleao-${process.pid}-${Date.now()}`)
  mkdirSync(tmp, { recursive: true })
  try {
    copyFileSync(join(PASTA, 'base', 'preamble.tex'), join(tmp, 'preamble.tex'))
    writeFileSync(join(tmp, 'resume.tex'), paraCompilar(tex))
    mkdirSync(CACHE_TEX, { recursive: true })
    try {
      execFileSync(TECTONIC, ['-X', 'compile', '--untrusted', 'resume.tex'], {
        cwd: tmp,
        stdio: 'pipe',
        env: { ...process.env, TECTONIC_CACHE_DIR: CACHE_TEX },
        timeout: 5 * 60 * 1000,
      })
    } catch (e) {
      const log = String(e.stderr ?? e.message)
        .split('\n')
        .filter((l) => /error|!/i.test(l))
        .slice(0, 8)
        .join('\n')
      return { ok: false, erro: `não compilou: ${log || 'erro desconhecido'}` }
    }
    mkdirSync(join(destinoPdf, '..'), { recursive: true })
    const parcial = `${destinoPdf}.${process.pid}.${Date.now()}.tmp`
    copyFileSync(join(tmp, 'resume.pdf'), parcial)
    renameSync(parcial, destinoPdf)
    return { ok: true, paginas: contarPaginas(destinoPdf) }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const paginasBaseCache = {}
function paginasDoBase(idioma) {
  if (paginasBaseCache[idioma]) return paginasBaseCache[idioma]
  const tex = readFileSync(join(PASTA, 'base', idioma === 'pt' ? 'resume-ptbr.tex' : 'resume-en.tex'), 'utf8')
  const destino = join(SAIDA, '_base', `${idioma}.pdf`)
  const r = compilar(tex, destino)
  if (!r.ok) throw new Error(`o currículo base não compila: ${r.erro}`)
  paginasBaseCache[idioma] = r.paginas
  return r.paginas
}

// ---------- Comandos ----------

// A descrição da vaga, de qualquer fonte: a API do ATS quando existe; senão a gravada pelo vagas.mjs buscar
// (descricoes/<id>.txt: Teamtailor, LinkedIn, Gupy e outras fontes plugáveis); por último o trecho de requisitos.
export async function descricaoDaVaga(id, vaga = {}, { daApi = descricaoCompleta, gravada = (x) => lerDescricao(x, VAGAS_DIR) } = {}) {
  return (await daApi(id)) || gravada(id) || vaga.descricao || vaga.requisitos || null
}

async function lerVaga(id) {
  const vaga = vagaDoDia(id) ?? { id }
  const descricao = await descricaoDaVaga(id, vaga)
  if (!descricao) throw new Error(`não achei a descrição da vaga ${id}`)
  return { vaga, descricao }
}

function baseEFatos(idioma) {
  return {
    base: readFileSync(join(PASTA, 'base', idioma === 'pt' ? 'resume-ptbr.tex' : 'resume-en.tex'), 'utf8'),
    fatos: readFileSync(join(PASTA, 'fatos.txt'), 'utf8'),
  }
}

export async function gerar(id, { forcar = false, vagaPronta = null, alvo = caminhos(id) } = {}) {
  if (!forcar && existsSync(alvo.tex) && existsSync(alvo.pdf)) return { id, tex: alvo.tex, pdf: alvo.pdf, existente: true }
  const { vaga, descricao } = vagaPronta ?? (await lerVaga(id))
  const idioma = idiomaDaVaga(descricao)
  const { base, fatos } = baseEFatos(idioma)
  const dist = distancia({ titulo: vaga.titulo, descricao }, `${base}\n${fatos}`)
  const paginasBase = paginasDoBase(idioma)
  const candidato = `${alvo.pdf}.candidato-${process.pid}.pdf`
  let erros = []
  let anterior = ''
  try {
    for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa++) {
      const saida = await chamarAgente(montarPrompt({ base, fatos, vaga, descricao, idioma, erros, anterior }))
      const tex = extrairTex(saida)
      if (!tex) {
        erros = ['a resposta não trouxe um .tex completo (de \\input{preamble} a \\end{document})']
        anterior = String(saida).slice(0, 4000)
        continue
      }
      erros = validar(tex, { base, fatos })
      if (!erros.length) {
        const r = compilar(tex, candidato)
        if (!r.ok) erros = [r.erro]
        else erros = validar(tex, { base, fatos, paginas: r.paginas, paginasBase })
      }
      if (!erros.length) {
        mkdirSync(join(alvo.tex, '..'), { recursive: true })
        renameSync(candidato, alvo.pdf)
        const cabecalho = `% Currículo camaleão — ${vaga.empresa ?? ''} — ${vaga.titulo ?? ''}\n% Vaga: ${id}${vaga.url ? ` (${vaga.url})` : ''}\n% Gerado em ${new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })} por curriculo/camaleao.mjs a partir de base/${idioma === 'pt' ? 'resume-ptbr' : 'resume-en'}.tex\n`
        writeFileSync(alvo.tex, cabecalho + tex)
        return { id, tex: alvo.tex, pdf: alvo.pdf, idioma, tentativas: tentativa, distancia: dist, termos: [...new Set(termos(tex))].slice(0, 40) }
      }
      anterior = tex
    }
  } finally {
    rmSync(candidato, { force: true })
  }
  throw new Error(`currículo recusado depois de ${TENTATIVAS} tentativas: ${erros.join(' | ')}`)
}

function sincronizar() {
  const tmp = join('/tmp', `resume-${Date.now()}`)
  if (!REPO) throw new Error('defina CURRICULO_REPO (repositório git com resume-en.tex e resume-ptbr.tex)')
  execFileSync('git', ['clone', '-q', '--depth', '1', REPO, tmp], { stdio: 'pipe' })
  const mudou = []
  for (const arquivo of ['preamble.tex', 'resume-en.tex', 'resume-ptbr.tex']) {
    const novo = readFileSync(join(tmp, arquivo), 'utf8')
    const destino = join(PASTA, 'base', arquivo)
    if (!existsSync(destino) || readFileSync(destino, 'utf8') !== novo) {
      writeFileSync(destino, novo)
      mudou.push(arquivo)
    }
  }
  rmSync(tmp, { recursive: true, force: true })
  rmSync(join(SAIDA, '_base'), { recursive: true, force: true })
  return { mudou }
}

const VAGAS_MJS = join(AQUI, '..', 'vagas', 'vagas.mjs')

function filaDeVagas() {
  const saida = execFileSync('node', [VAGAS_MJS, 'fila'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const dados = JSON.parse(saida)
  return (Array.isArray(dados) ? dados : (dados.fila ?? [])).map((v) => v.id ?? v).filter(Boolean)
}

async function processarFila(paralelo) {
  const ids = filaDeVagas().filter((id) => !(existsSync(caminhos(id).pdf) && existsSync(caminhos(id).tex)))
  const resultados = []
  let proximo = 0
  async function trabalhador() {
    while (proximo < ids.length) {
      const id = ids[proximo++]
      try {
        const r = await gerar(id)
        resultados.push({ id, ok: true, pdf: r.pdf, nivel: r.distancia?.nivel })
      } catch (e) {
        resultados.push({ id, ok: false, erro: e.message.slice(0, 300) })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(paralelo, ids.length) }, trabalhador))
  return { total: ids.length, ok: resultados.filter((r) => r.ok).length, falhas: resultados.filter((r) => !r.ok) }
}

function executadoDiretamente() {
  return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === process.argv[1]
}

if (executadoDiretamente()) {
  const [comando, alvo, ...resto] = process.argv.slice(2)
  const imprimir = (x) => process.stdout.write(`${JSON.stringify(x, null, 2)}\n`)
  try {
    if (comando === 'sincronizar') imprimir(sincronizar())
    else if (comando === 'gerar' && alvo) imprimir(await gerar(alvo, { forcar: resto.includes('--forcar') }))
    else if (comando === 'distancia' && alvo) {
      const { vaga, descricao } = await lerVaga(alvo)
      const { base, fatos } = baseEFatos(idiomaDaVaga(descricao))
      imprimir({ id: alvo, ...distancia({ titulo: vaga.titulo, descricao }, `${base}\n${fatos}`) })
    } else if (comando === 'testar' && alvo) {
      const opcao = (nome) => (resto.includes(nome) ? resto[resto.indexOf(nome) + 1] : undefined)
      const nome = nomeSeguro(`teste-${opcao('--titulo') ?? 'vaga'}`)
      const pasta = join('/tmp', 'camaleao-teste', nome)
      const vagaPronta = { vaga: { titulo: opcao('--titulo') ?? '', empresa: opcao('--empresa') ?? 'Teste' }, descricao: readFileSync(alvo, 'utf8') }
      imprimir(await gerar(nome, { forcar: true, vagaPronta, alvo: { tex: join(pasta, 'resume.tex'), pdf: join(pasta, NOME_PDF), pasta } }))
    } else if (comando === 'fila')
      imprimir(await processarFila(Number(resto[resto.indexOf('--paralelo') + 1]) || (alvo === '--paralelo' ? Number(resto[0]) : 3) || 3))
    else if (comando === 'pdf' && alvo) {
      const { pdf } = caminhos(alvo)
      if (existsSync(pdf)) console.log(pdf)
      else process.exitCode = 1
    } else if (comando === 'validar' && alvo) {
      const tex = readFileSync(alvo, 'utf8')
      const idioma = /\\header\{Resumo\}/.test(tex) ? 'pt' : 'en'
      const erros = validar(tex.replace(/^(%[^\n]*\n)+/, ''), {
        base: readFileSync(join(PASTA, 'base', idioma === 'pt' ? 'resume-ptbr.tex' : 'resume-en.tex'), 'utf8'),
        fatos: readFileSync(join(PASTA, 'fatos.txt'), 'utf8'),
      })
      imprimir({ ok: !erros.length, erros })
      if (erros.length) process.exitCode = 1
    } else
      throw new Error(
        'uso: camaleao.mjs sincronizar | gerar <id> [--forcar] | fila [--paralelo N] | pdf <id> | validar <arquivo.tex> | distancia <id> | testar <descricao.txt> --titulo X [--empresa Y]',
      )
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
