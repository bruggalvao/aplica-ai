import { Command } from 'cmdk'
import { Animado } from '@/componentes/icones/Animado'
import { SearchIcon } from '@/componentes/icones/search'
import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useMemo, useRef, useState } from 'react'
import { filtrar, normalizar } from '@/dominio/funil'
import { useLoja } from '@/estado/loja'
import { irPara, podeVer, type Rota } from '@/estado/rota'
import { useDono } from '@/estado/sessao'
import { useTela } from '@/estado/tela'
import { LogoEmpresa } from './Empresa'
import { Etapa } from './ui/Etapa'

const MAXIMO = 6
const TELAS: [Rota, string][] = [
  ['hoje', 'Hoje'],
  ['candidaturas', 'Candidaturas'],
  ['fila', 'Fila do robô'],
  ['agenda', 'Agenda'],
  ['analises', 'Análises'],
  ['mentor', 'Mentor IA'],
  ['integracoes', 'Integrações'],
  ['convidados', 'Convidados'],
  ['perfil', 'Perfil e currículo'],
]

export function Busca() {
  const [aberta, setAberta] = useState(false)
  const [busca, setBusca] = useState('')
  const campo = useRef<HTMLInputElement>(null)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        campo.current?.focus()
        campo.current?.select()
      }
    }
    addEventListener('keydown', atalho)
    return () => removeEventListener('keydown', atalho)
  }, [])

  const fechar = () => {
    setAberta(false)
    setBusca('')
    campo.current?.blur()
  }

  return (
    <Command
      shouldFilter={false}
      loop
      label="Buscar empresa ou tela"
      className="relative min-w-0 flex-1 lg:w-[280px] lg:flex-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') fechar()
      }}
    >
      <div
        ref={caixa}
        data-animar
        className="flex h-11 items-center gap-2.5 rounded-full bg-superficie-cartao pr-[11px] pl-4 transition-shadow focus-within:shadow-[0_0_0_2px_var(--marca-ciano-claro)]"
      >
        <Animado icone={SearchIcon} className="size-4 shrink-0 text-texto-apagado" />
        <Command.Input
          ref={campo}
          id="busca-geral"
          value={busca}
          onValueChange={(texto) => {
            setBusca(texto)
            setAberta(true)
          }}
          onFocus={() => setAberta(true)}
          onClick={() => setAberta(true)}
          onBlur={() => setAberta(false)}
          placeholder="Buscar empresa ou tela"
          className="h-full min-w-0 flex-1 truncate bg-transparent text-texto-principal outline-none texto-campo placeholder:text-texto-apagado max-sm:text-base"
        />
        <kbd className="hidden h-[22px] place-items-center rounded-md bg-superficie-elevada px-[7px] font-sans text-texto-apagado texto-micro sm:grid">
          {aberta ? 'Esc' : 'Ctrl K'}
        </kbd>
      </div>
      <AnimatePresence>
        {aberta && (
          <m.div
            onMouseDown={(e) => e.preventDefault()}
            className="absolute top-full right-0 z-30 mt-2 w-full min-w-[calc(100vw-32px)] origin-top-right overflow-hidden rounded-[20px] bg-superficie-elevada p-2 sombra-flutuante sm:min-w-[520px]"
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.12 } }}
          >
            <Resultados busca={busca} fechar={fechar} origem={() => caixa.current} />
          </m.div>
        )}
      </AnimatePresence>
    </Command>
  )
}

function Resultados({ busca, fechar, origem }: { busca: string; fechar(): void; origem(): HTMLElement | null }) {
  const candidaturas = useLoja((s) => s.candidaturas)
  const abrir = useTela((s) => s.abrir)
  const achadas = useMemo(() => filtrar(candidaturas, { busca, etapa: 'todas', plataforma: 'todas' }).slice(0, MAXIMO), [candidaturas, busca])
  const dono = useDono()
  const telas = TELAS.filter(([rota, nome]) => podeVer(rota, dono) && normalizar(nome).includes(normalizar(busca.trim())))
  const vazio = busca.trim() === ''

  const empresas = achadas.length > 0 && (
    <Command.Group heading={vazio ? 'Últimas candidaturas' : 'Candidaturas'}>
      {achadas.map((c) => (
        <Command.Item
          key={c.id}
          value={c.id}
          onSelect={() => {
            fechar()
            abrir({ tipo: 'candidatura', id: c.id }, origem())
          }}
        >
          <LogoEmpresa nome={c.empresa} className="size-8 rounded-[10px] text-sm" />
          <span className="min-w-0 flex-1 truncate">
            <b className="font-semibold">{c.empresa}</b> <span className="text-apagado">{c.cargo}</span>
          </span>
          <Etapa etapa={c.etapa} />
        </Command.Item>
      ))}
    </Command.Group>
  )

  return (
    <Command.List className="max-h-[min(460px,65dvh)] overflow-y-auto">
      <Command.Empty className="py-10 text-center text-apagado">Nada com esse nome.</Command.Empty>
      {telas.length > 0 && !vazio && (
        <Command.Group heading="Telas">
          {telas.map(([rota, nome]) => (
            <Command.Item
              key={rota}
              value={`tela-${rota}`}
              onSelect={() => {
                fechar()
                irPara(rota)
              }}
            >
              {nome}
            </Command.Item>
          ))}
        </Command.Group>
      )}
      {empresas}
    </Command.List>
  )
}
