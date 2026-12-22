// Testes da fonte LinkedIn, sem rede e sem navegador: node --test fontes/linkedin.test.mjs
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PASTA = mkdtempSync(join(tmpdir(), 'linkedin-test-'))
process.env.VAGAS_DIR = PASTA
const li = await import('./linkedin.mjs')

const PDF = join(PASTA, 'Resume.pdf')
writeFileSync(PDF, '%PDF-1.4 teste')
const semPausa = async () => {}

beforeEach(() => {
  writeFileSync(join(PASTA, 'bloqueadas.json'), JSON.stringify(['spam-co', 'atualtech', 'atual-tech', 'atualtech-tecnologia']))
  writeFileSync(join(PASTA, 'vistas.json'), '{}')
  writeFileSync(join(PASTA, 'linkedin-envios.json'), '{}')
})

// ---------- Empresa bloqueada ----------

test('normalizarEmpresa tira acento, espaço, hífen e pontuação', () => {
  assert.equal(li.normalizarEmpresa('ATUAL TÉCH Tecnologia S.A.'), 'atualtechtecnologiasa')
  assert.equal(li.normalizarEmpresa('Atual-Tech'), 'atualtech')
})

test('empresaBloqueada recusa a empresa da lista em qualquer grafia; sem lista, nenhuma', () => {
  for (const nomeEmpresa of ['Atualtech', 'Atual Tech', 'AtualTech Tecnologia', 'ATUAL TÉCH', 'atual-tech ltda', 'Grupo Atual.Tech']) {
    assert.equal(li.empresaBloqueada(nomeEmpresa, ['atualtech']), true, nomeEmpresa)
    assert.equal(li.empresaBloqueada(nomeEmpresa, []), false, nomeEmpresa)
    assert.equal(li.empresaBloqueada(nomeEmpresa), false, nomeEmpresa)
  }
  assert.equal(li.empresaBloqueada('Acme Corp'), false)
})

test('empresaBloqueada usa os slugs de bloqueadas.json e não bloqueia por engano', () => {
  assert.equal(li.empresaBloqueada('Spam Co', ['spam-co']), true)
  assert.equal(li.empresaBloqueada('Greenhouse', ['spam-co']), false)
  assert.equal(li.empresaBloqueada('Tech Atual', ['atualtech']), false)
  assert.equal(li.empresaBloqueada('', ['spam-co']), false)
  // slug curto só vale igual
  assert.equal(li.empresaBloqueada('Daily Labs', ['ai']), false)
  assert.equal(li.empresaBloqueada('AI', ['ai']), true)
})

// ---------- Identificação ----------

test('serve reconhece id e urls do LinkedIn, e só elas', () => {
  assert.equal(li.serve('linkedin:acme:4482617482'), true)
  assert.equal(li.serve('https://br.linkedin.com/jobs/view/forward-deployed-engineer-at-agento-4482617482?position=1'), true)
  assert.equal(li.serve('https://www.linkedin.com/jobs/search/?currentJobId=4482617482&keywords=x'), true)
  assert.equal(li.serve('https://jobs.ashbyhq.com/acme/123'), false)
  assert.equal(li.serve('ashby:acme:123'), false)
  assert.equal(li.serve('https://www.linkedin.com/in/alguem'), false)
})

test('jobIdDe acha o número da vaga no id, na url e no objeto', () => {
  assert.equal(li.jobIdDe('linkedin:acme:4482617482'), '4482617482')
  assert.equal(li.jobIdDe('https://br.linkedin.com/jobs/view/software-engineer-%E2%80%93-java-at-georgiatek-4481055168?position=2'), '4481055168')
  assert.equal(li.jobIdDe('https://www.linkedin.com/jobs/view/4482617482/'), '4482617482')
  assert.equal(li.jobIdDe({ id: 'x', url: 'https://www.linkedin.com/jobs/view/4482617482/' }), '4482617482')
})

// ---------- HTML da API guest ----------

const cartao = ({ id, titulo, empresa, slug, local = 'Brazil', data = '2026-10-24' }) => `<li>
  <div class="base-card base-search-card job-search-card" data-entity-urn="urn:li:jobPosting:${id}">
    <a class="base-card__full-link" href="https://br.linkedin.com/jobs/view/x-${id}?position=1"><span class="sr-only">${titulo}</span></a>
    <div class="base-search-card__info">
      <h3 class="base-search-card__title">
        ${titulo}
      </h3>
      <h4 class="base-search-card__subtitle">
        <a class="hidden-nested-link" href="https://br.linkedin.com/company/${slug}?trk=x">${empresa}</a>
      </h4>
      <div class="base-search-card__metadata">
        <span class="job-search-card__location">${local}</span>
        <time class="job-search-card__listdate" datetime="${data}">1 day ago</time>
      </div>
    </div>
  </div>
</li>`

const pagina = ({
  empresa,
  slug,
  titulo = 'Backend Engineer',
  aplicar = 'onsite',
  descricao = '<p>Build APIs with <strong>Python</strong> &amp; Node.</p><ul><li>3+ years</li></ul>',
}) => `<section class="top-card-layout">
  <h2 class="top-card-layout__title font-sans">${titulo}</h2>
  <a class="topcard__org-name-link topcard__flavor--black-link" href="https://www.linkedin.com/company/${slug}?trk=public_jobs_topcard-org-name">
    ${empresa}
  </a>
  <button class="apply-button" data-tracking-control-name="public_jobs_apply-link-${aplicar}">Apply</button>
</section>
<section class="description"><div class="description__text description__text--rich">
  <section class="show-more-less-html"><div class="show-more-less-html__markup relative">${descricao}</div>
  <button class="show-more-less-html__button">Show more</button></section>
</div>
<ul class="description__job-criteria-list"><li><h3 class="description__job-criteria-subheader">Seniority level</h3><span class="description__job-criteria-text description__job-criteria-text--criteria">Mid-Senior level</span></li></ul></section>`

test('parseBusca lê jobId, título, empresa, slug, local e data dos cartões', () => {
  const html =
    cartao({ id: '111', titulo: 'Senior Backend Engineer', empresa: 'Acme &amp; Co', slug: 'acme' }) +
    cartao({ id: '222', titulo: 'AI Engineer', empresa: 'Beta', slug: 'beta', local: 'United States' })
  const lidos = li.parseBusca(html)
  assert.equal(lidos.length, 2)
  assert.deepEqual(lidos[0], {
    jobId: '111',
    titulo: 'Senior Backend Engineer',
    empresa: 'Acme & Co',
    slug: 'acme',
    local: 'Brazil',
    data: '2026-10-24',
    salario: null,
  })
  assert.equal(lidos[1].local, 'United States')
})

test('parseVaga separa Easy Apply (onsite) de candidatura externa (offsite) e tira a descrição em texto plano', () => {
  const easy = li.parseVaga(pagina({ empresa: 'Acme', slug: 'acme' }))
  assert.equal(easy.easyApply, true)
  assert.equal(easy.empresa, 'Acme')
  assert.equal(easy.slug, 'acme')
  assert.equal(easy.titulo, 'Backend Engineer')
  assert.match(easy.descricao, /Build APIs with Python & Node\./)
  assert.doesNotMatch(easy.descricao, /<|Show more/)
  assert.equal(easy.criterios['Seniority level'], 'Mid-Senior level')
  assert.equal(li.parseVaga(pagina({ empresa: 'Acme', slug: 'acme', aplicar: 'offsite_contextual-sign-in-modal' })).easyApply, false)
})

test('cargoProvavel descarta o que claramente não é engenharia de software', () => {
  for (const t of ['Backend Engineer', 'Desenvolvedor(a) Python | IA Generativa', 'Engenheiro de Software Pleno', 'Full Stack Developer', 'AI Engineer'])
    assert.equal(li.cargoProvavel(t), true, t)
  for (const t of [
    'Analista de Automação',
    'Staff Software Engineer',
    'QA Automation Engineer',
    'Estágio em Desenvolvimento',
    'Sales Engineer',
    'Tech Lead Backend',
  ])
    assert.equal(li.cargoProvavel(t), false, t)
})

test('cargos.json: busca e filtro usam os cargos da pessoa nos dois locais', () => {
  const cargos = { cargos: ['product designer', 'ux designer'], fora: ['staff'] }
  assert.deepEqual(
    li.buscasDaRodada(cargos).map((b) => `${b.local}:${b.termo}`),
    ['Brazil:product designer', 'Brazil:ux designer', 'Worldwide:product designer', 'Worldwide:ux designer'],
  )
  assert.equal(li.cargoProvavel('Senior Product Designer', cargos), true)
  assert.equal(li.cargoProvavel('Staff Product Designer', cargos), false)
  assert.equal(li.cargoProvavel('Backend Engineer', cargos), false)
  // Sem cargos.json, o padrão documentado (engenharia de software).
  assert.ok(li.buscasDaRodada().some((b) => b.termo === 'software engineer'))
  assert.equal(li.lerCargos(), null)
})

test('urlDaBusca pede remoto, Easy Apply e a janela de dias em segundos', () => {
  const url = new URL(li.urlDaBusca({ termo: 'AI engineer', local: 'Brazil', geoId: '106057199' }, { dias: 2, inicio: 10 }))
  assert.equal(url.searchParams.get('f_AL'), 'true')
  assert.equal(url.searchParams.get('f_WT'), '2')
  assert.equal(url.searchParams.get('f_TPR'), 'r172800')
  assert.equal(url.searchParams.get('start'), '10')
  assert.equal(url.searchParams.get('keywords'), 'AI engineer')
})

// ---------- buscar (fetch falso) ----------

/** @returns {any} */
function fetchFalso(rotas, chamadas = []) {
  return async (url) => {
    chamadas.push(url)
    for (const [padrao, resposta] of rotas) {
      if (padrao.test(url)) {
        const r = typeof resposta === 'function' ? resposta(url) : resposta
        return { status: r.status ?? 200, ok: (r.status ?? 200) < 300, text: async () => r.html ?? '' }
      }
    }
    return { status: 404, ok: false, text: async () => '' }
  }
}

const hojeSp = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

test('buscar devolve só vagas Easy Apply no formato do vagas.mjs e nunca a empresa bloqueada (no cartão nem na página)', async () => {
  const busca = [
    cartao({ id: '1001', titulo: 'Backend Engineer', empresa: 'Acme', slug: 'acme', data: hojeSp }),
    cartao({ id: '1002', titulo: 'Software Engineer', empresa: 'Atual Tech', slug: 'atual-tech', data: hojeSp }),
    cartao({ id: '1003', titulo: 'Full Stack Developer', empresa: 'AtualTech Tecnologia', slug: 'at-tec', data: hojeSp }),
    cartao({ id: '1004', titulo: 'Python Developer', empresa: 'Confidencial', slug: 'confidencial', data: hojeSp }),
    cartao({ id: '1005', titulo: 'AI Engineer', empresa: 'Externa SA', slug: 'externa', data: hojeSp }),
    cartao({ id: '1006', titulo: 'Analista Comercial', empresa: 'Vendas SA', slug: 'vendas', data: hojeSp }),
  ].join('')
  const chamadas = []
  const fetchFn = fetchFalso(
    [
      [/seeMoreJobPostings/, (url) => ({ html: new URL(url).searchParams.get('start') === '0' ? busca : '' })],
      [/jobPosting\/1001/, { html: pagina({ empresa: 'Acme', slug: 'acme' }) }],
      [/jobPosting\/1004/, { html: pagina({ empresa: 'ATUAL TÉCH', slug: 'atualtech-sa' }) }],
      [/jobPosting\/1005/, { html: pagina({ empresa: 'Externa SA', slug: 'externa', aplicar: 'offsite_contextual-sign-in-modal' }) }],
    ],
    chamadas,
  )
  const vagas = await li.buscar({
    dias: 1,
    limite: 10,
    fetchFn,
    dormir: semPausa,
    pausaMs: [0, 0],
    buscas: [{ termo: 'software engineer', local: 'Brazil', geoId: '106057199' }],
  })
  assert.equal(vagas.length, 1)
  const [vaga] = vagas
  assert.equal(vaga.id, 'linkedin:acme:1001')
  assert.equal(vaga.ats, 'linkedin')
  assert.equal(vaga.empresa, 'Acme')
  assert.equal(vaga.slug, 'acme')
  assert.equal(vaga.titulo, 'Backend Engineer')
  assert.equal(vaga.local, 'Brazil')
  assert.equal(vaga.remoto, true)
  assert.equal(vaga.url, 'https://www.linkedin.com/jobs/view/1001/')
  assert.equal(vaga.aplicar, vaga.url)
  assert.equal(vaga.salario, null)
  assert.ok(Number.isFinite(Date.parse(vaga.publicada)))
  assert.match(vaga.descricao, /Python/)
  for (const v of vagas) assert.equal(li.empresaBloqueada(v.empresa, ['atualtech']), false)
  // cartões da empresa bloqueada e cargo fora nem tiveram a página baixada
  assert.ok(!chamadas.some((u) => /jobPosting\/(1002|1003|1006)/.test(u)))
  assert.equal(li.ultimaBusca.externas, 1)
  assert.equal(li.ultimaBusca.bloqueadas, 3)
})

test('buscar com externas: true marca aplicar "externo"', async () => {
  const fetchFn = fetchFalso([
    [/seeMoreJobPostings/, { html: cartao({ id: '2001', titulo: 'AI Engineer', empresa: 'Externa SA', slug: 'externa', data: hojeSp }) }],
    [/jobPosting\/2001/, { html: pagina({ empresa: 'Externa SA', slug: 'externa', aplicar: 'offsite_x' }) }],
  ])
  const vagas = await li.buscar({ externas: true, fetchFn, dormir: semPausa, pausaMs: [0, 0], buscas: [{ termo: 'x', local: 'Brazil', geoId: '1' }] })
  assert.equal(vagas[0].aplicar, 'externo')
})

test('buscar tolera 429 (espera e tenta de novo) e pula as já vistas', async () => {
  writeFileSync(join(PASTA, 'vistas.json'), JSON.stringify({ 'linkedin:velha:3002': { estado: 'entregue' } }))
  let tentativas = 0
  const esperas = []
  const fetchFn = fetchFalso([
    [
      /seeMoreJobPostings/,
      () =>
        ++tentativas < 3
          ? { status: 429 }
          : {
              html:
                cartao({ id: '3001', titulo: 'Backend Engineer', empresa: 'Nova', slug: 'nova', data: hojeSp }) +
                cartao({ id: '3002', titulo: 'Backend Engineer', empresa: 'Velha', slug: 'velha', data: hojeSp }),
            },
    ],
    [/jobPosting\/300\d/, { html: pagina({ empresa: 'Nova', slug: 'nova' }) }],
  ])
  const vagas = await li.buscar({
    fetchFn,
    dormir: async (ms) => esperas.push(ms),
    esperaBase: 10,
    pausaMs: [0, 0],
    buscas: [{ termo: 'x', local: 'Brazil', geoId: '1' }],
  })
  assert.equal(tentativas, 3)
  assert.deepEqual(
    vagas.map((v) => v.id),
    ['linkedin:nova:3001'],
  )
  assert.ok(esperas.filter((ms) => ms >= 10).length >= 2)
})

// ---------- resolverResposta ----------

const PERFIL = {
  nome: 'Fulano de Tal',
  primeiro_nome: 'Fulano',
  sobrenome: 'de Tal',
  email: 'f@example.com',
  telefone: '+55 11 912345678',
  linkedin: 'https://linkedin.com/in/x',
  github: 'https://github.com/x',
  portfolio: 'https://x.dev',
  cidade: 'Jundiaí, São Paulo, Brazil',
  pais: 'Brazil',
  ingles: 'C2 (Cambridge CPE)',
  pretensao_salarial: 'por vaga: ...',
  aceita_contractor: 'yes',
  precisa_de_visto_ou_sponsorship: 'no, for remote roles performed from Brazil',
  autorizado_a_trabalhar_eua: 'no',
  autorizado_a_trabalhar_ue_reino_unido: 'no',
  aviso_previo_ou_inicio: '2 weeks',
  so_vagas_remotas: true,
  parentes_na_empresa: 'no',
}

test('resolverResposta usa o perfil e as respostas, e nunca inventa salário nem anos de experiência', () => {
  const r = (campo, respostas = {}) => li.resolverResposta(campo, { respostas, perfil: PERFIL })
  assert.equal(r({ tipo: 'tel', rotulo: 'Mobile phone number*' }), '11912345678')
  assert.equal(r({ tipo: 'select', rotulo: 'Código do país*', opcoes: ['Argentina (+54)', 'Brasil (+55)'] }), 'Brasil (+55)')
  assert.equal(r({ tipo: 'radio', rotulo: 'Will you now or in the future require sponsorship?', opcoes: ['Yes', 'No'] }), 'No')
  assert.equal(r({ tipo: 'radio', rotulo: 'Você está autorizado a trabalhar nos Estados Unidos?', opcoes: ['Sim', 'Não'] }), 'Não')
  assert.equal(r({ tipo: 'radio', rotulo: 'Are you legally authorized to work in Brazil?', opcoes: ['Yes', 'No'] }), 'Yes')
  assert.equal(
    r({
      tipo: 'select',
      rotulo: 'What is your level of proficiency in English?',
      opcoes: ['Básico', 'Intermediário', 'Avançado', 'Fluente', 'Nativo ou bilíngue'],
    }),
    'Nativo ou bilíngue',
  )
  assert.equal(r({ tipo: 'radio', rotulo: 'Are you comfortable working remotely?', opcoes: ['Yes', 'No'] }), 'Yes')
  assert.equal(r({ tipo: 'text', rotulo: 'Notice period (days)' }), '14')
  assert.equal(r({ tipo: 'select', rotulo: 'Gender', opcoes: ['Male', 'Female', 'Prefer not to say'] }), 'Prefer not to say')
  // sem resposta conhecida: null
  assert.equal(r({ tipo: 'text', rotulo: 'How many years of work experience do you have with Python?*' }), null)
  assert.equal(r({ tipo: 'text', rotulo: 'Pretensão salarial (R$)*' }), null)
  assert.equal(r({ tipo: 'text', rotulo: 'Why do you want to work here?' }), null)
  // respostas da vaga (chave = rótulo ou trecho dele) vencem
  assert.equal(r({ tipo: 'text', rotulo: 'How many years of work experience do you have with Python?*' }, { 'experience do you have with Python': 3 }), '3')
  assert.equal(r({ tipo: 'text', rotulo: 'Pretensão salarial (R$)*' }, { 'Pretensão salarial (R$)': '15000' }), '15000')
  assert.equal(r({ tipo: 'radio', rotulo: 'Do you have experience with AWS?', opcoes: ['Sim', 'Não'] }, { 'experience with AWS': 'yes' }), 'Sim')
})

// ---------- enviar (navegador falso) ----------

// Simula o navegador: cada eval é reconhecido pelo comentário /*sb:...*/ do script.
/** @param {{ empresas?: string[], botoes?: Record<string, string | boolean | null>, passos?: any[], depoisEnviar?: any }} opcoes */
function navFalso({
  empresas = ['Acme'],
  botoes = { easy: '[data-sb-easy="1"]' },
  passos = [],
  depoisEnviar = { modal: true, confirmada: true, botoes: {} },
} = {}) {
  const log = []
  let iEmpresa = 0
  let iPasso = 0
  let enviado = false
  const nav = (args, opts = {}) => {
    log.push(args[0] === 'eval' ? [...args, opts.entrada] : args)
    if (args[0] === 'eval') {
      const marca = String(opts.entrada).match(/^\/\*sb:([a-z-]+)\*\//)?.[1]
      if (marca === 'empresa') {
        const nomeEmpresa = empresas[Math.min(iEmpresa++, empresas.length - 1)]
        return { result: { nomes: nomeEmpresa ? [nomeEmpresa] : [], slug: '' } }
      }
      if (marca === 'botoes') return { result: { url: 'https://www.linkedin.com/jobs/view/1/', ...botoes } }
      if (marca === 'passo') {
        if (enviado) return { result: depoisEnviar }
        return { result: passos[Math.min(iPasso, passos.length - 1)] }
      }
      if (marca === 'preparar-upload') return { result: { ok: true, input: true } }
      return { result: true }
    }
    if (args[0] === 'click') {
      const passo = passos[Math.min(iPasso, passos.length - 1)]
      if (passo?.botoes?.enviar && args[1] === passo.botoes.enviar) enviado = true
      else if (passo && (args[1] === passo.botoes?.avancar || args[1] === passo.botoes?.revisar)) iPasso++
    }
    if (args[0] === 'upload') {
      const atual = passos[iPasso]
      if (atual?.curriculo) passos[iPasso] = { ...atual, curriculo: { ...atual.curriculo, selecionado: 'Resume.pdf' } }
    }
    return { ok: true }
  }
  return { nav, log, foiEnviado: () => enviado }
}

const passoContato = {
  modal: true,
  progresso: '1 de 3 páginas',
  texto: 'Contact info',
  campos: [{ tipo: 'tel', rotulo: 'Mobile phone number*', obrigatorio: true, seletor: '#tel', valor: '' }],
  botoes: { avancar: '#avancar' },
  erros: [],
}
const passoCurriculo = {
  modal: true,
  progresso: '2 de 3 páginas',
  texto: 'Resume* Carregar currículo',
  curriculo: { selecionado: 'resume-ptbr.pdf', opcoes: ['resume-ptbr.pdf'] },
  podeCarregar: true,
  campos: [{ tipo: 'radio', rotulo: '', opcoes: ['resume-ptbr.pdf'], alvos: {}, valor: 'resume-ptbr.pdf' }],
  botoes: { avancar: '#avancar2' },
  erros: [],
}
const passoRevisao = {
  modal: true,
  progresso: '3 de 3 páginas',
  texto: 'Revise sua candidatura',
  campos: [],
  botoes: { enviar: '#enviar' },
  seguir: { marcado: true, seletor: '#seguir' },
  erros: [],
}
const passosFelizes = () => [{ ...passoContato }, { ...passoCurriculo }, { ...passoRevisao }]
const VAGA = {
  id: 'linkedin:acme:4482617482',
  ats: 'linkedin',
  empresa: 'Acme',
  slug: 'acme',
  titulo: 'Backend Engineer',
  url: 'https://www.linkedin.com/jobs/view/4482617482/',
}
const clicouEnviar = (log) => log.some((a) => a[0] === 'click' && a[1] === '#enviar')

test('enviar recusa a empresa bloqueada pelo nome da vaga, sem nem abrir o navegador', async () => {
  for (const empresa of ['Atual Tech', 'AtualTech Tecnologia', 'ATUAL TÉCH']) {
    const falso = navFalso({ passos: passosFelizes() })
    const saida = await li.enviar({ ...VAGA, empresa, slug: 'x' }, { curriculoPdf: PDF, perfil: PERFIL, nav: falso.nav, dormir: semPausa })
    assert.equal(saida.resultado, 'recusada', empresa)
    assert.equal(falso.log.length, 0)
  }
})

test('enviar recusa quando a página da vaga mostra a empresa bloqueada, mesmo com outro nome na lista', async () => {
  for (const empresa of ['Atual Tech', 'AtualTech Tecnologia', 'ATUAL TÉCH']) {
    const falso = navFalso({ empresas: [empresa], passos: passosFelizes() })
    const saida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: falso.nav, dormir: semPausa })
    assert.equal(saida.resultado, 'recusada', empresa)
    assert.match(saida.detalhes.motivo, /bloqueada/)
    assert.ok(!falso.log.some((a) => a[0] === 'click'), 'não abre o formulário')
  }
})

test('enviar relê a empresa imediatamente antes de clicar em enviar e recusa se virou bloqueada', async () => {
  for (const empresa of ['Atual Tech', 'AtualTech Tecnologia', 'ATUAL TÉCH']) {
    const falso = navFalso({ empresas: ['Acme', empresa], passos: passosFelizes() })
    const saida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: falso.nav, dormir: semPausa })
    assert.equal(saida.resultado, 'recusada', empresa)
    assert.match(saida.detalhes.motivo, /checagem final/)
    assert.equal(clicouEnviar(falso.log), false)
    assert.equal(falso.foiEnviado(), false)
  }
})

test('enviar não envia às cegas se não conseguir ler a empresa antes do clique final', async () => {
  const falso = navFalso({ empresas: ['Acme', null], passos: passosFelizes() })
  const saida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: falso.nav, dormir: semPausa })
  assert.equal(saida.resultado, 'recusada')
  assert.equal(clicouEnviar(falso.log), false)
})

test('enviar seco preenche tudo, sobe o currículo e para antes do clique final', async () => {
  const falso = navFalso({ passos: passosFelizes() })
  const saida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, seco: true, nav: falso.nav, dormir: semPausa })
  assert.equal(saida.resultado, 'seco')
  assert.equal(clicouEnviar(falso.log), false)
  assert.ok(falso.log.some((a) => a[0] === 'fill' && a[1] === '#tel' && a[2] === '11912345678'))
  assert.ok(falso.log.some((a) => a[0] === 'upload' && a[2] === PDF))
  assert.ok(saida.detalhes.preenchidos.some((p) => /currículo/.test(p)))
  assert.deepEqual(JSON.parse(readFileSync(join(PASTA, 'linkedin-envios.json'), 'utf8')), {})
})

test('enviar de verdade clica em enviar, registra e respeita o teto diário', async () => {
  const falso = navFalso({ passos: passosFelizes() })
  const saida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: falso.nav, dormir: semPausa })
  assert.equal(saida.resultado, 'enviada')
  assert.equal(clicouEnviar(falso.log), true)
  // desmarcou "seguir empresa" antes
  assert.ok(falso.log.some((a) => a[0] === 'eval' && /sb:clicar/.test(a[2] ?? '') && a[2].includes('#seguir')))
  const envios = JSON.parse(readFileSync(join(PASTA, 'linkedin-envios.json'), 'utf8'))
  assert.equal(envios[VAGA.id].estado, 'enviada')
  assert.equal(li.contarHoje(envios), 1)
  // a mesma vaga não vai de novo
  const repetida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: navFalso({ passos: passosFelizes() }).nav, dormir: semPausa })
  assert.equal(repetida.resultado, 'recusada')
  // teto: com 1 enviada hoje e teto 1, a próxima é recusada sem abrir o navegador
  const outra = navFalso({ passos: passosFelizes() })
  const noTeto = await li.enviar(
    { ...VAGA, id: 'linkedin:beta:999', slug: 'beta', empresa: 'Beta', url: 'https://www.linkedin.com/jobs/view/999/' },
    { curriculoPdf: PDF, perfil: PERFIL, teto: 1, nav: outra.nav, dormir: semPausa },
  )
  assert.equal(noTeto.resultado, 'recusada')
  assert.match(noTeto.detalhes.motivo, /teto/)
  assert.equal(outra.log.length, 0)
})

test('enviar devolve erro-campos com a lista quando há pergunta obrigatória sem resposta', async () => {
  const pergunta = {
    modal: true,
    progresso: '3 de 4 páginas',
    texto: 'Additional Questions',
    campos: [
      { tipo: 'text', rotulo: 'How many years of work experience do you have with Python?*', obrigatorio: true, seletor: '#anos', valor: '' },
      { tipo: 'textarea', rotulo: 'Cover letter', obrigatorio: false, seletor: '#carta', valor: '' },
    ],
    botoes: { revisar: '#revisar' },
    erros: [],
  }
  const falso = navFalso({ passos: [{ ...passoContato }, { ...passoCurriculo }, pergunta, { ...passoRevisao }] })
  const saida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: falso.nav, dormir: semPausa })
  assert.equal(saida.resultado, 'erro-campos')
  assert.deepEqual(
    saida.detalhes.faltando.map((f) => f.rotulo),
    ['How many years of work experience do you have with Python?'],
  )
  assert.equal(clicouEnviar(falso.log), false)
  assert.ok(!falso.log.some((a) => a[0] === 'fill' && a[1] === '#anos'), 'não inventa resposta')
})

test('enviar devolve externa quando a vaga manda para o site da empresa', async () => {
  const falso = navFalso({ botoes: { easy: null, externa: 'https://job-boards.greenhouse.io/acme/jobs/1' } })
  const saida = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: falso.nav, dormir: semPausa })
  assert.equal(saida.resultado, 'externa')
  assert.equal(saida.detalhes.aplicar, 'https://job-boards.greenhouse.io/acme/jobs/1')
})

test('enviar sem login ou sem currículo não tenta', async () => {
  const semLogin = await li.enviar(VAGA, { curriculoPdf: PDF, perfil: PERFIL, nav: navFalso({ botoes: { semLogin: true } }).nav, dormir: semPausa })
  assert.equal(semLogin.resultado, 'recusada')
  const falso = navFalso({ passos: passosFelizes() })
  const semPdf = await li.enviar(VAGA, { curriculoPdf: join(PASTA, 'nao-existe.pdf'), perfil: PERFIL, nav: falso.nav, dormir: semPausa })
  assert.equal(semPdf.resultado, 'erro-campos')
  assert.equal(falso.log.length, 0)
  assert.ok(!existsSync(join(PASTA, 'nao-existe.pdf')))
})
