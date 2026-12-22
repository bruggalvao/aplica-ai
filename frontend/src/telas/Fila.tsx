import { AnimatePresence, useMotionValue, useTransform } from 'motion/react'
import * as m from 'motion/react-m'
import { useState } from 'react'
import { LogoEmpresa } from '@/componentes/Empresa'
import { Pet } from '@/componentes/fluid/pet/Pet'
import { Avatar } from '@/componentes/ui/Avatar'
import { Painel } from '@/componentes/ui/Bloco'
import { Botao } from '@/componentes/ui/Botao'
import { BotaoSeta } from '@/componentes/ui/BotaoSeta'
import { Chip } from '@/componentes/ui/Chip'
import type { Vaga } from '@/dominio/tipos'
import { useRoboAtivo } from '@/estado/integracoes'
import { useLoja } from '@/estado/loja'

const DISTANCIA = 110
const VELOCIDADE = 600
type Destino = 'enviar' | 'pular'

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-bloco bg-superficie-elevada px-[18px] py-4">
      <p className="text-texto-apagado texto-detalhe">{titulo}</p>
      <p className="mt-1.5 text-texto-principal texto-corpo-medio">{children}</p>
    </div>
  )
}

/** A vaga da vez. No celular dá para arrastar: direita envia, esquerda pula. */
function Vez({ vaga, decidir }: { vaga: Vaga; decidir(destino: Destino): void }) {
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-300, 300], [-6, 6])
  const enviar = useTransform(x, [20, DISTANCIA], [0, 1])
  const pular = useTransform(x, [-DISTANCIA, -20], [1, 0])
  return (
    <m.div
      className="relative flex cursor-grab touch-pan-y flex-col gap-5 select-none active:cursor-grabbing"
      style={{ x, rotate }}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      variants={{ sair: (destino: Destino) => ({ x: destino === 'enviar' ? 480 : -480, opacity: 0, transition: { duration: 0.26 } }) }}
      exit="sair"
      drag="x"
      dragSnapToOrigin
      dragElastic={0.6}
      dragConstraints={{ left: 0, right: 0 }}
      onDragEnd={(_, { offset, velocity }) => {
        if (offset.x > DISTANCIA || velocity.x > VELOCIDADE) decidir('enviar')
        else if (offset.x < -DISTANCIA || velocity.x < -VELOCIDADE) decidir('pular')
      }}
    >
      <m.span
        aria-hidden
        style={{ opacity: enviar }}
        className="absolute top-0 right-0 rounded-full bg-status-verde px-4 py-2 text-texto-sobre-cor texto-rotulo"
      >
        Enviar
      </m.span>
      <m.span
        aria-hidden
        style={{ opacity: pular }}
        className="absolute top-0 right-0 rounded-full bg-status-coral px-4 py-2 text-texto-sobre-cor texto-rotulo"
      >
        Pular
      </m.span>
      <div className="flex items-center gap-5">
        <Avatar nome={vaga.empresa} tamanho="g" />
        <div className="min-w-0">
          <h2 className="truncate text-[40px] leading-tight font-medium tracking-[-1px] text-texto-principal font-titulo lg:text-5xl">{vaga.empresa}</h2>
          <p className="mt-1 text-texto-apagado texto-corpo">{[vaga.cargo, vaga.plataforma, vaga.salario ?? 'Salário não informado'].join(' · ')}</p>
        </div>
      </div>
      <Chip tipo="destaque" className="self-start">
        Combina {vaga.aderencia} de 10
      </Chip>
      <h3 className="mt-1 text-texto-principal titulo-card">Sobre a vaga</h3>
      <div className="grid gap-3">
        <Bloco titulo="Por que esta vaga">{vaga.motivo}.</Bloco>
        <Bloco titulo="Combina com você">{vaga.aderencia} de 10</Bloco>
        {vaga.palavras.length > 0 && <Bloco titulo="O robô destaca no currículo">{vaga.palavras.join(' · ')}</Bloco>}
      </div>
    </m.div>
  )
}

export default function Fila() {
  const { fila, pendencias, enviarVaga, pularVaga, concluirPendencia } = useLoja()
  const roboAtivo = useRoboAtivo()
  const [destino, setDestino] = useState<Destino>('enviar')
  const [vaga, ...proximas] = fila
  const decidir = (escolha: Destino) => {
    if (!vaga) return
    setDestino(escolha)
    if (escolha === 'enviar') enviarVaga(vaga.id)
    else pularVaga(vaga.id)
  }

  return (
    <div className="grid gap-3 px-4 pb-8 lg:grid-cols-[minmax(0,1fr)_412px] lg:px-8">
      <Painel
        role="group"
        aria-label="Vaga da vez. Seta direita envia, seta esquerda pula"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === 'ArrowRight') decidir('enviar')
          if (e.key === 'ArrowLeft') decidir('pular')
        }}
        className="flex min-h-[560px] flex-col gap-6 overflow-hidden p-7 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--marca-ciano-claro)] lg:self-start"
      >
        {vaga ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Chip tipo="info">{roboAtivo ? 'Próxima a enviar' : 'Robô parado: envie na mão'}</Chip>
              <Chip tipo="info" className="gap-2">
                <span aria-hidden className="size-2 rounded-full bg-marca-ciano-claro" />
                Vaga 1 de {fila.length}
              </Chip>
            </div>
            <AnimatePresence mode="popLayout" custom={destino} initial={false}>
              <Vez key={vaga.id} vaga={vaga} decidir={decidir} />
            </AnimatePresence>
            <div className="mt-auto flex flex-wrap gap-3 pt-4">
              <BotaoSeta tipo="primario" onClick={() => decidir('enviar')} className="min-w-[240px] max-sm:flex-1">
                Enviar agora
              </BotaoSeta>
              <Botao tipo="escuro" tamanho="g" onClick={() => decidir('pular')}>
                Pular
              </Botao>
            </div>
          </>
        ) : (
          <div className="m-auto grid justify-items-center gap-3 text-center">
            <div className="size-24">
              <Pet mood="happy" color="var(--marca-ciano)" />
            </div>
            <h2 className="text-texto-principal titulo-destaque">Fila zerada</h2>
            <p className="text-texto-apagado texto-corpo">Na próxima busca chegam vagas novas.</p>
          </div>
        )}
      </Painel>

      <div className="grid content-start gap-3">
        {pendencias.length > 0 && (
          <section className="rounded-cartao bg-marca-amarelo p-6 text-texto-sobre-cor">
            <h2 className="titulo-card">Pararam no captcha</h2>
            <p className="mt-1 mb-4 texto-legenda">As respostas já estão prontas. Abra a vaga, passe no teste de humano e marque aqui.</p>
            <ul className="grid gap-3">
              <AnimatePresence initial={false}>
                {pendencias.map((p) => (
                  <m.li key={p.id} layout exit={{ opacity: 0, x: 60 }} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <b className="block truncate texto-rotulo">{p.empresa}</b>
                      <span className="block truncate texto-detalhe">
                        {p.cargo} · {p.respostas} respostas
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => concluirPendencia(p.id)}
                      className="h-[38px] shrink-0 rounded-full bg-texto-sobre-cor px-4 text-neutro-branco transition-transform texto-botao active:scale-95"
                    >
                      Já enviei<span className="sr-only"> para {p.empresa}</span>
                    </button>
                  </m.li>
                ))}
              </AnimatePresence>
            </ul>
          </section>
        )}
        {proximas.length > 0 && (
          <Painel>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="text-texto-principal titulo-card">Próximas na fila</h2>
              <p className="text-texto-apagado texto-detalhe">{proximas.length} depois desta</p>
            </div>
            <ol>
              {proximas.map((v) => (
                <m.li key={v.id} layout="position" className="flex items-center gap-3 py-2.5">
                  <LogoEmpresa nome={v.empresa} />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-texto-principal texto-rotulo">{v.empresa}</b>
                    <span className="block truncate text-texto-apagado texto-detalhe">{v.cargo}</span>
                  </span>
                  <span className="text-texto-principal tabular-nums texto-rotulo">
                    <span className="sr-only">Combina </span>
                    {v.aderencia}/10
                  </span>
                </m.li>
              ))}
            </ol>
          </Painel>
        )}
      </div>
    </div>
  )
}
