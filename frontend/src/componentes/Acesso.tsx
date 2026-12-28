import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Marca } from './Marca'

export const CARTAO = 'grid content-start gap-[18px] rounded-[32px] bg-superficie-cartao px-6 py-7 lg:p-10'

/** Moldura das telas de acesso. Com `chamada`, duas colunas no computador; sem ela, uma coluna. */
export function Acesso({ chamada, children }: { chamada?: { titulo: ReactNode; texto: string }; children: ReactNode }) {
  return (
    <main className="h-full overflow-y-auto bg-superficie-fundo lados-6 pt-[max(40px,env(safe-area-inset-top))] pb-[max(40px,env(safe-area-inset-bottom))] lg:px-20 lg:py-12 [&_:focus-visible]:outline-foco [&_input:focus-visible]:shadow-[0_0_0_2px_var(--foco)]">
      <div
        className={cn(
          'mx-auto grid min-h-full content-center',
          chamada ? 'max-w-[1280px] gap-9 lg:grid-cols-[minmax(0,1fr)_460px] lg:items-center lg:gap-[72px]' : 'max-w-[460px] gap-7',
        )}
      >
        <div>
          <p className="flex items-center gap-3 text-texto-principal titulo-marca">
            <Marca animada />
            AplicaAi
          </p>
          {chamada && (
            <>
              <h1 className="mt-8 font-titulo text-[40px] leading-[1.08] font-medium tracking-[-1.4px] text-texto-principal lg:mt-16 lg:text-[60px] lg:tracking-[-2px]">
                {chamada.titulo}
              </h1>
              <p className="mt-4 max-w-[34ch] text-[17px] text-texto-apagado">{chamada.texto}</p>
            </>
          )}
        </div>
        {children}
      </div>
    </main>
  )
}

/** Aviso que fica acima dos campos, quando o problema não é de um campo só. */
export function Alerta({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-bloco bg-superficie-elevada p-4 text-[14px] font-medium text-texto-erro">
      {children}
    </p>
  )
}

export const TituloDoCartao = ({ children }: { children: ReactNode }) => (
  <h2 className="font-titulo text-[28px] font-medium text-texto-principal">{children}</h2>
)

type PropsDeAviso = { titulo: string; texto: string; tituloRef?: (elemento: HTMLElement | null) => void; children: ReactNode }

/** Tela de acesso com um recado e o que fazer. `tituloRef` deixa o título receber o foco. */
export function Aviso({ titulo, texto, tituloRef, children }: PropsDeAviso) {
  return (
    <Acesso>
      <section className={CARTAO}>
        <div>
          <h1 ref={tituloRef} tabIndex={-1} className="font-titulo text-[28px] leading-[1.15] font-medium tracking-[-0.5px] text-texto-principal">
            {titulo}
          </h1>
          <p className="mt-2 text-texto-suave texto-corpo [overflow-wrap:anywhere]">{texto}</p>
        </div>
        {children}
      </section>
    </Acesso>
  )
}
