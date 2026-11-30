#!/usr/bin/env node
'use strict'

/**
 * mollie-return-handler.test.cjs — comportement RÉEL du retour Mollie.
 *
 * CONTEXTE
 * Le handler de retour `/?mollie_return=1` vivait en LIGNE dans un `useEffect`
 * de `src/Sargasses_PROD.jsx` (chunk EAGER, budget CI 210 Ko gzip — cf.
 * `scripts/check-bundle-budget.cjs`). Il a été extrait en chunk LAZY
 * (`src/lib/mollie-return.js`, fonction `handleMollieReturn`), avec ses
 * dépendances (`sgVerifySub`, `track`, `_t`, `signal`) INJECTÉES en paramètres
 * — pas d'import depuis Sargasses_PROD.jsx, donc aucun cycle.
 *
 * Bénéfice direct : ce handler est désormais testable SANS monter React. C'est
 * le SEUL endroit du front qui débloque un accès PAYANT : il mérite des tests
 * comportementaux, pas seulement un contrat de source.
 *
 * CE QUE LE TEST GARDE (extraction FIDÈLE, comportement identique à HEAD)
 *   1. Abonnement B2C récurrent : `verify_subscription` par email, RÉESSAI
 *      3×2 s (le webhook `subscription.paid` peut encore être en vol), puis
 *      accès posé + `sg_conversion{mollie_b2c_sub}` si — et seulement si — le
 *      serveur confirme.
 *   2. Abonnement toujours invisible après 3 essais : AUCUN accès, AUCUNE
 *      erreur affichée (le paiement est confirmé par Mollie ; l'accès sera
 *      posé à la prochaine vérification « Mon accès »).
 *   3. Anti-replay : chaque `subscriptionId` / `paymentId` ne grante QU'UNE
 *      fois (`sg_mollie_done_*`).
 *   4. Pass one-time : `payment_status` transmet TOUJOURS l'email (contrôle
 *      propriétaire, gardé aussi par `mollie-payment-logic.test.cjs`), puis
 *      `paymentId` + `pass` → `sg_premium_pass_end`/`sg_premium` + `sg_conversion`.
 *   5. Statut terminal (canceled/expired/failed) → redirection
 *      `/?payment_failed=1...`, jamais d'accès, jamais de `sg_conversion`.
 *   6. Purge COMPLÈTE du pending (sessionStorage ET localStorage) puis retour
 *      sur l'URL propre (`tests/e2e/money-path-regression.spec.ts`, T5).
 *
 * NB historique (volontairement NON corrigé ici) : les messages terminaux
 * appellent `_t("Paiement annulé","Payment canceled","Pago cancelado")`, soit
 * le libellé FRENCH en position `lang`. Comportement identique au handler en
 * ligne de HEAD (L11846) : on ne touche pas au chemin paiement pour une
 * question de copie dans cette PR.
 */

const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..', '..')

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

// ── Fakes de stockage / navigation / réseau ─────────────────────────────────
class Store {
  constructor() { this.m = new Map() }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null }
  setItem(k, v) { this.m.set(k, String(v)) }
  removeItem(k) { this.m.delete(k) }
  keys() { return [...this.m.keys()] }
  dump() { return Object.fromEntries(this.m) }
}

function install(o) {
  const env = {
    session: new Store(),
    local: new Store(),
    replaced: [],
    fetchCalls: [],
    delays: [],
    verifyCalls: [],
    track: [],
  }
  const seed = (store, key, pending) => {
    if (pending === undefined) return
    if (pending === null) store.setItem(key, 'null')
    else store.setItem(key, JSON.stringify(pending))
  }
  seed(env.session, 'sg_mollie_pending', o.sessionPending)
  seed(env.local, 'sg_mollie_pending', o.localPending)
  if (o.done) env.local.setItem(o.done, '1')
  if (o.email) env.local.setItem('sg_email', o.email)

  const saved = {
    sessionStorage: globalThis.sessionStorage,
    localStorage: globalThis.localStorage,
    window: globalThis.window,
    fetch: globalThis.fetch,
    setTimeout: globalThis.setTimeout,
  }
  globalThis.sessionStorage = env.session
  globalThis.localStorage = env.local
  globalThis.window = { location: { pathname: '/', search: '?mollie_return=1', replace(u) { env.replaced.push(u) } } }
  globalThis.fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null
    env.fetchCalls.push({ url, init, body })
    return o.fetchImpl(url, init)
  }
  // Le handler dort 2 s entre deux essais : on enregistre le délai et on
  // exécute immédiatement (le test ne doit PAS prendre 6 s).
  globalThis.setTimeout = (fn, ms) => { env.delays.push(ms); fn(); return 0 }

  const verify = async (email) => { env.verifyCalls.push(email); return o.verify(email) }
  const track = (event, params) => { env.track.push({ event, params }) }
  // `_t` réel de Sargasses_PROD.jsx (L185) — lang arbitraire inconnu → `fr`.
  const _t = (lang, fr, en, es) => (lang === 'es' ? es : lang === 'en' ? en : fr)
  return { env, verify, track, _t, restore: () => { Object.assign(globalThis, saved) } }
}

const jsonRes = (obj) => ({ ok: true, status: 200, json: () => Promise.resolve(obj) })
const signal = { aborted: false }

async function main() {
  const mod = await import(pathToFileURL(path.join(ROOT, 'src/lib/mollie-return.js')).href)
  const { handleMollieReturn } = mod
  t(typeof handleMollieReturn === 'function', 'module exporte handleMollieReturn (fonction)')

  // ── 1. Retour abonnement B2C — serveur confirme au 1er essai ──────────────
  console.log('\n1. Retour abonnement b2c_monthly, accès confirmé immédiatement')
  {
    const h = install({
      sessionPending: { sub: true, subscriptionId: 'sub_9f3ab', email: 'client@exemple.fr', plan: 'b2c_monthly', cur: 'eur', ts: 1 },
      verify: async () => ({ active: true, kind: 'sub', plan: 'b2c_monthly', subscriptionId: 'sub_9f3ab' }),
      fetchImpl: async () => jsonRes({ ok: false }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.verifyCalls.length === 1 && h.env.verifyCalls[0] === 'client@exemple.fr',
      'verify_subscription appelé UNE fois avec l email du pending')
    t(h.env.local.getItem('sg_premium') === '1', 'accès récurrent posé (sg_premium=1)')
    t(h.env.local.getItem('sg_premium_email') === 'client@exemple.fr', 'email premium mémorisé')
    t(h.env.local.getItem('sg_premium_welcome') === '1', 'message de bienvenue armé')
    t(h.env.local.getItem('sg_mollie_done_sub_9f3ab') === '1', 'anti-replay inscription_subscription_id')
    t(h.env.local.getItem('sg_mollie_done_sub_9f3ab') !== h.env.session.getItem('sg_mollie_done_sub_9f3ab'),
      'étiquette anti-replay en localStorage (survit à la fermeture de l onglet)')
    t(h.env.track.length === 1 && h.env.track[0].event === 'sg_conversion'
      && h.env.track[0].params.method === 'mollie_b2c_sub'
      && h.env.track[0].params.session_id === 'sub_9f3ab'
      && h.env.track[0].params.plan === 'b2c_monthly', 'sg_conversion{mollie_b2c_sub} tracée')
    t(h.env.fetchCalls.length === 0, 'AUCUN appel payment_status pour un abonnement')
    t(h.env.delays.length === 0, 'aucune attente inutile quand le serveur confirme tout de suite')
    t(h.env.session.getItem('sg_mollie_pending') === null && h.env.local.getItem('sg_mollie_pending') === null,
      'pending purgé des DEUX stockages')
    t(h.env.replaced.length === 1 && h.env.replaced[0] === '/', 'retour sur l URL propre')
    h.restore()
  }

  // ── 2. Webhook encore en vol : 2 échecs puis succès (réessai 3×2 s) ────────
  console.log('\n2. Réessai 3×2 s (webhook subscription.paid en vol)')
  {
    let n = 0
    const h = install({
      sessionPending: { sub: true, subscriptionId: 'sub_retry', email: 'retry@exemple.fr' },
      verify: async () => (++n < 3 ? { active: false } : { active: true, kind: 'sub' }),
      fetchImpl: async () => jsonRes({ ok: false }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.verifyCalls.length === 3, 'exactement 3 essais de vérification')
    t(h.env.delays.join(',') === '2000,2000', '2 pauses de 2 s entre les essais')
    t(h.env.local.getItem('sg_premium') === '1', 'accès posé après le 3e essai')
    t(h.env.local.getItem('sg_mollie_done_sub_retry') === '1', 'anti-replay posé')
    t(h.env.track.length === 1 && h.env.track[0].params.method === 'mollie_b2c_sub'
      && h.env.track[0].params.session_id === 'sub_retry', 'conversion tracée au 3e essai')
    h.restore()
  }

  // ── 3. Toujours invisible après 3 essais : aucun accès, aucune erreur ──────
  console.log('\n3. Abonnement non visible après 3 essais — échec SILENCIEUX')
  {
    const h = install({
      sessionPending: { sub: true, subscriptionId: 'sub_lent', email: 'lent@exemple.fr' },
      verify: async () => ({ active: false }),
      fetchImpl: async () => jsonRes({ ok: false }),
    })
    let err = null
    try { await handleMollieReturn(h.verify, h.track, h._t, signal) } catch (e) { err = e }
    t(h.env.verifyCalls.length === 3, '3 essais épuisés')
    t(h.env.local.getItem('sg_premium') === null, 'AUCUN accès posé sur une supposition')
    t(h.env.track.length === 0, 'AUCUNE conversion tracée')
    t(!h.env.replaced.some(u => u.includes('payment_failed')), 'AUCUNE erreur affichée (paiement confirmé par Mollie)')
    t(err === null, 'promesse résolue sans exception (aucun rejet non géré)')
    t(h.env.local.getItem('sg_mollie_pending') === null, 'pending purgé malgré l échec')
    h.restore()
  }

  // ── 4. Anti-replay : même abonnement rede retourné ────────────────────────
  console.log('\n4. Anti-replay abonnement (revisite de l URL de retour)')
  {
    const h = install({
      sessionPending: { sub: true, subscriptionId: 'sub_replay', email: 'replay@exemple.fr' },
      done: 'sg_mollie_done_sub_replay',
      verify: async () => ({ active: true }),
      fetchImpl: async () => jsonRes({ ok: true }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.verifyCalls.length === 0, 'aucune vérification serveur (déjà traité)')
    t(h.env.track.length === 0, 'aucune conversion dupliquée')
    t(h.env.local.getItem('sg_premium_welcome') === null, 'aucun réarmement du message de bienvenue')
    t(h.env.replaced.length === 1, 'nettoyage + redirection propre malgré tout')
    h.restore()
  }

  // ── 5. sessionStorage vidé (Safari iOS) → pending relu en localStorage ────
  console.log('\n5. sessionStorage vidé — pass relu depuis localStorage')
  {
    const h = install({
      sessionPending: null,
      localPending: { paymentId: 'tr_pass_7d', email: 'plageur@exemple.fr', pass: 'trip7', days: 7, plan: 'trip7' },
      verify: async () => ({ active: false }),
      fetchImpl: async () => jsonRes({ paid: true, status: 'paid' }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.fetchCalls.length === 1 && h.env.fetchCalls[0].url === '/api/mollie.php', 'confirmation serveur demandée')
    t(h.env.fetchCalls[0].body.action === 'payment_status'
      && h.env.fetchCalls[0].body.paymentId === 'tr_pass_7d'
      && h.env.fetchCalls[0].body.email === 'plageur@exemple.fr',
      'payment_status transmet paymentId ET email (contrôle propriétaire)')
    t(/^\d+$/.test(String(h.env.local.getItem('sg_premium_pass_end')))
      && Number(h.env.local.getItem('sg_premium_pass_end')) > Date.now(),
      'pass one-time daté dans le futur')
    t(h.env.local.getItem('sg_premium_pass_end') - Date.now() < 8 * 86400000, 'durée du pass respectée (7 j)')
    t(h.env.local.getItem('sg_mollie_done_tr_pass_7d') === '1', 'anti-replay du paiement posé')
    t(h.env.local.getItem('sg_premium') === null, 'un pass n écrit PAS l accès récurrent')
    t(h.env.track.length === 1 && h.env.track[0].params.method === 'mollie_pass'
      && h.env.track[0].params.plan === 'trip7', 'sg_conversion{mollie_pass,trip7}')
    t(h.env.session.getItem('sg_mollie_pending') === null && h.env.local.getItem('sg_mollie_pending') === null,
      'pending purgé des DEUX stockages')
    h.restore()
  }

  // ── 6. Statut terminal → payment_failed, jamais d accès ───────────────────
  console.log('\n6. Statut terminal (paiement annulé)')
  {
    const h = install({
      sessionPending: { paymentId: 'tr_cancel', email: 'annule@exemple.fr', plan: 'trip7' },
      verify: async () => ({ active: false }),
      fetchImpl: async () => jsonRes({ terminal: true, status: 'canceled' }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    const u = String(h.env.replaced[0] || '')
    t(/\?payment_failed=1/.test(u), 'redirection payment_failed=1')
    t(u.includes('status=canceled'), 'statut transmis à la page d échec')
    t(u.includes('Payment canceled'), 'message traduit présent dans l URL')
    t(h.env.local.getItem('sg_premium') === null && h.env.track.length === 0,
      'ni accès ni conversion sur un paiement mort')
    t(h.env.fetchCalls.length === 1, 'UN seul appel serveur (pas de réessai inutile)')
    h.restore()
  }

  // ── 7. Paiement non abouti après 3 essais → payment_failed ────────────────
  console.log('\n7. Paiement toujours pending après 3 essais')
  {
    const h = install({
      sessionPending: { paymentId: 'tr_lent', email: 'lent2@exemple.fr', plan: 'trip7' },
      verify: async () => ({ active: false }),
      fetchImpl: async () => jsonRes({ status: 'open' }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.fetchCalls.length === 3, '3 tentatives de confirmation')
    t(h.env.delays.join(',') === '2000,2000', '2 pauses de 2 s entre les tentatives')
    t(h.env.local.getItem('sg_premium') === null, 'aucun accès sans confirmation serveur')
    t(h.env.local.getItem('sg_mollie_done_tr_lent') === null, 'aucune étiquette anti-replay posée')
    t(h.env.track.length === 0, 'aucune conversion tracée')
    t(/\?payment_failed=1/.test(String(h.env.replaced[0] || '')), 'redirection payment_failed=1')
    t(h.env.session.getItem('sg_mollie_pending') === null, 'pending de session purgé')
    h.restore()
  }

  // ── 8. Contrôle propriétaire : l email est TOUJOURS transmis ──────────────
  console.log('\n8. Contrôle propriétaire (payment_owner_mismatch)')
  {
    const h = install({
      sessionPending: { paymentId: 'tr_sans_email' },
      verify: async () => ({ active: false }),
      fetchImpl: async () => jsonRes({ paid: true }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.fetchCalls.length === 1 && h.env.fetchCalls[0].body.email === '',
      'appel payment_status SANS email connu → champ email transmis vide (jamais absent)')
    t(Object.prototype.hasOwnProperty.call(h.env.fetchCalls[0].body, 'email'),
      'la clé email existe toujours dans le corps envoyé')
    h.restore()
  }

  // ── 9. Sans pending mais email connu → fallback email ─────────────────────
  console.log('\n9. Fallback email (pending perdu, sg_email conservé)')
  {
    const h = install({
      sessionPending: null,
      localPending: null,
      email: 'fidele@exemple.fr',
      verify: async () => ({ active: true, kind: 'sub' }),
      fetchImpl: async () => jsonRes({ ok: false }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.verifyCalls.length === 1 && h.env.verifyCalls[0] === 'fidele@exemple.fr',
      'vérification par email de secours')
    t(h.env.local.getItem('sg_premium') === '1', 'accès posé après confirmation serveur')
    t(h.env.track.length === 1 && h.env.track[0].params.method === 'email_fallback',
      'sg_conversion{email_fallback}')
    t(h.env.fetchCalls.length === 0, 'aucun payment_status sans paymentId')
    h.restore()
  }

  // ── 10. Rien à faire : aucun pending, aucun email ─────────────────────────
  console.log('\n10. Rien à récupérer (URL revisitée sans pending)')
  {
    const h = install({
      sessionPending: null,
      localPending: null,
      verify: async () => ({ active: true }),
      fetchImpl: async () => jsonRes({ ok: false }),
    })
    await handleMollieReturn(h.verify, h.track, h._t, signal)
    t(h.env.verifyCalls.length === 0 && h.env.fetchCalls.length === 0,
      'aucun appel réseau quand il n y a rien à confirmer')
    t(h.env.local.getItem('sg_premium') === null, 'aucun accès')
    t(h.env.replaced.length === 1, 'nettoyage quand même (URL propre)')
    h.restore()
  }

  // ── 11. Câblage source : injection des dépendances, pas de cycle ──────────
  console.log('\n11. Contrat de câblage (Sargasses_PROD.jsx → chunk lazy)')
  {
    const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
    t(app.includes('import("./lib/mollie-return.js")'), 'l entry chunk charge le handler en import() (chunk lazy)')
    t(/handleMollieReturn\(\s*sgVerifySub\s*,\s*track\s*,\s*_t\s*,\s*ac\.signal\s*\)/.test(app),
      'dépendances injectées (sgVerifySub, track, _t, signal) — aucun cycle d import')
    t(app.includes('const ac=new AbortController()') && app.includes('ac.abort()'),
      'signal d abandon créé et annulé au démontage (pas de course après unmount)')
    t(/from\s+["']\.\.\//.test(fs.readFileSync(path.join(ROOT, 'src/lib/mollie-return.js'), 'utf8')) === false,
      'le module lazy n importe RIEN du front (pas de cycle)')
    const guard = fs.readFileSync(path.join(ROOT, 'tests/unit/mollie-payment-logic.test.cjs'), 'utf8')
    t(guard.includes('src/lib/mollie-return.js'),
      'le test de garde audite AUSSI le module extrait (contrôle propriétaire)')
    t(guard.includes('"src/PremiumModal.jsx", "src/Sargasses_PROD.jsx"'),
      'les deux fichiers clients historiques restent audités (liste étendue, pas remplacée)')
  }

  console.log(`\nMOLLIE_RETURN_TESTS ${failures === 0 ? 'PASS' : 'FAIL'} (${checks - failures}/${checks} assertions)`)
  process.exit(failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})