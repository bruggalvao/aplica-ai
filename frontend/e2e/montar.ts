import type { FullConfig } from '@playwright/test'
import { build } from 'vite'
import { MONTADO, servirMontado } from './publicado'

/** Uma vez, antes de tudo: o Vite recusa duas montagens juntas. Devolve o que desliga o servidor no fim. */
export default async function montar(config: FullConfig) {
  const antes = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    await build({ build: { outDir: MONTADO, emptyOutDir: true }, logLevel: 'warn' })
  } finally {
    if (antes === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = antes
  }
  const { porta } = config.metadata as { porta?: number }
  return porta ? servirMontado(porta) : undefined
}
