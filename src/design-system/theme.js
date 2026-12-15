/**
 * OCEAN INTELLIGENCE — moteur de thème (Sargagame)
 *
 * Décision produit : le thème SOMBRE est l'identité par défaut ; le thème
 * CLAIR est une adaptation des surfaces commerciales. La préférence est :
 *   - `dark`  : défaut, aucun attribut posé sur <html> ;
 *   - `light` : `data-oi-theme="light"` sur <html> ;
 *   - `auto`  : suit prefers-color-scheme et pose le thème RÉSOLU.
 * La préférence utilisateur est persistée (`oi-theme`), le thème résolu est
 * ce que le CSS consomme. Aucune dépendance DOM : tout est injectable
 * (root/storage/win) pour être verrouillé par test sans navigateur.
 */

export const THEME_KEY = 'oi-theme'
export const THEMES = ['dark', 'light', 'auto']

export function normalizeTheme(value) {
  return THEMES.includes(value) ? value : 'dark'
}

export function readTheme(storage) {
  try {
    return normalizeTheme(storage && storage.getItem(THEME_KEY))
  } catch (_) {
    return 'dark'
  }
}

export function resolveTheme(pref, prefersLight) {
  const p = normalizeTheme(pref)
  if (p === 'light') return 'light'
  if (p === 'dark') return 'dark'
  return prefersLight ? 'light' : 'dark'
}

export function systemPrefersLight(win) {
  try {
    return !!(win && win.matchMedia && win.matchMedia('(prefers-color-scheme: light)').matches)
  } catch (_) {
    return false
  }
}

function safeStorage(win) {
  try {
    return win && win.localStorage ? win.localStorage : undefined
  } catch (_) {
    return undefined
  }
}

function defaultEnv(env = {}) {
  const win = env.win !== undefined ? env.win : (typeof window !== 'undefined' ? window : undefined)
  const root = env.root !== undefined ? env.root : (typeof document !== 'undefined' ? document.documentElement : undefined)
  const storage = env.storage !== undefined ? env.storage : safeStorage(win)
  return { win, root, storage }
}

/** Applique la préférence (et la persiste). Retourne {pref, resolved}. */
export function applyTheme(pref, env = {}) {
  const { win, root, storage } = defaultEnv(env)
  const p = normalizeTheme(pref)
  const resolved = resolveTheme(p, systemPrefersLight(win))
  try {
    if (storage) storage.setItem(THEME_KEY, p)
  } catch (_) { /* stockage indisponible : le thème reste appliqué pour la session */ }
  if (root) {
    root.setAttribute('data-oi-theme-pref', p)
    if (resolved === 'light') root.setAttribute('data-oi-theme', 'light')
    else root.removeAttribute('data-oi-theme')
  }
  return { pref: p, resolved }
}

/** État courant sans effet de bord. */
export function getTheme(env = {}) {
  const { win, storage } = defaultEnv(env)
  const pref = readTheme(storage)
  return { pref, resolved: resolveTheme(pref, systemPrefersLight(win)) }
}

/**
 * Initialise le thème au démarrage. En mode `auto`, ré-applique quand
 * l'OS change de thème. Retourne {pref, resolved, stop}.
 */
export function initTheme(env = {}) {
  const { win } = defaultEnv(env)
  const state = applyTheme(getTheme(env).pref, env)
  let stop = () => {}
  const mql = win && win.matchMedia ? win.matchMedia('(prefers-color-scheme: light)') : null
  if (mql && state.pref === 'auto') {
    const onChange = () => applyTheme('auto', { ...env, storage: null })
    if (mql.addEventListener) mql.addEventListener('change', onChange)
    else if (mql.addListener) mql.addListener(onChange)
    stop = () => {
      if (mql.removeEventListener) mql.removeEventListener('change', onChange)
      else if (mql.removeListener) mql.removeListener(onChange)
    }
  }
  return { ...state, stop }
}

/** Bascule clair ↔ sombre et persiste un choix explicite. */
export function toggleTheme(env = {}) {
  const { resolved } = getTheme(env)
  return applyTheme(resolved === 'light' ? 'dark' : 'light', env)
}

/**
 * Câble une bascule accessible : <button type="button" aria-pressed>.
 * `aria-pressed` = thème clair actif ; le libellé reste stable.
 * Retourne {update, destroy}.
 */
export function bindThemeToggle(button, env = {}) {
  const labels = { light: 'Thème clair', ...(env.labels || {}) }
  const update = () => {
    const { resolved } = getTheme(env)
    button.setAttribute('aria-pressed', String(resolved === 'light'))
    button.setAttribute('aria-label', labels.light)
    button.setAttribute('data-oi-resolved', resolved)
  }
  const onClick = () => {
    toggleTheme(env)
    update()
  }
  button.addEventListener('click', onClick)
  update()
  return {
    update,
    destroy: () => button.removeEventListener('click', onClick),
  }
}
