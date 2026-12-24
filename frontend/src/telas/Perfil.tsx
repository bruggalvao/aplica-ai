import { type DragEvent, useRef, useState } from 'react'
import { usePessoa } from '@/componentes/MenuConta'
import { Avatar } from '@/componentes/ui/Avatar'
import { Painel } from '@/componentes/ui/Bloco'
import { Botao } from '@/componentes/ui/Botao'
import { Campo } from '@/componentes/ui/Campo'
import { useLoja } from '@/estado/loja'

const TAMANHO_MAXIMO = 300_000

export default function Perfil() {
  const perfil = useLoja((s) => s.perfil)
  const pessoa = usePessoa()
  const { salvarPerfil, avisar } = useLoja.getState()
  const [nome, setNome] = useState(perfil.nome)
  const [cargo, setCargo] = useState(perfil.cargo)
  const [tex, setTex] = useState(perfil.tex)
  const [sobre, setSobre] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  const numeros = useRef<HTMLPreElement>(null)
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
            <b className="block text-texto-principal texto-rotulo">
              {tex.trim() === '' ? 'Nenhum currículo ainda' : `${tex.split('\n').length} linhas de LaTeX`}
            </b>
            <span id="ajuda-tex" className="block text-texto-apagado texto-detalhe">
              Cole o código ou solte o arquivo aqui.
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
