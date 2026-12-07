#!/usr/bin/env node
'use strict'

/**
 * lead-sink-ack.test.cjs — accusé RÉEL du sink de leads (Apps Script).
 *
 * CONTEXTE (issue #1622 → #1633)
 * Un parcours Playwright a exposé un HTTP 500 sur le sink Apps Script
 * (`/macros/s/.../exec`). Les captures email du SPA (hero, fiche plage,
 * hub /alertes/) partaient en `no-cors` (réponse opaque : un 500 y est
 * indiscernable d'un succès) puis affichaient « C'est fait ! » QUOI QU'IL
 * ARRIVE — et `localStorage.sg_email` masquait définitivement le formulaire.
 * Lead perdu, croyance de succès, 0 relance possible.
 *
 * Les pages statiques B2B avaient déjà été corrigées (PR #1412,
 * `public/b2b-capture.js` → `tests/unit/b2b-capture-ack.test.cjs`) et le
 * modal React B2B aussi (`src/lib/b2b-ack.js` →
 * `tests/unit/b2b-modal-ack.test.cjs`). Ce test verrouille le MÊME contrat
 * pour les trois surfaces B2C restantes via `src/lib/lead-sink-ack.js`.
 *
 * CE QUE LE TEST GARDE
 *   A — COMPORTEMENT (helper, fetch simulé) : succès, 500, `{ok:false}`,
 *       JSON illisible, erreur réseau, timeout, absence de fetch, forme de
 *       la requête (POST texte simple = aucun preflight, cors lisible).
 *   B — MESSAGES : honnêtes, non vides, par langue, repli FR.
 *   C — ROLLBACK : `?leadack=0` restaure le comportement historique
 *       (fire-and-forget optimiste) ; actif par défaut ; fail-closed.
 *   D — CONTRAT SOURCE (`src/Sargasses_PROD.jsx`) : les trois surfaces
 *       (hero, fiche plage, hub /alertes/) exigent l'accusé, conservent le
 *       formulaire sur échec, retirent `sg_email` sur échec, et gardent une
 *       branche de rollback `?leadack=0`.
 */

const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

let failures = 0
let checks = 0
function t(ok, label) {
  checks++
  if (ok) console.log('  ok  ' + label)
  else {
    failures++
    console.error('  FAIL ' + label)
  }
}

// ── Fakes de transport ───────────────────────────────────────────────────────
const jsonRes = (obj, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(obj),
})

// fetch qui ne répond jamais : ne rejette que si le signal est avorté (timeout).
const hangingFetch = () => (_url, init) =>
  new Promise((_resolve, reject) => {
    const sig = init && init.signal
    if (!sig) return
    const abort = () => {
      const e = new Error('aborted')
      e.name = 'AbortError'
      reject(e)
    }
    if (sig.aborted) abort()
    else sig.addEventListener('abort', abort)
  })

async function main() {
  const mod = await import(pathToFileURL(path.join(ROOT, 'src/lib/lead-sink-ack.js')).href)
  const {
    postLeadSinkAcked,
    leadSinkMessage,
    leadSinkAckEnabled,
    LEAD_SINK_REASON,
    LEAD_SINK_ENDPOINT,
    LEAD_SINK_TIMEOUT_MS,
  } = mod

  // ── A1 : sink qui confirme {ok:true} → succès ─────────────────────────────
  console.log('\nA1. Sink confirme {ok:true}')
  {
    const calls = []
    const fetchImpl = async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) })
      return jsonRes({ ok: true, action: 'email_saved' })
    }
    const r = await postLeadSinkAcked({ payload: { email: 'plage@exemple.com', island: 'MQ', source: 'hero_inline' }, fetchImpl })
    t(r.ok === true, 'A1 : succès UNIQUEMENT sur accusé {ok:true}')
    t(r.status === 200, 'A1 : status remonté')
    t(calls.length === 1, 'A1 : UNE seule requête (aucun retry automatique)')
    t(calls[0].init.method === 'POST', 'A1 : POST')
    t(calls[0].init.mode === 'cors', 'A1 : mode cors (réponse LISIBLE, contrairement au no-cors opaque)')
    t(calls[0].init.headers['Content-Type'] === 'text/plain', 'A1 : Content-Type text/plain → requête simple, aucun preflight')
    t(calls[0].body.email === 'plage@exemple.com' && calls[0].body.source === 'hero_inline', 'A1 : payload transmis tel quel')
    t(calls[0].url === LEAD_SINK_ENDPOINT, 'A1 : endpoint Apps Script du dépôt')
  }

  // ── A2 : HTTP 500 (le défaut observé le 2026-12-03) ───────────────────────
  console.log('\nA2. Sink en 500 (défaut #1622/#1633)')
  {
    const r = await postLeadSinkAcked({ payload: { email: 'x@y.z' }, fetchImpl: async () => jsonRes({ error: 'boom' }, 500) })
    t(r.ok === false, 'A2 : AUCUN succès sur 500')
    t(r.reason === LEAD_SINK_REASON.HTTP && r.status === 500, 'A2 : raison http + status 500 (télémétrie)')
  }

  // ── A3 : 200 mais {ok:false} → non enregistré ─────────────────────────────
  console.log('\nA3. 200 mais {ok:false}')
  {
    const r = await postLeadSinkAcked({ payload: {}, fetchImpl: async () => jsonRes({ ok: false, action: 'duplicate' }) })
    t(r.ok === false && r.reason === LEAD_SINK_REASON.NOT_SAVED, 'A3 : {ok:false} = non enregistré, pas de succès')
  }

  // ── A4 : 200 mais corps illisible ─────────────────────────────────────────
  console.log('\nA4. 200 mais JSON illisible')
  {
    const r = await postLeadSinkAcked({
      payload: {},
      fetchImpl: async () => ({ ok: true, status: 200, json: () => Promise.reject(new Error('bad json')) }),
    })
    t(r.ok === false && r.reason === LEAD_SINK_REASON.INVALID_JSON, 'A4 : JSON illisible = échec (pas de succès supposé)')
  }

  // ── A5 : erreur réseau (non abort) ────────────────────────────────────────
  console.log('\nA5. Réseau coupé')
  {
    const r = await postLeadSinkAcked({ payload: {}, fetchImpl: async () => { throw new TypeError('Failed to fetch') } })
    t(r.ok === false && r.reason === LEAD_SINK_REASON.NETWORK, 'A5 : réseau coupé = échec réseau')
  }

  // ── A6 : timeout (sink froid / Google qui traîne) ─────────────────────────
  console.log('\nA6. Timeout')
  {
    const t0 = Date.now()
    const r = await postLeadSinkAcked({ payload: {}, fetchImpl: hangingFetch(), timeoutMs: 60 })
    const elapsed = Date.now() - t0
    t(r.ok === false && r.reason === LEAD_SINK_REASON.TIMEOUT, 'A6 : timeout = raison timeout')
    t(elapsed < 3000, 'A6 : le timeout borne réellement la requête (pas de spinner infini)')
  }

  // ── A7 : aucun fetch disponible ───────────────────────────────────────────
  console.log('\nA7. Sans fetch')
  {
    const saved = globalThis.fetch
    delete globalThis.fetch
    let r
    try {
      r = await postLeadSinkAcked({ payload: {} })
    } finally {
      globalThis.fetch = saved
    }
    t(r.ok === false && r.reason === LEAD_SINK_REASON.NETWORK, 'A7 : sans fetch = échec réseau (jamais de throw)')
  }

  // ── A8 : budget par défaut ───────────────────────────────────────────────
  console.log('\nA8. Budget temps par défaut')
  {
    t(typeof LEAD_SINK_TIMEOUT_MS === 'number' && LEAD_SINK_TIMEOUT_MS >= 5000, 'A8 : budget >= 5 s (cold start Google)')
  }

  // ── B : messages utilisateur ──────────────────────────────────────────────
  console.log('\nB. Messages')
  {
    const fr = leadSinkMessage('fr')
    const en = leadSinkMessage('en')
    const es = leadSinkMessage('es')
    t(fr && en && es && fr !== en && fr !== es, 'B : un message honnête par langue')
    t(/r[ée]essay|try again|int[ée]ntelo/i.test(fr + en + es), 'B : le message invite à réessayer')
    t(leadSinkMessage('de') === fr, 'B : repli français pour une langue inconnue')
    t(!/500|timeout|http|sink|Apps Script/i.test(fr), 'B : aucun détail technique affiché à l’utilisateur')
  }

  // ── C : rollback ?leadack=0 ──────────────────────────────────────────────
  console.log('\nC. Rollback')
  {
    t(leadSinkAckEnabled('') === true, 'C : actif par défaut')
    t(leadSinkAckEnabled('?leadack=0') === false, 'C : ?leadack=0 désactive (rollback sans redéploiement)')
    t(leadSinkAckEnabled('?x=1&leadack=0') === false, 'C : ?leadack=0 actif au milieu de la query')
    t(leadSinkAckEnabled('?leadack=1') === true, 'C : ?leadack=1 laisse le correctif actif')
    t(leadSinkAckEnabled('?leadackx=0') === true, 'C : pas de faux positif sur leadackx')
    const noWindow = leadSinkAckEnabled(undefined) // pas de window en Node → chaîne vide
    t(noWindow === true, 'C : hors navigateur = actif (fail-closed)')
  }

  // ── D : contrat source sur les trois surfaces B2C ─────────────────────────
  console.log('\nD. Contrat source (src/Sargasses_PROD.jsx)')
  {
    const app = read('src/Sargasses_PROD.jsx')
    t(/import \{ postLeadSinkAcked, leadSinkMessage, leadSinkAckEnabled \} from "\.\/lib\/lead-sink-ack\.js"/.test(app),
      'D : le helper est importé par le SPA')
    const ackCalls = app.match(/postLeadSinkAcked\(\{\s*payload\s*\}\)/g) || []
    t(ackCalls.length === 3, 'D : les TROIS surfaces (hero, fiche, hub) exigent l’accusé — trouvées : ' + ackCalls.length)
    const flagChecks = app.match(/leadSinkAckEnabled\(\)/g) || []
    t(flagChecks.length === 3, 'D : chaque surface garde sa branche de rollback ?leadack=0')
    const msgCalls = app.match(/leadSinkMessage\(lang\)/g) || []
    t(msgCalls.length === 3, 'D : chaque surface affiche le message honnête')
    t(app.includes('const submitHeroEmail=async'), 'D : le handler hero est asynchrone (attend l’accusé)')
    t(app.includes('const submit=async e=>'), 'D : le handler de la fiche plage est asynchrone')
    t(app.includes('const handleSubmit = async e =>'), 'D : le handler du hub /alertes/ est asynchrone')
    const removeCalls = app.match(/localStorage\.removeItem\("sg_email"\)/g) || []
    t(removeCalls.length === 3, 'D : sur échec, sg_email est retiré (le formulaire revient) — trouvés : ' + removeCalls.length)
    // Les anciens succès inconditionnels ont disparu.
    t(!/\.catch\(\(\) => \{\s*\n\s*setSubmitted\(true\)/.test(app), 'D : plus de setSubmitted(true) dans le .catch() du hub')
    t(!/\}\)\.catch\(\(\)=>\{\}\)\}\}catch\(_\{\}\s*\n\s*setDone\(true\)/.test(app), 'D : plus de setDone(true) après un envoi opaque')
    // La capture best-effort partagée (submitLead) n'est PAS touchée : son
    // contrat est verrouillé par lead-submit-analytics-sink.test.cjs.
    const submitLeadIdx = app.indexOf('export function submitLead(email,source){')
    const submitLeadSrc = app.slice(submitLeadIdx, app.indexOf('// ── ENGAGEMENT CONTINU', submitLeadIdx))
    t(/sendBeacon/.test(submitLeadSrc) && !/postLeadSinkAcked/.test(submitLeadSrc),
      'D : submitLead (best-effort, pré-remplissage paiement) reste inchangé')
  }

  console.log(`\nLEAD_SINK_ACK_TESTS ${failures === 0 ? 'PASS' : 'FAIL'} (${checks - failures}/${checks} assertions)`)
  process.exit(failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})