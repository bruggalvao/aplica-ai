import { fileURLToPath } from 'node:url'
import { build } from 'vite'

/** O site como vai para o ar. Só ele tem o service worker. */
export const MONTADO = fileURLToPath(new URL('../node_modules/.site-montado', import.meta.url))

/** Uma vez, antes de tudo: o Vite recusa duas montagens juntas. */
export default async function montar() {
  const antes = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    await build({ build: { outDir: MONTADO, emptyOutDir: true }, logLevel: 'warn' })
  } finally {
    if (antes === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = antes
  }
}
