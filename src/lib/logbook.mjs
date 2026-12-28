/**
 * src/lib/logbook.mjs — Carnet du Veilleur (gamification honnête, local-first).
 *
 * Ledger versionné, réversible (`?gamif=0`). Aucun nouvel état serveur, écriture
 * uniquement dans localStorage (clé `sg_gamif`), ni prix ni checkout touchés.
 * Migre l'état existant (sg_chasse, sg_unlocks, sg_fav, sg_visit_count) en
 * lecture seule, sans l'écraser.
 *
 * Badges (conditions honnêtes, inspectables, « pourquoi » affiché) :
 *   sentinelle      — 3 plages suivies (favoris)                       ← sg_fav
 *   fidèle          — 3 jours de visite différents                     ← sg_visit_count
 *   oeil-exerce     — 10 plages dont le verdict a été consulté         ← collected + vues fiche
 *   apprenti        — 5 parties de la carte du jour                    ← sg_chasse.played
 *   voix-côte       — 1 partage de carte de verdict                    ← sg_chasse_share / sg_share
 *   veilleur-saison — 7 jours différents sur la carte                  ← visites + vues carte
 *
 * Règles dures : aucun achat de badge, aucun badge lié au paiement, pas de
 * série qui « brûle », pas de classement public. Reset : « remettre mon
 * carnet à zéro » (sg_gamif_reset).
 */

const LS_KEY = "sg_gamif"
const VERSION = 1

const ls = (() => {
  try { return typeof localStorage !== "undefined" ? localStorage : null } catch (_) { return null }
})()
const lsGet = (k) => { try { return ls ? ls.getItem(k) : null } catch (_) { return null } }
const lsSet = (k, v) => { try { if (ls) ls.setItem(k, v) } catch (_) {} }

const EMPTY = () => ({
  v: VERSION,
  badges: {},
  state: { favs: 0, visits: 0, beaches: [], played: 0, shared: 0, days: [] }
})

// --- migration lecture seule depuis l'existant (jamais d'écrasement) --------

function migrate() {
  const m = EMPTY()
  try {
    const favs = JSON.parse(lsGet("sg_fav") || "[]")
    m.state.favs = Array.isArray(favs) ? favs.length : 0
  } catch (_) {}
  try { m.state.visits = Math.max(0, Math.floor(+lsGet("sg_visit_count") || 0)) } catch (_) {}
  try {
    const chasse = JSON.parse(lsGet("sg_chasse") || "{}")
    m.state.played = Math.max(0, Math.floor(+chasse.played || 0))
    m.state.beaches = Array.isArray(chasse.collected) ? chasse.collected.slice() : []
  } catch (_) {}
  // badges déjà débloqués côté chasse (sg_unlocks) → marqués comme acquis
  try {
    const unlocks = JSON.parse(lsGet("sg_unlocks") || '{"keys":[]}')
    if (unlocks && Array.isArray(unlocks.keys)) {
      for (const k of unlocks.keys) {
        if (KNOWN.has(k)) m.badges[k] = { unlockedAt: Date.now(), why: "migré depuis sg_unlocks" }
      }
    }
  } catch (_) {}
  return m
}

// --- définitions de badges déclaratives (data, conditions lisibles) ---------

const KNOWN = new Set([
  "sentinelle", "fidèle", "oeil-exerce", "apprenti", "voix-côte", "veilleur-saison"
])

const BADGES = [
  {
    id: "sentinelle",
    title: { fr: "Sentinelle", en: "Sentinel", es: "Centinela" },
    cond: (s) => s.state.favs >= 3,
    why: (s) => `${s.state.favs}/3 plages suivies`
  },
  {
    id: "fidèle",
    title: { fr: "Fidèle au poste", en: "Faithful Watch", es: "Fiel al puesto" },
    cond: (s) => s.state.visits >= 3,
    why: (s) => `${s.state.visits}/3 jours de visite`
  },
  {
    id: "oeil-exerce",
    title: { fr: "Œil exercé", en: "Trained Eye", es: "Ojo entrenado" },
    cond: (s) => s.state.beaches.length >= 10,
    why: (s) => `${s.state.beaches.length}/10 plages consultées`
  },
  {
    id: "apprenti",
    title: { fr: "Apprenti", en: "Apprentice", es: "Aprendiz" },
    cond: (s) => s.state.played >= 5,
    why: (s) => `${s.state.played}/5 parties jouées`
  },
  {
    id: "voix-côte",
    title: { fr: "Voix de la côte", en: "Coastal Voice", es: "Voz de la costa" },
    cond: (s) => s.state.shared >= 1,
    why: (s) => `${s.state.shared}/1 partage de carte`
  },
  {
    id: "veilleur-saison",
    title: { fr: "Veilleur de saison", en: "Season Watcher", es: "Vigilante de temporada" },
    cond: (s) => s.state.days.length >= 7,
    why: (s) => `${s.state.days.length}/7 jours sur la carte`
  }
]

function badgeById(id) { return BADGES.find((b) => b.id === id) || null }

// --- ledger -----------------------------------------------------------------

let cache = null

function state() {
  if (!cache) cache = migrate()
  return cache
}

function persist() {
  lsSet(LS_KEY, JSON.stringify(cache))
}

function cloneState() {
  const s = state()
  return JSON.parse(JSON.stringify(s))
}

// drapeau réversible : ?gamif=0 désactive tout le carnet
export function gamifOn() {
  try {
    const q = (typeof window !== "undefined" && window.__SG_INITIAL_QS !== undefined
      ? window.__SG_INITIAL_QS : window.location.search) || ""
    return !/[?&]gamif=0(?:&|$)/.test(q)
  } catch (_) { return true }
}

// évalue tous les badges à partir de l'état courant → { id, unlocked, why, progress }
export function evaluate() {
  const s = state()
  return BADGES.map((b) => {
    const unlocked = !!s.badges[b.id]
    // progression brute (non bornée si déjà déverrouillé → 1)
    let progress = 0
    if (b.id === "sentinelle") progress = Math.min(1, s.state.favs / 3)
    else if (b.id === "fidèle") progress = Math.min(1, s.state.visits / 3)
    else if (b.id === "oeil-exerce") progress = Math.min(1, s.state.beaches.length / 10)
    else if (b.id === "apprenti") progress = Math.min(1, s.state.played / 5)
    else if (b.id === "voix-côte") progress = Math.min(1, s.state.shared / 1)
    else if (b.id === "veilleur-saison") progress = Math.min(1, s.state.days.length / 7)
    return {
      id: b.id,
      title: b.title,
      unlocked: unlocked || b.cond(s),
      why: b.why(s),
      progress: unlocked ? 1 : progress
    }
  })
}

export function unlockedCount() {
  return state().badges && Object.keys(state().badges).length || 0
}

// enregistre une consultation de fiche plage (œil exercé)
export function recordBeachView(beachId) {
  if (!gamifOn()) return false
  const s = state()
  const id = String(beachId || "")
  if (!id || s.state.beaches.includes(id)) return false
  s.state.beaches.push(id)
  persist()
  return true
}

// enregistre une visite (jour calendrier, fidélité au poste)
export function recordVisit() {
  if (!gamifOn()) return false
  const s = state()
  const today = (() => {
    const d = new Date()
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate()
  })()
  if (!s.state.days.includes(today)) s.state.days.push(today)
  s.state.visits = Math.max(0, s.state.visits) + 1
  persist()
  return true
}

// enregistre une partie de la carte du jour (apprenti)
export function recordPlay() {
  if (!gamifOn()) return false
  const s = state()
  s.state.played = Math.max(0, s.state.played) + 1
  persist()
  return true
}

// enregistre un partage de carte de verdict (voix de la côte)
export function recordShare() {
  if (!gamifOn()) return false
  const s = state()
  s.state.shared = Math.max(0, s.state.shared) + 1
  persist()
  return true
}

// met à jour le nb de favoris (sentinelle) — appelé depuis le toggle fav
export function setFavs(count) {
  if (!gamifOn()) return false
  const s = state()
  s.state.favs = Math.max(0, Math.floor(count || 0))
  persist()
  return true
}

// déverrouille un badge (idempotent) → renvoie true si nouvel unlock
export function unlock(id, meta) {
  if (!gamifOn()) return false
  if (!KNOWN.has(id)) return false
  const s = state()
  if (s.badges[id]) return false
  s.badges[id] = { unlockedAt: Date.now(), why: (badgeById(id) || {}).why ? badgeById(id).why(s) : "", meta: meta || null }
  persist()
  try { if (typeof window !== "undefined" && window.dispatchEvent) {
    window.dispatchEvent(new CustomEvent("sg_badge_unlock", { detail: { id, total: unlockedCount() + 1, ...(meta || {}) } }))
  } } catch (_) {}
  return true
}

// réinitialise le carnet (« remettre mon carnet à zéro »)
export function reset() {
  if (!gamifOn()) return false
  cache = EMPTY()
  persist()
  try { if (typeof window !== "undefined" && window.dispatchEvent) {
    window.dispatchEvent(new CustomEvent("sg_gamif_reset", { detail: {} }))
  } } catch (_) {}
  return true
}

// export pour tests / injection d'état (Node, sans DOM)
export function __setStateForTest(s) { cache = s; persist(); return s }
export function __clearForTest() { cache = null; lsSet(LS_KEY, ""); }

export default { gamifOn, state, migrate, evaluate, unlockedCount, recordBeachView, recordVisit, recordPlay, recordShare, setFavs, unlock, reset, BADGES }
