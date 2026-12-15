import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './Sargasses_PROD.jsx'
import './design-system/ocean-intelligence.css'
import { initTheme } from './design-system/theme.js'

// Thème Ocean Intelligence : sombre par défaut, clair via data-oi-theme
// (préférence persistée). Aucun impact visuel tant qu'un écran n'est pas
// migré sous `.oi` (voir src/design-system/ocean-intelligence.css).
initTheme()

/* Query d'ORIGINE, capturée au scope de ce module d'entrée — donc AVANT le
   premier rendu, et avant les `history.replaceState` qui nettoient l'URL des
   deep-links (`?paywall=1` → pathname nu, `?pro=1`, retours paiement…).
   Les flags de rollback UI sont lus au RENDU des composants, souvent dans des
   chunks LAZY (PremiumModal = 53 Ko) qui se montent APRÈS ce nettoyage : sans
   ce snapshot, `?passui=0` / `?sguxv2=0` / `?passcopy=0` envoyés sur un
   deep-link étaient silencieusement effacés → rollback ignoré sans trace.
   fallback sur location.search : les parcours par clic (URL jamais nettoyée)
   gardent le comportement historique. */
try { window.__SG_INITIAL_QS = window.location.search || '' } catch (_) {}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// RUM Core Web Vitals → GA4, hors chemin critique : import différé à l'idle pour que
// web-vitals parte dans un chunk LAZY séparé (zéro impact bundle d'entrée / first paint).
const startVitals = () =>
  import('./perf-vitals.js').then((m) => m.initVitals()).catch(() => {})
if (typeof window !== 'undefined') {
  if ('requestIdleCallback' in window) requestIdleCallback(startVitals, { timeout: 4000 })
  else setTimeout(startVitals, 2500)
}
