import { type Candidatura, type Grupo, useCandidaturas } from '@/estado/candidaturas'
import { voltarEtapa, virarEntrevista } from '@/estado/etapas'
import { useLoja } from '@/estado/loja'
import { comAMesmaConta, type Conta, useSessao } from '@/estado/sessao'
import { candidatura, EM, emEntrevista, guardada, idCand, listar, pagina, varias } from './dados-de-candidaturas'

const ana: Conta = { id: '1', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }
const bia: Conta = { ...ana, id: '2', email: 'bia@exemplo.com' }

type Pendente = { pedido: string; responder(resposta: Response | Error): Promise<void> }
let noAr: Pendente[] = []
const feitos: string[] = []

/** Todo pedido fica no ar até o teste responder: é a ordem das respostas que importa aqui. */
const buscar = vi.fn((url: string, opcoes?: RequestInit) => {
  const pedido = `${opcoes?.method ?? 'GET'} ${url}${opcoes?.body ? ` ${opcoes.body}` : ''}`
  feitos.push(pedido)
  return new Promise<Response>((resolver, recusar) => {
    noAr.push({
      pedido,
      async responder(resposta) {
        if (resposta instanceof Error) recusar(resposta)
        else resolver(resposta)
        await new Promise((pronto) => setTimeout(pronto))
      },
    })
  })
})
const tirar = (pedido: string) => {
  const qual = noAr.find((p) => p.pedido === pedido)
  if (!qual) throw new Error(`${pedido} não está no ar: ${noAr.map((p) => p.pedido).join(' | ')}`)
  noAr = noAr.filter((p) => p !== qual)
  return qual
}
const responder = (pedido: string, status: number, corpo?: unknown) =>
  tirar(pedido).responder(new Response(corpo === undefined ? null : JSON.stringify(corpo), { status }))
const semResposta = (pedido: string) => tirar(pedido).responder(new TypeError('rede'))

const ler = (grupo: Grupo, numero = 1) => `GET ${listar(grupo, numero)}`
const ver = (n: number) => `GET /v1/applications/${idCand(n)}`
const virar = (n: number) => `PATCH /v1/applications/${idCand(n)}/stage ${JSON.stringify({ etapa: 'entrevista', atualizadaEm: candidatura(n).atualizadaEm })}`
const voltar = (n: number) => `DELETE /v1/applications/${idCand(n)}/stages/${EM}`

const loja = () => useCandidaturas.getState()
const cargos = (grupo: Grupo) => loja()[grupo].itens.map(({ cargo }) => Number(cargo.slice(6)))
const totais = () => [loja().enviada.total, loja().entrevista.total]
const aviso = () => useLoja.getState().aviso
const ate = (de: number, fim: number) => Array.from({ length: fim - de + 1 }, (_, i) => de + i)

async function comGrupos(enviadas: Candidatura[], entrevistas: Candidatura[] = [], total = enviadas.length, totalDeEntrevistas = entrevistas.length) {
  void loja().buscar('enviada')
  void loja().buscar('entrevista')
  await responder(ler('enviada'), 200, pagina(enviadas, total))
  await responder(ler('entrevista'), 200, pagina(entrevistas, totalDeEntrevistas))
}
/** Marca a de número `n` e a API confirma. */
async function marcar(n: number) {
  void virarEntrevista(candidatura(n))
  await responder(virar(n), 200, emEntrevista(n))
}
const online = (sim: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(sim)

beforeEach(() => {
  loja().esquecer()
  noAr = []
  feitos.length = 0
  useLoja.setState(useLoja.getInitialState(), true)
  useSessao.setState({ situacao: 'dentro', conta: ana })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  // Mudar de etapa nunca apaga candidatura, anotação ou entrevista: só a etapa volta atrás. Quem apaga é `corrigirMarca`, em correcao.test.ts.
  for (const pedido of feitos) if (pedido.startsWith('DELETE')) expect(pedido).toMatch(/^DELETE \/v1\/applications\/[^/]+\/stages\/\d+$/)
})

describe('os dois grupos', () => {
  it('um que falha não esconde o outro', async () => {
    void loja().buscar('enviada')
    void loja().buscar('entrevista')
    await responder(ler('entrevista'), 500)
    await responder(ler('enviada'), 200, pagina(varias(1, 2)))
    expect(loja().entrevista).toMatchObject({ situacao: 'erro', itens: [] })
    expect(loja().enviada).toMatchObject({ situacao: 'pronta', total: 2 })
  })
  it('a resposta de um pedido antigo é descartada', async () => {
    void loja().buscar('enviada')
    void loja().buscar('enviada')
    const antiga = tirar(ler('enviada'))
    await responder(ler('enviada'), 200, pagina(varias(1, 3)))
    await antiga.responder(new Response(JSON.stringify(pagina(varias(1, 1)))))
    expect(cargos('enviada')).toEqual([1, 2, 3])
  })
  it('na recarga, o grupo fica até o novo chegar', async () => {
    await comGrupos(varias(1, 2))
    void loja().buscar('enviada')
    expect(loja().enviada).toMatchObject({ situacao: 'pronta', total: 2 })
  })
  it('a recarga que falha não deixa cartão nem número velho', async () => {
    await comGrupos(varias(1, 2))
    void loja().buscar('enviada')
    await responder(ler('enviada'), 500)
    expect(loja().enviada).toMatchObject({ situacao: 'erro', itens: [], total: 0 })
  })
  it('o grupo que falhou não ganha número só com o cartão que mudou', async () => {
    void loja().buscar('enviada')
    void loja().buscar('entrevista')
    await responder(ler('enviada'), 200, pagina(varias(1, 2)))
    await responder(ler('entrevista'), 500)
    await marcar(1)
    expect(cargos('enviada')).toEqual([2])
    expect(loja().entrevista).toMatchObject({ situacao: 'erro', itens: [], total: 0 })
  })
})

describe('"Mostrar mais" não pula nem repete, mesmo com cartões mudando de grupo', () => {
  it('sem mudança, pede a página seguinte', async () => {
    await comGrupos(varias(1, 20), [], 30)
    void loja().mostrarMais('enviada')
    await responder(ler('enviada', 2), 200, pagina(varias(21, 30), 30))
    expect(cargos('enviada')).toEqual(ate(1, 30))
    expect(loja().enviada.mais).toBe('parado')
  })
  it('depois de mover 1, a 21 subiu para a primeira página', async () => {
    await comGrupos(varias(1, 20), [], 30)
    await marcar(5)
    void loja().mostrarMais('enviada')
    await responder(ler('enviada', 1), 200, pagina([...varias(1, 4), ...varias(6, 21)], 29))
    expect(cargos('enviada')).toEqual([...ate(1, 4), ...ate(6, 21)])
    expect(totais()).toEqual([29, 1])
  })
  it('depois de mover as 20, começa da primeira página', async () => {
    await comGrupos(varias(1, 20), [], 30)
    for (const n of ate(1, 20)) await marcar(n)
    expect(totais()).toEqual([10, 20])
    void loja().mostrarMais('enviada')
    await responder(ler('enviada', 1), 200, pagina(varias(21, 30), 10))
    expect(cargos('enviada')).toEqual(ate(21, 30))
  })
  it('se a página só repete, pede a seguinte e, depois da última, a primeira', async () => {
    await comGrupos(varias(3, 22), [], 42)
    void loja().mostrarMais('enviada')
    await responder(ler('enviada', 2), 200, pagina(varias(3, 22), 42))
    await responder(ler('enviada', 3), 200, pagina([], 42))
    expect(loja().enviada.mais).toBe('carregando')
    await responder(ler('enviada', 1), 200, pagina(varias(1, 20), 42))
    // As que chegaram em outro aparelho entram no lugar delas, e não no fim.
    expect(cargos('enviada')).toEqual(ate(1, 22))
  })
  it('se nenhuma página traz novidade, para de oferecer mais', async () => {
    await comGrupos(varias(1, 20), [], 21)
    void loja().mostrarMais('enviada')
    for (const numero of [2, 1, 2]) await responder(ler('enviada', numero), 200, pagina(numero === 1 ? varias(1, 20) : [], 21))
    expect(loja().enviada).toMatchObject({ mais: 'parado', total: 20 })
    expect(noAr).toEqual([])
  })
  it('a falha mantém o grupo na tela, e dá para repetir', async () => {
    await comGrupos(varias(1, 20), [], 30)
    void loja().mostrarMais('enviada')
    await responder(ler('enviada', 2), 500)
    expect(loja().enviada).toMatchObject({ situacao: 'pronta', mais: 'erro' })
    expect(cargos('enviada')).toHaveLength(20)
    void loja().mostrarMais('enviada')
    await responder(ler('enviada', 2), 200, pagina(varias(21, 30), 30))
    expect(cargos('enviada')).toHaveLength(30)
  })
  it('dois toques pedem uma página só', async () => {
    await comGrupos(varias(1, 20), [], 30)
    void loja().mostrarMais('enviada')
    void loja().mostrarMais('enviada')
    expect(noAr.map((p) => p.pedido)).toEqual([ler('enviada', 2)])
  })
  it('a página que chega depois de uma recarga é descartada', async () => {
    await comGrupos(varias(1, 20), [], 30)
    void loja().mostrarMais('enviada')
    void loja().buscar('enviada')
    await responder(ler('enviada', 1), 200, pagina(varias(1, 3)))
    await responder(ler('enviada', 2), 200, pagina(varias(21, 30), 30))
    expect(cargos('enviada')).toEqual([1, 2, 3])
    expect(loja().enviada.total).toBe(3)
  })
  it('se um cartão muda de grupo com a página no ar, a página é pedida de novo', async () => {
    await comGrupos(varias(1, 20), [], 30)
    void loja().mostrarMais('enviada')
    await marcar(5)
    await responder(ler('enviada', 2), 200, pagina(varias(21, 30), 30))
    await responder(ler('enviada', 1), 200, pagina([...varias(1, 4), ...varias(6, 21)], 29))
    expect(cargos('enviada')).toEqual([...ate(1, 4), ...ate(6, 21)])
  })
})

describe('"Virou entrevista"', () => {
  it('só muda na tela depois que a API confirma', async () => {
    await comGrupos(varias(1, 3), [emEntrevista(9)])
    void virarEntrevista(candidatura(2))
    expect(cargos('enviada')).toEqual([1, 2, 3])
    expect(aviso()).toBeNull()
    await responder(virar(2), 200, emEntrevista(2))
    expect([cargos('enviada'), cargos('entrevista'), totais()]).toEqual([
      [1, 3],
      [2, 9],
      [2, 2],
    ])
    expect(aviso()).toMatchObject({ texto: 'Virou entrevista', desfazer: expect.any(Function) })
  })
  it('"Desfazer" tira a etapa que a API acabou de criar e devolve o cartão ao lugar', async () => {
    await comGrupos(varias(1, 3))
    await marcar(2)
    const aoVoltar = vi.fn()
    void virarEntrevista(candidatura(1), { aoVoltar })
    await responder(virar(1), 200, emEntrevista(1))
    aviso()?.desfazer?.()
    await responder(voltar(1), 200, candidatura(1))
    expect([cargos('enviada'), cargos('entrevista'), totais()]).toEqual([[1, 3], [2], [2, 1]])
    expect(aoVoltar).toHaveBeenCalledOnce()
  })
  it('se o lugar for depois do que está carregado, muda só o número, e "Desfazer" acerta os dois', async () => {
    const antigas = ate(1, 20).map((n) => emEntrevista(n))
    await comGrupos([candidatura(50)], antigas, 1, 30)
    await marcar(50)
    expect(cargos('entrevista')).toHaveLength(20)
    expect(totais()).toEqual([0, 31])
    aviso()?.desfazer?.()
    await responder(voltar(50), 200, candidatura(50))
    expect(totais()).toEqual([1, 30])
    expect(cargos('enviada')).toEqual([50])
  })
  it('a lista pedida antes da mudança não devolve o cartão ao grupo antigo', async () => {
    await comGrupos(varias(1, 2))
    void loja().buscar('enviada')
    await marcar(1)
    await responder(ler('enviada'), 200, pagina(varias(1, 2)))
    expect(cargos('enviada')).toEqual([2])
    await responder(ler('enviada'), 200, pagina([candidatura(2)]))
    expect(cargos('enviada')).toEqual([2])
  })
  it('a lista pedida durante a mudança espera a gravação terminar', async () => {
    await comGrupos(varias(1, 2))
    void virarEntrevista(candidatura(1))
    void loja().buscar('enviada')
    expect(noAr.map((p) => p.pedido)).toEqual([virar(1)])
    await responder(virar(1), 200, emEntrevista(1))
    await responder(ler('enviada'), 200, pagina([candidatura(2)]))
    expect(cargos('enviada')).toEqual([2])
  })
  it('sem internet, nada muda e nenhum pedido sai', async () => {
    await comGrupos(varias(1, 1))
    const antes = feitos.length
    online(false)
    await virarEntrevista(candidatura(1))
    expect(feitos).toHaveLength(antes)
    expect(aviso()).toMatchObject({ texto: 'Você está sem internet. Nada mudou.', erro: true })
    expect(cargos('enviada')).toEqual([1])
  })
  it('404: sai da tela e avisa', async () => {
    await comGrupos(varias(1, 2))
    void virarEntrevista(candidatura(1))
    await responder(virar(1), 404, {})
    expect([cargos('enviada'), totais()]).toEqual([[2], [1, 0]])
    expect(aviso()).toMatchObject({ texto: 'Esta candidatura não existe mais.', erro: true })
  })
  it('500: fica onde está e avisa', async () => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await responder(virar(1), 500, {})
    expect(cargos('enviada')).toEqual([1])
    expect(aviso()).toMatchObject({ texto: 'Não deu para marcar a entrevista. Tente de novo.', erro: true })
    expect(aviso()?.desfazer).toBeUndefined()
  })
})

describe('409 e sem resposta: a leitura diz o que aconteceu', () => {
  const falhar = { '409': () => responder(virar(1), 409, {}), 'sem resposta': () => semResposta(virar(1)) }
  it.each(['409', 'sem resposta'] as const)('%s, e já está em entrevista: segue como sucesso, com "Desfazer"', async (como) => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await falhar[como]()
    await responder(ver(1), 200, emEntrevista(1))
    expect(cargos('entrevista')).toEqual([1])
    expect(aviso()).toMatchObject({ texto: 'Virou entrevista', desfazer: expect.any(Function) })
  })
  it('409 porque virou entrevista e foi arquivada: sai da tela, sem dizer que deu certo', async () => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await responder(virar(1), 409, {})
    await responder(ver(1), 200, emEntrevista(1, { arquivada: true }))
    expect(totais()).toEqual([0, 0])
    expect(aviso()?.texto).toBe('Esta candidatura mudou em outro lugar. Confira e tente de novo.')
  })
  it('409 por outra mudança: o cartão se atualiza, e a segunda tentativa manda a versão nova', async () => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await responder(virar(1), 409, {})
    await responder(ver(1), 200, candidatura(1, { atualizadaEm: 77, cargo: 'Cargo 7' }))
    expect(aviso()).toMatchObject({ texto: 'Esta candidatura mudou em outro lugar. Confira e tente de novo.', erro: true })
    expect(cargos('enviada')).toEqual([7])
    void virarEntrevista(loja().enviada.itens[0] as Candidatura)
    expect(feitos.at(-1)).toContain('"atualizadaEm":77')
  })
  it.each([
    ['foi para uma etapa que a tela não mostra', candidatura(1, { etapa: 'recusada' })],
    ['foi arquivada', candidatura(1, { arquivada: true })],
  ])('409 porque %s: sai da tela', async (_, lida) => {
    await comGrupos(varias(1, 2))
    void virarEntrevista(candidatura(1))
    await responder(virar(1), 409, {})
    await responder(ver(1), 200, lida)
    expect([cargos('enviada'), totais()]).toEqual([[2], [1, 0]])
  })
  it.each([
    ['não mudou', () => responder(ver(1), 200, candidatura(1))],
    ['não deu para ler', () => semResposta(ver(1))],
  ])('sem resposta e %s: pede para tentar de novo', async (_, ler) => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await semResposta(virar(1))
    await ler()
    expect(cargos('enviada')).toEqual([1])
    expect(aviso()).toMatchObject({ texto: 'Não deu para confirmar. Tente de novo.', erro: true })
  })
  it('sem resposta, e outro aparelho mudou a etapa: avisa que mudou', async () => {
    await comGrupos(varias(1, 2))
    void virarEntrevista(candidatura(1))
    await semResposta(virar(1))
    await responder(ver(1), 200, candidatura(1, { etapa: 'recusada' }))
    expect(cargos('enviada')).toEqual([2])
    expect(aviso()?.texto).toBe('Esta candidatura mudou em outro lugar. Confira e tente de novo.')
  })
  it('a sessão acabou na leitura: não vira aviso', async () => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await semResposta(virar(1))
    await responder(ver(1), 401, {})
    expect(aviso()).toBeNull()
  })
  it('a leitura diz que não existe mais: sai da tela', async () => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await semResposta(virar(1))
    await responder(ver(1), 404, {})
    expect(totais()).toEqual([0, 0])
    expect(aviso()?.texto).toBe('Esta candidatura não existe mais.')
  })
})

it('se outro aparelho apagou e a tela já recarregou, "Desfazer" não tira do número de novo', async () => {
  await comGrupos(varias(1, 2))
  await marcar(1)
  await comGrupos([candidatura(2)], [emEntrevista(9)])
  aviso()?.desfazer?.()
  await responder(voltar(1), 404, {})
  await responder(ver(1), 404, {})
  expect([cargos('enviada'), totais()]).toEqual([[2], [1, 1]])
  expect(aviso()?.texto).toBe('Esta candidatura não existe mais.')
})

describe('"Ainda não é entrevista", na candidatura aberta', () => {
  async function comAberta() {
    await comGrupos(varias(2, 2), [emEntrevista(1)])
    void loja().abrir(idCand(1))
    await responder(ver(1), 200, emEntrevista(1, { vaga: guardada(1, { descricao: 'Como era no dia.' }) }))
  }
  it('tira só a última etapa, sem perguntar, e a aberta muda junto, com a descrição', async () => {
    await comAberta()
    const voltando = voltarEtapa(emEntrevista(1))
    await responder(voltar(1), 200, candidatura(1))
    expect(await voltando).toBe(true)
    expect(totais()).toEqual([2, 0])
    expect(loja().aberta?.candidatura).toMatchObject({ etapa: 'enviada', vaga: { descricao: 'Como era no dia.' } })
    expect(aviso()).toBeNull()
  })
  it('a falha avisa sem "Desfazer": o botão continua na tela', async () => {
    await comAberta()
    const voltando = voltarEtapa(emEntrevista(1))
    await responder(voltar(1), 500, {})
    expect(await voltando).toBe(false)
    expect(aviso()).toEqual({ texto: 'Não deu para corrigir. Tente de novo.', erro: true, desfazer: undefined })
    expect(totais()).toEqual([1, 1])
    expect(loja().aberta?.candidatura?.etapa).toBe('entrevista')
  })
  it('já corrigida em outro aparelho: a leitura diz, e não some da tela', async () => {
    await comAberta()
    const voltando = voltarEtapa(emEntrevista(1))
    await responder(voltar(1), 404, {})
    await responder(ver(1), 200, candidatura(1))
    expect(await voltando).toBe(true)
    expect(totais()).toEqual([2, 0])
    expect(loja().aberta?.candidatura?.etapa).toBe('enviada')
  })
})

describe('falha ao desfazer', () => {
  beforeEach(async () => {
    await comGrupos(varias(1, 1))
    await marcar(1)
    aviso()?.desfazer?.()
  })
  it.each([
    ['500', () => responder(voltar(1), 500, {}), 'Não deu para desfazer. Tente de novo.'],
    [
      'sem resposta',
      async () => {
        await semResposta(voltar(1))
        await responder(ver(1), 200, emEntrevista(1))
      },
      'Não deu para confirmar. Tente de novo.',
    ],
  ])('%s: continua em Entrevista, com "Desfazer" de novo', async (_, falhar, texto) => {
    await falhar()
    expect(cargos('entrevista')).toEqual([1])
    expect(aviso()).toMatchObject({ texto, erro: true })
    aviso()?.desfazer?.()
    await responder(voltar(1), 200, candidatura(1))
    expect([cargos('enviada'), totais()]).toEqual([[1], [1, 0]])
  })
  it('404 da etapa que outro aparelho já desfez: segue como sucesso', async () => {
    await responder(voltar(1), 404, {})
    await responder(ver(1), 200, candidatura(1))
    expect(cargos('enviada')).toEqual([1])
    expect(aviso()).toMatchObject({ texto: 'Virou entrevista' })
  })
  it('409 porque outra etapa entrou depois: avisa, sem oferecer "Desfazer"', async () => {
    await responder(voltar(1), 409, {})
    await responder(ver(1), 200, emEntrevista(1, { atualizadaEm: 99 }))
    expect(aviso()).toMatchObject({ texto: 'Esta candidatura mudou em outro lugar. Confira e tente de novo.', desfazer: undefined })
  })
  it('sem internet: nada muda, e "Desfazer" continua à mão', async () => {
    await responder(voltar(1), 500, {})
    online(false)
    const antes = feitos.length
    aviso()?.desfazer?.()
    expect(feitos).toHaveLength(antes)
    expect(aviso()).toMatchObject({ texto: 'Você está sem internet. Nada mudou.', desfazer: expect.any(Function) })
  })
})

describe('conta', () => {
  it('trocar de conta zera os grupos, a aberta e o aviso, e a resposta atrasada não entra', async () => {
    await comGrupos(varias(1, 2))
    await marcar(1)
    void loja().buscar('enviada')
    void comAMesmaConta(() => loja().abrir(idCand(2)))
    void virarEntrevista(candidatura(2))
    useSessao.setState({ conta: bia })
    expect(aviso()).toBeNull()
    await responder(ler('enviada'), 200, pagina(varias(1, 2)))
    await responder(ver(2), 200, candidatura(2))
    await responder(virar(2), 409, {})
    expect(loja()).toMatchObject({ enviada: { situacao: 'carregando', itens: [], total: 0 }, entrevista: { itens: [], total: 0 }, aberta: null })
    // Nada mais é pedido com o cookie de quem entrou.
    expect(noAr).toEqual([])
    expect(aviso()).toBeNull()
  })
  it('a lista que esperava uma gravação não é pedida com o cookie de quem entrou', async () => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    void loja().buscar('enviada')
    useSessao.setState({ conta: bia })
    await responder(virar(1), 200, emEntrevista(1))
    expect(noAr).toEqual([])
  })
  it('a sessão que acabou não vira aviso: quem resolve é a sessão', async () => {
    await comGrupos(varias(1, 1))
    void virarEntrevista(candidatura(1))
    await responder(virar(1), 401, {})
    expect(aviso()).toBeNull()
    expect(feitos.at(-1)).toBe('GET /v1/account')
  })
})

describe('candidatura aberta', () => {
  it('404: não existe, e o cartão sai do grupo', async () => {
    await comGrupos(varias(1, 2))
    void loja().abrir(idCand(1))
    await responder(ver(1), 404, {})
    expect(loja().aberta).toMatchObject({ situacao: 'nao-existe' })
    expect([cargos('enviada'), totais()]).toEqual([[2], [1, 0]])
  })
  it('a resposta de uma que já fechou é descartada', async () => {
    void loja().abrir(idCand(1))
    loja().fechar()
    await responder(ver(1), 200, candidatura(1))
    expect(loja().aberta).toBeNull()
  })
})
