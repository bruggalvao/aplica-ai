import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { empresaBloqueada, normalizarEmpresa } from './fontes/comum.mjs'
import {
  carregarFontes,
  buscarNasFontes,
  intermediario,
  normalizarWorkable,
  normalizarSmartRecruiters,
  descricaoSmartRecruiters,
  normalizarRecruitee,
  normalizarTeamtailor,
  tituloBase,
  buscasDoDia,
  contarPlacar,
  montarFila,
  anosPedidos,
  trechoDeRequisitos,
  slugsDoNome,
  palpitesYc,
  temVagas,
  cargoServe,
  ehRemoto,
  filtrar,
  marcarEntregues,
  normalizarAshby,
  normalizarGreenhouse,
  normalizarLever,
  regiao,
  slugsDoTexto,
} from './vagas.mjs'

test('cargo: software, backend e AI engineer entram; gestão, staff e outras áreas não', () => {
  for (const titulo of [
    'Software Engineer',
    'Senior Backend Engineer',
    'Back-end Developer (Python)',
    'AI Engineer',
    'Applied AI Engineer',
    'Machine Learning Engineer',
    'LLM Engineer',
    'Full Stack Engineer',
    'Engineer, AI Agents',
    'Software Engineer II, Platform',
    'Senior Frontend Engineer',
    'React Native Developer',
    'Mobile Engineer (React Native)',
  ])
    assert.equal(cargoServe(titulo), true, titulo)
  for (const titulo of [
    'Staff Software Engineer',
    'Engineering Manager',
    'Principal AI Engineer',
    'Software Engineer Intern',
    'Sales Engineer',
    'Customer Solutions Engineer',
    'iOS Engineer',
    'Hardware Engineer',
    'Account Executive',
    'Tech Lead, Backend',
    'Product Designer',
  ])
    assert.equal(cargoServe(titulo), false, titulo)
})

test('região: Brasil e LATAM primeiro, EUA fora, vários locais vale o melhor', () => {
  assert.equal(regiao('Remote'), 'aberta')
  assert.equal(regiao(''), 'aberta')
  assert.equal(regiao('Remote - Brazil'), 'latam')
  assert.equal(regiao('LATAM'), 'latam')
  assert.equal(regiao('Buenos Aires, ARG'), 'latam')
  assert.equal(regiao('Washington, D.C.'), 'eua')
  assert.equal(regiao('Remote (Worldwide)'), 'aberta')
  assert.equal(regiao('Remote - EMEA'), 'europa')
  assert.equal(regiao('Lisbon, Portugal'), 'europa')
  assert.equal(regiao('Remote - US'), 'eua')
  assert.equal(regiao('United States'), 'eua')
  assert.equal(regiao('Austin, TX'), 'eua')
  assert.equal(regiao('Remote - US | Remote - Brazil'), 'latam')
  assert.equal(regiao('Remote - Canada | Remote - Europe'), 'europa')
})

test('remoto pelos campos de cada ATS', () => {
  assert.equal(ehRemoto('New York', { isRemote: true }), true)
  assert.equal(ehRemoto('Berlin', { workplaceType: 'remote' }), true)
  assert.equal(ehRemoto('Remote, Anywhere'), true)
  assert.equal(ehRemoto('Bethesda, Maryland'), false)
})

test('normaliza as respostas de Ashby, Greenhouse e Lever', () => {
  const [a] = normalizarAshby('acme', {
    organizationName: 'Acme',
    jobs: [
      {
        id: 'x1',
        title: 'AI Engineer',
        location: 'Remote',
        isRemote: true,
        publishedAt: '2026-10-19T10:00:00Z',
        jobUrl: 'https://jobs.ashbyhq.com/acme/x1',
        applyUrl: 'https://jobs.ashbyhq.com/acme/x1/application',
        descriptionPlain: 'Build agents',
      },
    ],
  })
  assert.deepEqual(
    [a.id, a.empresa, a.remoto, a.aplicar, a.descricao],
    ['ashby:acme:x1', 'Acme', true, 'https://jobs.ashbyhq.com/acme/x1/application', 'Build agents'],
  )
  const [g] = normalizarGreenhouse('beta', {
    jobs: [
      {
        id: 7,
        title: 'Backend Engineer',
        company_name: 'Beta',
        location: { name: 'Remote - LATAM' },
        first_published: '2026-10-19T10:00:00Z',
        absolute_url: 'https://job-boards.greenhouse.io/beta/jobs/7',
        content: '&lt;p&gt;Python &amp;amp; Go&lt;/p&gt;',
      },
    ],
  })
  assert.deepEqual([g.id, g.empresa, g.remoto, g.descricao], ['greenhouse:beta:7', 'Beta', true, 'Python & Go'])
  const [l] = normalizarLever('gama', [
    {
      id: 'z',
      text: 'Software Engineer',
      categories: { location: 'Remote', allLocations: ['Remote', 'Lisbon'] },
      workplaceType: 'remote',
      createdAt: Date.UTC(2026, 9, 19),
      hostedUrl: 'https://jobs.lever.co/gama/z',
      applyUrl: 'https://jobs.lever.co/gama/z/apply',
    },
  ])
  assert.deepEqual([l.id, l.local, l.remoto, l.publicada], ['lever:gama:z', 'Remote | Lisbon', true, '2026-10-19T00:00:00.000Z'])
})

test('filtro: nova, recente, remota, cargo certo, fora dos EUA e sem repetidas', () => {
  const agora = Date.UTC(2026, 9, 20, 12)
  const base = { ats: 'ashby', slug: 'acme', empresa: 'Acme', remoto: true, publicada: '2026-10-19T10:00:00Z', local: 'Remote' }
  const vagas = [
    { ...base, id: 'a', titulo: 'AI Engineer', url: 'u/a' },
    { ...base, id: 'b', titulo: 'AI Engineer', url: 'u/b', local: 'Remote - Brazil' },
    { ...base, id: 'c', titulo: 'Backend Engineer', url: 'u/c', local: 'Remote - US' },
    { ...base, id: 'd', titulo: 'Software Engineer', url: 'u/d', publicada: '2026-10-01T10:00:00Z' },
    { ...base, id: 'e', titulo: 'Software Engineer', url: 'u/e', remoto: false },
    { ...base, id: 'f', titulo: 'Engineering Manager', url: 'u/f' },
    { ...base, id: 'g', titulo: 'Software Engineer', url: 'u/g', slug: 'outra' },
    { ...base, id: 'h', titulo: 'Software Engineer', url: 'u/h', slug: 'vista' },
  ]
  const saida = filtrar(vagas, { vistas: { h: { estado: 'entregue' } }, dias: 3, agora })
  assert.deepEqual(
    saida.map((vaga) => vaga.id),
    ['b', 'g'],
  )
})

test('filtro: Brasil antes de remoto aberto, e a mesma vaga em outro local vale uma vez', () => {
  const agora = Date.UTC(2026, 9, 20, 12)
  const base = { ats: 'greenhouse', slug: 'acme', remoto: true, publicada: '2026-10-19T10:00:00Z' }
  const saida = filtrar(
    [
      { ...base, id: '1', titulo: 'Software Engineer', url: 'u/1', local: 'Remote' },
      { ...base, id: '2', titulo: 'Backend Engineer', url: 'u/2', local: 'Remote - Brazil' },
      { ...base, id: '3', titulo: 'Software Engineer', url: 'u/3', local: 'Remote - Europe' },
    ],
    { agora },
  )
  assert.deepEqual(
    saida.map((vaga) => vaga.id),
    ['2', '1'],
  )
})

test('histórico: entregue nunca volta, nem pela url', () => {
  const vistas = marcarEntregues({}, [{ id: 'x', url: 'https://a/x' }], '2026-10-20')
  assert.equal(vistas.x.estado, 'entregue')
  const de_novo = filtrar(
    [
      {
        id: 'outro-id',
        url: 'https://a/x',
        titulo: 'AI Engineer',
        remoto: true,
        publicada: new Date().toISOString(),
        local: 'Remote',
        ats: 'lever',
        slug: 's',
      },
    ],
    { vistas },
  )
  assert.equal(de_novo.length, 0)
})

test('empresas tiradas do texto do HN', () => {
  const texto =
    'Apply: https:&#x2F;&#x2F;jobs.ashbyhq.com&#x2F;Checkly&#x2F;123 or https://job-boards.greenhouse.io/givedirectly and jobs.lever.co/shieldai. Also boards.eu.greenhouse.io/acme'
  assert.deepEqual(slugsDoTexto(texto), [
    { ats: 'ashby', slug: 'checkly' },
    { ats: 'greenhouse', slug: 'givedirectly' },
    { ats: 'lever', slug: 'shieldai' },
    { ats: 'greenhouse', slug: 'acme' },
  ])
})

test('YC: palpites pelo slug e pelo domínio, só de empresas ativas e com time', () => {
  const palpites = palpitesYc([
    { slug: 'acme-ai', website: 'https://www.acme.ai/', status: 'Active', team_size: 12 },
    { slug: 'morta', website: 'https://morta.com', status: 'Inactive', team_size: 50 },
    { slug: 'mini', website: 'https://mini.com', status: 'Active', team_size: 2 },
  ])
  assert.deepEqual([...new Set(palpites.map((p) => p.slug))], ['acme-ai', 'acme'])
  assert.equal(palpites.length, 6)
  assert.equal(temVagas({ jobs: [] }), false)
  assert.equal(temVagas([]), false)
  assert.equal(temVagas({ jobs: [{}] }), true)
})

test('slugs pelo nome da empresa', () => {
  assert.deepEqual(slugsDoNome('Acme Labs, Inc.'), ['acmelabs', 'acme-labs'])
  assert.deepEqual(slugsDoNome('Zapier'), ['zapier'])
  assert.deepEqual(slugsDoNome('Ação Café'), ['acaocafe', 'acao-cafe'])
})

test('histórico: descartada também não volta, mas não entra na lista do dia', () => {
  const vistas = marcarEntregues(
    {},
    [
      { id: 'a', url: 'u/a', estado: 'descartada' },
      { id: 'b', url: 'u/b' },
    ],
    '2026-10-20',
  )
  assert.equal(vistas.a.estado, 'descartada')
  assert.equal(vistas.b.estado, 'entregue')
})

test('anos de experiência pedidos e trecho de requisitos', () => {
  assert.equal(anosPedidos('We need 5+ years of experience building backends and 2 years with Go experience.'), 5)
  assert.equal(anosPedidos('3-5 years of professional software engineering'), 3)
  assert.equal(anosPedidos('Founded 10 years ago. We ship fast.'), null)
  assert.match(trechoDeRequisitos('Acme is great. Requirements: Python, LLMs.'), /^Requirements: Python/)
})

test('fila: sem envio, sem aplicada ou pulada, sem repetir entre dias, nota maior primeiro', () => {
  const dias = [
    [
      { id: 'a', nota: 6, publicada: '2026-10-20' },
      { id: 'b', nota: 9, publicada: '2026-10-19' },
      { id: 'c', nota: 7 },
    ],
    [
      { id: 'a', nota: 6 },
      { id: 'd', nota: 8 },
      { id: 'e', nota: 5 },
    ],
  ]
  const fila = montarFila(dias, { c: { estado: 'pulada' }, e: { estado: 'aplicada' } }, { d: { estado: 'captcha' } })
  assert.deepEqual(
    fila.map((vaga) => vaga.id),
    ['b', 'a'],
  )
})

test('descoberta: buscas variam por dia e cobrem os 3 ATS', () => {
  const hoje = buscasDoDia(100, 12)
  assert.equal(hoje.length, 12)
  assert.notDeepEqual(hoje, buscasDoDia(101, 12))
  assert.ok(['ashbyhq', 'greenhouse', 'lever'].every((ats) => hoje.some((busca) => busca.includes(ats))))
})

test('placar: conta só as enviadas do dia, com meta 20 e teto 30', () => {
  const envios = {
    a: { estado: 'enviada', quando: '2026-10-20T13:00:00Z' },
    b: { estado: 'enviada', quando: '2026-10-20T20:00:00Z' },
    c: { estado: 'captcha', quando: '2026-10-20T14:00:00Z' },
    d: { estado: 'enviada', quando: '2026-10-19T14:00:00Z' },
    e: { estado: 'enviada', quando: '2026-10-21T02:30:00Z' }, // 23h30 de 20/10 em Brasília
  }
  assert.deepEqual(contarPlacar(envios, '2026-10-20', 5), {
    data: '2026-10-20',
    enviadas: 3,
    meta: 20,
    teto: 30,
    faltamParaMeta: 17,
    podeEnviar: 27,
    captchas: 1,
    fila: 5,
  })
})

test('título base tira o local do fim e mantém a especialidade', () => {
  assert.equal(tituloBase('Software Engineer, AI Data - San Francisco, CA, USA'), 'software engineer, ai data')
  assert.equal(tituloBase('Backend Engineer (Remote, LATAM)'), 'backend engineer')
  assert.equal(tituloBase('AI Engineer - Remote'), 'ai engineer')
  assert.equal(tituloBase('Senior Software Engineer - Platform'), 'senior software engineer - platform')
  assert.notEqual(tituloBase('Senior Software Engineer - Platform'), tituloBase('Senior Software Engineer - Data'))
})

test('filtro: mesma vaga em várias cidades vale uma, máximo 3 por empresa e sem intermediários', () => {
  const agora = Date.UTC(2026, 9, 20, 12)
  const base = { ats: 'ashby', remoto: true, publicada: '2026-10-19T10:00:00Z', local: 'Remote' }
  const cidades = ['San Francisco, CA, USA', 'New York, NY, USA', 'Austin, TX, USA'].map((cidade, i) => ({
    ...base,
    slug: 'speechify',
    id: `s${i}`,
    url: `u/s${i}`,
    titulo: `Software Engineer, AI Data - ${cidade}`,
  }))
  const muitas = ['AI Engineer', 'Backend Engineer', 'Product Engineer', 'Platform Engineer'].map((titulo, i) => ({
    ...base,
    slug: 'acme',
    id: `a${i}`,
    url: `u/a${i}`,
    titulo,
  }))
  const agregador = { ...base, slug: 'jobgether', id: 'j', url: 'u/j', titulo: 'AI Engineer' }
  const saida = filtrar([...cidades, ...muitas, agregador], { agora, dias: 3 })
  assert.equal(saida.filter((vaga) => vaga.slug === 'speechify').length, 1)
  assert.equal(saida.filter((vaga) => vaga.slug === 'acme').length, 3)
  assert.equal(
    saida.some((vaga) => vaga.slug === 'jobgether'),
    false,
  )
  assert.equal(filtrar([agregador, { ...agregador, slug: 'outra', id: 'o', url: 'u/o' }], { agora, bloqueadas: ['OUTRA'] }).length, 0)
})

test('cargo mais largo (2026-10-25): Forward Deployed, Data, DevOps/SRE, Integration e Solutions, sem Staff, Lead ou gestão', () => {
  for (const titulo of [
    'Forward Deployed Engineer',
    'Forward Deployed Software Engineer',
    'Senior Data Engineer',
    'DevOps Engineer',
    'Site Reliability Engineer',
    'Cloud Infrastructure Engineer',
    'Integration Engineer',
    'Integrations Engineer',
    'Solutions Engineer',
    'Platform Engineer',
  ])
    assert.equal(cargoServe(titulo), true, titulo)
  for (const titulo of [
    'Staff Data Engineer',
    'Lead DevOps Engineer',
    'Data Engineering Manager',
    'Principal Forward Deployed Engineer',
    'Sales Engineer',
    'Customer Solutions Engineer',
    'Security Engineer',
    'Data Analyst',
    'Head of Data Engineering',
  ])
    assert.equal(cargoServe(titulo), false, titulo)
})

test('cargo em português (Gupy, LinkedIn Brasil)', () => {
  for (const titulo of [
    'Desenvolvedor Backend Pleno',
    'Pessoa Desenvolvedora Python',
    'Engenheiro(a) de Software',
    'Desenvolvedor(a) Full Stack Sênior',
    'Engenheiro de Dados',
    'Desenvolvedor Python',
  ])
    assert.equal(cargoServe(titulo), true, titulo)
  for (const titulo of [
    'Estágio em Desenvolvimento Backend',
    'Tech Lead Python',
    'Analista de Dados',
    'Gerente de Engenharia de Software',
    'Coordenador de Desenvolvimento Full Stack',
    'Desenvolvedor Mobile iOS',
  ])
    assert.equal(cargoServe(titulo), false, titulo)
})

test('normaliza Workable, SmartRecruiters, Recruitee e Teamtailor', () => {
  const [w] = normalizarWorkable('acme', {
    name: 'Acme',
    jobs: [
      {
        title: 'AI Engineer',
        shortcode: 'AB12',
        telecommuting: true,
        locations: [{ city: 'São Paulo', country: 'Brazil' }],
        published_on: '2026-10-20',
        url: 'https://apply.workable.com/j/AB12',
        application_url: 'https://apply.workable.com/j/AB12/apply',
        description: '<p>Build &amp; ship agents</p>',
      },
    ],
  })
  assert.deepEqual(
    [w.id, w.empresa, w.local, w.remoto, w.publicada, w.aplicar, w.descricao],
    ['workable:acme:AB12', 'Acme', 'São Paulo, Brazil', true, '2026-10-20T00:00:00.000Z', 'https://apply.workable.com/j/AB12/apply', 'Build & ship agents'],
  )
  const [sr] = normalizarSmartRecruiters('Beta', {
    content: [
      {
        id: '7440',
        name: 'Backend Engineer',
        company: { identifier: 'Beta', name: 'Beta Inc' },
        releasedDate: '2026-10-21T10:00:00Z',
        location: { remote: true, fullLocation: 'Brazil' },
      },
    ],
  })
  assert.deepEqual(
    [sr.id, sr.empresa, sr.local, sr.remoto, sr.url],
    ['smartrecruiters:Beta:7440', 'Beta Inc', 'Remote, Brazil', true, 'https://jobs.smartrecruiters.com/Beta/7440'],
  )
  assert.equal(
    descricaoSmartRecruiters({ jobAd: { sections: { jobDescription: { text: '<p>Python</p>' }, qualifications: { text: '<li>LLMs</li>' } } } }),
    'Python LLMs',
  )
  const [r] = normalizarRecruitee('gama', {
    offers: [
      {
        id: 9,
        title: 'Software Engineer',
        company_name: 'Gama',
        remote: true,
        location: 'Remote',
        locations: [],
        published_at: '2026-10-22 12:11:23 UTC',
        careers_url: 'https://gama.recruitee.com/o/se',
        careers_apply_url: 'https://gama.recruitee.com/o/se/c/new',
        salary: { min: '1', max: '2', currency: 'EUR', period: 'year' },
        description: '<p>A</p>',
        requirements: '<p>B</p>',
      },
    ],
  })
  assert.deepEqual(
    [r.id, r.local, r.remoto, r.publicada, r.aplicar, r.salario, r.descricao],
    ['recruitee:gama:9', 'Remote', true, '2026-10-22T12:11:23.000Z', 'https://gama.recruitee.com/o/se/c/new', '1–2 EUR/year', 'A B'],
  )
  const xml =
    '<rss><channel><title>Delta</title><item><title>Full Stack Engineer</title><pubDate>Wed, 14 Oct 2026 14:53:31 +0200</pubDate><link>https://delta.teamtailor.com/jobs/123-full-stack</link><remoteStatus>fully</remoteStatus><description>&lt;p&gt;React &amp;amp; Node&lt;/p&gt;</description><tt:locations><tt:location><tt:city>Lisbon</tt:city><tt:country>Portugal</tt:country></tt:location></tt:locations></item><item><title>Sales</title><link>https://delta.teamtailor.com/jobs/124-sales</link><remoteStatus>none</remoteStatus></item></channel></rss>'
  const [t, t2] = normalizarTeamtailor('delta', xml)
  assert.deepEqual(
    [t.id, t.empresa, t.local, t.remoto, t.publicada, t.descricao],
    ['teamtailor:delta:123', 'Delta', 'Lisbon, Portugal', true, '2026-10-14T12:53:31.000Z', 'React & Node'],
  )
  assert.equal(t2.remoto, false)
  assert.equal(temVagas(xml), true)
  assert.equal(temVagas('<rss></rss>'), false)
  assert.equal(temVagas({ offers: [{}] }), true)
  assert.equal(temVagas({ content: [] }), false)
})

test('empresas dos ATS novos tiradas do texto', () => {
  const texto =
    'https://apply.workable.com/huggingface/j/ABC and https://apply.workable.com/j/XYZ, jobs.smartrecruiters.com/BoschGroup/744 and https://channable.recruitee.com/o/x plus https://acme.teamtailor.com/jobs/1 and www.teamtailor.com'
  assert.deepEqual(slugsDoTexto(texto), [
    { ats: 'workable', slug: 'huggingface' },
    { ats: 'smartrecruiters', slug: 'BoschGroup' },
    { ats: 'recruitee', slug: 'channable' },
    { ats: 'teamtailor', slug: 'acme' },
  ])
  assert.deepEqual(
    [...new Set(palpitesYc([{ slug: 'acme', status: 'Active', team_size: 9 }], ['workable', 'recruitee']).map((p) => p.ats))],
    ['workable', 'recruitee'],
  )
})

test('descoberta: buscas incluem os ATS novos', () => {
  const todas = Array.from({ length: 40 }, (_, dia) => buscasDoDia(dia, 12)).flat()
  for (const dominio of ['apply.workable.com', 'smartrecruiters.com', 'recruitee.com', 'teamtailor.com'])
    assert.ok(
      todas.some((busca) => busca.includes(dominio)),
      dominio,
    )
})

test('empresa de bloqueadas.json nunca passa: nome com espaço, sufixo, acento, maiúsculas ou slug em qualquer ATS', () => {
  const bloqueadas = ['atualtech', 'spam-co']
  for (const nome of ['Atual Tech', 'AtualTech Tecnologia', 'ATUAL TÉCH', 'atual-tech', 'Atualtech Tecnologia Ltda.', 'atualtech'])
    assert.equal(empresaBloqueada(nome, bloqueadas), true, nome)
  for (const nome of ['Atual Energy', 'Tech Labs', 'Acme', '', null]) assert.equal(empresaBloqueada(nome, bloqueadas), false, String(nome))
  assert.equal(empresaBloqueada('Spam Co', bloqueadas), true)
  assert.equal(empresaBloqueada('Datadog', ['ai']), false)
  assert.equal(normalizarEmpresa('AtualTéch Tecnologia'), 'atualtechtecnologia')
  const agora = Date.UTC(2026, 9, 20, 12)
  const base = { remoto: true, publicada: '2026-10-19T10:00:00Z', local: 'Remote', titulo: 'Software Engineer' }
  const vagas = [
    ...['ashby', 'greenhouse', 'lever', 'workable', 'smartrecruiters', 'recruitee', 'teamtailor'].map((ats, i) => ({
      ...base,
      ats,
      slug: 'atualtech',
      empresa: 'Qualquer',
      id: `${ats}:atualtech:${i}`,
      url: `u/g${i}`,
    })),
    { ...base, ats: 'linkedin', slug: 'x', empresa: 'Atual Tech', id: 'linkedin:x:1', url: 'u/l1' },
    { ...base, ats: 'gupy', slug: 'y', empresa: 'AtualTech Tecnologia', id: 'gupy:y:1', url: 'u/p1' },
    { ...base, ats: 'linkedin', slug: 'z', empresa: 'ATUAL TÉCH', id: 'linkedin:z:1', url: 'u/l2' },
    { ...base, ats: 'ashby', slug: 'acme', empresa: 'Acme', id: 'ashby:acme:1', url: 'u/a1' },
  ]
  assert.deepEqual(
    filtrar(vagas, { agora, dias: 3, bloqueadas }).map((vaga) => vaga.id),
    ['ashby:acme:1'],
  )
  // Sem bloqueadas.json, nada é bloqueado: nenhuma empresa fica fixa no código.
  assert.equal(filtrar(vagas, { agora, dias: 3 }).length, 4)
})

test('cargos.json: o filtro usa os cargos e os termos "fora" da pessoa; sem ele, o padrão', () => {
  const cargos = { cargos: ['product designer', 'ux designer'], fora: ['staff'] }
  assert.equal(cargoServe('Senior Product Designer', cargos), true)
  assert.equal(cargoServe('UX Designer (Remote)', cargos), true)
  assert.equal(cargoServe('Staff Product Designer', cargos), false)
  assert.equal(cargoServe('Backend Engineer', cargos), false)
  assert.equal(cargoServe('Product Designer'), false)
  assert.equal(cargoServe('Backend Engineer'), true)
  const agora = Date.UTC(2026, 9, 20, 12)
  const base = { remoto: true, publicada: '2026-10-19T10:00:00Z', local: 'Remote' }
  const vagas = [
    { ...base, ats: 'ashby', slug: 'a', empresa: 'A', id: 'ashby:a:1', url: 'u/1', titulo: 'Product Designer' },
    { ...base, ats: 'ashby', slug: 'b', empresa: 'B', id: 'ashby:b:1', url: 'u/2', titulo: 'Backend Engineer' },
  ]
  assert.deepEqual(
    filtrar(vagas, { agora, dias: 3, cargos }).map((v) => v.id),
    ['ashby:a:1'],
  )
  assert.deepEqual(
    filtrar(vagas, { agora, dias: 3 }).map((v) => v.id),
    ['ashby:b:1'],
  )
  const buscas = buscasDoDia(0, 70, cargos)
  assert.ok(buscas.every((b) => /product designer|ux designer/.test(b)))
})

test('filtro descarta o lixo do funil de 25/10: BJAK, Jobgether (pelo nome, em qualquer fonte) e Speechify repetida por país', () => {
  const agora = Date.UTC(2026, 9, 20, 12)
  const base = { remoto: true, publicada: '2026-10-19T10:00:00Z', local: 'Remote' }
  assert.equal(intermediario({ empresa: 'BJAK', slug: 'bjak-careers' }), true)
  assert.equal(intermediario({ empresa: 'Jobgether', slug: 'qualquer' }), true)
  assert.equal(intermediario({ empresa: 'Acme', slug: 'acme' }), false)
  const lixo = [
    { ...base, ats: 'ashby', slug: 'bjakcareer', empresa: 'BJAK', id: 'b1', url: 'u/b1', titulo: 'AI Engineer (Remote - Malaysia, Indonesia)' },
    { ...base, ats: 'linkedin', slug: 'bjak', empresa: 'BJAK Group', id: 'b2', url: 'u/b2', titulo: 'Backend Engineer' },
    { ...base, ats: 'lever', slug: 'jobgether', empresa: 'jobgether', id: 'j1', url: 'u/j1', titulo: 'Software Engineer' },
    { ...base, ats: 'linkedin', slug: 'jg', empresa: 'Jobgether', id: 'j2', url: 'u/j2', titulo: 'AI Engineer' },
  ]
  const paises = ['Aarhus, Denmark', 'Winston-Salem, NC, USA', 'São Paulo, Brazil', 'Lisbon, Portugal', 'Remote']
  const speechify = paises.map((lugar, i) => ({
    ...base,
    ats: 'greenhouse',
    slug: 'speechify',
    empresa: 'Speechify',
    id: `s${i}`,
    url: `u/s${i}`,
    titulo: `Software Engineer, AI Data - ${lugar}`,
  }))
  // A mesma vaga da mesma empresa vinda de outra fonte também conta como repetida.
  const doLinkedin = { ...base, ats: 'linkedin', slug: 'speechify-inc', empresa: 'Speechify', id: 'ls', url: 'u/ls', titulo: 'Software Engineer, AI Data' }
  const saida = filtrar([...lixo, ...speechify, doLinkedin], { agora, dias: 3 })
  assert.equal(saida.length, 1)
  assert.equal(saida[0].empresa, 'Speechify')
  assert.equal(tituloBase('Software Engineer, AI Data - Winston-Salem, NC, USA'), 'software engineer, ai data')
})

test('fontes plugáveis: carrega fontes/*.mjs, ignora comum, testes e arquivo quebrado; fonte que falha não derruba as outras', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'fontes-'))
  writeFileSync(
    join(pasta, 'boa.mjs'),
    "export const nome = 'boa'\nexport async function buscar({ dias, limite }) { return [{ id: 'boa:acme:1', empresa: 'Acme', slug: 'acme', titulo: 'AI Engineer', url: 'u/1', remoto: true, local: 'Remote', publicada: new Date().toISOString(), dias, limite }, { titulo: 'sem id' }] }\n",
  )
  writeFileSync(join(pasta, 'falha.mjs'), "export const nome = 'falha'\nexport async function buscar() { throw new Error('bloqueado') }\n")
  writeFileSync(join(pasta, 'lenta.mjs'), "export const nome = 'lenta'\nexport function buscar() { return new Promise(() => {}) }\n")
  writeFileSync(join(pasta, 'quebrada.mjs'), 'export const nome = = 1\n')
  writeFileSync(join(pasta, 'comum.mjs'), "export const nome = 'comum'\nexport async function buscar() { return [] }\n")
  writeFileSync(join(pasta, 'boa.test.mjs'), "export const nome = 'teste'\nexport async function buscar() { return [] }\n")
  const fontes = await carregarFontes(pasta)
  assert.deepEqual(
    fontes.map((fonte) => fonte.nome),
    ['boa', 'falha', 'lenta'],
  )
  const { vagas, relatorio } = await buscarNasFontes(fontes, { dias: 3, limite: 5 }, 300)
  assert.deepEqual(
    vagas.map((vaga) => [vaga.id, vaga.ats, vaga.limite]),
    [['boa:acme:1', 'boa', 5]],
  )
  assert.deepEqual(relatorio.boa, { vagas: 1 })
  assert.match(relatorio.falha.erro, /bloqueado/)
  assert.match(relatorio.lenta.erro, /passou de/)
  assert.deepEqual(await carregarFontes(join(pasta, 'nao-existe')), [])
})
