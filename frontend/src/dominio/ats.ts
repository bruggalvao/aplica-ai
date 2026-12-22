import { normalizar } from './funil'

export type Criterio = { id: string; nome: string; pontos: number; maximo: number; dica: string }
export type Lacuna = { palavra: string; vagas: number; parte: number }
export type AnaliseAts = { nota: number; criterios: Criterio[]; lacunas: Lacuna[]; presentes: Lacuna[]; vazio: boolean }

const PESO = { contato: 10, secoes: 20, palavras: 35, resultados: 20, tamanho: 5, leitura: 10 } as const
const PALAVRAS_MINIMAS = 250
const PALAVRAS_MAXIMAS = 1000
const META_BULLETS_COM_NUMERO = 0.5

const SECOES: [string, RegExp][] = [
  ['Resumo', /\b(resumo|summary|perfil|profile|sobre|about)\b/],
  ['Experiência', /\b(experiencia|experience|employment)\b/],
  ['Formação', /\b(formacao|educacao|education)\b/],
  ['Habilidades', /\b(habilidades|competencias|skills|tecnologias)\b/],
]

const semComentarios = (tex: string) => tex.replace(/(^|[^\\])%.*$/gm, '$1')

export function texParaTexto(tex: string): string {
  const corpo = semComentarios(tex)
  const inicio = corpo.indexOf('\\begin{document}')
  return (inicio >= 0 ? corpo.slice(inicio) : corpo)
    .replace(/\\(begin|end)\{[^}]*\}(\[[^\]]*\])?/g, ' ')
    .replace(/\\([%&$#_])/g, '$1')
    .replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?/g, ' ')
    .replace(/[{}~\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function contemPalavra(textoNormalizado: string, palavra: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${escapar(normalizar(palavra))}(?![a-z0-9+#])`).test(textoNormalizado)
}

export function demandaDePalavras(vagas: { palavras: string[] }[]): Lacuna[] {
  const contagem = new Map<string, number>()
  for (const { palavras } of vagas) for (const palavra of palavras) contagem.set(palavra, (contagem.get(palavra) ?? 0) + 1)
  return [...contagem].map(([palavra, total]) => ({ palavra, vagas: total, parte: total / vagas.length })).sort((a, b) => b.vagas - a.vagas)
}

export function analisarAts(tex: string, demanda: Lacuna[]): AnaliseAts {
  const texto = texParaTexto(tex)
  if (texto === '') return { nota: 0, criterios: [], lacunas: demanda, presentes: [], vazio: true }

  const limpo = semComentarios(tex)
  const normal = normalizar(texto)

  const contatos = [/[\w.+-]+@[\w-]+\.[\w.]+/.test(texto), /\+?\d[\d\s().-]{8,}\d/.test(texto), /linkedin\.com|github\.com/.test(normalizar(limpo))]
  const faltaContato = ['e-mail', 'telefone', 'LinkedIn ou GitHub'].filter((_, i) => !contatos[i])

  const titulos = normalizar([...limpo.matchAll(/\\(?:section|subsection|cvsection)\*?\{([^}]*)\}/g)].map((m) => m[1]).join(' | '))
  const faltaSecao = SECOES.filter(([, padrao]) => !padrao.test(titulos)).map(([nome]) => nome)

  const presentes = demanda.filter(({ palavra }) => contemPalavra(normal, palavra))
  const lacunas = demanda.filter((item) => !presentes.includes(item))
  const pedidoTotal = demanda.reduce((soma, { vagas }) => soma + vagas, 0)
  const pedidoCoberto = presentes.reduce((soma, { vagas }) => soma + vagas, 0)
  const cobertura = pedidoTotal === 0 ? 1 : pedidoCoberto / pedidoTotal

  const bullets = limpo
    .split(/\\(?:item|resumeItem)\b/)
    .slice(1)
    .map((trecho) => texParaTexto(trecho.split(/\\end\{/)[0]))
  const comNumero = bullets.filter((bullet) => /\d/.test(bullet)).length
  const parteComNumero = bullets.length === 0 ? 0 : comNumero / bullets.length

  const total = texto.split(' ').length
  const tamanhoBom = total >= PALAVRAS_MINIMAS && total <= PALAVRAS_MAXIMAS

  const problemas = [
    /\\includegraphics/.test(limpo) && 'tire a imagem',
    /\\begin\{(multicols|paracol|minipage)\}/.test(limpo) && 'use uma coluna só',
    !/glyphtounicode|fontspec|cmap/.test(limpo) && 'adicione \\input{glyphtounicode} para o robô copiar o texto certo',
  ].filter((p): p is string => Boolean(p))

  const criterios: Criterio[] = [
    {
      id: 'palavras',
      nome: 'Palavras que as vagas pedem',
      maximo: PESO.palavras,
      pontos: Math.round(PESO.palavras * cobertura),
      dica:
        lacunas.length === 0
          ? 'Cobre tudo o que suas vagas pedem.'
          : `Faltam: ${lacunas
              .slice(0, 3)
              .map((l) => l.palavra)
              .join(', ')}. Só coloque o que for verdade.`,
    },
    {
      id: 'secoes',
      nome: 'Seções com nome padrão',
      maximo: PESO.secoes,
      pontos: Math.round((PESO.secoes * (SECOES.length - faltaSecao.length)) / SECOES.length),
      dica: faltaSecao.length === 0 ? 'Todas as seções foram achadas.' : `Crie a seção: ${faltaSecao.join(', ')}.`,
    },
    {
      id: 'resultados',
      nome: 'Resultados com número',
      maximo: PESO.resultados,
      pontos: Math.round(PESO.resultados * Math.min(1, parteComNumero / META_BULLETS_COM_NUMERO)),
      dica: bullets.length === 0 ? 'Use \\item para listar o que você fez.' : `${comNumero} de ${bullets.length} itens têm número. Mire em metade ou mais.`,
    },
    {
      id: 'contato',
      nome: 'Contato fácil de achar',
      maximo: PESO.contato,
      pontos: Math.round((PESO.contato * (contatos.length - faltaContato.length)) / contatos.length),
      dica: faltaContato.length === 0 ? 'E-mail, telefone e links no lugar.' : `Falta: ${faltaContato.join(', ')}.`,
    },
    {
      id: 'leitura',
      nome: 'Arquivo fácil de ler',
      maximo: PESO.leitura,
      pontos: Math.max(0, PESO.leitura - problemas.length * 4),
      dica: problemas.length === 0 ? 'Nada atrapalha a leitura.' : `Para melhorar: ${problemas.join('; ')}.`,
    },
    {
      id: 'tamanho',
      nome: 'Tamanho',
      maximo: PESO.tamanho,
      pontos: tamanhoBom ? PESO.tamanho : 0,
      dica: `${total} palavras. O bom fica entre ${PALAVRAS_MINIMAS} e ${PALAVRAS_MAXIMAS}.`,
    },
  ]

  return { nota: criterios.reduce((soma, c) => soma + c.pontos, 0), criterios, lacunas, presentes, vazio: false }
}

export const faixaDaNota = (nota: number) => (nota >= 80 ? 'Passa bem' : nota >= 60 ? 'Passa raspando' : 'Precisa de ajuste')
