import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ouvirInstalacao } from './estado/instalacao'
import { recarregarUmaVez } from './lib/recarga'
import './index.css'

// Antes do React: o navegador pode avisar cedo, e não repete.
ouvirInstalacao()
// Depois de uma publicação, o arquivo de uma tela ainda não aberta pode não existir mais.
addEventListener('vite:preloadError', () => recarregarUmaVez())
// Sem ele o app funciona igual, só não tem a tela de "sem internet": a falha não é avisada.
if (import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker?.register('/sw.js', { updateViaCache: 'none' }).catch(() => {}))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
