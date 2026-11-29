// vite.harness.config.mjs — config Vite DÉDIÉE au harness de rendu (dev-only).
//
// Pourquoi ce fichier : le worktree de mission partage `node_modules` (junction
// vers le clone réel) → le cache d'optimisation `node_modules/.vite` est donc
// partagé avec les serveurs dev des AUTRES agents : leur re-optimisation
// invalide mes deps (« 504 Outdated Optimize Dep ») et casse le rendu du
// harness (mission V-01, cf. tests/harness/weekhub-premium-harness.jsx).
// On isole donc le cache de la mission dans un répertoire temporaire HORS dépôt.
//
// Périmètre : AUCUN impact production — seul
//   `npx vite --config vite.harness.config.mjs --port <port>` (serveur dev du
// harness) utilise ce fichier ; `npm run build` reste sur vite.config.js, les
// chunks eager/lazy et le budget sont strictement inchangés.
import base from './vite.config.js'

export default {
  ...base,
  cacheDir: 'C:/Users/user/AppData/Local/Temp/opencode/vite-cro-weekhub-cache',
  // Dépendances node-only (tests E2E) : jamais dans le graphe navigateur. Elles
  // traînaient dans le cache partagé (playwright-core exige chromium-bidi, non
  // installé) et faisaient échouer la re-optimisation (« 504 Outdated Optimize
  // Dep »). Exclues explicitement pour le serveur dev du harness.
  optimizeDeps: {
    ...(base.optimizeDeps || {}),
    exclude: [
      ...((base.optimizeDeps && base.optimizeDeps.exclude) || []),
      'playwright',
      'playwright-core',
      'chromium-bidi',
      '@playwright/test',
    ],
  },
}