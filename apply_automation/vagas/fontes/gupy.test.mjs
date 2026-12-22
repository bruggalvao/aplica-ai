// Testes da fonte Gupy, sem rede e sem navegador: node --test fontes/gupy.test.mjs
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PASTA = mkdtempSync(join(tmpdir(), 'gupy-test-'))
process.env.VAGAS_DIR = PASTA
const gupy = await import('./gupy.mjs')

const AGORA = Date.parse('2026-10-25T12:00:00Z')
const DIA = 24 * 60 * 60 * 1000
const envios = () => JSON.parse(readFileSync(join(PASTA, 'gupy-envios.json'), 'utf8'))

beforeEach(() => {
  writeFileSync(join(PASTA, 'bloqueadas.json'), JSON.stringify(['spam-co', 'atualtech']))
  writeFileSync(join(PASTA, 'gupy-envios.json'), '{}')
})

// Um item como a API do portal devolve.
function item(extra = {}) {
  const id = extra.id ?? 9001
  const slug = extra.slug ?? 'acme'
  return {
    id,
    name: 'Desenvolvedor Backend Pleno',
    careerPageName: 'Acme Tecnologia',
    jobUrl: `https://${slug}.gupy.io/jobs/${id}?jobBoardSource=gupy_portal`,
    workplaceType: 'remote',
    isRemoteWork: true,
    city: 'São Paulo',
    state: 'SP',
    publishedDate: new Date(AGORA - DIA).toISOString(),
    description: '<p>Node &amp; Python</p><ul><li>APIs</li></ul>',
    type: 'vacancy_type_effective',
    ...extra,
  }
}

// ---------- Normalização ----------

test('normalizarGupy põe o item no formato do vagas.mjs', () => {
  const vaga = gupy.normalizarGupy(item())
  assert.equal(vaga.id, 'gupy:acme:9001')
  assert.equal(vaga.ats, 'gupy')
  assert.equal(vaga.empresa, 'Acme Tecnologia')
  assert.equal(vaga.slug, 'acme')
  assert.equal(vaga.remoto, true)
  assert.equal(vaga.local, 'Remoto - Brasil (São Paulo, SP)')
  assert.equal(vaga.url, 'https://acme.gupy.io/jobs/9001')
  assert.equal(vaga.aplicar, 'https://acme.gupy.io/candidates/jobs/9001/apply')
  assert.equal(vaga.descricao, 'Node & Python\nAPIs')
  assert.equal(vaga.publicada, new Date(AGORA - DIA).toISOString())
})

test('normalizarGupy aceita a URL /job/<base64> e recusa o que não identifica', () => {
  const codigo = Buffer.from(JSON.stringify({ jobId: 4242, source: 'x' })).toString('base64')
  const vaga = gupy.normalizarGupy(item({ id: 4242, jobUrl: `https://zenvia.gupy.io/job/${codigo}?jobBoardSource=gupy_portal` }))
  assert.equal(vaga.id, 'gupy:zenvia:4242')
  assert.equal(gupy.normalizarGupy({ id: 1, jobUrl: 'https://exemplo.com/vaga/1' }), null)
  assert.equal(gupy.normalizarGupy(null), null)
})

test('identificar e serve reconhecem id e URLs da Gupy, não as de outros sites', () => {
  assert.deepEqual(gupy.identificar('gupy:acme:12'), { slug: 'acme', jobId: '12', id: 'gupy:acme:12' })
  assert.equal(gupy.identificar('https://Acme.gupy.io/candidates/jobs/12/apply').id, 'gupy:acme:12')
  assert.equal(gupy.serve('gupy:acme:12'), true)
  assert.equal(gupy.serve('https://acme.gupy.io/jobs/12'), true)
  assert.equal(gupy.serve('https://portal.gupy.io/jobs/12'), false)
  assert.equal(gupy.serve('https://jobs.lever.co/acme/123'), false)
  assert.equal(gupy.serve('ashby:acme:x1'), false)
  assert.throws(() => gupy.identificar('https://jobs.lever.co/acme/123'))
})

// ---------- Filtro ----------

test('filtrarGupy fica só com remoto, dentro dos dias, cargo de dev e sem repetir', () => {
  const itens = [
    item({ id: 1 }),
    item({ id: 1 }), // repetida
    item({ id: 2, publishedDate: new Date(AGORA - 5 * DIA).toISOString() }), // velha
    item({ id: 3, workplaceType: 'hybrid', isRemoteWork: false }), // não remota
    item({ id: 4, name: 'Analista de Vendas' }), // cargo fora
    item({ id: 5, name: 'Estágio em Desenvolvimento' }), // estágio
    item({ id: 6, name: 'Tech Lead Backend' }), // liderança
    item({ id: 7, type: 'vacancy_type_talent_pool' }), // banco de talentos
    item({ id: 8, name: 'Software Engineer (Python)', publishedDate: new Date(AGORA - 2 * DIA).toISOString() }),
    item({ id: 9, publishedDate: null }), // sem data
  ]
  const vagas = gupy.filtrarGupy(itens, { dias: 3, agora: AGORA, bloqueadas: [] })
  assert.deepEqual(
    vagas.map((v) => v.id),
    ['gupy:acme:1', 'gupy:acme:8'],
  )
  assert.ok(vagas.every((v) => !('tipo' in v)))
})

test('cargoGupy aceita dev em português e inglês e recusa outras engenharias', () => {
  for (const t of ['Desenvolvedor Python', 'Desenvolvedora Full Stack', 'Back-end Developer', 'Engenheiro(a) de Software', 'Programador Node'])
    assert.equal(gupy.cargoGupy(t), true, t)
  for (const t of ['Engenheiro Civil', 'Engenheiro de Dados', 'QA Analyst', 'Desenvolvedor SAP ABAP', 'Analista de Suporte'])
    assert.equal(gupy.cargoGupy(t), false, t)
})

test('filtrarGupy tira as empresas de bloqueadas.json em qualquer grafia', () => {
  const itens = [
    item({ id: 1, careerPageName: 'Atual Tech Tecnologia' }),
    item({ id: 2, careerPageName: 'ATUAL TÉCH' }),
    item({ id: 3, careerPageName: 'Empresa X', slug: 'atual-tech' }), // só o subdomínio entrega
    item({ id: 4, careerPageName: 'Spam Co' }),
    item({ id: 5, careerPageName: 'Tech Atual' }), // outra empresa
  ]
  const vagas = gupy.filtrarGupy(itens, { dias: 3, agora: AGORA, bloqueadas: ['atualtech', 'spam-co'] })
  assert.deepEqual(
    vagas.map((v) => v.id),
    ['gupy:acme:5'],
  )
  // Sem lista, nenhuma empresa sai: nada fica fixo no código.
  assert.equal(gupy.filtrarGupy([item({ careerPageName: 'Acme Corp' })], { dias: 3, agora: AGORA, bloqueadas: [] }).length, 1)
})

test('filtrarGupy e buscar usam os cargos da pessoa quando há cargos.json', async () => {
  const cargos = { cargos: ['product designer'], fora: ['estágio'] }
  const itens = [
    item({ id: 1, name: 'Product Designer Pleno' }),
    item({ id: 2, name: 'Desenvolvedor Backend Pleno' }),
    item({ id: 3, name: 'Estágio Product Designer' }),
  ]
  assert.deepEqual(
    gupy.filtrarGupy(itens, { dias: 3, agora: AGORA, bloqueadas: [], cargos }).map((v) => v.id),
    ['gupy:acme:1'],
  )
  const pedidas = []
  const buscarJson = async (url) => {
    pedidas.push(url)
    return url.includes('offset=0') ? { data: itens } : { data: [] }
  }
  const vagas = await gupy.buscar({ dias: 3, agora: AGORA, cargos, bloqueadas: [], buscarJson })
  assert.deepEqual(
    vagas.map((v) => v.id),
    ['gupy:acme:1'],
  )
  assert.deepEqual(pedidas, [`https://portal.gupy.io/api/job-search/jobs?jobName=product%20designer&workplaceType=remote&limit=100&offset=0`])
})

test('lerCargos: sem cargos.json usa o padrão; arquivo quebrado ou sem cargos para com mensagem clara', () => {
  const caminho = join(PASTA, 'cargos.json')
  assert.equal(gupy.lerCargos(), null)
  try {
    writeFileSync(caminho, '{ quebrado')
    assert.throws(() => gupy.lerCargos(), /cargos\.json não é um JSON válido/)
    writeFileSync(caminho, JSON.stringify({ cargos: [] }))
    assert.throws(() => gupy.lerCargos(), /precisa de "cargos"/)
    writeFileSync(caminho, JSON.stringify({ cargos: [' Product Designer ', ''], fora: ['staff'] }))
    assert.deepEqual(gupy.lerCargos(), { cargos: ['Product Designer'], fora: ['staff'] })
  } finally {
    rmSync(caminho, { force: true })
  }
})

test('lerBloqueadas: arquivo quebrado para com mensagem clara em vez de seguir sem a lista', () => {
  writeFileSync(join(PASTA, 'bloqueadas.json'), '[ quebrado')
  assert.throws(() => gupy.lerBloqueadas(), /bloqueadas\.json não é um JSON válido/)
  writeFileSync(join(PASTA, 'bloqueadas.json'), JSON.stringify({ empresa: 'acme' }))
  assert.throws(() => gupy.lerBloqueadas(), /precisa ser uma lista/)
})

test('buscar pagina pela API, aplica o filtro e o limite', async () => {
  const pedidas = []
  const buscarJson = async (url) => {
    pedidas.push(url)
    if (!url.includes('offset=0')) return { data: [] }
    if (url.includes('jobName=desenvolvedor'))
      return { data: [item({ id: 1 }), item({ id: 2, careerPageName: 'Atual Tech' }), item({ id: 3, name: 'Desenvolvedor Node' })] }
    return { data: [item({ id: 1 })] }
  }
  const vagas = await gupy.buscar({ dias: 3, agora: AGORA, termos: ['desenvolvedor', 'python'], bloqueadas: ['atualtech'], buscarJson })
  assert.deepEqual(vagas.map((v) => v.id).sort(), ['gupy:acme:1', 'gupy:acme:3'])
  assert.ok(pedidas.every((u) => u.includes('workplaceType=remote')))
  assert.equal((await gupy.buscar({ dias: 3, agora: AGORA, termos: ['desenvolvedor'], bloqueadas: [], buscarJson, limite: 1 })).length, 1)
  // API fora do ar: lista vazia, sem quebrar.
  assert.deepEqual(await gupy.buscar({ dias: 3, agora: AGORA, termos: ['x'], bloqueadas: [], buscarJson: async () => null }), [])
})

// ---------- Respostas ----------

const campo = (extra) => ({ chave: 'c1', rotulo: 'Pergunta *', obrigatorio: true, tipo: 'texto', opcoes: [], preenchido: false, ...extra })

test('resolverRespostas usa respostas pela chave, pelo rótulo e pelo rótulo normalizado', () => {
  const campos = [
    campo({ chave: 'salario', rotulo: '1. Qual sua pretensão salarial? *' }),
    campo({ chave: 'q2', rotulo: 'Quantos anos de experiência com Node? *' }),
    campo({ chave: 'q3', rotulo: 'Você tem disponibilidade imediata? *', tipo: 'radio', opcoes: [{ texto: 'Sim' }, { texto: 'Não' }] }),
  ]
  const r = gupy.resolverRespostas(campos, { salario: '9000', 'quantos anos de experiencia com node?': '5', 'Você tem disponibilidade imediata?': 'yes' })
  assert.equal(r.ok, true)
  assert.deepEqual(
    r.plano.map((p) => p.valor),
    ['9000', '5', 'Sim'],
  )
})

test('resolverRespostas nunca inventa: obrigatória sem resposta vira faltando (erro-campos)', () => {
  const campos = [
    campo({ chave: 'q1', rotulo: 'Descreva um projeto seu com Kafka *' }),
    campo({ chave: 'q2', rotulo: 'Comentários (opcional)', obrigatorio: false }),
    campo({ chave: 'q3', rotulo: 'Nível de inglês *', tipo: 'select', opcoes: [{ texto: 'Básico' }, { texto: 'Avançado' }], preenchido: true }),
  ]
  const r = gupy.resolverRespostas(campos, {}, {})
  assert.equal(r.ok, false)
  assert.deepEqual(
    r.faltando.map((f) => f.chave),
    ['q1'],
  )
  assert.equal(r.plano.length, 0)
})

test('resolverRespostas: valor que não bate com as opções é inválido; fato do perfil sem opção fica em aberto', () => {
  const radio = campo({ chave: 'q1', rotulo: 'Modelo de contratação *', tipo: 'radio', opcoes: [{ texto: 'CLT' }, { texto: 'PJ' }] })
  const r1 = gupy.resolverRespostas([radio], { q1: 'Cooperado' })
  assert.equal(r1.ok, false)
  assert.equal(r1.invalidas[0].chave, 'q1')
  const reside = campo({ chave: 'q2', rotulo: 'Em qual país você reside? *', tipo: 'radio', opcoes: [{ texto: 'Portugal' }, { texto: 'Outro' }] })
  const r2 = gupy.resolverRespostas([reside], {}, {})
  assert.equal(r2.ok, false)
  assert.equal(r2.faltando[0].chave, 'q2')
})

test('resolverRespostas responde perguntas padrão com fatos do perfil', () => {
  const campos = [
    campo({ chave: 'a', rotulo: 'Alguém da empresa indicou você? *', tipo: 'radio', opcoes: [{ texto: 'Sim' }, { texto: 'Não' }] }),
    campo({ chave: 'b', rotulo: 'Link do seu LinkedIn *' }),
  ]
  const r = gupy.resolverRespostas(campos, {}, { linkedin: 'https://linkedin.com/in/x' })
  assert.equal(r.ok, true)
  assert.deepEqual(
    r.plano.map((p) => [p.valor, p.origem]),
    [
      ['Não', 'perfil'],
      ['https://linkedin.com/in/x', 'perfil'],
    ],
  )
  // Sem o fato no perfil, a pergunta do LinkedIn fica faltando.
  assert.deepEqual(
    gupy.resolverRespostas([campos[1]], {}, {}).faltando.map((f) => f.chave),
    ['b'],
  )
})

// ---------- Telas ----------

const botao = (texto, extra = {}) => ({ texto, seletor: `[b="${texto}"]`, desabilitado: false, ...extra })

test('classificarTela reconhece cada tela do fluxo', () => {
  const url = 'https://acme.gupy.io/candidates/jobs/1/apply'
  assert.equal(gupy.classificarTela({ url: 'https://empresa.com/vaga' }).tela, 'externa')
  assert.equal(gupy.classificarTela({ url: 'https://login.gupy.io/candidates/signin' }).tela, 'login')
  assert.equal(gupy.classificarTela({ url, captcha: true }).tela, 'captcha')
  assert.equal(gupy.classificarTela({ url, texto: 'Parabéns! Sua candidatura foi concluída' }, { clicouFinal: true }).tela, 'concluida')
  assert.equal(gupy.classificarTela({ url, texto: 'Parabéns! Sua candidatura foi concluída' }).tela, 'ja-candidatado')
  assert.equal(gupy.classificarTela({ url, texto: 'Você já se candidatou a esta vaga' }).tela, 'ja-candidatado')
  assert.equal(gupy.classificarTela({ url, texto: 'As inscrições encerradas para esta vaga' }).tela, 'encerrada')
  assert.equal(gupy.classificarTela({ url, h1: 'Teste de perfil', botoes: [botao('Iniciar teste')] }).tela, 'teste')
  assert.equal(gupy.classificarTela({ url: 'https://acme.gupy.io/jobs/1' }).tela, 'vaga')
  const form = gupy.classificarTela({ url, campos: [campo()], botoes: [botao('Salvar e continuar')], texto: 'As respostas não poderão ser editadas' })
  assert.equal(form.tela, 'formulario')
  assert.equal(form.final, false)
  assert.equal(form.irreversivel, true)
  const fim = gupy.classificarTela({ url, botoes: [botao('Concluir candidatura')] })
  assert.deepEqual([fim.tela, fim.final], ['final', true])
  assert.equal(gupy.classificarTela({ url, botoes: [botao('Continuar')] }).tela, 'avancar')
  assert.equal(gupy.classificarTela({ url, botoes: [botao('Concluir candidatura', { desabilitado: true })] }).tela, 'desconhecida')
})

// ---------- Envio (navegador falso) ----------

// Navegador falso: cada clique passa para a próxima tela; preencher marca o campo como preenchido.
function navegadorFalso(telas, { empresa = 'Acme Tecnologia', candidaturas = [] } = {}) {
  const log = { cliques: [], preenchidos: [], abertas: [], fechou: false }
  let i = 0
  const atual = () => telas[Math.min(i, telas.length - 1)]
  return {
    log,
    async abrir(url) {
      log.abertas.push(url)
    },
    async ler() {
      return structuredClone(atual())
    },
    async clicar(seletor) {
      log.cliques.push(seletor)
      i++
    },
    async preencher(c, valor) {
      log.preenchidos.push([c.chave, valor])
      const alvo = atual().campos.find((x) => x.chave === c.chave)
      alvo.preenchido = true
    },
    async capturar() {
      return null
    },
    async fechar() {
      log.fechou = true
    },
    async candidaturas() {
      return candidaturas
    },
    async etapas() {
      return { empresa, titulo: 'Desenvolvedor Backend', status: 'published', etapas: [] }
    },
  }
}

const URL_APPLY = 'https://acme.gupy.io/candidates/jobs/9001/apply'
const telaPerguntas = (extra = {}) => ({
  url: URL_APPLY,
  h1: 'Perguntas da empresa',
  texto: '',
  empresas: ['Acme Tecnologia', 'acme'],
  campos: [campo({ chave: 'q1', rotulo: 'Pretensão salarial *' })],
  botoes: [botao('Salvar e continuar')],
  ...extra,
})
const telaFinal = (extra = {}) => ({
  url: URL_APPLY,
  h1: 'Revisão',
  texto: '',
  empresas: ['Acme Tecnologia', 'acme'],
  campos: [],
  botoes: [botao('Concluir candidatura')],
  ...extra,
})
const telaConcluida = { url: URL_APPLY, h1: 'Pronto', texto: 'Parabéns! Sua candidatura foi concluída', empresas: [], campos: [], botoes: [] }
const VAGA = { id: 'gupy:acme:9001', empresa: 'Acme Tecnologia', titulo: 'Desenvolvedor Backend' }

test('enviar preenche, clica no final e registra a enviada', async () => {
  const nav = navegadorFalso([telaPerguntas(), telaFinal(), telaConcluida])
  const r = await gupy.enviar(VAGA, { respostas: { q1: '9000' }, perfil: {}, bloqueadas: [], navegador: nav })
  assert.equal(r.resultado, 'enviada', JSON.stringify(r.detalhes))
  assert.deepEqual(nav.log.preenchidos, [['q1', '9000']])
  assert.deepEqual(nav.log.cliques, ['[b="Salvar e continuar"]', '[b="Concluir candidatura"]'])
  assert.equal(nav.log.fechou, true)
  assert.equal(envios()['gupy:acme:9001'].estado, 'enviada')
})

test('enviar recusa a empresa bloqueada antes de abrir qualquer coisa', async () => {
  for (const empresa of ['Atualtech', 'Atual Tech Tecnologia', 'ATUAL TÉCH', 'atual-tech']) {
    const nav = navegadorFalso([telaFinal()])
    const r = await gupy.enviar({ id: 'gupy:acme:1', empresa }, { perfil: {}, bloqueadas: ['atualtech'], navegador: nav })
    assert.equal(r.resultado, 'recusada', empresa)
    assert.match(r.detalhes.motivo, /bloqueada/)
    assert.deepEqual(nav.log.abertas, [])
  }
  // Pelo subdomínio, mesmo com o nome vazio.
  const r = await gupy.enviar({ id: 'gupy:atualtech:1' }, { perfil: {}, bloqueadas: ['atualtech'], navegador: navegadorFalso([telaFinal()]) })
  assert.equal(r.resultado, 'recusada')
})

test('enviar recusa quando a página da vaga é de empresa bloqueada', async () => {
  const nav = navegadorFalso([telaFinal()], { empresa: 'Atual Tech' })
  const r = await gupy.enviar({ id: 'gupy:acme:2' }, { perfil: {}, bloqueadas: ['atualtech'], navegador: nav })
  assert.equal(r.resultado, 'recusada')
  assert.deepEqual(nav.log.cliques, [])
})

test('enviar confere a empresa na tela de novo antes do clique final', async () => {
  const nav = navegadorFalso([telaFinal({ empresas: ['acme', 'AtualTéch Tecnologia S.A.'] })])
  const r = await gupy.enviar(VAGA, { perfil: {}, bloqueadas: ['atualtech'], navegador: nav })
  assert.equal(r.resultado, 'recusada')
  assert.match(r.detalhes.motivo, /antes do clique final/)
  assert.deepEqual(nav.log.cliques, [])
})

test('enviar com pergunta sem resposta devolve erro-campos e não clica', async () => {
  const nav = navegadorFalso([telaPerguntas(), telaFinal(), telaConcluida])
  const r = await gupy.enviar(VAGA, { respostas: {}, perfil: {}, bloqueadas: [], navegador: nav })
  assert.equal(r.resultado, 'erro-campos')
  assert.equal(r.detalhes.faltando[0].chave, 'q1')
  assert.deepEqual(nav.log.cliques, [])
  assert.deepEqual(nav.log.preenchidos, [])
})

test('enviar --seco para antes do clique final e não registra nada', async () => {
  const nav = navegadorFalso([telaPerguntas(), telaFinal(), telaConcluida])
  const r = await gupy.enviar(VAGA, { respostas: { q1: '9000' }, perfil: {}, seco: true, bloqueadas: [], navegador: nav })
  assert.equal(r.resultado, 'seco')
  assert.deepEqual(nav.log.cliques, ['[b="Salvar e continuar"]'])
  assert.deepEqual(envios(), {})
})

test('enviar respeita o teto diário e não repete vaga já enviada', async () => {
  const hoje = new Date().toISOString()
  writeFileSync(
    join(PASTA, 'gupy-envios.json'),
    JSON.stringify({
      'gupy:x:1': { estado: 'enviada', quando: hoje },
      'gupy:x:2': { estado: 'enviada', quando: hoje },
      'gupy:x:3': { estado: 'erro-campos', quando: hoje },
    }),
  )
  assert.equal(gupy.enviadasHoje(gupy.lerEnvios()), 2)
  const nav = navegadorFalso([telaFinal(), telaConcluida])
  const r = await gupy.enviar(VAGA, { perfil: {}, bloqueadas: [], teto: 2, navegador: nav })
  assert.equal(r.resultado, 'recusada')
  assert.match(r.detalhes.motivo, /teto diário/)
  assert.deepEqual(nav.log.abertas, [])
  const repetida = await gupy.enviar({ id: 'gupy:x:1', empresa: 'X' }, { perfil: {}, bloqueadas: [], teto: 99, navegador: navegadorFalso([telaFinal()]) })
  assert.match(repetida.detalhes.motivo, /já enviada/)
  // Envio de ontem não conta no teto de hoje.
  assert.equal(gupy.enviadasHoje({ a: { estado: 'enviada', quando: new Date(Date.now() - 2 * DIA).toISOString() } }), 0)
})

test('enviar devolve teste, captcha e login sem inventar', async () => {
  const teste = await gupy.enviar(VAGA, {
    perfil: {},
    bloqueadas: [],
    navegador: navegadorFalso([{ url: URL_APPLY, h1: 'Teste de lógica', texto: '', campos: [], botoes: [botao('Iniciar teste')], empresas: [] }]),
  })
  assert.equal(teste.resultado, 'erro-campos')
  assert.match(teste.detalhes.motivo, /teste/)
  const captcha = await gupy.enviar(VAGA, {
    perfil: {},
    bloqueadas: [],
    navegador: navegadorFalso([{ url: URL_APPLY, captcha: true, campos: [], botoes: [], empresas: [] }]),
  })
  assert.equal(captcha.resultado, 'captcha')
  const login = await gupy.enviar(VAGA, {
    perfil: {},
    bloqueadas: [],
    navegador: navegadorFalso([{ url: 'https://login.gupy.io/candidates/signin', campos: [], botoes: [], empresas: [] }]),
  })
  assert.equal(login.resultado, 'desconhecido')
})

test('enviar não refaz candidatura que já passou do cadastro', async () => {
  const nav = navegadorFalso([telaFinal()], {
    candidaturas: [{ careerPageSubdomain: 'acme', jobName: 'Desenvolvedor Backend', jobStepCurrent: 2, jobStepCount: 4, applicationStatus: 'em andamento' }],
  })
  const r = await gupy.enviar(VAGA, { perfil: {}, bloqueadas: [], navegador: nav })
  assert.equal(r.resultado, 'recusada')
  assert.match(r.detalhes.motivo, /já candidatado/)
  assert.deepEqual(nav.log.cliques, [])
})

test('classificarTela: diálogo de opcionais não respondidas confirma com "Enviar assim mesmo"', () => {
  const t = gupy.classificarTela({
    url: 'https://x.gupy.io/candidates/applications/1/steps/2/curriculum',
    h1: 'Perguntas',
    texto: '',
    campos: [{ rotulo: 'a' }],
    botoes: [
      { texto: 'Salvar e continuar', seletor: 's' },
      { texto: 'Enviar assim mesmo', seletor: 'e' },
    ],
  })
  assert.equal(t.tela, 'avancar')
  assert.equal(t.botao.seletor, 'e')
})
