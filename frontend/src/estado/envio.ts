import { useEffect, useState } from 'react'
import type { Recusa, Resposta } from './acesso'

export const TAMANHO_MINIMO_DA_SENHA = 8
const SENHA_CURTA = 'Use 8 caracteres ou mais.'

/** O texto da API só aparece em 401 e 429; nos outros erros, ele pode falar de coisa que o app não mostra. */
export const textoDaRecusa = ({ status, detalhe }: Recusa) =>
  (status === 401 || status === 429) && detalhe ? detalhe : 'Algo deu errado. Tente de novo em instantes.'

/** Trava pelo tempo que a API pediu. */
export function useEspera(inicial = 0) {
  const [segundos, setSegundos] = useState(inicial)
  useEffect(() => {
    if (!segundos) return
    const fim = setTimeout(() => setSegundos(0), segundos * 1000)
    return () => clearTimeout(fim)
  }, [segundos])
  return [segundos > 0, setSegundos] as const
}

type Textos = { semInternet: string; semResposta: string; campos: readonly string[] }

/** O envio de um formulário com senha: trava, avisa e põe cada erro no seu lugar. */
export function useEnvio({ semInternet, semResposta, campos }: Textos) {
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [esperando, esperar] = useEspera()

  function mostrar(recusa: Recusa) {
    const nosCampos = recusa.status === 422 ? recusa.campos.filter(({ campo }) => campos.includes(campo)) : []
    if (nosCampos.length) return setErros(Object.fromEntries(nosCampos.map(({ campo, mensagem }) => [campo, mensagem])))
    setAviso(textoDaRecusa(recusa))
    if (recusa.status === 429) esperar(recusa.espera)
  }

  /** `null` quando nada foi enviado. */
  async function enviar<T>(senha: string, pedir: () => Promise<Resposta<T>>): Promise<Resposta<T> | null> {
    setAviso(null)
    setErros({})
    esperar(0)
    // Conta caracteres, não unidades de UTF-16: um emoji vale um.
    if ([...senha].length < TAMANHO_MINIMO_DA_SENHA) {
      setErros({ senha: SENHA_CURTA })
      return null
    }
    if (!navigator.onLine) {
      setAviso(semInternet)
      return null
    }
    setEnviando(true)
    const resposta = await pedir()
    // Com sucesso a tela troca: o botão segue travado até lá.
    if (resposta.tipo === 'ok') return resposta
    setEnviando(false)
    if (resposta.tipo === 'recusa') mostrar(resposta)
    else setAviso(semResposta)
    return resposta
  }

  return { enviar, aviso, erros, travado: enviando || esperando, destravar: () => esperar(0) }
}
