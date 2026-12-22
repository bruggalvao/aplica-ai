import * as m from 'motion/react-m'
import { useEffect, useMemo, useState } from 'react'
import { type Conta, CONTAS_DO_ROBO, type ContaDoRobo, enviadasHojePorPlataforma, gerarCodigo, TETO_SEGURO, VALIDADE_DO_CODIGO } from '@/dominio/robo'
import { useIntegracoes } from '@/estado/integracoes'
import { META_DO_DIA, useLoja } from '@/estado/loja'
import { hora } from '@/lib/datas'
import { LogoEmpresa } from '../Empresa'
import { enviadasNoDia } from '@/dominio/funil'
import { Painel } from '../ui/Bloco'
import { Botao } from '../ui/Botao'
import { Icone } from '../ui/Icone'
import { Interruptor } from '../ui/Interruptor'
import { Comando } from './Comando'
import { Desconectar } from './Desconectar'

const PERFIL_NAVEGADOR: Record<ContaDoRobo, string> = { LinkedIn: 'linkedin', Gupy: 'gupy' }
const BOTAO_TETO = 'grid size-9 place-items-center rounded-full bg-superficie-elevada text-texto-principal disabled:opacity-40'

/** O cartão ciano do robô: estado, liga e pausa, e desconectar. Sem robô, vira o passo a passo para conectar. */
export function CartaoRobo() {
  const conectado = useIntegracoes((s) => s.roboConectado)
  return conectado ? <Conectado /> : <Parear />
}

function Conectado() {
  const { ultimoSinal, desconectarRobo } = useIntegracoes()
  const { candidaturas, roboLigado, alternarRobo } = useLoja()
  const hoje = useMemo(() => enviadasNoDia(candidaturas), [candidaturas])
  return (
    <section aria-labelledby="titulo-robo" className="flex flex-col gap-5 rounded-cartao bg-marca-ciano p-6 text-texto-sobre-cor">
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-texto-sobre-cor text-neutro-branco">
          <Icone nome="fila" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="titulo-robo" className="titulo-card">
            Robô de candidatura
          </h2>
          <p className="texto-detalhe">Conectado · {roboLigado ? 'enviando' : 'em pausa'}</p>
        </div>
        <Interruptor sobreCor rotulo="Robô enviando" ligado={roboLigado} aoMudar={alternarRobo} />
      </div>
      <p className="texto-corpo">
        Ele roda na sua máquina e envia por você nas contas abaixo. Hoje: {hoje} de {META_DO_DIA}.
      </p>
      <p className="-mt-3 texto-detalhe">Último sinal às {hora(ultimoSinal)}. Roda às 9h e às 19h.</p>
      <div className="mt-auto flex flex-wrap gap-2">
        <Desconectar aviso="O robô para de enviar e some daqui. Suas candidaturas ficam salvas." onConfirmar={desconectarRobo} />
      </div>
    </section>
  )
}

/** Contas que o robô usa, com o limite por dia de cada uma e o login que venceu. */
export function ContasDoRobo() {
  const contas = useIntegracoes((s) => s.contas)
  const conectado = useIntegracoes((s) => s.roboConectado)
  const candidaturas = useLoja((s) => s.candidaturas)
  const enviadas = useMemo(() => enviadasHojePorPlataforma(candidaturas), [candidaturas])
  if (!conectado) return null
  return (
    <section aria-labelledby="titulo-contas" className="lg:col-span-2">
      <h2 id="titulo-contas" className="mt-4 text-texto-principal titulo-card">
        Contas do robô
      </h2>
      <p className="mt-1 mb-4 text-texto-apagado texto-legenda">
        O limite por dia protege sua conta de bloqueio. O máximo é {TETO_SEGURO}. Ashby, Greenhouse e Lever não pedem login.
      </p>
      <Painel className="p-3">
        <ul className="grid gap-1">
          {CONTAS_DO_ROBO.map((conta) => (
            <LinhaConta key={conta} conta={conta} dados={contas[conta]} enviadas={enviadas.get(conta) ?? 0} />
          ))}
        </ul>
      </Painel>
    </section>
  )
}

function LinhaConta({ conta, dados: { logada, teto }, enviadas }: { conta: ContaDoRobo; dados: Conta; enviadas: number }) {
  const { mudarTeto, religarConta } = useIntegracoes.getState()
  const [arrumando, setArrumando] = useState(false)
  return (
    <m.li layout className={logada ? 'rounded-bloco p-3' : 'rounded-bloco bg-superficie-elevada p-3'}>
      <div className="flex flex-wrap items-center gap-3">
        <LogoEmpresa nome={conta} className={logada ? '' : 'bg-superficie-cartao'} />
        <div className="min-w-[140px] flex-1">
          <p className="text-texto-principal texto-rotulo">{conta}</p>
          <p className="flex items-center gap-1.5 text-texto-apagado texto-detalhe">
            <span aria-hidden className={`size-2 rounded-full ${logada ? 'bg-status-verde' : 'bg-status-coral'}`} />
            {logada ? `Conectado · ${enviadas} de ${teto} hoje` : 'Login vencido · o robô parou de enviar por lá'}
          </p>
        </div>
        {logada ? (
          <>
            <span aria-hidden className="hidden h-1.5 w-40 overflow-hidden rounded-full bg-superficie-elevada sm:block">
              <span className="block h-full rounded-full bg-marca-ciano" style={{ width: `${teto === 0 ? 0 : Math.min(100, (enviadas / teto) * 100)}%` }} />
            </span>
            <div role="group" aria-label={`Limite por dia: ${conta}`} className="flex items-center gap-1">
              <button type="button" aria-label="Diminuir" disabled={teto === 0} onClick={() => mudarTeto(conta, teto - 1)} className={BOTAO_TETO}>
                −
              </button>
              <m.output
                key={teto}
                initial={{ y: -6, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                className="w-9 text-center text-texto-principal tabular-nums texto-rotulo"
              >
                {teto}
              </m.output>
              <button type="button" aria-label="Aumentar" disabled={teto === TETO_SEGURO} onClick={() => mudarTeto(conta, teto + 1)} className={BOTAO_TETO}>
                +
              </button>
            </div>
          </>
        ) : (
          <Botao tamanho="p" aria-expanded={arrumando} onClick={() => setArrumando((a) => !a)}>
            Arrumar login
          </Botao>
        )}
      </div>
      {!logada && arrumando && (
        <m.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mt-4 grid gap-3">
          <p className="text-texto-suave texto-legenda">
            As vagas da {conta} estão esperando. Rode isto na máquina do robô e entre na sua conta. A senha nunca passa por aqui.
          </p>
          <Comando texto={`sh navegador/tela-remota.sh ${PERFIL_NAVEGADOR[conta]}`} />
          <Botao tipo="claro" tamanho="p" className="justify-self-start" onClick={() => religarConta(conta)}>
            Já entrei
          </Botao>
        </m.div>
      )}
    </m.li>
  )
}

const novoConvite = () => ({ codigo: gerarCodigo(), venceEm: Date.now() + VALIDADE_DO_CODIGO })

function Parear() {
  const conectar = useIntegracoes((s) => s.conectarRobo)
  const [convite, setConvite] = useState(novoConvite)
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(relogio)
  }, [])
  const segundos = Math.max(0, Math.ceil((convite.venceEm - agora) / 1000))
  const venceu = segundos === 0
  const renovar = () => {
    setAgora(Date.now())
    setConvite(novoConvite())
  }
  return (
    <Painel aria-labelledby="titulo-robo" className="flex flex-col gap-5">
      <div>
        <h2 id="titulo-robo" className="text-texto-principal titulo-card">
          Conecte seu robô
        </h2>
        <p className="mt-1 text-texto-apagado texto-legenda">Ele roda na sua máquina e liga para cá. Você não abre porta nenhuma.</p>
      </div>
      <div className="rounded-bloco bg-superficie-elevada p-6 text-center">
        <p className="text-texto-apagado texto-detalhe">Código de conexão</p>
        <m.p
          key={convite.codigo}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: venceu ? 0.35 : 1, y: 0 }}
          className="my-2 font-mono text-[clamp(28px,5vw,40px)] leading-none font-medium text-texto-principal"
        >
          {convite.codigo}
        </m.p>
        {venceu ? (
          <Botao tipo="claro" tamanho="p" onClick={renovar}>
            Gerar outro código
          </Botao>
        ) : (
          <p className="text-texto-apagado tabular-nums texto-detalhe">
            Vale por {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')} e só uma vez
          </p>
        )}
      </div>
      <div className="grid gap-2">
        <p className="text-texto-principal texto-rotulo">Rode na pasta do robô</p>
        <Comando texto={`node portal/conectar.mjs ${convite.codigo}`} />
        <p className="text-texto-apagado texto-detalhe">Protótipo: este comando ainda vai ser criado.</p>
      </div>
      <Botao disabled={venceu} onClick={conectar} className="self-start">
        Simular a conexão
      </Botao>
    </Painel>
  )
}
