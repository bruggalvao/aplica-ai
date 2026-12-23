import { expect, test } from './api'

// A API não precisa estar ligada: o próprio teste responde como ela responde a quem não entrou.
const SEM_SESSAO = { type: 'about:blank', title: 'Unauthorized', status: 401, detail: 'Entre para continuar.', codigo: 'sem_sessao' }

test('quem não entrou vê a tela inicial', async ({ page }) => {
  const erros: Error[] = []
  page.on('pageerror', (erro) => erros.push(erro))
  await page.route('**/v1/account', (rota) => rota.fulfill({ status: 401, contentType: 'application/problem+json', json: SEM_SESSAO }))

  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Texto errado de propósito' })).toBeVisible()
  // A tela de "servidor fora do ar" também tem o título "Entrar", mas avisa com um alerta.
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(erros).toEqual([])
})
