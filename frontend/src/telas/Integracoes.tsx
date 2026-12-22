import { CartaoGoogle } from '@/componentes/integracoes/CartaoGoogle'
import { CartaoRobo, ContasDoRobo } from '@/componentes/integracoes/CartaoRobo'

export default function Integracoes() {
  return (
    <div className="grid gap-3 px-4 pb-8 lg:grid-cols-2 lg:px-8">
      <CartaoRobo />
      <CartaoGoogle />
      <ContasDoRobo />
    </div>
  )
}
