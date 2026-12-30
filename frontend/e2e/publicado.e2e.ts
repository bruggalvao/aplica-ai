import { expect, problema, simular, test } from './api'

test('um script colado na página não roda, e o bloqueio aparece para derrubar o teste', async ({ page, bloqueios }) => {
  await simular(page, '/v1/account', problema(401, 'Entre para continuar.', 'sem_sessao'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  expect(bloqueios).toEqual([])
  const rodou = await page.evaluate(() => {
    const script = document.createElement('script')
    script.textContent = 'window.invadido = true'
    document.head.append(script)
    return 'invadido' in window
  })
  expect(rodou).toBe(false)
  await expect.poll(() => bloqueios.length).toBeGreaterThan(0)
  bloqueios.length = 0
})
