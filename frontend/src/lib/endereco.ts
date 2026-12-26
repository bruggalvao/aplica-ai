/** O endereço do site da vaga, ou `null` quando ele não é `http` nem `https`. Vem de fora: todo link de vaga passa por aqui. */
export function enderecoSeguro(url: string): string | null {
  try {
    const endereco = new URL(url)
    return endereco.protocol === 'http:' || endereco.protocol === 'https:' ? endereco.href : null
  } catch {
    return null
  }
}
