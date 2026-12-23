import { AnimatePresence, domMax, LazyMotion, MotionConfig } from 'motion/react'
import * as m from 'motion/react-m'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { Avisos } from './componentes/Avisos'
import { Barra } from './componentes/Barra'
import { Modais } from './componentes/Modais'
import { Topo } from './componentes/Topo'
import { useRobo } from './estado/robo'
import { podeVer, type Rota, useConvite, useRota } from './estado/rota'
import { useDono, useSessao } from './estado/sessao'
import Convite from './telas/Convite'
import Entrar from './telas/Entrar'

const TELAS: Record<Rota, ReturnType<typeof lazy>> = {
  hoje: lazy(() => import('./telas/Hoje')),
  candidaturas: lazy(() => import('./telas/Candidaturas')),
  fila: lazy(() => import('./telas/Fila')),
  agenda: lazy(() => import('./telas/Agenda')),
  analises: lazy(() => import('./telas/Analises')),
  mentor: lazy(() => import('./telas/Mentor')),
  integracoes: lazy(() => import('./telas/Integracoes')),
  convidados: lazy(() => import('./telas/Convidados')),
  perfil: lazy(() => import('./telas/Perfil')),
}

export function App() {
  const dentro = useSessao((s) => s.situacao === 'dentro')
  const contaId = useSessao((s) => s.conta?.id)
  const convite = useConvite()
  useEffect(() => {
    void useSessao.getState().carregar()
  }, [])
  // O link do convite vale mais que a sessão. Outro link na mesma aba recomeça do zero.
  if (convite !== null) return <Convite key={convite} codigo={convite} />
  // Outra conta remonta as telas: rascunho, relógio e janela aberta não passam de uma para a outra.
  if (dentro) return <Portal key={contaId} />
  // O botão de tema é animado: sem o carregador, o ícone não aparece.
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <Entrar />
      </MotionConfig>
    </LazyMotion>
  )
}

function Portal() {
  const pedida = useRota()
  // Quem não pode ver a tela cai no Hoje antes de ela existir: nada dela é desenhado nem pedido.
  const rota = podeVer(pedida, useDono()) ? pedida : 'hoje'
  const rolagem = useRef<HTMLElement>(null)
  const Tela = TELAS[rota]
  useRobo()
  useEffect(() => {
    rolagem.current?.scrollTo(0, 0)
  }, [rota])

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
        <div className="flex h-full bg-superficie-lateral">
          <Barra rota={rota} />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-superficie-fundo lg:my-2.5 lg:mr-2.5 lg:rounded-cartao">
            <Topo rota={rota} />
            <main ref={rolagem} className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto max-lg:mb-[108px]">
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={rota}
                  className="h-full"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.12 } }}
                >
                  <Suspense fallback={null}>
                    <Tela />
                  </Suspense>
                </m.div>
              </AnimatePresence>
            </main>
          </div>
        </div>
        <Modais />
        <Avisos />
      </MotionConfig>
    </LazyMotion>
  )
}
