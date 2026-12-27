import { type FormEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { Alerta } from '@/componentes/Acesso'
import { ExcluirConta } from '@/componentes/ExcluirConta'
import { usePessoa } from '@/componentes/MenuConta'
import { PainelDeCargos, Xis } from '@/componentes/PainelDeCargos'
import { PassosParaInstalar } from '@/componentes/PassosParaInstalar'
import { Painel } from '@/componentes/ui/Bloco'
import { Botao } from '@/componentes/ui/Botao'
import { Campo, CampoLista, Erro } from '@/componentes/ui/Campo'
import { Esqueleto } from '@/componentes/ui/Esqueleto'
import { Interruptor } from '@/componentes/ui/Interruptor'
import { Opcoes } from '@/componentes/ui/Opcoes'
import { Seletor } from '@/componentes/ui/Seletor'
import { type Cargo, MAXIMO_DE_CARGOS, MAXIMO_DE_ESCRITOS } from '@/dominio/cargos'
import type { Recusa } from '@/estado/acesso'
import { type Tema, useAparencia } from '@/estado/aparencia'
import { textoDaRecusa } from '@/estado/envio'
import { useComoInstalar, useInstalacao } from '@/estado/instalacao'
import { useLoja } from '@/estado/loja'
import { type DadosDoPerfil, type ErrosDoPerfil, oQueFalta, type Perfil as PerfilSalvo, precisaDeCidade, usePerfil } from '@/estado/perfil'
import { comAMesmaConta, sairOuAvisar, useDono } from '@/estado/sessao'
import { cn } from '@/lib/cn'
import { engolirSegundoToque, useUmPorVez } from '@/lib/um-por-vez'

const SEM_INTERNET = 'Sem internet. O perfil não foi salvo. Tente de novo quando a conexão voltar.'
// Sem resposta, o perfil pode ter sido salvo: não afirme o contrário.
const SEM_RESPOSTA = 'Não deu para confirmar. Salve de novo.'

const NIVEIS = [
  { valor: 'junior', nome: 'Júnior' },
  { valor: 'pleno', nome: 'Pleno' },
  { valor: 'senior', nome: 'Sênior' },
] as const
const MODALIDADES = [
  { valor: 'remoto', nome: 'Remoto' },
  { valor: 'hibrido', nome: 'Híbrido' },
  { valor: 'presencial', nome: 'Presencial' },
] as const
const HORAS = [...Array(24).keys()].map((hora) => (
  <option key={hora} value={hora}>
    {String(hora).padStart(2, '0')}h
  </option>
))

const BOTAO_DE_EXCLUIR = 'excluir-conta'
const BOTAO_DE_INSTALAR = 'instalar'
const TITULO_DA_CONTA = 'titulo-da-conta'
const TITULO_DOS_CARGOS = 'titulo-dos-cargos'
/** Os campos que mostram erro, na ordem da tela, e quem recebe o foco em cada um. */
const FOCO = [
  ['cargos', 'adicionar-cargo'],
  ['cargos_proprios', 'adicionar-cargo'],
  ['niveis', 'nivel-junior'],
  ['cidade', 'cidade'],
  ['modalidades', 'modalidade-remoto'],
  ['horarios', 'segunda-busca'],
] as const satisfies [keyof DadosDoPerfil, string][]

const atualizar = () => comAMesmaConta(() => usePerfil.getState().buscar())
const semData = ({ salvo_em: _, ...dados }: PerfilSalvo): DadosDoPerfil => dados

const Titulo = ({ children, id }: { children: ReactNode; id?: string }) => (
  <h2 id={id} tabIndex={-1} className="text-texto-principal outline-none titulo-card">
    {children}
  </h2>
)

export default function Perfil() {
  const situacao = usePerfil((s) => s.situacao)
  const perfil = usePerfil((s) => s.perfil)
  // Fica aqui, e não em "Sua conta", que é outra quando o perfil chega: o diálogo fecharia sozinho.
  // `null`: sem diálogo. `false`: o diálogo está fechando.
  const [excluindo, setExcluindo] = useState<boolean | null>(null)
  // Como `excluindo`.
  const [instalando, setInstalando] = useState<boolean | null>(null)
  const suaConta = <SuaConta aoExcluir={() => setExcluindo(true)} aoVerPassos={() => setInstalando(true)} />

  // Antes de desenhar: o que a loja guardou da última visita pode estar velho.
  useLayoutEffect(() => {
    void atualizar()
  }, [])

  return (
    <div className="grid gap-3 px-4 pb-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start lg:px-8 [&_:focus-visible]:outline-foco [&_:is(input,select):focus-visible]:shadow-[0_0_0_2px_var(--foco)]">
      {situacao === 'pronta' && perfil ? (
        <Formulario perfil={perfil} suaConta={suaConta} />
      ) : (
        <>
          {situacao === 'erro' ? (
            <Painel className="flex flex-col items-start gap-3 p-5 lg:p-6">
              <Alerta>Não deu para carregar o seu perfil.</Alerta>
              <Botao tipo="escuro" onClick={() => void atualizar()}>
                Tentar de novo
              </Botao>
            </Painel>
          ) : (
            <Carregando />
          )}
          {suaConta}
        </>
      )}
      {excluindo !== null && (
        <ExcluirConta
          aberto={excluindo}
          origem={document.getElementById(BOTAO_DE_EXCLUIR)}
          aoFechar={() => setExcluindo(false)}
          aoFechado={() => {
            setExcluindo(null)
            document.getElementById(BOTAO_DE_EXCLUIR)?.focus()
          }}
        />
      )}
      {instalando !== null && (
        <PassosParaInstalar
          aberto={instalando}
          origem={document.getElementById(BOTAO_DE_INSTALAR)}
          aoFechar={() => setInstalando(false)}
          aoFechado={() => {
            setInstalando(null)
            document.getElementById(BOTAO_DE_INSTALAR)?.focus()
          }}
        />
      )}
    </div>
  )
}

function Formulario({ perfil, suaConta }: { perfil: PerfilSalvo; suaConta: ReactNode }) {
  const [rascunho, setRascunho] = useState(() => semData(perfil))
  const [erros, setErros] = useState<ErrosDoPerfil>({})
  const [aviso, setAviso] = useState<string | null>(null)
  const [salvando, umPorVez] = useUmPorVez()
  const [primeira, segunda] = rascunho.horarios

  /** O erro do campo que mudou some. */
  function mudar(mudanca: Partial<DadosDoPerfil>) {
    setRascunho((atual) => ({ ...atual, ...mudanca }))
    setErros((atuais) => ({ ...atuais, ...Object.fromEntries(Object.keys(mudanca).map((campo) => [campo, undefined])) }))
  }

  /** `false` quando nenhum erro é de um campo da tela. */
  function mostrarErros(novos: ErrosDoPerfil) {
    setErros(novos)
    const primeiro = FOCO.find(([campo]) => novos[campo])
    if (!primeiro) return false
    // Com 10 cargos, o botão de adicionar não está na tela.
    const alvo = document.getElementById(primeiro[1]) ?? document.getElementById(TITULO_DOS_CARGOS)
    alvo?.focus()
    return true
  }

  function recusado(recusa: Recusa) {
    const nosCampos = recusa.status === 422 ? Object.fromEntries(recusa.campos.map(({ campo, mensagem }) => [campo, mensagem])) : {}
    if (!mostrarErros(nosCampos)) setAviso(textoDaRecusa(recusa))
  }

  async function salvar() {
    setAviso(null)
    if (mostrarErros(oQueFalta(rascunho))) return
    if (!navigator.onLine) return setAviso(SEM_INTERNET)
    const resposta = await comAMesmaConta(() => usePerfil.getState().salvar(rascunho))
    if (!resposta) return
    if (resposta.tipo === 'recusa') return recusado(resposta)
    if (resposta.tipo === 'sem-resposta') return setAviso(SEM_RESPOSTA)
    // O que mudou durante a gravação ainda não foi salvo, e fica.
    setRascunho((atual) => (atual === rascunho ? semData(resposta.dados) : atual))
    useLoja.getState().avisar({ texto: 'Perfil salvo' })
  }

  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    void umPorVez(salvar)
  }

  return (
    <>
      <Painel className="p-5 lg:p-6">
        <form noValidate onSubmit={enviar} className="grid gap-6">
          <Titulo>O que você procura</Titulo>
          <Cargos
            escolhidos={rascunho.cargos}
            escritos={rascunho.cargos_proprios}
            aoMudar={(cargos, cargos_proprios) => mudar({ cargos, cargos_proprios })}
            erro={erros.cargos ?? erros.cargos_proprios}
          />
          <Opcoes id="nivel" rotulo="Nível" opcoes={NIVEIS} escolhidas={rascunho.niveis} aoMudar={(niveis) => mudar({ niveis })} erro={erros.niveis} />
          <Campo
            id="cidade"
            rotulo={precisaDeCidade(rascunho) ? 'Cidade' : 'Cidade (só para híbrido ou presencial)'}
            autoComplete="address-level2"
            maxLength={80}
            value={rascunho.cidade}
            onChange={(e) => mudar({ cidade: e.target.value })}
            erro={erros.cidade}
          />
          <Opcoes
            id="modalidade"
            rotulo="Como quer trabalhar"
            opcoes={MODALIDADES}
            escolhidas={rascunho.modalidades}
            // A cidade vai junto porque é a modalidade que a torna obrigatória: o erro dela também some.
            aoMudar={(modalidades) => mudar({ modalidades, cidade: rascunho.cidade })}
            erro={erros.modalidades}
          />
          <Interruptor
            rotulo="Aceito vaga remota de outros países"
            ligado={rascunho.aceita_exterior}
            aoMudar={(aceita_exterior) => mudar({ aceita_exterior })}
          />
          {aviso && <Alerta>{aviso}</Alerta>}
          <Botao type="submit" tamanho="g" disabled={salvando}>
            {salvando ? 'Salvando' : 'Salvar perfil'}
          </Botao>
        </form>
      </Painel>
      <div className="grid gap-3">
        <Painel className="grid gap-4 p-5 lg:p-6">
          <Titulo>Quando buscar vagas</Titulo>
          <p className="text-texto-apagado texto-legenda leading-[1.45]">A busca começa perto do horário escolhido. Vale a hora de Brasília.</p>
          <div className="grid grid-cols-2 items-start gap-3">
            <CampoLista
              id="primeira-busca"
              rotulo="Primeira"
              value={primeira}
              onChange={(e) => mudar({ horarios: [Number(e.target.value), ...rascunho.horarios.slice(1)] })}
            >
              {HORAS}
            </CampoLista>
            <CampoLista
              id="segunda-busca"
              rotulo="Segunda"
              value={segunda ?? ''}
              onChange={(e) => mudar({ horarios: e.target.value ? [primeira, Number(e.target.value)] : [primeira] })}
              erro={erros.horarios}
            >
              <option value="">Nenhuma</option>
              {HORAS}
            </CampoLista>
          </div>
          <p className="rounded-bloco bg-superficie-elevada p-4 text-[14px] leading-[1.45] text-texto-suave">
            A busca ainda não está ligada. Seu horário fica guardado.
          </p>
        </Painel>
        {suaConta}
      </div>
    </>
  )
}

type PropsDosCargos = { escolhidos: string[]; escritos: string[]; aoMudar(escolhidos: string[], escritos: string[]): void; erro?: string }

/** Os cargos escolhidos, na ordem da lista e depois os escritos à mão, e a porta do painel. */
function Cargos({ escolhidos, escritos, aoMudar, erro }: PropsDosCargos) {
  const lista = usePerfil((s) => s.cargos)
  // `null`: sem painel. `false`: o painel está fechando.
  const [painel, setPainel] = useState<boolean | null>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const titulo = useRef<HTMLLegendElement>(null)
  const total = escolhidos.length + escritos.length
  const cheio = total >= MAXIMO_DE_CARGOS
  const voltarOFoco = () => (botao.current ?? titulo.current)?.focus()

  // O botão tocado sai com o cargo. Com 10, o de adicionar só volta à tela depois de desenhar de novo.
  const [tirados, setTirados] = useState(0)
  useLayoutEffect(() => {
    if (tirados) botao.current?.focus()
  }, [tirados])

  const tirar = (novos: Pick<PropsDosCargos, 'escolhidos' | 'escritos'>) => {
    aoMudar(novos.escolhidos, novos.escritos)
    setTirados((n) => n + 1)
  }

  return (
    <fieldset className="min-w-0">
      <legend
        ref={titulo}
        id={TITULO_DOS_CARGOS}
        tabIndex={-1}
        className="flex w-full items-baseline justify-between gap-3 text-texto-apagado outline-none texto-legenda"
      >
        <span>Cargos</span>
        <span className="font-medium text-texto-principal tabular-nums">
          {total} de {MAXIMO_DE_CARGOS}
        </span>
      </legend>
      <div className="my-2 flex flex-wrap gap-2">
        {lista
          .filter(({ id }) => escolhidos.includes(id))
          .map(({ id, nome }: Cargo) => (
            <CargoEscolhido key={id} nome={nome} aoTirar={() => tirar({ escolhidos: escolhidos.filter((c) => c !== id), escritos })} />
          ))}
        {escritos.map((nome) => (
          <CargoEscolhido key={nome} nome={nome} aoTirar={() => tirar({ escolhidos, escritos: escritos.filter((c) => c !== nome) })} />
        ))}
        {!cheio && (
          <button
            ref={botao}
            id="adicionar-cargo"
            type="button"
            aria-haspopup="dialog"
            aria-describedby={erro ? 'cargos-erro' : undefined}
            onClick={() => setPainel(true)}
            className={cn(
              'inline-flex min-h-11 items-center rounded-full bg-superficie-elevada px-4 text-texto-principal texto-rotulo',
              erro && 'shadow-[inset_0_0_0_2px_var(--texto-erro)]',
            )}
          >
            + Adicionar cargo
          </button>
        )}
      </div>
      <Erro id="cargos-erro" erro={erro} />
      {!erro && (
        <p className="text-texto-apagado texto-legenda">
          {cheio ? 'Você chegou ao máximo. Para trocar, tire um.' : `Até ${MAXIMO_DE_CARGOS} cargos. Você pode escrever até ${MAXIMO_DE_ESCRITOS} deles.`}
        </p>
      )}
      {painel !== null && (
        <PainelDeCargos
          aberto={painel}
          origem={botao.current}
          lista={lista}
          escolhidos={escolhidos}
          escritos={escritos}
          aoMudar={aoMudar}
          aoFechar={() => setPainel(false)}
          aoFechado={() => {
            setPainel(null)
            voltarOFoco()
          }}
        />
      )}
    </fieldset>
  )
}

function CargoEscolhido({ nome, aoTirar }: { nome: string; aoTirar(): void }) {
  return (
    <span className="inline-flex min-h-11 max-w-full items-center rounded-[22px] bg-marca-ciano pl-4 text-texto-sobre-cor texto-rotulo leading-tight">
      <span className="min-w-0 py-2 [overflow-wrap:anywhere]">{nome}</span>
      <button
        type="button"
        aria-label={`Tirar ${nome}`}
        onClick={aoTirar}
        className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:-outline-offset-6 focus-visible:outline-texto-sobre-cor!"
      >
        <Xis />
      </button>
    </span>
  )
}

const TEMAS = [
  { valor: '', nome: 'Igual ao aparelho' },
  { valor: 'light', nome: 'Claro' },
  { valor: 'dark', nome: 'Escuro' },
] as const satisfies { valor: Tema | ''; nome: string }[]

/** Uma linha para cada coisa da conta: as próximas entram aqui. */
function SuaConta({ aoExcluir, aoVerPassos }: { aoExcluir(): void; aoVerPassos(): void }) {
  const { nome } = usePessoa()
  const dono = useDono()
  const tema = useAparencia((s) => s.tema)
  const mudarTema = useAparencia((s) => s.mudarTema)
  return (
    <Painel className="p-5 lg:p-6">
      <Titulo id={TITULO_DA_CONTA}>Sua conta</Titulo>
      <ul aria-labelledby={TITULO_DA_CONTA} className="mt-2 divide-y divide-linha">
        <LinhaDaConta nome={nome}>
          <Botao tipo="fantasma" onClick={() => void sairOuAvisar()}>
            Sair
          </Botao>
        </LinhaDaConta>
        <LinhaDaConta nome="Aparência">
          <Seletor
            id="aparencia"
            rotulo="Aparência"
            valor={tema ?? ''}
            aoMudar={(valor) => mudarTema((valor || null) as Tema | null)}
            className="max-sm:flex-none [&>select]:bg-superficie-elevada"
          >
            {TEMAS.map(({ valor, nome: opcao }) => (
              <option key={valor} value={valor}>
                {opcao}
              </option>
            ))}
          </Seletor>
        </LinhaDaConta>
        <LinhaDeInstalar aoVerPassos={aoVerPassos} />
        {dono ? (
          <LinhaDaConta nome="Você é o dono do app. A conta do dono não pode ser excluída." />
        ) : (
          <LinhaDaConta nome="Apaga tudo na hora, sem volta">
            <Botao id={BOTAO_DE_EXCLUIR} tipo="fantasma" aria-haspopup="dialog" className="text-texto-erro" onClick={aoExcluir}>
              Excluir minha conta
            </Botao>
          </LinhaDaConta>
        )}
      </ul>
    </Painel>
  )
}

/** Só onde dá para instalar. Pode aparecer com o Perfil já aberto: o Chrome só oferece depois de algum uso. */
function LinhaDeInstalar({ aoVerPassos }: { aoVerPassos(): void }) {
  const como = useComoInstalar()
  if (!como) return null
  async function instalar() {
    await useInstalacao.getState().instalar()
    // A linha some com a resposta, e o foco não pode sumir junto.
    if (document.activeElement === document.body) document.getElementById(TITULO_DA_CONTA)?.focus()
  }
  return (
    <LinhaDaConta nome="AplicaAi na tela inicial">
      <Botao
        id={BOTAO_DE_INSTALAR}
        tipo="escuro"
        aria-haspopup={como === 'passos' ? 'dialog' : undefined}
        onClick={(clique) => {
          engolirSegundoToque(clique)
          if (como === 'navegador') return void instalar()
          aoVerPassos()
        }}
      >
        Instalar
      </Botao>
    </LinhaDaConta>
  )
}

const LinhaDaConta = ({ nome, children }: { nome: string; children?: ReactNode }) => (
  <li className="flex min-h-14 items-center gap-3 py-1.5 last:pb-0">
    <span className="min-w-0 flex-1 text-texto-principal texto-corpo [overflow-wrap:anywhere]">{nome}</span>
    {children}
  </li>
)

/** Blocos no formato do cartão, enquanto o perfil não chega. */
function Carregando() {
  return (
    <Painel role="status" aria-label="Carregando o perfil" className="grid gap-6 p-5 lg:p-6">
      <Esqueleto className="h-5" />
      {[0, 1, 2].map((grupo) => (
        <span key={grupo} className="grid gap-3">
          <Esqueleto className="w-[80px]" />
          <span className="flex gap-2">
            <Esqueleto className="h-11 w-[92px] rounded-full" />
            <Esqueleto className="h-11 w-[92px] rounded-full" />
            <Esqueleto className="h-11 w-[92px] rounded-full" />
          </span>
        </span>
      ))}
      <Esqueleto className="h-14 w-full rounded-full" />
    </Painel>
  )
}
