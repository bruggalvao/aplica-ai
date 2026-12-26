/** O arraste do cartão, em pixels e pixels por segundo. */
const DISTANCIA = 110
const RAPIDO = 500
/** Um gesto rápido mais curto que isto é um toque que escorregou. Daqui para a frente soltar o dedo também não abre a vaga. */
export const ARRASTOU = 40
/** Perto da borda, o gesto é o "voltar" do celular. */
const BORDA = 24

type Gesto = { deslocamento: number; velocidade: number /** O dedo não chegou a soltar o cartão. */; cancelado: boolean }

/** O que fazer quando o cartão é solto. Para a direita os números são positivos. */
export function decidirGesto({ deslocamento, velocidade, cancelado }: Gesto): 'favoritar' | 'descartar' | 'nada' {
  const lado = Math.sign(deslocamento)
  const distancia = Math.abs(deslocamento)
  const paraFora = velocidade * lado
  // Voltando depressa, a pessoa desistiu.
  if (cancelado || paraFora <= -RAPIDO) return 'nada'
  if (distancia < DISTANCIA && (distancia < ARRASTOU || paraFora < RAPIDO)) return 'nada'
  return lado > 0 ? 'favoritar' : 'descartar'
}

export const longeDaBorda = (x: number, larguraDaTela: number) => x >= BORDA && x <= larguraDaTela - BORDA
