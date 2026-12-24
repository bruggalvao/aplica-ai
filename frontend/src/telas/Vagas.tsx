import { Marca } from '@/componentes/Marca'
import { Botao } from '@/componentes/ui/Botao'
import { Painel } from '@/componentes/ui/Bloco'
import { irPara } from '@/estado/rota'

/** A busca de vagas ainda não existe: a tela diz isso e leva ao que já dá para fazer. */
export default function Vagas() {
  return (
    <div className="px-4 pb-6 lg:px-8 lg:pb-8">
      <Painel className="grid justify-items-center gap-3 py-10 text-center">
        <Marca />
        <h2 className="text-texto-principal titulo-card">Ainda não há vagas.</h2>
        <Botao tipo="escuro" onClick={() => irPara('perfil')}>
          Rever meu perfil
        </Botao>
      </Painel>
    </div>
  )
}
