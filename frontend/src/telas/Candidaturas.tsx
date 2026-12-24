import { Marca } from '@/componentes/Marca'
import { Painel } from '@/componentes/ui/Bloco'

export default function Candidaturas() {
  return (
    <div className="px-4 pb-6 lg:px-8 lg:pb-8">
      <Painel className="grid justify-items-center gap-3 py-10 text-center">
        <Marca />
        <h2 className="text-texto-principal titulo-card">Nenhuma candidatura ainda.</h2>
        <p className="text-texto-apagado texto-corpo">As vagas em que você se candidatar vão aparecer aqui.</p>
      </Painel>
    </div>
  )
}
