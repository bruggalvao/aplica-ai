#!/usr/bin/env node
// Vaga que parou em captcha: guarda no .md do dia para a pessoa se candidatar depois, no próprio aparelho.
// Procedimento: AGENTS.md ("Captcha").
//
// Uso (dados em VAGAS_DIR, padrão /dados/vagas):
//   node adiar.mjs <id> [--rotulos form.json] < respostas.json   acrescenta a vaga em captcha/AAAA-MM-DD.md (não
//        repete a mesma vaga); form.json = saída do candidatar.mjs formulario, para mostrar a pergunta em vez da chave
//   node adiar.mjs caminho                 imprime o caminho do .md de hoje
//   node adiar.mjs contar                  quantas vagas o .md de hoje tem
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = process.env.VAGAS_DIR || '/dados/vagas'

// Data de hoje no fuso de Brasília.
export function hoje(agora = new Date()) {
  return new Date(agora.getTime() - 3 * 3600e3).toISOString().slice(0, 10)
}

export function caminho(data = hoje()) {
  return join(DIR, 'captcha', `${data}.md`)
}

// Acha a vaga nas listas do dia (as mais recentes primeiro).
export function acharVaga(id) {
  const pasta = join(DIR, 'dias')
  if (!existsSync(pasta)) return null
  for (const f of readdirSync(pasta)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .reverse()) {
    const lista = JSON.parse(readFileSync(join(pasta, f), 'utf8'))
    const v = (Array.isArray(lista) ? lista : lista.vagas || []).find((x) => x.id === id)
    if (v) return v
  }
  return null
}

const BASICOS = new Set(['resume', 'name', 'email', 'phone'])

function valor(v) {
  if (v == null) return ''
  if (typeof v === 'object') return v.opcao ?? v.valor ?? JSON.stringify(v)
  return String(v)
}

export function secao(id, vaga, respostas, rotulos = {}) {
  const titulo = vaga ? `${vaga.empresa} — ${vaga.titulo}` : id
  const linhas = [`## ${titulo}`, '', `<!-- ${id} -->`]
  const link = vaga?.aplicar || vaga?.url
  if (link) linhas.push(`- **Link:** ${link}`)
  if (vaga?.local) linhas.push(`- **Local:** ${vaga.local}`)
  if (vaga?.salario) linhas.push(`- **Salário publicado:** ${vaga.salario}`)
  if (vaga?.nota != null) linhas.push(`- **Nota:** ${vaga.nota}${vaga.motivo ? ` — ${vaga.motivo}` : ''}`)
  if (respostas.resume) linhas.push(`- **Currículo:** ${String(respostas.resume).split('/').pop()}`)
  const resto = Object.entries(respostas).filter(([k]) => !BASICOS.has(k))
  if (resto.length) {
    linhas.push('', '**Respostas prontas para copiar:**', '')
    for (const [k, v] of resto) {
      const texto = valor(v)
      if (texto) linhas.push(`- *${rotulos[k] || k}:* ${texto}`)
    }
  }
  return `${linhas.join('\n')}\n\n`
}

export function adiar(id, respostas, data = hoje(), rotulos = {}) {
  const arq = caminho(data)
  mkdirSync(join(DIR, 'captcha'), { recursive: true })
  if (!existsSync(arq)) {
    const [a, m, d] = data.split('-')
    appendFileSync(arq, `# Vagas com captcha — ${d}/${m}/${a}\n\nCandidaturas que pararam em captcha. Abra o link, cole as respostas e envie.\n\n`)
  }
  if (readFileSync(arq, 'utf8').includes(`<!-- ${id} -->`)) return { arquivo: arq, novo: false }
  appendFileSync(arq, secao(id, acharVaga(id), respostas, rotulos))
  return { arquivo: arq, novo: true }
}

export function contar(data = hoje()) {
  const arq = caminho(data)
  return existsSync(arq) ? (readFileSync(arq, 'utf8').match(/^<!-- .+ -->$/gm) || []).length : 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...resto] = process.argv.slice(2)
  if (cmd === 'caminho') console.log(caminho())
  else if (cmd === 'contar') console.log(contar())
  else if (cmd && !cmd.startsWith('-')) {
    const i = resto.indexOf('--rotulos')
    const rotulos = {}
    if (i >= 0) {
      const form = JSON.parse(readFileSync(resto[i + 1], 'utf8'))
      for (const c of [...(form.campos || []), ...(form.semResposta || [])]) if (c.chave && c.rotulo) rotulos[c.chave] = c.rotulo
    }
    const entrada = readFileSync(0, 'utf8').trim()
    console.log(JSON.stringify(adiar(cmd, entrada ? JSON.parse(entrada) : {}, hoje(), rotulos)))
  } else {
    console.error('uso: adiar.mjs <id> [--rotulos form.json] < respostas.json | caminho | contar')
    process.exit(1)
  }
}
