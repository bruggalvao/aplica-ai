import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { domMax, LazyMotion } from 'motion/react'
import { useState } from 'react'
import { Avatar, iniciais } from '@/componentes/ui/Avatar'
import { Aviso } from '@/componentes/ui/Aviso'
import { Botao } from '@/componentes/ui/Botao'
import { BotaoRedondo } from '@/componentes/ui/BotaoRedondo'
import { Campo } from '@/componentes/ui/Campo'
import { OpcaoSegmentada } from '@/componentes/ui/OpcaoSegmentada'

function Exemplo() {
  const [valor, setValor] = useState<'dia' | 'semana'>('dia')
  return (
    <OpcaoSegmentada
      rotulo="Período"
      valor={valor}
      aoMudar={setValor}
      opcoes={[
        { valor: 'dia', nome: 'Dia' },
        { valor: 'semana', nome: 'Semana' },
      ]}
    />
  )
}

describe('componentes do Design System', () => {
  it('o botão não envia formulário sem pedir', () => {
    render(<Botao>Enviar agora</Botao>)
    expect(screen.getByRole('button', { name: 'Enviar agora' })).toHaveAttribute('type', 'button')
  })

  it('o botão redondo tem nome para leitor de tela', () => {
    render(<BotaoRedondo acao="fechar" aria-label="Fechar" />)
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeInTheDocument()
  })

  it('o avatar usa as iniciais do primeiro e do último nome', () => {
    expect(iniciais('Pessoa de Teste Demo')).toBe('PD')
    expect(iniciais('Ana')).toBe('A')
    expect(iniciais('  ')).toBe('?')
    render(<Avatar nome="Pessoa Demo" />)
    expect(screen.getByText('PD')).toBeInTheDocument()
  })

  it('o campo liga o rótulo e o erro à caixa', () => {
    render(<Campo rotulo="Empresa" erro="Escreva o nome da empresa." />)
    const caixa = screen.getByLabelText('Empresa')
    expect(caixa).toHaveAttribute('aria-invalid', 'true')
    expect(caixa).toHaveAccessibleDescription('Escreva o nome da empresa.')
  })

  it('a opção segmentada marca uma opção por vez', async () => {
    render(
      <LazyMotion features={domMax} strict>
        <Exemplo />
      </LazyMotion>,
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Semana' }))
    expect(screen.getByRole('radio', { name: 'Semana' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Dia' })).toHaveAttribute('aria-checked', 'false')
  })

  it('na opção segmentada, o Tab para só na ativa e as setas dão a volta', async () => {
    render(
      <LazyMotion features={domMax} strict>
        <Exemplo />
      </LazyMotion>,
    )
    await userEvent.tab()
    expect(screen.getByRole('radio', { name: 'Dia' })).toHaveFocus()
    for (const [tecla, nome] of [
      ['{ArrowRight}', 'Semana'],
      ['{ArrowRight}', 'Dia'],
      ['{ArrowLeft}', 'Semana'],
      ['{ArrowUp}', 'Dia'],
      ['{ArrowDown}', 'Semana'],
      ['{ArrowRight}', 'Dia'],
    ] as const) {
      await userEvent.keyboard(tecla)
      expect(screen.getByRole('radio', { name: nome })).toHaveFocus()
      expect(screen.getByRole('radio', { name: nome })).toBeChecked()
    }
    // A outra opção fica depois desta, e o Tab passa por cima dela.
    await userEvent.tab()
    expect(document.body).toHaveFocus()
  })

  it('o aviso chama a ação de desfazer', async () => {
    const desfazer = vi.fn()
    render(<Aviso texto="Candidatura arquivada" acao={{ nome: 'Desfazer', aoClicar: desfazer }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(desfazer).toHaveBeenCalledOnce()
  })
})
