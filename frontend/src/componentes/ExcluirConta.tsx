import { type FormEvent, useEffect, useRef, useState } from 'react'
import { excluirConta, pedir, type Resposta } from '@/estado/acesso'
import { useEnvio } from '@/estado/envio'
import { type Conta, comAMesmaConta, useSessao } from '@/estado/sessao'
import { useTeclado } from '@/lib/teclado'
import { useUmPorVez } from '@/lib/um-por-vez'
import { Alerta } from './Acesso'
import { MorphDialog } from './fluid/morph-dialog/MorphDialog'
import { Botao } from './ui/Botao'
import { CampoSenha } from './ui/Campo'

const TEXTOS = {
  semInternet: 'Sem internet. Sua conta não foi excluída.',
  // Sem resposta, a conta pode ter sido excluída: não afirme o contrário.
  semResposta: 'Não deu para confirmar. Tente de novo.',
  campos: ['senha'],
}
const SEM_RESPOSTA = { tipo: 'sem-resposta' } as const

/** Sem resposta, a sessão diz se a conta ainda existe: se acabou, `comAMesmaConta` leva para Entrar. */
async function excluirEConferir(senha: string): Promise<Resposta<null>> {
  const resposta = await comAMesmaConta(() => excluirConta(senha))
  if (resposta?.tipo === 'sem-resposta') await comAMesmaConta(() => pedir<Conta>('GET', '/v1/account'))
  return resposta ?? SEM_RESPOSTA
}

type Props = {
  aberto: boolean
  /** De onde a janela sai e para onde volta. */
  origem: HTMLElement | null
  aoFechar(): void
  aoFechado(): void
}

/** Pede a senha atual e exclui a conta. A senha só existe aqui, e some quando o diálogo sai da tela. */
export function ExcluirConta({ aberto, origem, aoFechar, aoFechado }: Props) {
  const [senha, setSenha] = useState('')
  const { enviar, aviso, erros, travado } = useEnvio(TEXTOS)
  const [enviando, umPorVez] = useUmPorVez()
  const campo = useRef<HTMLInputElement>(null)
  const cancelar = useRef<HTMLButtonElement>(null)
  const confirmar = useRef<HTMLButtonElement>(null)
  const enviou = useRef(false)
  const teclado = useTeclado()

  // No celular, o foco no campo abriria o teclado em cima do que some.
  useEffect(() => {
    const alvo = matchMedia('(min-width: 1024px)').matches ? campo : cancelar
    alvo.current?.focus()
  }, [])

  // Travado, o campo perde o foco: ele volta quando a resposta não é a exclusão.
  useEffect(() => {
    if (enviando) enviou.current = true
    else if (enviou.current) campo.current?.focus()
  }, [enviando])

  // Com o botão à vista, o campo logo acima também fica.
  useEffect(() => {
    if (teclado) confirmar.current?.scrollIntoView({ block: 'nearest' })
  }, [teclado])

  async function excluir() {
    const resposta = await enviar(senha, () => excluirEConferir(senha))
    if (resposta?.tipo === 'ok') useSessao.getState().sairExcluida()
  }

  const aoEnviar = (evento: FormEvent) => {
    evento.preventDefault()
    void umPorVez(excluir)
  }

  const fechar = () => {
    if (!enviando) aoFechar()
  }

  return (
    <MorphDialog
      open={aberto}
      onClose={fechar}
      onClosed={aoFechado}
      from={origem}
      labelledBy="titulo-de-excluir"
      describedBy="o-que-some"
      // Painel embaixo no celular, janela no centro no computador.
      className="-mb-4 w-[calc(100%+32px)]! self-end rounded-[28px]! rounded-b-none! bg-superficie-cartao! lg:mb-0 lg:w-[460px]! lg:self-center lg:rounded-[32px]!"
    >
      <div data-corpo style={{ paddingBottom: teclado }} className="flex min-h-0 flex-col">
        <form
          noValidate
          onSubmit={aoEnviar}
          className="grid min-h-0 gap-6 overflow-y-auto overscroll-contain lados-5 pt-8 pb-[max(28px,env(safe-area-inset-bottom))] lg:p-9"
        >
          <div>
            <h2 id="titulo-de-excluir" className="font-titulo text-[30px] leading-[1.15] font-medium tracking-[-0.6px] text-texto-principal">
              Excluir sua conta?
            </h2>
            <p id="o-que-some" className="mt-2 text-texto-apagado texto-corpo">
              Some na hora: seu perfil, suas vagas marcadas, notas, candidaturas e entrevistas. Não dá para desfazer. Para voltar, você precisa de um convite
              novo.
            </p>
          </div>
          <fieldset disabled={enviando} className="grid min-w-0 gap-6">
            {aviso && <Alerta>{aviso}</Alerta>}
            <CampoSenha
              ref={campo}
              rotulo="Sua senha atual"
              name="senha"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              erro={erros.senha}
            />
            <div className="grid gap-2">
              <Botao ref={confirmar} type="submit" tipo="perigo" tamanho="g" className="scroll-mb-4" disabled={travado}>
                {enviando ? 'Excluindo...' : 'Excluir minha conta'}
              </Botao>
              <Botao ref={cancelar} tipo="escuro" tamanho="g" onClick={fechar}>
                Cancelar
              </Botao>
            </div>
          </fieldset>
        </form>
      </div>
    </MorphDialog>
  )
}
