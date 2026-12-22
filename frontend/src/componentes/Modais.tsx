import { useTela } from '@/estado/tela'
import { DetalheCandidatura } from './DetalheCandidatura'
import { FormularioNova } from './FormularioNova'
import { MorphDialog } from './fluid/morph-dialog/MorphDialog'

const TAMANHO = {
  candidatura: 'w-[min(712px,100%)] h-full justify-self-end max-sm:w-full',
  nova: 'w-[min(520px,100%)]',
} as const

export function Modais() {
  const { modal, aberto, origem, fechar } = useTela()
  return (
    <MorphDialog
      open={aberto}
      onClose={fechar}
      from={origem?.isConnected ? origem : null}
      labelledBy="titulo-modal"
      className={`bg-superficie-cartao rounded-[32px] ${modal ? TAMANHO[modal.tipo] : ''}`}
    >
      {modal?.tipo === 'candidatura' && <DetalheCandidatura key={modal.id} id={modal.id} />}
      {modal?.tipo === 'nova' && aberto && <FormularioNova />}
    </MorphDialog>
  )
}
