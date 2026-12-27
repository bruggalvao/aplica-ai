import { type FormEvent, useState } from 'react'
import { Acesso, Alerta, Aviso, CARTAO, TituloDoCartao } from '@/componentes/Acesso'
import { BotaoTema } from '@/componentes/BotaoTema'
import { Botao } from '@/componentes/ui/Botao'
import { Campo, CampoSenha } from '@/componentes/ui/Campo'
import { entrar } from '@/estado/acesso'
import { useEnvio } from '@/estado/envio'
import { useSessao } from '@/estado/sessao'
import { focar } from '@/lib/focar'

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

const RECADOS = {
  bloqueado: {
    titulo: 'Seu acesso está bloqueado',
    texto: 'Para voltar, fale com quem convidou você. Seus dados continuam guardados, e a busca de vagas está parada.',
  },
  esqueceu: {
    titulo: 'Esqueceu a senha?',
    texto: 'Peça um link novo para quem te convidou. Ele vale por 1 hora e uma vez só.',
  },
}
type Recado = keyof typeof RECADOS

function Formulario({ aoAvisar }: { aoAvisar(recado: Recado): void }) {
  const senhaSalva = useSessao((s) => s.senhaSalva)
  const contaExcluida = useSessao((s) => s.contaExcluida)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const { enviar, aviso, erros, travado, destravar } = useEnvio(TEXTOS)

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault()
    const resposta = await enviar(senha, () => entrar(email, senha))
    // Pelo código, não pelo 403: o login também recusa com 403 o pedido de outro endereço.
    if (resposta?.tipo === 'recusa' && resposta.codigo === 'acesso_bloqueado') aoAvisar('bloqueado')
    if (resposta?.tipo !== 'ok') return
    // Quem entra cai em Vagas, mesmo que o endereço ainda seja o da tela em que saiu. Primeiro o endereço, depois a conta.
    location.replace('#vagas')
    useSessao.getState().definirConta(resposta.dados)
  }

  return (
    <form noValidate onSubmit={aoEnviar} className={CARTAO}>
      <TituloDoCartao>Entrar</TituloDoCartao>
      {aviso ? (
        <Alerta>{aviso}</Alerta>
      ) : (
        (senhaSalva || contaExcluida) && (
          <p
            role="status"
            // Quem excluiu a conta estava num diálogo que sumiu com a tela: o foco vem para cá.
            tabIndex={contaExcluida ? -1 : undefined}
            ref={contaExcluida ? focar : undefined}
            className="rounded-bloco bg-status-verde-fundo p-4 text-[14px] font-medium text-texto-verde"
          >
            {contaExcluida ? 'Sua conta foi excluída.' : 'Senha nova salva. Entre com ela.'}
          </p>
        )
      )}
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
      <Botao tipo="fantasma" onClick={() => aoAvisar('esqueceu')}>
        Esqueci minha senha
      </Botao>
      <p className="text-center text-texto-apagado texto-detalhe">A entrada é só por convite.</p>
    </form>
  )
}

/** O canto do botão de tema, fora do recorte com o celular em pé e deitado. */
const CANTO =
  'absolute top-[max(16px,env(safe-area-inset-top))] right-[max(16px,env(safe-area-inset-left),env(safe-area-inset-right))] rounded-full bg-superficie-cartao'

export default function Entrar() {
  const situacao = useSessao((s) => s.situacao)
  const carregar = useSessao((s) => s.carregar)
  // Só nesta tela: nada fica no aparelho nem no endereço, e voltar abre o formulário limpo.
  const [recado, setRecado] = useState<Recado | null>(null)

  if (recado)
    return (
      <>
        <BotaoTema className={CANTO} />
        <Aviso {...RECADOS[recado]} tituloRef={focar}>
          <Botao tipo="escuro" tamanho="g" className="w-full" onClick={() => setRecado(null)}>
            Voltar para Entrar
          </Botao>
        </Aviso>
      </>
    )

  return (
    <>
      <BotaoTema className={CANTO} />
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
          <Formulario aoAvisar={setRecado} />
        )}
      </Acesso>
    </>
  )
}
