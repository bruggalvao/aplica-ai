import { defineConfig, devices } from '@playwright/test'

// Com E2E_URL, o teste abre um portal que já está no ar. Sem ela, o Playwright liga e desliga o Vite.
const enderecoExterno = process.env.E2E_URL
// Porta só do teste, para não testar por engano o portal que alguém deixou aberto.
const PORTA = 4180
const endereco = enderecoExterno || `http://localhost:${PORTA}`

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/montar.ts',
  // Com .e2e no nome, o Vitest não pega estes arquivos.
  testMatch: '*.e2e.ts',
  // No GitHub, um .only esquecido falha em vez de esconder os outros testes.
  forbidOnly: !!process.env.CI,
  // Sem repetição: um teste instável tem que aparecer.
  retries: 0,
  use: { baseURL: endereco, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  // iPhone e Android são simulados: o motor é o do Safari e o do Chrome, mas não o aparelho.
  projects: [
    { name: 'computador', use: devices['Desktop Chrome'] },
    { name: 'iphone', use: devices['iPhone 15'] },
    { name: 'android', use: devices['Pixel 7'] },
  ],
  webServer: enderecoExterno ? undefined : { command: `npm run dev -- --port ${PORTA} --strictPort`, url: endereco, reuseExistingServer: false },
})
