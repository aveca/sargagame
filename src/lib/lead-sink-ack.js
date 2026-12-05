// Accusé RÉEL du sink de leads (Apps Script) pour les captures email du SPA.
//
// POURQUOI CE FICHIER EXISTE
// Le parcours E2E #1622/#1633 a exposé un HTTP 500 sur le sink Apps Script. Les
// captures email du SPA (hero, fiche plage, hub /alertes/) partaient en
// `no-cors` puis affichaient le succès QUOI QU'IL ARRIVE : sur 500, timeout ou
// réseau coupé, l'utilisateur lisait « c'est noté, le verdict arrive dans ta
// boîte » alors que RIEN n'était enregistré (0 lead, 0 relance, 0 vente — et
// `localStorage.sg_email` masquait définitivement le formulaire). Les pages
// statiques B2B avaient déjà été corrigées dans ce sens (PR #1412,
// `public/b2b-capture.js`) et le modal React B2B aussi (`src/lib/b2b-ack.js`) :
// ce module applique EXACTEMENT la même règle aux surfaces restantes.
//
// LA RÈGLE
//   1. POST vers l'Apps Script en `mode:'cors'` + `Content-Type: text/plain`
//      → requête « simple » (aucun preflight). Le sink répond
//      `Access-Control-Allow-Origin: *` + `{ok:true,action:...}` — accusation
//      LISIBLE (contrairement au `no-cors` opaque, où un 500 est indiscernable
//      d'un succès).
//   2. Le succès n'est affiché par l'appelant QUE si le serveur confirme
//      `{ok:true}`.
//   3. Sinon : l'appelant conserve le formulaire, affiche un message explicite
//      et laisse l'utilisateur réessayer. AUCUN retry automatique (pas de
//      tempête de requêtes sur un sink déjà en erreur).
//
// AUCUN état serveur nouveau (destination = sink Apps Script existant), aucun
// secret, aucun prix, aucun envoi marketing. Le sink déduplique par email :
// un réessai manuel ne crée pas de doublon.
//
// ROLLBACK : `?leadack=0` restaute le comportement historique (fire-and-forget
// optimiste) le temps d'un correctif rapide, sans redéployer de code.

export const LEAD_SINK_ENDPOINT =
  "https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec"

// Budget temps par requête. Le sink peut être « froid » (cold start Google) ou
// en erreur transitoire (500 observé le 2026-12-03) : au-delà, on échoue
// proprement (réessai manuel possible) plutôt que de laisser un spinner infini.
export const LEAD_SINK_TIMEOUT_MS = 9000

// Raisons d'échec (même vocabulaire que src/lib/b2b-ack.js).
export const LEAD_SINK_REASON = {
  NETWORK: "network",
  TIMEOUT: "timeout",
  HTTP: "http",
  INVALID_JSON: "invalid_json",
  NOT_SAVED: "not_saved",
}

// Messages utilisateur (FR / EN / ES). Aucun texte d'excuse : l'utilisateur doit
// savoir que RIEN n'a été enregistré.
export const LEAD_SINK_MESSAGES = {
  fr: "L'envoi n'a pas abouti — rien n'est enregistré. Réessayez.",
  en: "The request did not go through — nothing was saved. Please try again.",
  es: "El envío no se completó — no se guardó nada. Inténtelo de nuevo.",
}

// Message unique, honnête, quelle que soit la raison (network/timeout/500...).
// La raison précise reste disponible pour la télémétrie (jamais affichée).
export function leadSinkMessage(lang) {
  return LEAD_SINK_MESSAGES[lang] || LEAD_SINK_MESSAGES.fr
}

// Le correctif est actif par défaut ; `?leadack=0` le désactive (rollback).
export function leadSinkAckEnabled(search) {
  try {
    const q =
      typeof search === "string"
        ? search
        : typeof window !== "undefined" && window.location
          ? window.location.search
          : ""
    return !/[?&]leadack=0/.test(q || "")
  } catch (_) {
    return true // fail-closed : en doute, on EXIGE l'accusé
  }
}

function resolveFetch(fetchImpl) {
  if (typeof fetchImpl === "function") return fetchImpl
  if (typeof globalThis !== "undefined" && typeof globalThis.fetch === "function")
    return globalThis.fetch.bind(globalThis)
  return null
}

// POST texte simple avec accusé + budget temps. Retourne TOUJOURS un objet
// (jamais de throw) : l'appelant doit pouvoir distinguer « pas de réseau » de
// « pas enregistré ».
// → {ok:true, status, data} | {ok:false, reason, status?}
export async function postLeadSinkAcked({
  url = LEAD_SINK_ENDPOINT,
  payload = {},
  fetchImpl = null,
  timeoutMs = LEAD_SINK_TIMEOUT_MS,
} = {}) {
  const doFetch = resolveFetch(fetchImpl)
  if (!doFetch) return { ok: false, reason: LEAD_SINK_REASON.NETWORK }
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null
  let timedOut = false
  const timer = ctrl
    ? setTimeout(() => {
        timedOut = true
        try {
          ctrl.abort()
        } catch (_) {}
      }, timeoutMs)
    : null
  try {
    const res = await doFetch(url, {
      method: "POST",
      mode: "cors",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined,
    })
    if (!res || res.ok !== true) return { ok: false, reason: LEAD_SINK_REASON.HTTP, status: res && res.status }
    let data = null
    try {
      data = await res.json()
    } catch (_) {
      return { ok: false, reason: LEAD_SINK_REASON.INVALID_JSON, status: res.status }
    }
    if (!data || data.ok !== true) return { ok: false, reason: LEAD_SINK_REASON.NOT_SAVED, status: res.status }
    return { ok: true, status: res.status, data }
  } catch (_) {
    return { ok: false, reason: timedOut ? LEAD_SINK_REASON.TIMEOUT : LEAD_SINK_REASON.NETWORK }
  } finally {
    if (timer) clearTimeout(timer)
  }
}