import { AnimatePresence, domMax, LazyMotion, MotionConfig } from 'motion/react'
import * as m from 'motion/react-m'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Avisos } from './componentes/Avisos'
import { Barra } from './componentes/Barra'
import { ConfirmarCorrecao } from './componentes/ConfirmarCorrecao'
import { Topo } from './componentes/Topo'
import { type Rota, useCodigo, useRota } from './estado/rota'
import { comAMesmaConta, useDono, useSessao } from './estado/sessao'
import { useVagas } from './estado/vagas'
import Convite from './telas/Convite'
import Entrar from './telas/Entrar'
import NovaSenha from './telas/NovaSenha'

const TELAS: Record<Rota, ReturnType<typeof lazy>> = {
  vagas: lazy(() => import('./telas/Vagas')),
  candidaturas: lazy(() => import('./telas/Candidaturas')),
  perfil: lazy(() => import('./telas/Perfil')),
  convidados: lazy(() => import('./telas/Convidados')),
}

export function App() {
  const dentro = useSessao((s) => s.situacao === 'dentro')
  const contaId = useSessao((s) => s.conta?.id)
  const convite = useCodigo('convite')
  const novaSenha = useCodigo('nova-senha')
  useEffect(() => {
    void useSessao.getState().carregar()
  }, [])
  // O link vale mais que a sessão. Outro link na mesma aba recomeça do zero.
  if (convite !== null) return <Convite key={convite} codigo={convite} />
  if (novaSenha !== null) return <NovaSenha key={novaSenha} codigo={novaSenha} />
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
  // Quem não pode ver a tela cai em Vagas antes de ela existir: nada dela é desenhado nem pedido.
  const rota = useRota(useDono())
  const rolagem = useRef<HTMLElement>(null)
  const Tela = TELAS[rota]
  // O menu mostra as vagas novas em qualquer tela. Quem entra por Vagas já recebe o número com os filtros dela.
  const [entrouPorVagas] = useState(rota === 'vagas')
  useEffect(() => {
    if (!entrouPorVagas) void comAMesmaConta(() => useVagas.getState().contarNovas())
  }, [entrouPorVagas])
  useEffect(() => {
    rolagem.current?.scrollTo(0, 0)
  }, [rota])

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
        <div className="flex h-full bg-superficie-lateral lg:pt-[env(safe-area-inset-top)] lg:pb-[env(safe-area-inset-bottom)]">
          <Barra rota={rota} />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-superficie-fundo max-lg:lados-0 lg:my-2.5 lg:mr-2.5 lg:rounded-cartao">
            <Topo rota={rota} />
            <main
              ref={rolagem}
              className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto max-lg:mb-[calc(92px+max(16px,env(safe-area-inset-bottom)))]"
            >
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
        <ConfirmarCorrecao />
        <Avisos />
      </MotionConfig>
    </LazyMotion>
  )
}
