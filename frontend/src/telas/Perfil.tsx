import * as m from 'motion/react-m'
import { type DragEvent, useDeferredValue, useRef, useState } from 'react'
import { usePessoa } from '@/componentes/MenuConta'
import { Avatar } from '@/componentes/ui/Avatar'
import { Painel } from '@/componentes/ui/Bloco'
import { Botao } from '@/componentes/ui/Botao'
import { Campo } from '@/componentes/ui/Campo'
import { Icone, type NomeIcone } from '@/componentes/ui/Icone'
import { faixaDaNota } from '@/dominio/ats'
import { useAts } from '@/estado/ats'
import { useLoja } from '@/estado/loja'
import { irPara, podeVer, type Rota } from '@/estado/rota'
import { useDono } from '@/estado/sessao'

const TAMANHO_MAXIMO = 300_000

export default function Perfil() {
  const perfil = useLoja((s) => s.perfil)
  const pessoa = usePessoa()
  const dono = useDono()
  const { salvarPerfil, avisar } = useLoja.getState()
  const [nome, setNome] = useState(perfil.nome)
  const [cargo, setCargo] = useState(perfil.cargo)
  const [tex, setTex] = useState(perfil.tex)
  const [sobre, setSobre] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  const numeros = useRef<HTMLPreElement>(null)
  const ats = useAts(useDeferredValue(tex))
  const mudou = nome !== perfil.nome || cargo !== perfil.cargo || tex !== perfil.tex

  const ler = async (escolhido: File | undefined) => {
    if (!escolhido) return
    if (!escolhido.name.toLowerCase().endsWith('.tex')) return avisar({ texto: 'Só aceito arquivo .tex' })
    if (escolhido.size > TAMANHO_MAXIMO) return avisar({ texto: 'Arquivo grande demais' })
    setTex((await escolhido.text()).replace(/\r\n/g, '\n'))
  }
  const soltar = (e: DragEvent) => {
    e.preventDefault()
    setSobre(false)
    void ler(e.dataTransfer.files[0])
  }

  const salvarEMentor = () => {
    if (mudou) salvarPerfil({ nome, cargo, tex })
    irPara('mentor')
  }

  return (
    <div className="grid gap-3 px-4 pb-8 lg:grid-cols-[372px_minmax(0,1fr)] lg:px-8">
      <div className="grid content-start gap-3">
        <Painel className="flex flex-col gap-4 p-6">
          <Avatar nome={nome || pessoa.nome} tamanho="g" />
          <div>
            <p className="font-titulo text-[38px] leading-tight font-medium tracking-[-0.5px] text-texto-principal">{nome || pessoa.nome}</p>
            <p className="mt-1 text-texto-apagado texto-legenda">{cargo || 'Cargo que você busca'}</p>
          </div>
        </Painel>

        <section aria-label="Nota de ATS" className="flex flex-col gap-5 rounded-cartao bg-marca-amarelo p-6 text-texto-sobre-cor">
          <h2 className="titulo-card">Nota de ATS</h2>
          <div className="flex items-center gap-5">
            <Medidor nota={ats.nota} />
            <div className="min-w-0">
              <p className="texto-corpo-forte">{ats.vazio ? 'Sem currículo ainda' : faixaDaNota(ats.nota)}</p>
              <p className="mt-1 texto-legenda">{ats.vazio ? 'Cole o .tex e a nota aparece.' : 'Muda na hora, enquanto você escreve.'}</p>
            </div>
          </div>
          <ul className="grid gap-3">
            {ats.criterios.map((c) => {
              const cheio = c.pontos === c.maximo
              return (
                <li key={c.id} className="flex gap-3">
                  <span
                    aria-hidden
                    className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-texto-sobre-cor text-[12px] font-bold text-marca-amarelo"
                  >
                    {cheio ? '✓' : '!'}
                  </span>
                  <span className="min-w-0">
                    <span className="block texto-rotulo">
                      {c.nome}{' '}
                      <span className="tabular-nums texto-detalhe">
                        {c.pontos}/{c.maximo}
                      </span>
                    </span>
                    <span className="block texto-detalhe">{c.dica}</span>
                  </span>
                </li>
              )
            })}
          </ul>
          {!ats.vazio && (
            <button
              type="button"
              onClick={salvarEMentor}
              className="mt-1 h-11 self-start rounded-full bg-texto-sobre-cor px-[22px] text-neutro-branco transition-transform texto-rotulo active:scale-95"
            >
              {mudou ? 'Salvar e falar com o mentor' : 'Falar com o mentor'}
            </button>
          )}
          <p className="texto-detalhe">É uma estimativa nossa. Cada empresa usa um robô diferente.</p>
        </section>

        <nav aria-label="Atalhos" className="grid gap-2 lg:hidden">
          {ATALHOS.filter((a) => podeVer(a.rota, dono)).map((a) => (
            <a key={a.rota} href={`#${a.rota}`} className="flex items-center gap-3 rounded-bloco bg-superficie-cartao p-4 text-texto-principal texto-rotulo">
              <Icone nome={a.icone} />
              <span className="flex-1">{a.nome}</span>
              <span aria-hidden className="text-texto-apagado">
                ›
              </span>
            </a>
          ))}
        </nav>
      </div>

      <Painel
        className="flex min-w-0 flex-col gap-5 p-7"
        onDragOver={(e) => {
          e.preventDefault()
          setSobre(true)
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={soltar}
      >
        <h2 className="text-texto-principal titulo-card">Seus dados</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="perfil-nome" rotulo="Nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Campo id="perfil-cargo" rotulo="Cargo que você busca" value={cargo} onChange={(e) => setCargo(e.target.value)} />
        </div>
        <label htmlFor="curriculo-tex" className="mt-2 text-texto-principal titulo-card">
          Currículo em LaTeX
        </label>
        <div className="flex flex-wrap items-center gap-4 rounded-bloco bg-superficie-elevada p-4">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-marca-ciano-chip text-marca-ciano-claro texto-micro-forte">
            .tex
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-texto-principal texto-rotulo">{ats.vazio ? 'Nenhum currículo ainda' : `${tex.split('\n').length} linhas de LaTeX`}</b>
            <span id="ajuda-tex" className="block text-texto-apagado texto-detalhe">
              O robô usa este currículo como base para cada vaga. Cole o código ou solte o arquivo aqui.
            </span>
          </span>
          <input
            ref={arquivo}
            id="arquivo-tex"
            aria-label="Arquivo .tex"
            type="file"
            accept=".tex"
            className="hidden"
            onChange={(e) => {
              void ler(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <Botao tipo="claro" tamanho="p" onClick={() => arquivo.current?.click()}>
            Abrir .tex
          </Botao>
        </div>
        <div
          className={`flex h-[420px] overflow-hidden rounded-bloco font-mono text-[16px] leading-[1.7] lg:text-[13px] transition-colors lg:h-auto lg:min-h-[300px] lg:flex-1 ${sobre ? 'bg-marca-amarelo/15 shadow-[inset_0_0_0_2px_var(--marca-amarelo)]' : 'bg-superficie-fundo'}`}
        >
          <pre ref={numeros} aria-hidden className="w-12 shrink-0 overflow-hidden pt-4 pr-3 pb-12 text-right text-texto-fraco select-none">
            {Array.from({ length: tex.split('\n').length }, (_, i) => i + 1).join('\n')}
          </pre>
          <textarea
            id="curriculo-tex"
            aria-describedby="ajuda-tex"
            spellCheck={false}
            wrap="off"
            maxLength={TAMANHO_MAXIMO}
            value={tex}
            onChange={(e) => setTex(e.target.value)}
            onScroll={(e) => {
              if (numeros.current) numeros.current.scrollTop = e.currentTarget.scrollTop
            }}
            placeholder={'\\documentclass{article}\n\\begin{document}\n...'}
            className="min-w-0 flex-1 resize-none bg-transparent py-4 pr-4 text-texto-suave outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao disabled={!mudou} onClick={() => salvarPerfil({ nome, cargo, tex })}>
            {mudou ? 'Salvar' : 'Tudo salvo'}
          </Botao>
        </div>
      </Painel>
    </div>
  )
}

const ATALHOS: { rota: Rota; nome: string; icone: NomeIcone }[] = [
  { rota: 'analises', nome: 'Análises', icone: 'analises' },
  { rota: 'mentor', nome: 'Mentor IA', icone: 'mentor' },
  { rota: 'integracoes', nome: 'Integrações', icone: 'integracoes' },
  { rota: 'convidados', nome: 'Convidados', icone: 'convidados' },
]

const TRACOS = 36
const PONTOS = Array.from({ length: TRACOS }, (_, ordem) => {
  const angulo = ((135 + (ordem * 270) / (TRACOS - 1)) * Math.PI) / 180
  const ponto = (raio: number) => [66 + Math.cos(angulo) * raio, 66 + Math.sin(angulo) * raio]
  const [x1, y1] = ponto(50)
  const [x2, y2] = ponto(62)
  return { ordem, x1, y1, x2, y2 }
})

/** Medidor da nota: tracinhos num arco de 270 graus. Os cheios são a nota. */
function Medidor({ nota }: { nota: number }) {
  const cheios = Math.round((nota / 100) * TRACOS)
  return (
    <div className="relative size-[132px] shrink-0" role="img" aria-label={`Nota ${nota} de 100`}>
      <svg viewBox="0 0 132 132" className="size-full" aria-hidden>
        {PONTOS.map((p) => (
          <m.line
            key={p.ordem}
            x1={p.x1}
            y1={p.y1}
            x2={p.x2}
            y2={p.y2}
            strokeWidth={4}
            strokeLinecap="round"
            initial={false}
            animate={{ stroke: p.ordem < cheios ? '#111111' : 'rgba(17,17,17,0.22)' }}
            transition={{ delay: p.ordem * 0.008 }}
          />
        ))}
      </svg>
      <span aria-hidden className="absolute inset-0 grid place-content-center text-center">
        <span className="font-titulo text-[40px] leading-none font-medium tabular-nums">{nota}</span>
        <span className="texto-detalhe">de 100</span>
      </span>
    </div>
  )
}
