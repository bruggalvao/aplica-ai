import * as m from 'motion/react-m'
import { useMemo } from 'react'
import { contemPalavra, texParaTexto } from '@/dominio/ats'
import { normalizar } from '@/dominio/funil'
import { ETAPAS, NOME_ETAPA } from '@/dominio/tipos'
import { useLoja } from '@/estado/loja'
import { useTela } from '@/estado/tela'
import { cn } from '@/lib/cn'
import { dataCurta, haQuanto, hora } from '@/lib/datas'
import { Avatar } from './ui/Avatar'
import { Botao } from './ui/Botao'
import { BotaoRedondo } from './ui/BotaoRedondo'
import { AreaTexto } from './ui/Campo'
import { Chip } from './ui/Chip'
import { COR_DA_ETAPA } from './ui/Etapa'

export function DetalheCandidatura({ id }: { id: string }) {
  const candidatura = useLoja((s) => s.candidaturas.find((c) => c.id === id))
  const entrevista = useLoja((s) => s.entrevistas.find((e) => e.candidaturaId === id))
  const tex = useLoja((s) => s.perfil.tex)
  const { mover, anotar, arquivar } = useLoja.getState()
  const fechar = useTela((s) => s.fechar)
  const curriculo = useMemo(() => normalizar(texParaTexto(tex)), [tex])
  if (!candidatura) return null
  const { empresa, cargo, plataforma, etapa, aderencia, salario, palavras, historico, peloRobo, notas } = candidatura

  return (
    <div className="flex min-h-full flex-col gap-6 p-6 sm:p-10">
      <header className="flex items-start gap-5">
        <Avatar nome={empresa} tamanho="g" />
        <div className="min-w-0 flex-1">
          <h2 id="titulo-modal" className="truncate font-titulo text-[44px] leading-tight font-medium tracking-[-1px] text-texto-principal">
            {empresa}
          </h2>
          <p className="text-texto-apagado texto-corpo">
            {cargo} · {plataforma}
          </p>
        </div>
        <BotaoRedondo acao="fechar" aria-label="Fechar" onClick={fechar} />
      </header>

      <div
        role="radiogroup"
        aria-label="Etapa"
        className="flex shrink-0 gap-1 self-start overflow-x-auto rounded-full bg-superficie-elevada p-1 max-sm:self-stretch"
      >
        {ETAPAS.map((opcao) => {
          const ativa = opcao === etapa
          return (
            <button
              key={opcao}
              type="button"
              role="radio"
              aria-checked={ativa}
              onClick={() => mover(id, opcao)}
              className={cn(
                'relative h-9 rounded-full px-4 whitespace-nowrap transition-colors texto-botao',
                ativa ? 'text-texto-sobre-cor' : 'text-texto-apagado hover:text-texto-principal',
              )}
            >
              {ativa && (
                <m.span
                  layoutId="etapa-ativa"
                  className="absolute inset-0 rounded-full"
                  style={{ background: etapa === 'recusada' ? '#bdbdbd' : COR_DA_ETAPA[etapa] }}
                />
              )}
              <span className="relative">{NOME_ETAPA[opcao]}</span>
            </button>
          )
        })}
      </div>

      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <section>
          <dl className="mb-7 grid grid-cols-2 gap-x-4 gap-y-4">
            {[
              ['Plataforma', plataforma],
              ['Salário', salario ?? 'Não informado'],
              ['Combina com você', `${aderencia} de 10`],
              ['Quem enviou', peloRobo ? 'Robô' : 'Você'],
            ].map(([nome, valor]) => (
              <div key={nome}>
                <dt className="text-texto-apagado texto-detalhe">{nome}</dt>
                <dd className="text-texto-principal texto-rotulo">{valor}</dd>
              </div>
            ))}
          </dl>
          {palavras.length > 0 && (
            <>
              <h3 className="text-texto-principal texto-corpo-forte">O que a vaga pede</h3>
              <p className="mt-1 mb-3 text-texto-apagado texto-detalhe">Comparado com o currículo do seu perfil.</p>
              <ul className="flex flex-wrap gap-2">
                {palavras.map((palavra) => {
                  const tem = contemPalavra(curriculo, palavra)
                  return (
                    <li key={palavra}>
                      <Chip tipo={tem ? 'sucesso' : 'neutro'} className="gap-1.5">
                        <span aria-hidden>{tem ? '✓' : '✕'}</span>
                        <span className="sr-only">{tem ? 'Você tem: ' : 'Falta: '}</span>
                        {palavra}
                      </Chip>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>

        <section>
          <h3 className="mb-4 text-texto-principal texto-corpo-forte">Linha do tempo</h3>
          <ol>
            {entrevista && (
              <li className="relative pb-5 pl-7">
                <span aria-hidden className="absolute top-1.5 left-0 size-2.5 rounded-full" style={{ background: COR_DA_ETAPA[etapa] }} />
                <span aria-hidden className="absolute top-5 bottom-0 left-[4px] w-0.5 bg-superficie-divisor" />
                <p className="text-texto-principal texto-rotulo">{entrevista.titulo}</p>
                <p className="text-texto-apagado texto-detalhe">
                  {dataCurta(entrevista.inicio)}, às {hora(entrevista.inicio)}
                </p>
              </li>
            )}
            {historico.toReversed().map((passo, i) => (
              <m.li
                key={`${passo.etapa}${passo.em}`}
                layout
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="relative pb-5 pl-7 last:pb-0"
              >
                <span aria-hidden className="absolute top-1.5 left-0 size-2.5 rounded-full" style={{ background: COR_DA_ETAPA[passo.etapa] }} />
                {i < historico.length - 1 && <span aria-hidden className="absolute top-5 bottom-0 left-[4px] w-0.5 bg-superficie-divisor" />}
                <p className="text-texto-principal texto-rotulo">
                  {i === historico.length - 1 ? `Enviada ${peloRobo ? 'pelo robô' : 'por você'}` : `Passou para ${NOME_ETAPA[passo.etapa]}`}
                </p>
                <p className="text-texto-apagado texto-detalhe">
                  {dataCurta(passo.em)}, {haQuanto(passo.em)}
                </p>
              </m.li>
            ))}
          </ol>
        </section>
      </div>

      <AreaTexto
        id="notas"
        rotulo="Suas notas"
        value={notas}
        onChange={(e) => anotar(id, e.target.value)}
        rows={3}
        placeholder="Com quem falou, o que perguntar, o que combinou"
      />

      <footer className="mt-auto flex items-center justify-between gap-3">
        <Botao
          tipo="fantasma"
          onClick={() => {
            arquivar([id])
            fechar()
          }}
        >
          Arquivar
        </Botao>
      </footer>
    </div>
  )
}
