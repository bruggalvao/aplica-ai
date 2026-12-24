import { type FormEvent, useState } from 'react'
import { Acesso, Alerta, Aviso, CARTAO, TituloDoCartao } from '@/componentes/Acesso'
import { BotaoTema } from '@/componentes/BotaoTema'
import { Botao } from '@/componentes/ui/Botao'
import { Campo, CampoSenha } from '@/componentes/ui/Campo'
import { entrar } from '@/estado/acesso'
import { useEnvio } from '@/estado/envio'
import { useSessao } from '@/estado/sessao'

const TEXTOS = {
  semInternet: 'Sem internet. Tente de novo quando a conexão voltar.',
  semResposta: 'Não deu para falar com o servidor. Tente de novo.',
  campos: ['email', 'senha'],
}

const CHAMADA = {
  titulo: (
    <>
      Sua busca por vagas <span className="block text-texto-ciano">no piloto automático.</span>
    </>
  ),
  texto: 'O AplicaAi procura vagas todo dia. Você escolhe onde se candidatar.',
}

/** Só a tela nova recebe o foco: a função é sempre a mesma, então o React chama uma vez por elemento. */
const focar = (elemento: HTMLElement | null) => elemento?.focus()

function Formulario({ aoBloquear }: { aoBloquear(): void }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const { enviar, aviso, erros, travado, destravar } = useEnvio(TEXTOS)

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault()
    const resposta = await enviar(senha, () => entrar(email, senha))
    // Pelo código, não pelo 403: o login também recusa com 403 o pedido de outro endereço.
    if (resposta?.tipo === 'recusa' && resposta.codigo === 'acesso_bloqueado') aoBloquear()
    if (resposta?.tipo !== 'ok') return
    // Quem entra cai em Vagas, mesmo que o endereço ainda seja o da tela em que saiu. Primeiro o endereço, depois a conta.
    location.replace('#vagas')
    useSessao.getState().definirConta(resposta.dados)
  }

  return (
    <form noValidate onSubmit={aoEnviar} className={CARTAO}>
      <TituloDoCartao>Entrar</TituloDoCartao>
      {aviso && <Alerta>{aviso}</Alerta>}
      <Campo
        rotulo="E-mail"
        type="email"
        name="email"
        autoComplete="username"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value)
          destravar() // O bloqueio é por e-mail: outro e-mail pode tentar.
        }}
        erro={erros.email}
      />
      <CampoSenha rotulo="Senha" name="senha" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} erro={erros.senha} />
      <Botao type="submit" tamanho="g" className="w-full" disabled={travado}>
        Entrar
      </Botao>
      <p className="text-center text-texto-apagado texto-detalhe">A entrada é só por convite.</p>
    </form>
  )
}

export default function Entrar() {
  const situacao = useSessao((s) => s.situacao)
  const carregar = useSessao((s) => s.carregar)
  // Só nesta tela: nada fica no aparelho nem no endereço, e voltar abre o formulário limpo.
  const [bloqueado, setBloqueado] = useState(false)

  if (bloqueado)
    return (
      <>
        <BotaoTema className="absolute top-4 right-4 rounded-full bg-superficie-cartao" />
        <Aviso
          titulo="Seu acesso está bloqueado"
          texto="Para voltar, fale com quem convidou você. Seus dados continuam guardados, e a busca de vagas está parada."
          tituloRef={focar}
        >
          <Botao tipo="escuro" tamanho="g" className="w-full" onClick={() => setBloqueado(false)}>
            Voltar para Entrar
          </Botao>
        </Aviso>
      </>
    )

  return (
    <>
      <BotaoTema className="absolute top-4 right-4 rounded-full bg-superficie-cartao" />
      <Acesso chamada={CHAMADA}>
        {situacao === 'carregando' ? (
          <p role="status" className={`${CARTAO} py-16 text-center text-texto-apagado texto-corpo`}>
            Carregando...
          </p>
        ) : situacao === 'erro' ? (
          <div className={CARTAO}>
            <TituloDoCartao>Entrar</TituloDoCartao>
            <Alerta>Não deu para falar com o servidor.</Alerta>
            <Botao tamanho="g" className="w-full" onClick={() => void carregar()}>
              Tentar de novo
            </Botao>
          </div>
        ) : (
          <Formulario aoBloquear={() => setBloqueado(true)} />
        )}
      </Acesso>
    </>
  )
}
