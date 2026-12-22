// Helpers comuns às fontes de vagas (vagas.mjs, candidatar.mjs e fontes/*.mjs).
// Regra do produto: nunca candidatar a uma empresa que a pessoa bloqueou (bloqueadas.json), em nenhuma fonte.
// Nada fica fixo no código: a lista e os cargos vêm da pasta de dados de cada pessoa (VAGAS_DIR).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// "Acme Tecnologia Ltda." → "acmetecnologialtda": minúsculas, sem acento, sem espaço, hífen ou pontuação.
export function normalizarEmpresa(nome) {
  return String(nome ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '')
}

// true quando o nome (ou slug) da empresa contém um slug de bloqueadas.json, normalizados.
// Slug curto (menos de 4 letras) só bloqueia se for igual, para não pegar empresas por acaso.
export function empresaBloqueada(nome, bloqueadas = []) {
  const alvo = normalizarEmpresa(nome)
  if (!alvo) return false
  return (Array.isArray(bloqueadas) ? bloqueadas : [])
    .map(normalizarEmpresa)
    .filter(Boolean)
    .some((bloqueada) => (bloqueada.length >= 4 ? alvo.includes(bloqueada) : alvo === bloqueada))
}

// O slug bloqueado citado num texto livre (título e texto da página logo antes do clique final), ou null.
// Aceita espaço, ponto, hífen ou sublinhado entre as letras ("Acme Corp" para "acmecorp") e exige borda de
// palavra nas pontas: "acme" não pega "acmesoft". Slug curto (menos de 4 letras) só vale escrito junto.
export function bloqueadaNoTexto(texto, bloqueadas = []) {
  const alvo = String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
  return (
    (Array.isArray(bloqueadas) ? bloqueadas : []).find((bloqueada) => {
      const letras = [...normalizarEmpresa(bloqueada)]
      if (!letras.length) return false
      const corpo = letras.join(letras.length >= 4 ? '[\\s._-]*' : '')
      return new RegExp(`(^|[^a-z0-9])${corpo}($|[^a-z0-9])`).test(alvo)
    }) ?? null
  )
}

// A lista de slugs bloqueados em <dir>/bloqueadas.json. Sem arquivo: nenhuma empresa bloqueada.
// Arquivo quebrado para tudo com erro: seguir sem a lista poderia mandar candidatura para quem a pessoa bloqueou.
export function lerBloqueadas(dir = process.env.VAGAS_DIR || '/dados/vagas') {
  const caminho = join(dir, 'bloqueadas.json')
  if (!existsSync(caminho)) return []
  let lista
  try {
    lista = JSON.parse(readFileSync(caminho, 'utf8'))
  } catch {
    throw new Error(`${caminho} não é um JSON válido: corrija (lista de empresas, ex.: ["acme"]) antes de buscar ou enviar`)
  }
  if (!Array.isArray(lista)) throw new Error(`${caminho} precisa ser uma lista de empresas, ex.: ["acme", "outra-empresa"]`)
  return lista.map(String)
}

function listaDeTextos(valor) {
  return Array.isArray(valor) ? valor.map((v) => String(v).trim()).filter(Boolean) : []
}

// Os cargos que a pessoa procura, em <dir>/cargos.json: { "cargos": ["software engineer", ...], "fora": ["staff", ...] }.
// Sem arquivo: null, e cada fonte usa o padrão documentado (desenvolvimento de software). Arquivo quebrado ou sem
// cargos para com erro: nunca busca em silêncio com regras que a pessoa não escolheu.
export function lerCargos(dir = process.env.VAGAS_DIR || '/dados/vagas') {
  const caminho = join(dir, 'cargos.json')
  if (!existsSync(caminho)) return null
  let dados
  try {
    dados = JSON.parse(readFileSync(caminho, 'utf8'))
  } catch {
    throw new Error(`${caminho} não é um JSON válido: corrija ou apague o arquivo para usar os cargos padrão`)
  }
  const cargos = listaDeTextos(dados?.cargos)
  if (!cargos.length) throw new Error(`${caminho} precisa de "cargos" com pelo menos um cargo, ex.: { "cargos": ["software engineer"] }`)
  return { cargos, fora: listaDeTextos(dados?.fora) }
}

function comparavel(texto) {
  const limpo = String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return ` ${limpo} `
}

// O título serve aos cargos configurados: contém um dos cargos e nenhum termo de "fora", como palavras inteiras,
// sem diferença de maiúscula, acento ou pontuação ("Node.js Developer" serve a "node js developer").
export function cargoConfigurado(titulo, { cargos = [], fora = [] } = {}) {
  const alvo = comparavel(titulo)
  const tem = (termo) => comparavel(termo).trim() !== '' && alvo.includes(comparavel(termo))
  return cargos.some(tem) && !fora.some(tem)
}

// Nome de arquivo seguro para o id da vaga (o mesmo do camaleao.mjs: "ashby:acme:x1" → "ashby-acme-x1").
export function nomeSeguro(id) {
  return String(id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120)
}

// Descrição gravada da vaga (vagas.mjs buscar guarda a de cada vaga nova): o camaleão usa quando não há API do ATS.
export function caminhoDescricao(id, dir = process.env.VAGAS_DIR || '/dados/vagas') {
  return join(dir, 'descricoes', `${nomeSeguro(id)}.txt`)
}

export function lerDescricao(id, dir) {
  const caminho = caminhoDescricao(id, dir)
  return existsSync(caminho) ? readFileSync(caminho, 'utf8') : null
}
