import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { OndeEstao, Ritmo } from '@/componentes/Graficos'
import { criarExemplo } from '@/dados/exemplo'
import { useTela } from '@/estado/tela'
import { DIA } from '@/lib/datas'
import { diaCurto, duracao } from '@/lib/formato'

const AGORA = new Date(2026, 11, 16, 12).getTime()
const { candidaturas } = criarExemplo()
const montar = (tela: React.ReactNode) => render(<LazyMotion features={domMax}>{tela}</LazyMotion>)

describe('gráficos', () => {
  it('o ritmo mostra 14 dias e troca para semanas', async () => {
    montar(<Ritmo candidaturas={candidaturas} titulo="Seu ritmo" texto="Envios nos últimos 14 dias" />)
    expect(within(screen.getByRole('list', { name: 'Seu ritmo, por dia' })).getAllByRole('listitem')).toHaveLength(14)
    await userEvent.click(screen.getByRole('radio', { name: 'Semana' }))
    expect(within(screen.getByRole('list', { name: 'Seu ritmo, por semana' })).getAllByRole('listitem')).toHaveLength(12)
  })

  it('onde estão agora conta cada etapa e abre a etapa', async () => {
    montar(<OndeEstao candidaturas={candidaturas} texto="ativas" />)
    const triagem = candidaturas.filter((c) => !c.arquivada && c.etapa === 'triagem').length
    const botao = screen.getByRole('button', { name: new RegExp(`Triagem\\s*${triagem}`) })
    expect(screen.queryByRole('button', { name: /Recusada/ })).not.toBeInTheDocument()
    await userEvent.click(botao)
    expect(useTela.getState().etapa).toBe('triagem')
  })
})

describe('formato', () => {
  it('duração em minutos ou horas', () => {
    expect(duracao(45)).toBe('45 min')
    expect(duracao(60)).toBe('1 h')
  })
  it('dia curto de hoje, amanhã e depois', () => {
    expect(diaCurto(AGORA, AGORA)).toBe('Hoje')
    expect(diaCurto(AGORA + DIA, AGORA)).toBe('Amanhã')
    expect(diaCurto(AGORA + 2 * DIA, AGORA)).toBe('Sex, 18 de dez')
  })
})
