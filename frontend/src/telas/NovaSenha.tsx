import { type FormEvent, useState } from 'react'
import { Acesso, Alerta, Aviso, CARTAO } from '@/componentes/Acesso'
import { Botao } from '@/componentes/ui/Botao'
import { CampoSenha } from '@/componentes/ui/Campo'
import { trocarSenha } from '@/estado/acesso'
import { useEnvio } from '@/estado/envio'
import { CODIGO_VALIDO, lerCodigo } from '@/estado/rota'
import { useSessao } from '@/estado/sessao'
import { focar } from '@/lib/focar'

const TEXTOS = {
  semInternet: 'Sem internet. A senha não foi trocada. Tente de novo quando a conexão voltar.',
  // Sem resposta, a senha pode ter sido trocada: não afirme o contrário.
  semResposta: 'Não deu para confirmar. Tente de novo; se o link não valer mais, entre com a senha nova.',
  campos: ['senha'],
}

/** A tela de `#nova-senha/<código>`, com ou sem conta aberta. A API só diz se o link vale ao salvar. */
export default function NovaSenha({ codigo }: { codigo: string }) {
  const [morto, setMorto] = useState(!CODIGO_VALIDO.test(codigo))
  const [senha, setSenha] = useState('')
  const { enviar, aviso, erros, travado } = useEnvio(TEXTOS)

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault()
    const resposta = await enviar(senha, () => trocarSenha(codigo, senha))
    if (resposta?.tipo === 'recusa' && resposta.status === 410) setMorto(true)
    if (resposta?.tipo !== 'ok') return
    // O código sai do endereço antes de tudo. Se a pessoa já abriu outro link nesta aba, o endereço é dele.
    if (lerCodigo('nova-senha') === codigo) location.replace('#vagas')
    useSessao.setState({ senhaSalva: true, contaExcluida: false })
    void useSessao.getState().carregar()
  }

  if (morto) return <LinkMorto />
  return (
    <Acesso>
      <form noValidate onSubmit={aoEnviar} className={CARTAO}>
        <div>
          <h1 className="font-titulo text-[28px] leading-[1.15] font-medium tracking-[-0.5px] text-texto-principal">Crie uma nova senha</h1>
          <p className="mt-2 text-texto-suave texto-corpo">Ao salvar, sua conta sai de todos os aparelhos. Depois é só entrar com a senha nova.</p>
        </div>
        {aviso && <Alerta>{aviso}</Alerta>}
        <CampoSenha
          rotulo="Nova senha"
          name="senha"
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          dica="8 caracteres ou mais."
          erro={erros.senha}
        />
        <Botao type="submit" tamanho="g" className="w-full" disabled={travado}>
          Salvar senha
        </Botao>
      </form>
    </Acesso>
  )
}

function LinkMorto() {
  const voltar = () => {
    location.replace('#vagas')
    // Se a senha foi trocada e só a resposta se perdeu, a sessão que estava aberta já caiu.
    void useSessao.getState().carregar()
  }
  return (
    <Aviso
      titulo="Este link não vale mais"
      texto="Cada link de nova senha vale por 1 hora e uma vez só. Peça um link novo para quem te convidou."
      tituloRef={focar}
    >
      <Botao tipo="escuro" tamanho="g" className="w-full" onClick={voltar}>
        Voltar para Entrar
      </Botao>
    </Aviso>
  )
}
