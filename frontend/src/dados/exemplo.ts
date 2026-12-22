import { DIA, inicioDoDia } from '@/lib/datas'
import { type Candidatura, type Entrevista, type Etapa, type Passo, type Pendencia, PLATAFORMAS, type Plataforma, type Vaga } from '@/dominio/tipos'

const HORA = 3_600_000
const TOTAL = 640
const DIAS_DE_HISTORICO = 112

const EMPRESAS = [
  'Marévia',
  'Lumio',
  'Tacto',
  'Orbe Pay',
  'Pinhão Labs',
  'Kivo',
  'Serra Azul',
  'Boreal',
  'Cubo Nove',
  'Faísca',
  'Nimbra',
  'Jabuti',
  'Praxe',
  'Vento Sul',
  'Tramela',
  'Quartzo',
  'Ondina',
  'Ipê Dados',
  'Folio',
  'Mangue',
  'Zarpa',
  'Corvina',
  'Dobra',
  'Rumo Leve',
  'Sinal',
  'Atlas Cargo',
  'Bússola',
  'Calango',
  'Estiva',
  'Garoa',
  'Horta Tech',
  'Lastro',
  'Moringa',
  'Norma',
  'Poente',
  'Restinga',
  'Safira',
  'Timbre',
  'Urca',
  'Varanda',
]

const CARGOS: [string, string[]][] = [
  ['Software Engineer', ['Python', 'AWS', 'Docker', 'PostgreSQL', 'CI/CD']],
  ['AI Engineer', ['Python', 'LangChain', 'RAG', 'AWS', 'Kubernetes']],
  ['Desenvolvedor Backend .NET', ['.NET', 'C#', 'SQL Server', 'Azure', 'Docker']],
  ['Backend Engineer', ['Go', 'Kubernetes', 'PostgreSQL', 'Kafka', 'AWS']],
  ['Desenvolvedor Full Stack', ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Docker']],
  ['Engenheiro de Software Pleno', ['Java', 'Spring', 'Kafka', 'AWS', 'Kubernetes']],
  ['Frontend Engineer', ['React', 'TypeScript', 'Next.js', 'GraphQL']],
  ['Machine Learning Engineer', ['Python', 'PyTorch', 'Kubernetes', 'AWS', 'Terraform']],
]

const MOTIVOS = [
  'Pede a stack que você usa todo dia',
  'Remota no Brasil e salário na sua faixa',
  'Time pequeno, com IA em produção',
  'Publicada hoje, ainda com poucos inscritos',
  'Contrato PJ, como você prefere',
]
const SALARIOS = [null, 'R$ 12 a 16 mil', 'R$ 14 a 18 mil', 'US$ 60 a 80 mil/ano', null, 'R$ 10 a 13 mil', 'US$ 75 a 95 mil/ano']
const CHANCE: Record<Plataforma, number> = { LinkedIn: 0.09, Gupy: 0.14, Ashby: 0.24, Greenhouse: 0.19, Lever: 0.12 }

function sorteador(semente: number) {
  let estado = semente
  return () => {
    estado = (estado + 0x6d2b79f5) | 0
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

const proximoDiaUtil = (em: number) => {
  const dia = new Date(em).getDay()
  return em + (dia === 6 ? 2 * DIA : dia === 0 ? DIA : 0)
}

export function criarExemplo(agora = Date.now()) {
  const sorte = sorteador(2026)
  const um = <T>(itens: readonly T[]): T => itens[Math.floor(sorte() * itens.length)]
  const hoje = inicioDoDia(agora)
  const jaPassouHoje = Math.max(1, agora - hoje)

  const candidaturas: Candidatura[] = Array.from({ length: TOTAL }, (_, i) => {
    const doDia = i < 13
    const enviadaEm = doDia
      ? hoje + Math.floor((jaPassouHoje * (13 - i)) / 14)
      : hoje - Math.ceil(sorte() ** 1.25 * DIAS_DE_HISTORICO) * DIA + 9 * HORA + Math.floor(sorte() * 10 * HORA)
    const plataforma = um(PLATAFORMAS)
    const [cargo, palavras] = um(CARGOS)
    const aderencia = 4 + Math.floor(sorte() * 7)
    const historico: Passo[] = [{ etapa: 'enviada', em: enviadaEm }]
    const passo = (etapa: Etapa, dias: number) => {
      const em = historico[historico.length - 1].em + dias * DIA
      if (em >= agora) return false
      historico.push({ etapa, em })
      return true
    }
    const chance = CHANCE[plataforma] * (aderencia / 6.5) ** 1.6
    if (sorte() < chance && passo('triagem', 3 + Math.floor(sorte() * 9))) {
      if (sorte() < 0.5 && passo('tecnica', 4 + Math.floor(sorte() * 8))) {
        if (sorte() < 0.36 && passo('final', 5 + Math.floor(sorte() * 8))) {
          if (sorte() < 0.3) passo('oferta', 6)
          else if (sorte() < 0.5) passo('recusada', 8)
        } else if (sorte() < 0.6) passo('recusada', 9)
      } else if (sorte() < 0.6) passo('recusada', 12)
    } else if (historico.length === 1 && sorte() < 0.34) passo('recusada', 6 + Math.floor(sorte() * 24))

    const ultimo = historico[historico.length - 1]
    return {
      id: `c${i}`,
      empresa: um(EMPRESAS),
      cargo,
      plataforma,
      etapa: ultimo.etapa,
      aderencia,
      salario: um(SALARIOS),
      palavras,
      historico,
      enviadaEm,
      atualizadaEm: ultimo.em,
      peloRobo: sorte() < 0.85,
      arquivada: false,
      notas: '',
    }
  }).sort((a, b) => b.enviadaEm - a.enviadaEm)

  const TITULOS: Partial<Record<Etapa, string>> = { triagem: 'Conversa com RH', tecnica: 'Entrevista técnica', final: 'Conversa final com o time' }
  const AGENDA: [number, number, number][] = [
    [0, 15, 30],
    [1, 14, 60],
    [2, 10, 45],
    [4, 16, 60],
    [7, 11, 45],
    [9, 15, 60],
  ]
  const emJogo = candidaturas.filter((c) => TITULOS[c.etapa]).sort((a, b) => b.atualizadaEm - a.atualizadaEm)
  const ocupados = new Set<number>()
  const entrevistas: Entrevista[] = emJogo
    .slice(0, AGENDA.length)
    .map((c, i) => {
      const [dias, horario, minutos] = AGENDA[i]
      let dia = proximoDiaUtil(hoje + Math.max(dias, 1) * DIA)
      while (ocupados.has(dia)) dia = proximoDiaUtil(dia + DIA)
      ocupados.add(dia)
      return { id: `e${i}`, candidaturaId: c.id, titulo: TITULOS[c.etapa] ?? '', inicio: dia + horario * HORA, minutos }
    })
    .sort((a, b) => a.inicio - b.inicio)

  const fila: Vaga[] = Array.from({ length: 18 }, (_, i) => {
    const [cargo, palavras] = um(CARGOS)
    return {
      id: `v${i}`,
      empresa: EMPRESAS[(i * 7 + 3) % EMPRESAS.length],
      cargo,
      plataforma: um(PLATAFORMAS),
      aderencia: Math.max(5, 10 - Math.floor(i / 3)),
      salario: um(SALARIOS),
      motivo: um(MOTIVOS),
      palavras,
    }
  })

  const pendencias: Pendencia[] = [
    { id: 'p0', empresa: 'Tacto', cargo: 'AI Engineer', plataforma: 'Lever', respostas: 9 },
    { id: 'p1', empresa: 'Boreal', cargo: 'Backend Engineer', plataforma: 'Lever', respostas: 7 },
    { id: 'p2', empresa: 'Kivo', cargo: 'Software Engineer', plataforma: 'Greenhouse', respostas: 11 },
  ]

  return { candidaturas, entrevistas, fila, pendencias }
}
