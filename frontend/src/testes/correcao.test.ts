import { type Candidatura, useCandidaturas } from '@/estado/candidaturas'
import { corrigirMarca } from '@/estado/correcao'
import { useLoja } from '@/estado/loja'
import { avisarMarcada, marcarCandidatura } from '@/estado/marcas'
import { usePergunta } from '@/estado/pergunta'
import { type Conta, useSessao } from '@/estado/sessao'
import { useVagas, type VagaCompleta, visiveis } from '@/estado/vagas'
import { candidatura, emEntrevista, guardada, idCand, listar, pagina } from './dados-de-candidaturas'
import { completa, idDe, lista, vaga } from './dados-de-vagas'

let conta = 0
const modelo: Conta = { id: '', email: 'ana@exemplo.com', dono: false, criada_em: '2026-12-14T00:00:00Z' }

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

const VER_VAGA = `GET /v1/jobs/${idDe(1)}`
const MARCAR = `PUT /v1/jobs/${idDe(1)}/application`
const APAGAR = `DELETE /v1/jobs/${idDe(1)}/application`
const VER = `GET /v1/applications/${idCand(1)}`
const ENTREVISTAS = `${VER}/interviews`
const daVaga1 = { vaga: guardada(1, { id: idDe(1) }) }
const recem = (mais: Partial<Candidatura> = {}) => candidatura(1, { ...daVaga1, ...mais })
const entrevista = (mais: object = {}) => ({ id: 'e1', candidaturaId: idCand(1), titulo: 'RH', cancelada: false, ...mais })
const comCandidatura = (mais: Partial<VagaCompleta> = {}) => completa(1, { candidatura: { id: idCand(1), etapa: 'enviada' }, ...mais })

const apagou = () => feitos.filter((p) => p.startsWith('DELETE'))
const aviso = () => useLoja.getState().aviso
const pergunta = () => usePergunta.getState().pergunta
const naTela = () => visiveis().map(({ id }) => id)
const totais = () => useVagas.getState().totais
const TOTAIS = { todas: 23, novas: 6, favoritas: 3, com_nota: 4 }
const LISTA = 'GET /v1/jobs?filtro='

async function comLista(primeira = vaga(1, { nova: true, favorita: true })) {
  void useVagas.getState().buscar()
  await responder(`${LISTA}todas`, 200, lista([primeira, vaga(2), vaga(3)], 23, true))
  for (const [filtro, total] of [
    ['novas', 6],
    ['favoritas', 3],
    ['com_nota', 4],
  ] as const)
    await responder(`${LISTA}${filtro}&limite=1`, 200, lista([], total))
  feitos.length = 0
}
async function comGrupos(enviadas: Candidatura[], entrevistas: Candidatura[] = []) {
  void useCandidaturas.getState().buscar('enviada')
  void useCandidaturas.getState().buscar('entrevista')
  await responder(`GET ${listar('enviada')}`, 200, pagina(enviadas))
  await responder(`GET ${listar('entrevista')}`, 200, pagina(entrevistas))
  feitos.length = 0
}

beforeEach(() => {
  useSessao.setState({ situacao: 'dentro', conta: null })
  useVagas.getState().esquecer()
  useCandidaturas.getState().esquecer()
  usePergunta.setState({ pergunta: null })
  useLoja.setState(useLoja.getInitialState(), true)
  noAr = []
  feitos.length = 0
  useSessao.setState({ situacao: 'dentro', conta: { ...modelo, id: String(++conta) } })
  vi.stubGlobal('fetch', buscar)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('marcar que se candidatou', () => {
  it('a vaga só sai da lista e dos números quando a API confirma', async () => {
    await comLista()
    const marcando = marcarCandidatura(idDe(1))
    expect(naTela()).toHaveLength(3)
    await responder(MARCAR, 204)
    expect(await marcando).toBeNull()
    expect(naTela()).toEqual([idDe(2), idDe(3)])
    expect(totais()).toEqual({ todas: 22, novas: 5, favoritas: 2, com_nota: 4 })
    expect(feitos).toEqual([MARCAR])
  })
  it.each([
    [500, 'Não deu para salvar. Tente de novo.', 3],
    [404, 'Esta vaga não existe mais.', 2],
  ])('na recusa %i, diz o que houve', async (status, texto, ficam) => {
    await comLista()
    const marcando = marcarCandidatura(idDe(1))
    await responder(MARCAR, status, {})
    expect(await marcando).toBe(texto)
    expect(naTela()).toHaveLength(ficam)
  })
  it('a sessão acabou: quem avisa é a sessão', async () => {
    await comLista()
    const marcando = marcarCandidatura(idDe(1))
    await responder(MARCAR, 401, {})
    expect(await marcando).toBeUndefined()
    expect(naTela()).toHaveLength(3)
  })
  it('sem internet, nenhum pedido sai', async () => {
    await comLista()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(await marcarCandidatura(idDe(1))).toBe('Você está sem internet. Nada mudou.')
    expect(feitos).toEqual([])
  })
  it('sem resposta, mas a API gravou: é sucesso', async () => {
    await comLista()
    const marcando = marcarCandidatura(idDe(1))
    await semResposta(MARCAR)
    await responder(VER_VAGA, 200, comCandidatura())
    expect(await marcando).toBeNull()
    expect(naTela()).toHaveLength(2)
  })
  it.each([
    ['a API não gravou', () => responder(VER_VAGA, 200, completa(1))],
    ['a leitura também falhou', () => semResposta(VER_VAGA)],
  ])('sem resposta, e %s: não diz que marcou', async (_, ler) => {
    await comLista()
    const marcando = marcarCandidatura(idDe(1))
    await semResposta(MARCAR)
    await ler()
    expect(await marcando).toBe('Não deu para confirmar. Tente de novo.')
    expect(naTela()).toHaveLength(3)
  })
  it.each(['ao marcar', 'ao reler'])('a conta trocada %s não recebe nada da anterior', async (quando) => {
    const marcando = marcarCandidatura(idDe(1))
    if (quando === 'ao reler') await semResposta(MARCAR)
    useSessao.setState({ conta: { ...modelo, id: 'bia' } })
    await comLista()
    if (quando === 'ao reler') await responder(VER_VAGA, 200, comCandidatura())
    else await responder(MARCAR, 204)
    expect(await marcando).toBeUndefined()
    expect(naTela()).toHaveLength(3)
    expect(totais()).toEqual(TOTAIS)
  })
  it('a lista e os grupos pedidos no meio são lidos de novo depois de gravar', async () => {
    void marcarCandidatura(idDe(1))
    void useVagas.getState().contarNovas()
    void useCandidaturas.getState().buscar('enviada')
    await Promise.resolve()
    expect(feitos).toEqual([MARCAR])
    await responder(MARCAR, 204)
    expect(feitos).toEqual([MARCAR, `${LISTA}novas&limite=1`, `GET ${listar('enviada')}`])
  })
})

describe('corrigir a marca, pela candidatura aberta', () => {
  /** Toca em "Não me candidatei", e a conferência volta com isto. */
  async function conferir(lida: Candidatura, entrevistas: object[] = []) {
    const aoApagar = vi.fn()
    const corrigindo = corrigirMarca({ candidatura: idCand(1) }, { aoApagar })
    // As duas leituras saem juntas.
    expect(feitos).toEqual([VER, ENTREVISTAS])
    await responder(VER, 200, lida)
    await responder(ENTREVISTAS, 200, entrevistas)
    return { corrigindo, aoApagar }
  }

  /** Toca em "Apagar candidatura": a janela pode ter ficado aberta por minutos, então lê de novo antes de apagar. */
  async function confirmar(lida: Candidatura, entrevistas: object[] = []) {
    const apagando = pergunta()?.apagar()
    expect(apagou()).toEqual([])
    await responder(VER, 200, lida)
    expect(apagou()).toEqual([])
    await responder(ENTREVISTAS, 200, entrevistas)
    return apagando && { espera: apagando }
  }

  it('sem nada a perder, apaga direto: a vaga volta para Vagas e a candidatura sai', async () => {
    await comGrupos([recem(), candidatura(2)])
    const { corrigindo, aoApagar } = await conferir(recem())
    expect(pergunta()).toBeNull()
    expect(apagou()).toEqual([APAGAR])
    expect(aoApagar).not.toHaveBeenCalled()
    await responder(APAGAR, 204)
    expect(await corrigindo).toBeNull()
    expect(useCandidaturas.getState().enviada).toMatchObject({ total: 1, itens: [{ cargo: 'Cargo 2' }] })
    expect(aviso()).toEqual({ texto: 'A vaga voltou para Vagas' })
    expect(aoApagar).toHaveBeenCalledTimes(1)
    // Os números de Vagas são pedidos de novo.
    expect(feitos.filter((p) => p.startsWith(LISTA))).toHaveLength(4)
  })

  describe('com algo a perder, nenhum DELETE sai antes da confirmação', () => {
    it.each<[string, Candidatura, object[], string[]]>([
      ['a etapa', emEntrevista(1, daVaga1), [], ['A marca de entrevista']],
      [
        'o histórico, mesmo de volta em enviada',
        recem({ historico: [...emEntrevista(1).historico, { etapa: 'enviada', em: 3 }] }),
        [],
        ['A marca de entrevista'],
      ],
      ['outra etapa', recem({ etapa: 'tecnica' }), [], ['As etapas marcadas']],
      ['as anotações', recem({ notas: 'Falar com a Lia' }), [], ['Suas anotações']],
      ['uma entrevista', recem(), [entrevista()], ['1 entrevista marcada']],
      ['uma entrevista cancelada', recem(), [entrevista({ cancelada: true })], ['1 entrevista marcada']],
      [
        'tudo',
        emEntrevista(1, { ...daVaga1, notas: 'x' }),
        [entrevista(), entrevista()],
        ['A marca de entrevista', 'Suas anotações', '2 entrevistas marcadas'],
      ],
    ])('%s', async (_, lida, entrevistas, itens) => {
      await comGrupos([recem()])
      const { corrigindo, aoApagar } = await conferir(lida, entrevistas)
      expect(await corrigindo).toBeNull()
      expect(pergunta()).toMatchObject({ cargo: 'Cargo 1', empresa: 'Empresa 1', itens })
      expect(apagou()).toEqual([])
      expect(aoApagar).not.toHaveBeenCalled()
      expect(aviso()).toBeNull()

      const apagando = await confirmar(lida, entrevistas)
      expect(apagou()).toEqual([APAGAR])
      await responder(APAGAR, 204)
      expect(await apagando?.espera).toBeNull()
      // Quem conclui é a janela, depois de fechar: antes disso o foco não sai dela.
      expect(aoApagar).not.toHaveBeenCalled()
      pergunta()?.concluir()
      expect(aoApagar).toHaveBeenCalledTimes(1)
      expect(aviso()?.texto).toBe('A vaga voltou para Vagas')
    })
  })

  it.each<[string, () => Promise<void>, () => Promise<void>]>([
    ['a candidatura falhou', () => responder(VER, 500, {}), () => responder(ENTREVISTAS, 200, [])],
    ['a candidatura não respondeu', () => semResposta(VER), () => responder(ENTREVISTAS, 200, [])],
    ['as entrevistas falharam', () => responder(VER, 200, recem()), () => responder(ENTREVISTAS, 500, {})],
    ['as entrevistas não responderam', () => responder(VER, 200, recem()), () => semResposta(ENTREVISTAS)],
    ['as entrevistas vieram em outro formato', () => responder(VER, 200, recem()), () => responder(ENTREVISTAS, 200, {})],
  ])('%s: nada é apagado', async (_, ler, lerEntrevistas) => {
    const corrigindo = corrigirMarca({ candidatura: idCand(1) })
    await ler()
    await lerEntrevistas()
    expect(await corrigindo).toBe('Não deu para conferir esta candidatura. Nada mudou.')
    expect(pergunta()).toBeNull()
    expect(apagou()).toEqual([])
  })
  it('a candidatura que já não existe sai da tela, sem apagar nada', async () => {
    await comGrupos([recem()])
    const corrigindo = corrigirMarca({ candidatura: idCand(1) })
    await responder(VER, 404, {})
    await responder(ENTREVISTAS, 404, {})
    expect(await corrigindo).toBe('Esta candidatura não existe mais.')
    expect(useCandidaturas.getState().enviada.total).toBe(0)
    expect(apagou()).toEqual([])
  })
  it.each([[recem({ vaga: guardada(1) })], [recem({ vaga: null })]])('a vaga que saiu do banco não dá para corrigir', async (lida) => {
    const { corrigindo } = await conferir(lida)
    expect(await corrigindo).toBe('A vaga original não existe mais, então não dá para corrigir a marca.')
    expect(apagou()).toEqual([])
  })
  it('sem internet, nenhum pedido sai, nem na confirmação', async () => {
    const rede = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(await corrigirMarca({ candidatura: idCand(1) })).toBe('Você está sem internet. Nada mudou.')
    expect(feitos).toEqual([])
    rede.mockReturnValue(true)
    await conferir(emEntrevista(1, daVaga1))
    rede.mockReturnValue(false)
    expect(await pergunta()?.apagar()).toBe('Você está sem internet. Nada mudou.')
    expect(apagou()).toEqual([])
  })
  it('a API recusou: diz que não deu e não tira nada da tela', async () => {
    await comGrupos([recem()])
    const { corrigindo, aoApagar } = await conferir(recem())
    await responder(APAGAR, 500, {})
    expect(await corrigindo).toBe('Não deu para corrigir. Tente de novo.')
    expect(useCandidaturas.getState().enviada.total).toBe(1)
    expect(aoApagar).not.toHaveBeenCalled()
  })
  it('sem resposta, mas a API apagou: é sucesso', async () => {
    const { corrigindo, aoApagar } = await conferir(recem())
    await semResposta(APAGAR)
    await responder(VER_VAGA, 200, completa(1))
    expect(await corrigindo).toBeNull()
    expect(aoApagar).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['ela continua lá', () => responder(VER_VAGA, 200, comCandidatura())],
    ['a leitura também falhou', () => semResposta(VER_VAGA)],
  ])('sem resposta, e %s: mantém tudo e não apaga de novo', async (_, ler) => {
    await comGrupos([recem()])
    const { corrigindo, aoApagar } = await conferir(recem())
    await semResposta(APAGAR)
    await ler()
    expect(await corrigindo).toBe('Não deu para corrigir. Tente de novo.')
    expect(useCandidaturas.getState().enviada.total).toBe(1)
    expect(aoApagar).not.toHaveBeenCalled()
    expect(apagou()).toHaveLength(1)
  })
  it.each(['nas leituras', 'na confirmação'])('a conta trocou %s: nada é apagado, e a pergunta some', async (quando) => {
    if (quando === 'na confirmação') await conferir(emEntrevista(1, daVaga1))
    const corrigindo = quando === 'nas leituras' ? corrigirMarca({ candidatura: idCand(1) }) : null
    useSessao.setState({ conta: { ...modelo, id: 'bia' } })
    if (corrigindo) {
      await responder(VER, 200, recem())
      await responder(ENTREVISTAS, 200, [])
      await corrigindo
    }
    expect(pergunta()).toBeNull()
    expect(apagou()).toEqual([])
  })
  it('mudou com a janela aberta: mostra o que some agora, e só apaga se a pessoa confirmar de novo', async () => {
    await conferir(emEntrevista(1, daVaga1))
    const mudou = emEntrevista(1, { ...daVaga1, notas: 'Escrita no outro aparelho' })
    const primeira = await confirmar(mudou)
    expect(await primeira?.espera).toBe('Esta candidatura mudou. Confira a lista de novo.')
    expect(pergunta()?.itens).toEqual(['A marca de entrevista', 'Suas anotações'])
    expect(apagou()).toEqual([])
    const segunda = await confirmar(mudou)
    expect(apagou()).toEqual([APAGAR])
    await responder(APAGAR, 204)
    expect(await segunda?.espera).toBeNull()
  })
  it.each([
    ['falha', () => responder(ENTREVISTAS, 500, {})],
    ['não responde', () => semResposta(ENTREVISTAS)],
  ])('se a leitura da confirmação %s, nada é apagado', async (_, ler) => {
    await conferir(emEntrevista(1, daVaga1))
    const apagando = pergunta()?.apagar()
    await responder(VER, 200, emEntrevista(1, daVaga1))
    await ler()
    expect(await apagando).toBe('Não deu para conferir esta candidatura. Nada mudou.')
    expect(apagou()).toEqual([])
  })
  it.each([
    ['204', () => responder(APAGAR, 204)],
    ['sem resposta', () => semResposta(APAGAR)],
  ])('a conta trocou com o DELETE no ar (%s): quem entrou não vê nada disso', async (_, chegar) => {
    await comGrupos([], [emEntrevista(1, daVaga1)])
    const { aoApagar } = await conferir(emEntrevista(1, daVaga1))
    const apagando = await confirmar(emEntrevista(1, daVaga1))
    useSessao.setState({ conta: { ...modelo, id: 'bia' } })
    feitos.length = 0
    await chegar()
    expect(await apagando?.espera).toBeUndefined()
    expect(feitos).toEqual([])
    expect(aviso()).toBeNull()
    expect(pergunta()).toBeNull()
    expect(aoApagar).not.toHaveBeenCalled()
  })
  it('com a vaga ainda na memória de Vagas, os números também são pedidos de novo', async () => {
    await comLista()
    await conferir(recem())
    await responder(APAGAR, 204)
    expect(feitos.filter((p) => p.startsWith(LISTA))).toHaveLength(4)
  })
  it.each([
    ['ao conferir', () => responder(VER, 401, {})],
    [
      'ao apagar',
      async () => {
        await responder(VER, 200, recem())
        await responder(ENTREVISTAS, 200, [])
        await responder(APAGAR, 401, {})
      },
    ],
  ])('a sessão acabou %s: quem avisa é a sessão', async (quando, chegar) => {
    const corrigindo = corrigirMarca({ candidatura: idCand(1) })
    await chegar()
    if (quando === 'ao conferir') await responder(ENTREVISTAS, 401, {})
    expect(await corrigindo).toBeUndefined()
    expect(pergunta()).toBeNull()
    expect(aviso()).toBeNull()
  })
  it('a que avançou em outro aparelho também fica certa na tela', async () => {
    await comGrupos([recem()])
    await conferir(emEntrevista(1, daVaga1))
    expect(useCandidaturas.getState().enviada.total).toBe(0)
    expect(useCandidaturas.getState().entrevista.total).toBe(1)
  })
})

describe('"Desfazer" depois de marcar', () => {
  async function marcada() {
    await comLista()
    void marcarCandidatura(idDe(1))
    await responder(MARCAR, 204)
    const aoDesfazer = vi.fn()
    avisarMarcada(idDe(1), { focar: true, aoDesfazer })
    expect(aviso()).toMatchObject({ texto: 'Vaga em Candidaturas', focar: true })
    feitos.length = 0
    return aoDesfazer
  }
  it('confere e devolve a vaga ao mesmo lugar, com os números', async () => {
    const aoDesfazer = await marcada()
    aviso()?.desfazer?.()
    await responder(VER_VAGA, 200, comCandidatura())
    await responder(VER, 200, recem())
    await responder(ENTREVISTAS, 200, [])
    expect(aoDesfazer).not.toHaveBeenCalled()
    await responder(APAGAR, 204)
    expect(aoDesfazer).toHaveBeenCalledTimes(1)
    expect(naTela()).toEqual([idDe(1), idDe(2), idDe(3)])
    expect(totais()).toEqual(TOTAIS)
    expect(aviso()).toEqual({ texto: 'A vaga voltou para Vagas' })
    expect(feitos).toEqual([VER_VAGA, VER, ENTREVISTAS, APAGAR])
  })
  it('se avançou nesse meio tempo, pergunta antes', async () => {
    await marcada()
    aviso()?.desfazer?.()
    await responder(VER_VAGA, 200, comCandidatura())
    await responder(VER, 200, emEntrevista(1, daVaga1))
    await responder(ENTREVISTAS, 200, [])
    expect(pergunta()?.itens).toEqual(['A marca de entrevista'])
    expect(apagou()).toEqual([])
  })
  it('já corrigida em outro aparelho: a vaga volta, sem apagar nada', async () => {
    const aoDesfazer = await marcada()
    aviso()?.desfazer?.()
    await responder(VER_VAGA, 200, completa(1))
    expect(naTela()).toHaveLength(3)
    expect(aoDesfazer).toHaveBeenCalledTimes(1)
    expect(apagou()).toEqual([])
  })
  it('se não der para conferir, nada é apagado, e o aviso deixa tentar de novo', async () => {
    await marcada()
    aviso()?.desfazer?.()
    await responder(VER_VAGA, 500, {})
    expect(aviso()).toMatchObject({ texto: 'Não deu para conferir esta candidatura. Nada mudou.', erro: true })
    expect(naTela()).toHaveLength(2)
    expect(feitos).toEqual([VER_VAGA])
    aviso()?.desfazer?.()
    expect(feitos).toEqual([VER_VAGA, VER_VAGA])
  })
})
