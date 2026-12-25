import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Alerta } from '@/componentes/Acesso'
import { Avatar } from '@/componentes/ui/Avatar'
import { Painel } from '@/componentes/ui/Bloco'
import { Botao } from '@/componentes/ui/Botao'
import { Campo } from '@/componentes/ui/Campo'
import { MorphDialog } from '@/componentes/fluid/morph-dialog/MorphDialog'
import { Esqueleto } from '@/componentes/ui/Esqueleto'
import { pedir, type Recusa, type Resposta } from '@/estado/acesso'
import { type Convite, type ConviteNovo, type Pessoa, useConvidados } from '@/estado/convidados'
import { textoDaRecusa } from '@/estado/envio'
import { useLoja } from '@/estado/loja'
import { useSessao } from '@/estado/sessao'
import { diasEntre, hora } from '@/lib/datas'
import { focar } from '@/lib/focar'

const TEXTOS = {
  semInternetAoGerar: 'Sem internet. Nenhum convite foi gerado. Tente de novo quando a conexão voltar.',
  // Sem resposta, o convite pode ter sido criado: não afirme o contrário.
  semRespostaAoGerar: 'Não deu para confirmar. Se o convite aparecer na lista, gere de novo para receber o link.',
  semInternetAoCancelar: 'Sem internet. O convite não foi cancelado.',
  semRespostaAoCancelar: 'Não deu para confirmar. Confira a lista.',
  semInternetAoMudarAcesso: 'Sem internet. O acesso não foi mudado.',
  semRespostaAoMudarAcesso: 'Não deu para confirmar. Confira a lista.',
  semInternetAoGerarLink: 'Sem internet. Nenhum link foi gerado. Tente de novo quando a conexão voltar.',
  semRespostaAoGerarLink: 'Não deu para confirmar. Gere de novo para receber um link que vale.',
}

/** O link na tela. O `id` é o do convite ou o da pessoa. */
type LinkPronto = { tipo: 'convite' | 'senha'; id: string; email: string; link: string }

const idDoBotaoDeLink = (pessoaId: string) => `link-de-senha-${pessoaId}`

/**
 * Faz um pedido em nome de quem está na tela. `null` quando a conta mudou no meio: a resposta não vale mais.
 * Sessão que acabou quem resolve é a sessão.
 */
async function comAMesmaConta<T>(pedido: () => Promise<Resposta<T>>): Promise<Resposta<T> | null> {
  const conta = useSessao.getState().conta?.id
  const resposta = await pedido()
  if (useSessao.getState().conta?.id !== conta) return null
  if (resposta.tipo === 'recusa' && resposta.status === 401) void useSessao.getState().carregar()
  return resposta
}

const atualizar = () => comAMesmaConta(() => useConvidados.getState().buscar())

/** Um pedido por vez: o segundo toque não espera a tela redesenhar para ser ignorado. */
function useUmPorVez() {
  const ocupado = useRef(false)
  const [rodando, setRodando] = useState(false)
  async function rodar(acao: () => Promise<unknown>) {
    if (ocupado.current) return
    ocupado.current = true
    setRodando(true)
    try {
      await acao()
    } finally {
      ocupado.current = false
      setRodando(false)
    }
  }
  return [rodando, rodar] as const
}

/** "Vale até amanhã, às 14h10", na hora do aparelho. */
function validade(expiraEm: string) {
  const fim = Date.parse(expiraEm)
  const dias = diasEntre(Date.now(), fim)
  const dia = dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : new Date(fim).toLocaleDateString('pt-BR')
  return `Vale até ${dia}, às ${hora(fim).replace(':', 'h')}`
}

const Titulo = ({ children, ...props }: { children: ReactNode; id?: string; tabIndex?: number; ref?: (e: HTMLElement | null) => void }) => (
  <h2 className="text-texto-principal titulo-card" {...props}>
    {children}
  </h2>
)

export default function Convidados() {
  const situacao = useConvidados((s) => s.situacao)
  const pessoas = useConvidados((s) => s.pessoas)
  const convites = useConvidados((s) => s.convites)
  // O link só existe aqui: sair da tela apaga.
  const [pronto, setPronto] = useState<LinkPronto | null>(null)
  const [outraPessoa, setOutraPessoa] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [cancelados, setCancelados] = useState(0)
  const tituloDosConvites = useRef<HTMLElement | null>(null)
  const tituloDasPessoas = useRef<HTMLElement | null>(null)

  useEffect(() => {
    void atualizar()
  }, [])

  // O botão que tinha o foco saiu com a linha: o foco vai para o título que sobrou.
  useEffect(() => {
    if (cancelados) (tituloDosConvites.current ?? tituloDasPessoas.current)?.focus()
  }, [cancelados])

  /** O link que não vale mais sai da tela. */
  function tirarLink(tipo: LinkPronto['tipo'], id: string) {
    setPronto((atual) => (atual?.tipo === tipo && atual.id === id ? null : atual))
    setOutraPessoa(false)
  }

  async function cancelar({ id }: Convite) {
    setAviso(null)
    if (!navigator.onLine) return setAviso(TEXTOS.semInternetAoCancelar)
    const resposta = await comAMesmaConta(() => pedir('DELETE', `/v1/invites/${id}`))
    if (!resposta) return
    const jaNaoValia = resposta.tipo === 'recusa' && resposta.status === 404
    if (resposta.tipo === 'ok' || jaNaoValia) tirarLink('convite', id)
    if (resposta.tipo === 'sem-resposta') setAviso(TEXTOS.semRespostaAoCancelar)
    if (resposta.tipo === 'recusa') setAviso(jaNaoValia && resposta.detalhe ? resposta.detalhe : textoDaRecusa(resposta))
    if (resposta.tipo === 'ok') useLoja.getState().avisar({ texto: 'Convite cancelado' })
    await atualizar()
    if (resposta.tipo === 'ok') setCancelados((n) => n + 1)
  }

  async function mudarAcesso({ id }: Pessoa, bloquear: boolean) {
    setAviso(null)
    if (!navigator.onLine) return setAviso(TEXTOS.semInternetAoMudarAcesso)
    const resposta = await comAMesmaConta(() => pedir(bloquear ? 'PUT' : 'DELETE', `/v1/guests/${id}/block`))
    if (!resposta) return
    const saiuDaLista = resposta.tipo === 'recusa' && resposta.status === 404
    // Bloquear apaga o link da pessoa. Sem resposta, pode ter apagado.
    if (bloquear && (resposta.tipo !== 'recusa' || saiuDaLista)) tirarLink('senha', id)
    if (resposta.tipo === 'sem-resposta') setAviso(TEXTOS.semRespostaAoMudarAcesso)
    if (resposta.tipo === 'recusa') setAviso(saiuDaLista && resposta.detalhe ? resposta.detalhe : textoDaRecusa(resposta))
    if (resposta.tipo === 'ok') useLoja.getState().avisar({ texto: bloquear ? 'Acesso bloqueado' : 'Acesso liberado' })
    await atualizar()
    // O botão tocado mudou de papel, ou saiu com a linha.
    if (resposta.tipo === 'ok' || saiuDaLista) tituloDasPessoas.current?.focus()
  }

  async function gerarLink({ id, email }: Pessoa) {
    setAviso(null)
    if (!navigator.onLine) return setAviso(TEXTOS.semInternetAoGerarLink)
    const resposta = await comAMesmaConta(() => pedir<{ link: string }>('POST', `/v1/guests/${id}/password-reset`))
    if (!resposta) return
    if (resposta.tipo === 'ok') return setPronto({ tipo: 'senha', id, email, link: resposta.dados.link })
    const semLink = resposta.tipo === 'recusa' && (resposta.status === 404 || resposta.status === 409)
    // O link anterior já não vale, ou pode não valer.
    if (resposta.tipo === 'sem-resposta' || semLink) tirarLink('senha', id)
    if (resposta.tipo === 'sem-resposta') return setAviso(TEXTOS.semRespostaAoGerarLink)
    setAviso(semLink && resposta.detalhe ? resposta.detalhe : textoDaRecusa(resposta))
    if (!semLink) return
    await atualizar()
    tituloDasPessoas.current?.focus()
  }

  function fecharLinkDeSenha(pessoaId: string) {
    tirarLink('senha', pessoaId)
    const botao = document.getElementById(idDoBotaoDeLink(pessoaId)) ?? tituloDasPessoas.current
    botao?.focus()
  }

  return (
    <div className="flex max-w-[924px] flex-col gap-3 px-4 pb-8 lg:px-8">
      {pronto?.tipo === 'convite' && (
        <CartaoDoLink
          key={pronto.link}
          titulo="Convite pronto"
          texto={`Mande para ${pronto.email}. Vale por 24 horas e uma vez só. O link só aparece agora.`}
          link={pronto.link}
          fechar="Convidar outra pessoa"
          aoFechar={() => {
            setPronto(null)
            setOutraPessoa(true)
          }}
        />
      )}
      {pronto?.tipo === 'senha' && (
        <CartaoDoLink
          key={pronto.link}
          titulo="Link de nova senha pronto"
          texto={`Mande para ${pronto.email}. Vale por 1 hora e uma vez só. O link só aparece agora.`}
          link={pronto.link}
          fechar="Fechar"
          aoFechar={() => fecharLinkDeSenha(pronto.id)}
        />
      )}
      {!pronto && <Convidar focarNoCampo={outraPessoa} aoGerar={({ id, email, link }) => setPronto({ tipo: 'convite', id, email, link })} />}
      {aviso && <Alerta>{aviso}</Alerta>}

      {situacao === 'carregando' && <Carregando />}
      {situacao === 'erro' && (
        <Painel className="flex flex-col items-start gap-3">
          <Alerta>Não deu para carregar a lista.</Alerta>
          <Botao tipo="escuro" onClick={() => void atualizar()}>
            Tentar de novo
          </Botao>
        </Painel>
      )}
      {situacao === 'pronta' && (
        <>
          {convites.length > 0 && (
            <Painel>
              <Titulo
                id="titulo-convites"
                tabIndex={-1}
                ref={(e) => {
                  tituloDosConvites.current = e
                }}
              >
                Convites pendentes
              </Titulo>
              <ul aria-labelledby="titulo-convites" className="mt-2 divide-y divide-linha">
                {convites.map((convite) => (
                  <LinhaDeConvite key={convite.id} convite={convite} aoCancelar={cancelar} />
                ))}
              </ul>
            </Painel>
          )}
          <Painel>
            <Titulo
              id="titulo-pessoas"
              tabIndex={-1}
              ref={(e) => {
                tituloDasPessoas.current = e
              }}
            >
              Pessoas
            </Titulo>
            <ul aria-labelledby="titulo-pessoas" className="mt-2 divide-y divide-linha">
              {pessoas.map((pessoa) =>
                pessoa.dono ? (
                  <Linha key={pessoa.id} email={pessoa.email} detalhe="Você, dono do app" />
                ) : (
                  <LinhaDePessoa
                    key={pessoa.id}
                    pessoa={pessoa}
                    aoMudar={mudarAcesso}
                    aoGerarLink={gerarLink}
                    aoConfirmar={() => tituloDasPessoas.current?.focus()}
                  />
                ),
              )}
            </ul>
          </Painel>
        </>
      )}
    </div>
  )
}

function Convidar({ focarNoCampo, aoGerar }: { focarNoCampo: boolean; aoGerar(convite: ConviteNovo): void }) {
  const [email, setEmail] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [gerando, umPorVez] = useUmPorVez()

  function recusado(recusa: Recusa) {
    const noCampo = recusa.status === 422 ? recusa.campos.find(({ campo }) => campo === 'email')?.mensagem : recusa.status === 409 ? recusa.detalhe : null
    if (noCampo) setErro(noCampo)
    else setAviso(textoDaRecusa(recusa))
  }

  async function gerar() {
    setErro(null)
    setAviso(null)
    if (!navigator.onLine) return setAviso(TEXTOS.semInternetAoGerar)
    const resposta = await comAMesmaConta(() => pedir<ConviteNovo>('POST', '/v1/invites', { email: email.trim() }))
    if (!resposta) return
    if (resposta.tipo === 'recusa') return recusado(resposta)
    if (resposta.tipo === 'ok') aoGerar(resposta.dados)
    else setAviso(TEXTOS.semRespostaAoGerar)
    void atualizar()
  }

  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    void umPorVez(gerar)
  }

  return (
    <Painel className="flex flex-col gap-3">
      <Titulo>Convidar alguém</Titulo>
      <form noValidate onSubmit={enviar} className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-start">
        <Campo
          id="convidado-email"
          ref={focarNoCampo ? focar : undefined}
          rotulo="E-mail da pessoa"
          type="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={erro}
        />
        <Botao type="submit" disabled={gerando} className="lg:mt-[26px] lg:h-[50px]">
          Gerar convite
        </Botao>
      </form>
      {aviso && <Alerta>{aviso}</Alerta>}
    </Painel>
  )
}

/** O link aparece uma vez: não vai para loja, aparelho, endereço nem aviso. */
function CartaoDoLink({ titulo, texto, link, fechar, aoFechar }: { titulo: string; texto: string; link: string; fechar: string; aoFechar(): void }) {
  const campo = useRef<HTMLInputElement>(null)
  const [copia, setCopia] = useState<'copiado' | 'falhou' | null>(null)

  async function copiar() {
    try {
      // Sem área de transferência (endereço sem HTTPS, navegador antigo) isto também cai no catch.
      await navigator.clipboard.writeText(link)
      setCopia('copiado')
    } catch {
      campo.current?.focus()
      campo.current?.select()
      setCopia('falhou')
    }
  }

  return (
    <Painel className="flex flex-col gap-3">
      <Titulo tabIndex={-1} ref={focar}>
        {titulo}
      </Titulo>
      <p className="text-texto-apagado texto-corpo [overflow-wrap:anywhere]">{texto}</p>
      <Campo ref={campo} rotulo="Link" readOnly value={link} onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap items-center gap-1">
        <Botao onClick={() => void copiar()}>Copiar link</Botao>
        <Botao tipo="fantasma" onClick={aoFechar}>
          {fechar}
        </Botao>
        <p role="status" className="px-2 text-texto-suave texto-detalhe">
          {copia === 'copiado' && 'Copiado'}
        </p>
      </div>
      {copia === 'falhou' && <Alerta>Não deu para copiar. Selecione o link e copie.</Alerta>}
    </Painel>
  )
}

function Linha({ email, detalhe, children }: { email: string; detalhe: string; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 last:pb-0">
      <div className="flex min-w-0 flex-[1_0_210px] items-center gap-3">
        <Avatar nome={email} />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <strong className="block text-texto-principal texto-rotulo">{email}</strong>
          <span className="block text-texto-apagado texto-detalhe">{detalhe}</span>
        </div>
      </div>
      {children && <div className="ml-auto flex flex-wrap justify-end gap-1">{children}</div>}
    </li>
  )
}

function LinhaDeConvite({ convite, aoCancelar }: { convite: Convite; aoCancelar(convite: Convite): Promise<unknown> }) {
  const [cancelando, umPorVez] = useUmPorVez()
  return (
    <Linha email={convite.email} detalhe={validade(convite.expira_em)}>
      <Botao tipo="escuro" disabled={cancelando} aria-label={`Cancelar convite: ${convite.email}`} onClick={() => void umPorVez(() => aoCancelar(convite))}>
        Cancelar convite
      </Botao>
    </Linha>
  )
}

type PropsDaLinhaDePessoa = {
  pessoa: Pessoa
  aoMudar(pessoa: Pessoa, bloquear: boolean): Promise<unknown>
  aoGerarLink(pessoa: Pessoa): Promise<unknown>
  aoConfirmar(): void
}

/** Bloquear pergunta antes; desbloquear é direto. */
function LinhaDePessoa({ pessoa, aoMudar, aoGerarLink, aoConfirmar }: PropsDaLinhaDePessoa) {
  // Os dois botões travam juntos: um link que chegasse depois do bloqueio já não valeria.
  const [mudando, umPorVez] = useUmPorVez()
  // `null`: sem pergunta. `false`: a pergunta está fechando.
  const [pergunta, setPergunta] = useState<boolean | null>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const cancelar = useRef<HTMLButtonElement>(null)
  const confirmou = useRef(false)
  const acao = pessoa.bloqueada ? 'Desbloquear' : 'Bloquear'
  const idDoTitulo = `bloquear-${pessoa.id}`

  // O diálogo foca o primeiro botão, que é o que bloqueia: o foco começa em Cancelar.
  useEffect(() => {
    if (pergunta) cancelar.current?.focus()
  }, [pergunta])

  function tocar() {
    if (pessoa.bloqueada) return void umPorVez(() => aoMudar(pessoa, false))
    confirmou.current = false
    setPergunta(true)
  }

  function confirmar() {
    confirmou.current = true
    setPergunta(false)
    void umPorVez(() => aoMudar(pessoa, true))
  }

  return (
    <Linha email={pessoa.email} detalhe={pessoa.bloqueada ? 'Acesso bloqueado' : 'Pode entrar'}>
      {!pessoa.bloqueada && (
        <Botao
          id={idDoBotaoDeLink(pessoa.id)}
          tipo="fantasma"
          disabled={mudando}
          aria-label={`Link de nova senha: ${pessoa.email}`}
          onClick={() => void umPorVez(() => aoGerarLink(pessoa))}
        >
          Link de nova senha
        </Botao>
      )}
      <Botao ref={botao} tipo="escuro" disabled={mudando} aria-label={`${acao}: ${pessoa.email}`} onClick={tocar}>
        {acao}
      </Botao>
      {pergunta !== null && (
        <MorphDialog
          open={pergunta}
          onClose={() => setPergunta(false)}
          onClosed={() => {
            setPergunta(null)
            if (confirmou.current) aoConfirmar()
            else botao.current?.focus()
          }}
          from={botao.current}
          labelledBy={idDoTitulo}
          // Painel embaixo no celular, janela no centro no computador.
          className="-mb-4 w-[calc(100%+32px)]! self-end rounded-[28px]! rounded-b-none! bg-superficie-cartao! lg:mb-0 lg:w-[460px]! lg:self-center lg:rounded-[32px]!"
        >
          <div className="grid gap-6 px-5 pt-8 pb-[max(28px,env(safe-area-inset-bottom))] lg:p-9">
            <div>
              <h2
                id={idDoTitulo}
                className="font-titulo text-[30px] leading-[1.15] font-medium tracking-[-0.6px] text-texto-principal [overflow-wrap:anywhere]"
              >
                Bloquear {pessoa.email}?
              </h2>
              <p className="mt-2 text-texto-apagado texto-corpo">
                A pessoa perde o acesso, e a busca de vagas dela para. Os dados ficam guardados, e você pode desbloquear depois.
              </p>
            </div>
            <div className="grid gap-2">
              <Botao tamanho="g" onClick={confirmar}>
                Bloquear
              </Botao>
              <Botao ref={cancelar} tipo="escuro" tamanho="g" onClick={() => setPergunta(false)}>
                Cancelar
              </Botao>
            </div>
          </div>
        </MorphDialog>
      )}
    </Linha>
  )
}

/** Blocos no formato da lista, enquanto ela não chega. */
function Carregando() {
  return (
    <Painel role="status" aria-label="Carregando a lista" className="flex flex-col gap-4">
      {[0, 1, 2].map((linha) => (
        <span key={linha} className="flex items-center gap-3">
          <Esqueleto className="size-10 rounded-full" />
          <Esqueleto />
        </span>
      ))}
    </Painel>
  )
}
