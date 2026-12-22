import { useEffect, useState } from 'react'
import { BotaoTema } from '@/componentes/BotaoTema'
import { Marca } from '@/componentes/Marca'
import { Botao, LinkBotao } from '@/componentes/ui/Botao'
import { ENDERECO_DE_ENTRADA, useSessao } from '@/estado/sessao'

const MOTIVOS = new Map([
  ['pedido_invalido', 'O pedido de entrada venceu. Tente de novo.'],
  ['cancelado', 'Você cancelou a entrada no Discord.'],
  ['codigo_recusado', 'O Discord recusou a entrada. Tente de novo.'],
  ['fora_da_comunidade', 'Só entra quem é membro do servidor da Acelera Dev no Discord.'],
  ['regras_pendentes', 'Aceite as regras do servidor no Discord e tente de novo.'],
  ['discord_indisponivel', 'O Discord não respondeu. Tente de novo em instantes.'],
])
const MOTIVO_GENERICO = 'Algo deu errado. Tente de novo em instantes.'

const lerMotivo = () => {
  const codigo = new URLSearchParams(location.search).get('erro_login')
  return codigo === null ? null : (MOTIVOS.get(codigo) ?? MOTIVO_GENERICO)
}

export default function Entrar() {
  const situacao = useSessao((s) => s.situacao)
  const carregar = useSessao((s) => s.carregar)
  const [motivo] = useState(lerMotivo)
  useEffect(() => {
    if (motivo) history.replaceState(null, '', location.pathname + location.hash)
  }, [motivo])

  return (
    <main className="h-full overflow-y-auto bg-superficie-fundo px-6 py-10 sm:px-12 lg:px-24">
      <BotaoTema className="absolute top-4 right-4 rounded-full bg-superficie-cartao" />
      <div className="mx-auto grid min-h-full max-w-[1240px] content-center gap-12 lg:grid-cols-[minmax(0,1fr)_520px] lg:items-center">
        <div>
          <p className="mb-14 flex items-center gap-3 lg:mb-20">
            <Marca />
            <span className="text-texto-principal titulo-marca">FastApply</span>
          </p>
          <h1 className="font-titulo text-[clamp(40px,6vw,68px)] leading-[1.1] font-medium tracking-[-2px] text-texto-principal">
            Suas candidaturas <span className="block text-marca-ciano-claro">no piloto automático.</span>
          </h1>
          <p className="mt-5 text-texto-apagado texto-corpo">O robô envia, você só aparece nas entrevistas.</p>
          <ul className="mt-10 grid gap-4">
            {['O robô envia por você', 'Currículo que passa no ATS', 'Entrevistas na agenda'].map((item) => (
              <li key={item} className="flex items-center gap-3 text-texto-principal texto-corpo">
                <span aria-hidden className="grid size-7 place-items-center rounded-full bg-marca-ciano-chip text-[12px] text-marca-ciano-claro">
                  ✓
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <section aria-label="Entrar" className="grid justify-items-center gap-4 rounded-[32px] bg-superficie-cartao p-8 text-center sm:p-12">
          {situacao === 'carregando' ? (
            <p role="status" className="py-16 text-texto-apagado texto-corpo">
              Carregando...
            </p>
          ) : (
            <>
              <Marca className="size-[88px] rounded-[24px] [&>svg]:w-14" />
              <h2 className="mt-4 text-texto-principal titulo-destaque">Entrar</h2>
              {situacao === 'erro' ? (
                <>
                  <p role="alert" className="text-texto-suave texto-corpo">
                    Não deu para falar com o servidor.
                  </p>
                  <Botao tamanho="g" className="mt-4 w-full" onClick={() => void carregar()}>
                    Tentar de novo
                  </Botao>
                </>
              ) : (
                <>
                  <p className="text-texto-apagado texto-legenda">Use sua conta do Discord para continuar.</p>
                  {motivo && (
                    <p role="alert" className="w-full rounded-bloco bg-superficie-elevada p-3 text-texto-principal texto-legenda">
                      {motivo}
                    </p>
                  )}
                  <LinkBotao href={ENDERECO_DE_ENTRADA} tamanho="g" className="mt-6 w-full">
                    Entrar com o Discord
                  </LinkBotao>
                </>
              )}
              <div className="mt-6 grid w-full gap-4 pt-6 text-left text-texto-apagado texto-detalhe shadow-[0_-1px_0_var(--superficie-divisor)]">
                <p>Só para membros da comunidade Acelera Dev no Discord.</p>
                <p>Código aberto, licença MIT.</p>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
