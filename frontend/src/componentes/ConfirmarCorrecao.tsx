import { type Pergunta as Dados, usePergunta } from '@/estado/pergunta'
import { Pergunta } from './Pergunta'

/** Antes de apagar uma candidatura que já avançou. Fica fora das telas: o "Desfazer" do aviso funciona em qualquer uma. */
export function ConfirmarCorrecao() {
  const pergunta = usePergunta((s) => s.pergunta)
  return pergunta && <Janela pergunta={pergunta} />
}

function Janela({ pergunta: { cargo, empresa, itens, de, apagar, concluir } }: { pergunta: Dados }) {
  return (
    <Pergunta
      titulo="Apagar esta candidatura?"
      texto={`${cargo}, em ${empresa}.`}
      sim={{ nome: 'Apagar candidatura', fazendo: 'Apagando...', tipo: 'perigo' }}
      nao="Cancelar"
      de={de}
      aoConfirmar={apagar}
      aoFechar={({ confirmou }) => {
        usePergunta.setState({ pergunta: null })
        if (confirmou) concluir()
        else if (de?.isConnected) de.focus()
      }}
    >
      <div className="mt-5 rounded-bloco bg-superficie-elevada px-[18px] py-4">
        <h3 className="font-sans text-sm font-semibold text-texto-erro">Some para sempre</h3>
        <ul className="mt-2 grid gap-1.5">
          {itens.map((item) => (
            <li key={item} className="flex items-center gap-2.5 text-[15px] font-medium text-texto-principal">
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                className="size-4 shrink-0 text-texto-erro"
                aria-hidden
              >
                <path d="m4 4 8 8M12 4l-8 8" />
              </svg>
              {item}
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-5 text-texto-suave texto-corpo">A vaga volta para Vagas. A favorita e a sua nota continuam como estão.</p>
    </Pergunta>
  )
}
