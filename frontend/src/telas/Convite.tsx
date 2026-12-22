import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { Acesso, Alerta, CARTAO, TituloDoCartao } from '@/componentes/Acesso'
import { Botao } from '@/componentes/ui/Botao'
import { Campo, CampoSenha } from '@/componentes/ui/Campo'
import { conferirConvite, criarConta, type DadosDoConvite, type Recusa, type Resposta } from '@/estado/acesso'
import { textoDaRecusa, useEnvio, useEspera } from '@/estado/envio'
import { type Conta, FALHA_AO_SAIR, useSessao } from '@/estado/sessao'

const CODIGO_VALIDO = /^[A-Za-z0-9_-]+$/
const MORTO: Recusa = { tipo: 'recusa', status: 410, detalhe: null, campos: [], espera: 0 }
const SEM_SERVIDOR = 'Não deu para falar com o servidor.'

const TEXTOS = {
  semInternet: 'Sem internet. A conta não foi criada. Tente de novo quando a conexão voltar.',
  // Sem resposta, a conta pode ter sido criada: não afirme o contrário.
  semResposta: 'Não deu para confirmar. Tente de novo; se o convite não valer mais, entre com a senha que você criou.',
  campos: ['senha'],
}

/** A tela de `#convite/<código>`, com ou sem conta aberta. */
export default function Convite({ codigo }: { codigo: string }) {
  const situacao = useSessao((s) => s.situacao)
  const conta = useSessao((s) => s.conta)
  const [resposta, setResposta] = useState<Resposta<DadosDoConvite> | null>(CODIGO_VALIDO.test(codigo) ? null : MORTO)

  useEffect(() => {
    if (!resposta) void conferirConvite(codigo).then(setResposta)
  }, [codigo, resposta])

  if (!resposta || situacao === 'carregando')
    return (
      <Acesso>
        <p role="status" className={`${CARTAO} py-16 text-center text-texto-apagado texto-corpo`}>
          Carregando...
        </p>
      </Acesso>
    )
  if (resposta.tipo === 'recusa' && resposta.status === 410) return <LinkMorto />
  if (resposta.tipo !== 'ok' || situacao === 'erro') {
    const recusa = resposta.tipo === 'recusa' ? resposta : null
    const tentar = () => {
      if (situacao === 'erro') void useSessao.getState().carregar()
      if (resposta.tipo !== 'ok') setResposta(null)
    }
    return <Falha mensagem={recusa ? textoDaRecusa(recusa) : SEM_SERVIDOR} espera={recusa?.status === 429 ? recusa.espera : 0} aoTentar={tentar} />
  }
  if (situacao === 'dentro' && conta) return <OutraConta conta={conta} email={resposta.dados.email} />
  return <CriarConta codigo={codigo} convite={resposta.dados} aoMorrer={setResposta} />
}

function Aviso({ titulo, texto, children }: { titulo: string; texto: string; children: ReactNode }) {
  return (
    <Acesso>
      <section className={CARTAO}>
        <div>
          <h1 className="font-titulo text-[28px] leading-[1.15] font-medium tracking-[-0.5px] text-texto-principal">{titulo}</h1>
          <p className="mt-2 text-texto-suave texto-corpo [overflow-wrap:anywhere]">{texto}</p>
        </div>
        {children}
      </section>
    </Acesso>
  )
}

function LinkMorto() {
  const jaTenhoConta = () => {
    location.replace('#hoje')
    // Se a conta foi criada e só a resposta se perdeu, a pessoa já entra.
    void useSessao.getState().carregar()
  }
  return (
    <Aviso titulo="Este convite não vale mais" texto="Cada convite vale por 24 horas e uma vez só. Peça outro a quem convidou você.">
      <Botao tipo="escuro" tamanho="g" className="w-full" onClick={jaTenhoConta}>
        Já tenho conta
      </Botao>
    </Aviso>
  )
}

function Falha({ mensagem, espera, aoTentar }: { mensagem: string; espera: number; aoTentar(): void }) {
  const [esperando] = useEspera(espera)
  return (
    <Acesso>
      <div className={CARTAO}>
        <Alerta>{mensagem}</Alerta>
        <Botao tamanho="g" className="w-full" disabled={esperando} onClick={aoTentar}>
          Tentar de novo
        </Botao>
      </div>
    </Acesso>
  )
}

function OutraConta({ conta, email }: { conta: Conta; email: string }) {
  const sair = useSessao((s) => s.sair)
  const [saindo, setSaindo] = useState(false)
  const [falhou, setFalhou] = useState(false)

  async function sairEAbrir() {
    setSaindo(true)
    setFalhou(false)
    if (await sair()) return
    setSaindo(false)
    setFalhou(true)
  }

  return (
    <Aviso
      titulo="Este convite é para outra pessoa"
      texto={`Você está na conta ${conta.email ?? conta.nome}. Para usar o convite de ${email}, saia desta conta antes.`}
    >
      {falhou && <Alerta>{FALHA_AO_SAIR}</Alerta>}
      <Botao tamanho="g" className="w-full" disabled={saindo} onClick={() => void sairEAbrir()}>
        Sair e abrir o convite
      </Botao>
      <Botao tipo="fantasma" onClick={() => location.replace('#hoje')}>
        Continuar na minha conta
      </Botao>
    </Aviso>
  )
}

type PropsDeCriarConta = { codigo: string; convite: DadosDoConvite; aoMorrer(recusa: Recusa): void }

function CriarConta({ codigo, convite, aoMorrer }: PropsDeCriarConta) {
  const [senha, setSenha] = useState('')
  const { enviar, aviso, erros, travado } = useEnvio(TEXTOS)
  const dono = convite.primeiro_acesso

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault()
    const resposta = await enviar(senha, () => criarConta(codigo, senha))
    if (resposta?.tipo === 'recusa' && resposta.status === 410) aoMorrer(resposta)
    if (resposta?.tipo !== 'ok') return
    // Primeiro o endereço, depois a conta: a tela 'outra pessoa' nunca pode aparecer entre os dois.
    location.replace('#perfil')
    useSessao.getState().definirConta(resposta.dados)
  }

  return (
    <Acesso
      chamada={
        dono
          ? { titulo: 'Comece por aqui.', texto: 'A primeira conta é a de quem vai convidar as outras pessoas.' }
          : { titulo: 'Seu convite chegou.', texto: 'Crie sua conta e diga que vagas procura.' }
      }
    >
      <form noValidate onSubmit={aoEnviar} className={CARTAO}>
        <TituloDoCartao>Criar conta</TituloDoCartao>
        {aviso && <Alerta>{aviso}</Alerta>}
        <Campo
          rotulo="E-mail"
          type="email"
          name="email"
          autoComplete="username"
          value={convite.email}
          readOnly
          dica={dono ? 'É o e-mail do dono, definido na configuração.' : 'O convite vale só para este e-mail.'}
        />
        <CampoSenha
          rotulo="Crie uma senha"
          name="senha"
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          dica="8 caracteres ou mais."
          erro={erros.senha}
        />
        {!dono && (
          <div className="rounded-bloco bg-superficie-elevada p-4 text-[14px] text-texto-suave">
            <b className="block text-texto-principal">Seus dados</b>
            Guardamos seu e-mail, seu perfil e o que você marcar nas vagas. Quem convidou vê só seu e-mail e se sua conta está bloqueada. Você pode apagar tudo
            no Perfil.
          </div>
        )}
        <Botao type="submit" tamanho="g" className="w-full" disabled={travado}>
          Criar conta
        </Botao>
      </form>
    </Acesso>
  )
}
