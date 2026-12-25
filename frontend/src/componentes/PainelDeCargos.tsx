import { createPortal } from 'react-dom'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { AREAS, achar, arrumarCargo, type Cargo, MAXIMO_DE_CARGOS, MAXIMO_DE_ESCRITOS, serveComoCargo, TAMANHO_DO_CARGO, type Trecho } from '@/dominio/cargos'
import { cn } from '@/lib/cn'
import { MorphDialog } from './fluid/morph-dialog/MorphDialog'
import { Botao } from './ui/Botao'
import { Campo } from './ui/Campo'

const CHEIO = 'Você chegou a 10 cargos, o máximo. Para trocar, tire um dos marcados.'
const ESCRITOS_CHEIO = 'Você já escreveu 5 cargos, o máximo. Para escrever outro, tire um destes.'
const NAO_ACHOU = 'Nenhum cargo da lista tem esse nome.'

type Props = {
  aberto: boolean
  /** De onde a janela sai e para onde volta. */
  origem: HTMLElement | null
  lista: Cargo[]
  /** Os `id` dos escolhidos na lista. */
  escolhidos: string[]
  escritos: string[]
  aoMudar(escolhidos: string[], escritos: string[]): void
  aoFechar(): void
  aoFechado(): void
}

/** Quanto o teclado do celular cobre da página. Ele não muda o tamanho dela, só o da área visível. */
function useTeclado() {
  const [altura, setAltura] = useState(0)
  useEffect(() => {
    const visivel = window.visualViewport
    if (!visivel) return
    const medir = () => {
      // Com zoom de pinça a área visível também encolhe, e não há teclado.
      const coberto = visivel.scale > 1 ? 0 : document.documentElement.clientHeight - visivel.height - visivel.offsetTop
      setAltura(Math.max(0, Math.round(coberto)))
    }
    medir()
    visivel.addEventListener('resize', medir)
    visivel.addEventListener('scroll', medir)
    return () => {
      visivel.removeEventListener('resize', medir)
      visivel.removeEventListener('scroll', medir)
    }
  }, [])
  return altura
}

/** Escolhe cargos da lista ou escreve outro. Nada é gravado aqui: "Pronto" só fecha. */
export function PainelDeCargos({ aberto, origem, lista, escolhidos, escritos, aoMudar, aoFechar, aoFechado }: Props) {
  const [texto, setTexto] = useState('')
  // Quem é desmarcado continua na tela até o painel fechar, no mesmo lugar.
  const [escritosNaTela, setEscritosNaTela] = useState(escritos)
  const [adicionados, setAdicionados] = useState(0)
  const campo = useRef<HTMLInputElement>(null)
  const pronto = useRef<HTMLButtonElement>(null)
  const rolagem = useRef<HTMLDivElement>(null)
  const teclado = useTeclado()

  // No celular, o foco no campo abriria o teclado em cima da lista.
  useEffect(() => {
    const alvo = matchMedia('(min-width: 1024px)').matches ? campo : pronto
    alvo.current?.focus()
  }, [])

  // O botão "Adicionar" saiu da tela: o foco vai para o primeiro da lista, onde o cargo novo aparece.
  useEffect(() => {
    if (adicionados) rolagem.current?.querySelector('input')?.focus()
  }, [adicionados])

  const procurado = arrumarCargo(texto)
  const total = escolhidos.length + escritos.length
  const cheio = total >= MAXIMO_DE_CARGOS
  const escritosCheio = escritos.length >= MAXIMO_DE_ESCRITOS

  function buscar(novo: string) {
    setTexto(novo)
    if (rolagem.current) rolagem.current.scrollTop = 0
  }

  function adicionar() {
    aoMudar(escolhidos, [...escritos, procurado])
    setEscritosNaTela((atuais) => [...atuais, procurado])
    setAdicionados((n) => n + 1)
    buscar('')
  }

  const trocar = (itens: string[], alvo: string) => (itens.includes(alvo) ? itens.filter((item) => item !== alvo) : [...itens, alvo])

  const itemEscrito = (nome: string, trecho: Trecho | null) => (
    <Item
      key={nome}
      nome={<Destacado texto={nome} trecho={trecho} />}
      marcado={escritos.includes(nome)}
      travado={cheio || escritosCheio}
      aoTrocar={() => aoMudar(escolhidos, trocar(escritos, nome))}
    />
  )

  const itemDaLista = ({ id, nome, nomes }: Cargo) => {
    const trecho = achar(nome, procurado)
    const parecido = procurado && !trecho ? nomes.find((outro) => achar(outro, procurado)) : undefined
    if (procurado && !trecho && !parecido) return null
    return (
      <Item
        key={id}
        nome={<Destacado texto={nome} trecho={trecho} />}
        detalhe={
          parecido && (
            <>
              Também procura <Destacado texto={parecido} trecho={achar(parecido, procurado)} />
            </>
          )
        }
        marcado={escolhidos.includes(id)}
        travado={cheio}
        aoTrocar={() => aoMudar(trocar(escolhidos, id), escritos)}
      />
    )
  }

  const grupos = [
    {
      nome: 'Escritos por você',
      itens: escritosNaTela.filter((nome) => !procurado || achar(nome, procurado)).map((nome) => itemEscrito(nome, achar(nome, procurado))),
    },
    ...AREAS.map(({ area, nome }) => ({
      nome,
      itens: lista
        .filter((cargo) => cargo.area === area)
        .map(itemDaLista)
        .filter((item) => item !== null),
    })),
  ].filter(({ itens }) => itens.length > 0)
  const achou = grupos.length > 0
  const todosOsEscritos = { nome: 'Escritos por você', itens: escritosNaTela.map((nome) => itemEscrito(nome, null)) }

  const limite = cheio ? CHEIO : !achou && escritosCheio ? ESCRITOS_CHEIO : null

  function semResultado() {
    if (cheio || escritosCheio)
      return (
        <>
          {cheio && <Recado>{NAO_ACHOU}</Recado>}
          {todosOsEscritos.itens.length > 0 && <Grupo {...todosOsEscritos} />}
        </>
      )
    if (!serveComoCargo(procurado)) return <Recado>Escreva pelo menos 2 letras.</Recado>
    return (
      <>
        <Recado>{NAO_ACHOU} Você pode usar o seu, e a busca procura como você escreveu.</Recado>
        <Botao
          tamanho="g"
          onClick={adicionar}
          className="mx-2 h-auto min-h-14 max-w-[calc(100%-16px)] rounded-[28px] py-2.5 text-left leading-tight whitespace-normal [overflow-wrap:anywhere]"
        >
          <span className="min-w-0">Adicionar “{procurado}”</span>
        </Botao>
      </>
    )
  }

  // Fora do formulário do Perfil: dentro dele, Enter na busca salvaria o perfil.
  return createPortal(
    <MorphDialog
      open={aberto}
      onClose={aoFechar}
      onClosed={aoFechado}
      from={origem}
      labelledBy="titulo-do-painel"
      // Painel embaixo no celular, janela no centro no computador.
      className="-mb-4 h-[calc(100%+8px)] max-h-none! w-[calc(100%+32px)]! self-end rounded-[28px]! rounded-b-none! bg-superficie-cartao! lg:mb-0 lg:h-[min(680px,calc(100%-32px))] lg:w-[720px]! lg:self-center lg:rounded-[32px]!"
    >
      <div
        data-corpo
        style={{ paddingBottom: teclado }}
        className="flex min-h-0 flex-1 flex-col [&_:focus-visible]:outline-foco [&_input:focus-visible]:shadow-[0_0_0_2px_var(--foco)]"
      >
        <header className="grid gap-3.5 px-5 pt-6 pb-3.5 lg:px-8 lg:pt-8 lg:pb-4">
          <h2 id="titulo-do-painel" className="font-titulo text-[24px] leading-tight font-medium text-texto-principal lg:text-[28px]">
            Adicionar cargo
          </h2>
          <Campo
            ref={campo}
            id="busca-de-cargo"
            rotulo="Busque ou escreva um cargo"
            maxLength={TAMANHO_DO_CARGO}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="search"
            value={texto}
            onChange={(e) => buscar(e.target.value)}
            acao={
              texto && (
                <button
                  type="button"
                  aria-label="Limpar"
                  onClick={() => {
                    buscar('')
                    campo.current?.focus()
                  }}
                  className="absolute top-[3px] right-[3px] grid size-11 place-items-center rounded-full text-texto-principal"
                >
                  <Xis />
                </button>
              )
            }
          />
          {/* O elemento fica sempre na tela: o leitor só anuncia o que muda dentro dele. */}
          <div role="status" className="-mt-3.5">
            {limite && <p className="mt-3.5 rounded-bloco bg-superficie-elevada p-4 text-[14px] leading-[1.45] text-texto-suave">{limite}</p>}
          </div>
        </header>
        <div ref={rolagem} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 lg:px-6 lg:pb-5">
          {achou ? grupos.map((grupo) => <Grupo key={grupo.nome} {...grupo} emDuasColunas={!procurado} />) : semResultado()}
          {!procurado && !cheio && <p className="px-2 pt-4 pb-1 text-texto-apagado texto-legenda">Não achou? Escreva o nome do cargo no campo acima.</p>}
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-superficie-divisor px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] lg:px-8 lg:pt-4 lg:pb-5">
          <p role="status" className="text-texto-principal texto-rotulo-medio tabular-nums">
            {total} de {MAXIMO_DE_CARGOS} cargos
          </p>
          <Botao ref={pronto} tipo="escuro" onClick={aoFechar}>
            Pronto
          </Botao>
        </footer>
      </div>
    </MorphDialog>,
    document.body,
  )
}

export const Xis = () => (
  <svg viewBox="0 0 14 14" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M2 2l10 10M12 2L2 12" />
  </svg>
)

const Recado = ({ children }: { children: ReactNode }) => <p className="px-2 pt-1.5 pb-3.5 text-texto-suave texto-corpo leading-[1.45]">{children}</p>

function Destacado({ texto, trecho }: { texto: string; trecho: Trecho | null }) {
  if (!trecho) return texto
  return (
    <>
      {texto.slice(0, trecho[0])}
      <mark className="-mx-px rounded-[4px] bg-marca-ciano-chip px-[3px] py-px text-texto-principal">{texto.slice(...trecho)}</mark>
      {texto.slice(trecho[1])}
    </>
  )
}

function Grupo({ nome, itens, emDuasColunas }: { nome: string; itens: ReactNode[]; emDuasColunas?: boolean }) {
  return (
    <div role="group" aria-label={nome} className="not-first:mt-3">
      <h3 className="sticky top-0 z-[1] bg-superficie-cartao px-2 pt-3 pb-2.5 font-sans text-[13px] leading-none font-semibold text-texto-apagado">{nome}</h3>
      <div className={cn('grid', emDuasColunas && 'lg:grid-cols-2 lg:gap-x-2')}>{itens}</div>
    </div>
  )
}

type PropsDoItem = { nome: ReactNode; detalhe?: ReactNode; marcado: boolean; travado: boolean; aoTrocar(): void }

/** No limite, o que não está marcado fica apagado e parado, mas ainda recebe o foco: quem usa leitor de tela sabe que existe. */
function Item({ nome, detalhe, marcado, travado, aoTrocar }: PropsDoItem) {
  const parado = travado && !marcado
  return (
    <label
      className={cn(
        'relative flex min-h-12 items-center gap-3 rounded-controle px-2 py-1.5 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-foco',
        parado ? 'text-texto-apagado' : 'cursor-pointer text-texto-principal hover:bg-superficie-elevada',
      )}
    >
      <input
        type="checkbox"
        checked={marcado}
        aria-disabled={parado || undefined}
        onChange={() => parado || aoTrocar()}
        className="absolute m-0 size-6 cursor-[inherit] opacity-0"
      />
      <span
        aria-hidden
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full',
          marcado ? 'bg-marca-ciano text-texto-sobre-cor' : parado ? 'shadow-[inset_0_0_0_2px_var(--superficie-divisor)]' : 'shadow-[inset_0_0_0_2px_#7d7d7d]',
        )}
      >
        {marcado && (
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12.500l4.500 4.500L19 7.500" />
          </svg>
        )}
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className={cn('block text-[16px] leading-[1.3]', marcado && 'font-semibold')}>{nome}</span>
        {detalhe && <span className="mt-px block text-[13px] leading-[1.35] text-texto-apagado">{detalhe}</span>}
      </span>
    </label>
  )
}
