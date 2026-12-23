import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    // changeOrigin: false keeps the browser's Host, which the API compares with the Origin of each request.
    proxy: { '/v1': { target: process.env.API_PROXY_ALVO ?? 'http://localhost:8080', changeOrigin: false } },
  },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'jsdom', globals: true, setupFiles: './src/testes.setup.ts' },
})
