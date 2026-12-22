import { useEffect, useRef, useState } from 'react'
import { type Lembrete, LEMBRETES, useIntegracoes } from '@/estado/integracoes'
import { useLoja } from '@/estado/loja'
import { hora } from '@/lib/datas'
import { Icone } from '../ui/Icone'
import { Interruptor } from '../ui/Interruptor'
import { OpcaoSegmentada } from '../ui/OpcaoSegmentada'
import { Desconectar } from './Desconectar'

const TEMPO_SIMULADO = 1100
const TEMPO_PRONTO = 1600
const NOME_LEMBRETE: Record<Lembrete, string> = { '10': '10 min', '30': '30 min', '60': '1 hora' }
const OPCOES = LEMBRETES.map((valor) => ({ valor, nome: NOME_LEMBRETE[valor] }))
const ROTULO_SINC = { parado: 'Sincronizar', indo: 'Sincronizando', pronto: 'Pronto' } as const
const BOTAO_ESCURO = 'h-11 rounded-full bg-texto-sobre-cor px-[22px] text-neutro-branco texto-rotulo transition-transform active:scale-95 disabled:opacity-60'

/** O cartão rosa do Google Agenda: conectar, o que mandar, quando avisar e sincronizar. */
export function CartaoGoogle() {
  const { google, conectarGoogle, desconectarGoogle, ajustarGoogle, sincronizarGoogle } = useIntegracoes()
  const entrevistas = useLoja((s) => s.entrevistas.length)
  const [sinc, setSinc] = useState<keyof typeof ROTULO_SINC>('parado')
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(relogio.current), [])

  const sincronizar = () => {
    if (sinc !== 'parado') return
    setSinc('indo')
    relogio.current = setTimeout(() => {
      sincronizarGoogle()
      setSinc('pronto')
      relogio.current = setTimeout(() => setSinc('parado'), TEMPO_PRONTO)
    }, TEMPO_SIMULADO)
  }

  return (
    <section aria-labelledby="titulo-google" className="flex flex-col gap-5 rounded-cartao bg-marca-rosa p-6 text-texto-sobre-cor">
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-texto-sobre-cor text-neutro-branco">
          <Icone nome="agenda" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="titulo-google" className="titulo-card">
            Google Agenda
          </h2>
          <p className="texto-detalhe">
            {!google.conectado
              ? 'Desconectado'
              : google.sincronizadoEm === null
                ? 'Conectada · ainda não sincronizou'
                : `Conectada · sincronizada às ${hora(google.sincronizadoEm)} (simulação)`}
          </p>
        </div>
      </div>

      {!google.conectado ? (
        <>
          <p className="texto-corpo">
            Suas {entrevistas} entrevistas vão direto para o celular, numa agenda só do FastApply, com lembrete antes de cada uma. Ele não vê seus outros
            compromissos.
          </p>
          <div className="mt-auto flex flex-wrap items-center gap-3">
            <button type="button" onClick={conectarGoogle} className={BOTAO_ESCURO}>
              Conectar Google Agenda
            </button>
            <span className="texto-detalhe">Protótipo: ainda não abre o Google de verdade.</span>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-3">
            <Linha rotulo="Mandar minhas entrevistas">
              <Interruptor
                sobreCor
                rotulo="Mandar minhas entrevistas"
                ligado={google.enviarEntrevistas}
                aoMudar={(enviarEntrevistas) => ajustarGoogle({ enviarEntrevistas })}
              />
            </Linha>
            <Linha rotulo="Achar convites de entrevista" ajuda="O Google pede mais uma permissão: ler sua agenda.">
              <Interruptor
                sobreCor
                rotulo="Achar convites de entrevista"
                ligado={google.lerConvites}
                aoMudar={(lerConvites) => ajustarGoogle({ lerConvites })}
              />
            </Linha>
          </div>
          <div>
            <p className="mb-2 texto-rotulo">Avisar quanto tempo antes</p>
            <OpcaoSegmentada
              rotulo="Avisar quanto tempo antes"
              opcoes={OPCOES}
              valor={google.lembrete}
              aoMudar={(lembrete) => ajustarGoogle({ lembrete })}
              className="bg-neutro-branco/45 [&_[aria-checked=false]]:text-texto-sobre-cor"
            />
          </div>
          <div className="mt-auto flex flex-wrap gap-2">
            <button type="button" onClick={sincronizar} disabled={sinc === 'indo'} className={BOTAO_ESCURO}>
              <span role="status">{ROTULO_SINC[sinc]}</span>
            </button>
            <Desconectar aviso="As entrevistas param de ir para o Google. As que já estão lá continuam." onConfirmar={desconectarGoogle} />
          </div>
        </>
      )}
    </section>
  )
}

function Linha({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span>
        <span aria-hidden className="block texto-rotulo">
          {rotulo}
        </span>
        {ajuda && <span className="block texto-detalhe">{ajuda}</span>}
      </span>
      {children}
    </div>
  )
}
