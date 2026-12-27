const CHAVE = 'aplicaai:recarregou'
const UM_MINUTO = 60_000

/** Recarrega para buscar a versão nova, no máximo uma vez por minuto: com um arquivo quebrado de verdade, seria sem fim. */
export function recarregarUmaVez(recarregar = () => location.reload()) {
  try {
    if (Date.now() - Number(sessionStorage.getItem(CHAVE)) <= UM_MINUTO) return
    sessionStorage.setItem(CHAVE, String(Date.now()))
  } catch {
    // Sem onde guardar a hora, não há como evitar a volta sem fim.
    return
  }
  recarregar()
}
