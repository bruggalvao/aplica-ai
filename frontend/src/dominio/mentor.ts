import type { AnaliseAts } from './ats'
import { normalizar } from './funil'

export type Contexto = { ats: AnaliseAts; taxas: { label: string; value: number }[]; totalVagas: number }

const porcento = (parte: number) => `${Math.round(parte * 100)}%`
const lista = (itens: string[]) => new Intl.ListFormat('pt-BR').format(itens)

export const SUGESTOES = ['Quais são meus maiores gaps?', 'Como subo minha nota de ATS?', 'O que estudar primeiro?', 'Onde respondem mais?']

export function responderMentor(pergunta: string, { ats, taxas, totalVagas }: Contexto): string {
  if (ats.vazio) return 'Ainda não tenho seu currículo. Cole o código .tex na tela Perfil e eu comparo com as vagas.'
  const texto = normalizar(pergunta)
  const [primeira, ...outras] = ats.lacunas

  const citada = [...ats.lacunas, ...ats.presentes].find(({ palavra }) => texto.split(/[^a-z0-9+#.]+/).includes(normalizar(palavra)))
  if (citada) {
    const tem = ats.presentes.includes(citada)
    return `${citada.palavra} aparece em ${porcento(citada.parte)} das suas ${totalVagas} vagas. ${tem ? 'Já está no seu currículo. Deixe perto do topo, com um resultado em número.' : 'Não está no seu currículo. Se você já usou, escreva onde e o que entregou. Se não usou, um projeto pequeno resolve a conversa na entrevista.'}`
  }

  if (/\b(ats|nota|curriculo|score)\b/.test(texto)) {
    const piores = [...ats.criterios].filter((c) => c.pontos < c.maximo).sort((a, b) => b.maximo - b.pontos - (a.maximo - a.pontos))
    if (piores.length === 0) return `Sua nota é ${ats.nota}. Não achei nada para arrumar.`
    return `Sua nota é ${ats.nota} de 100. Comece por aqui:\n${piores
      .slice(0, 3)
      .map((c) => `• ${c.nome} (dá para ganhar ${c.maximo - c.pontos}): ${c.dica}`)
      .join('\n')}`
  }

  if (/\b(onde|plataforma|respondem|linkedin|gupy|site)\b/.test(texto)) {
    const [melhor, ...resto] = [...taxas].sort((a, b) => b.value - a.value)
    return `${melhor.label} responde mais: ${porcento(melhor.value)} das candidaturas passam para a triagem. A pior é ${resto[resto.length - 1].label}, com ${porcento(resto[resto.length - 1].value)}.`
  }

  if (!primeira) return 'Seu currículo já cobre tudo o que suas vagas pedem. Agora o ganho está em mostrar resultado com número.'

  if (/\b(estudar|estudo|aprender|primeiro|plano)\b/.test(texto)) {
    return `Comece por ${primeira.palavra}: ${porcento(primeira.parte)} das suas vagas pedem.${outras[0] ? ` Depois vá para ${outras[0].palavra} (${porcento(outras[0].parte)}).` : ''} Faça um projeto pequeno e publique. Aí ele pode entrar no currículo sem mentira.`
  }

  if (/\b(gap|gaps|falta|faltam|faltando|lacuna|lacunas|fraco|fracos|melhorar)\b/.test(texto)) {
    return `Comparei seu currículo com ${totalVagas} vagas. Seus maiores gaps:\n${ats.lacunas
      .slice(0, 4)
      .map((l) => `• ${l.palavra}: pedida em ${porcento(l.parte)} das vagas`)
      .join('\n')}\nJá você manda bem em ${lista(ats.presentes.slice(0, 3).map((l) => l.palavra))}.`
  }

  return 'Essa eu ainda não sei. Posso falar dos seus gaps, da nota de ATS, do que estudar primeiro ou de uma tecnologia (tente "e Kubernetes?").'
}
