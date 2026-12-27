#!/usr/bin/env node
'use strict'

/**
 * paywall-no-url-grant.test.cjs — aucun paramètre d'URL ne peut accorder le premium.
 *
 * CONTOURNEMENT RÉEL, MESURÉ SUR LE LIVE (2026-12-08, lecture seule, aucun paiement) :
 *   `https://sargasses-martinique.com/?paywall=1&pass=p30&utm_source=landing_pass`
 *   affichait immédiatement « PREMIUM ACTIVÉ — Paiement validé » (splash plein écran)
 *   et débloquait le contenu premium en session, sans aucun paiement. Reproductible
 *   en onglet vierge (bureau + mobile) ; disparaissait au rechargement sans paramètres
 *   (l'accès n'était posé qu'en state React, pas en localStorage).
 *
 *   Le lien est celui de la page d'accueil elle-même
 *   (href="/?paywall=1&pass=p30&utm_source=landing_pass") : n'importe quel visiteur
 *   pouvait le copier/coller et se donner le premium.
 *
 * CAUSE (src/Sargasses_PROD.jsx, initialiser `isPremium`, main @870d89158) :
 *   1. `?pass=p30` (ou `trip`, ou `p<1-3 chiffres>`) posait `sg_premium_welcome=true`
 *      en localStorage, SANS vérification → le `showWelcome` affichait le splash
 *      « Paiement validé ». Le `?pass=` ne sert pourtant qu'à PRÉ-SÉLECTIONNER le
 *      pass dans le paywall (PremiumModal, `_passFromUrl` → `highlightedKey`).
 *   2. `?paywall=1` appelait `openPremium("paywall_deeplink")` puis `return true`
 *      → `isPremium=true` en state, donc contenu premium débloqué — alors que le
 *      commentaire juste au-dessus affirmait qu'un paramètre d'URL « ne confirme
 *      jamais un paiement et n'écrit aucun droit ».
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. `?pass=` ne pose plus `sg_premium_welcome` (ni aucun droit) : l'accueil
 *      « Paiement validé » n'est posé que par les chemins VÉRIFIÉS côté serveur
 *      (retour Mollie `?mollie_return=1` via `payment_status`, ou `sgVerifySub`
 *      via `?premium_email=` / `?restore=1`) ;
 *   2. `?paywall=1` ouvre toujours le paywall (deep-link vivant des CTA) mais ne
 *      retourne plus `true` : il n'accorde pas le premium ;
 *   3. la pré-sélection du pass (`?pass=p30` → `highlightedKey`) est préservée
 *      dans PremiumModal, sans jamais écrire de droit ;
 *   4. les chemins de paiement vérifiés restent intacts (retour Mollie, verify
 *      par email, restauration) : un vrai payeur obtient toujours son accès.
 *
 * Aucun prix touché, aucun checkout modifié, aucun secret, aucun déploiement ici.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const app = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModalBody.jsx'), 'utf8')

// Commentaires retirés : seule la règle en CODE compte ici.
const codeOnly = app
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
const modalCodeOnly = modal
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

// ── 1. ?pass= ne pose plus le flag d'accueil « Paiement validé » ─────────────
assert.ok(!/s\(\s*"sg_premium_welcome"\s*,\s*true\s*\)/.test(codeOnly),
  '?pass= ne doit plus poser sg_premium_welcome=true : le splash « Paiement validé » ' +
    'ne peut apparaître que sur un paiement vérifié côté serveur (contournement 2026-12-08)')
assert.ok(!/\.get\(\s*"pass"\s*\)/.test(codeOnly),
  'Sargasses_PROD.jsx ne doit plus lire ?pass= du tout : la pré-sélection du pass ' +
    'vit uniquement dans PremiumModal (_passFromUrl → highlightedKey), jamais dans ' +
    'l initialiser isPremium')

// Les deux seules écritures restantes de sg_premium_welcome="1" sont vérifiées :
// retour Mollie (payment_status → paid) et fallback email (sgVerifySub actif).
const welcomeWrites = [...codeOnly.matchAll(/setItem\(\s*"sg_premium_welcome"\s*,\s*"1"\s*\)/g)]
assert.strictEqual(welcomeWrites.length, 2,
  'exactement 2 écritures de sg_premium_welcome="1" doivent subsister (retour Mollie ' +
    `vérifié + fallback sgVerifySub), trouvées : ${welcomeWrites.length}`)
for (const m of welcomeWrites) {
  const before = codeOnly.slice(Math.max(0, m.index - 2000), m.index)
  assert.ok(/sgVerifySub|payment_status/.test(before),
    'chaque écriture de sg_premium_welcome="1" doit être précédée d une vérification ' +
      'serveur (sgVerifySub ou payment_status) dans les 2000 caractères précédents')
}

// ── 2. ?paywall=1 ouvre le paywall mais n'accorde pas le premium ─────────────
const paywallIdx = codeOnly.indexOf('params.get("paywall")==="1"')
assert.ok(paywallIdx > 0, 'la branche ?paywall=1 de l initialiser isPremium est introuvable')
const paywallBranch = codeOnly.slice(paywallIdx, paywallIdx + 600)
assert.ok(/openPremium\(\s*"paywall_deeplink"\s*\)/.test(paywallBranch),
  '?paywall=1 doit toujours ouvrir le paywall (deep-link vivant des CTA, ' +
    'notamment /?paywall=1&pass=p30 depuis la page d accueil)')
assert.ok(/return false/.test(paywallBranch),
  '?paywall=1 ne doit plus retourner true : ouvrir le paywall n est pas être premium')
assert.ok(!/return true/.test(paywallBranch),
  '?paywall=1 ne doit contenir aucun `return true` : un paramètre d URL ne confirme ' +
    'jamais un paiement et n écrit aucun droit')

// ── 3. la pré-sélection du pass est préservée, sans écrire de droit ──────────
assert.ok(/_passFromUrl/.test(modalCodeOnly),
  'PremiumModal doit toujours pré-sélectionner le pass depuis ?pass= (_passFromUrl)')
const passFromUrlUses = [...modalCodeOnly.matchAll(/_passFromUrl/g)]
assert.strictEqual(passFromUrlUses.length, 2,
  '_passFromUrl ne doit apparaître que 2 fois dans PremiumModal (définition + ' +
    `highlightedKey), trouvées : ${passFromUrlUses.length}`)
assert.ok(/highlightedKey=\{_passFromUrl\}/.test(modalCodeOnly),
  '?pass= doit toujours alimenter highlightedKey du storefront (le deep-link ' +
    '/?paywall=1&pass=p30 continue de mettre p30 en avant, sans accorder d accès)')
assert.ok(!/sg_premium_welcome/.test(modalCodeOnly),
  'PremiumModal ne doit jamais toucher à sg_premium_welcome : la pré-sélection ' +
    'visuelle n est pas une preuve de paiement')

// ── 4. les chemins de paiement vérifiés restent intacts ──────────────────────
assert.ok(/mollie_return/.test(codeOnly),
  'le retour 3DS Mollie (?mollie_return=1) doit rester câblé : c est lui qui ' +
    'vérifie payment_status côté serveur et pose le premium')
assert.ok(/action:\s*"payment_status"/.test(codeOnly),
  'la vérification payment_status (source de vérité serveur) doit rester en place')
assert.ok(/sgVerifySub/.test(codeOnly),
  'sgVerifySub (vérification par email, Supabase payment_grants) doit rester en place')
assert.ok(/premium_email/.test(codeOnly),
  'le déblocage par lien email (?premium_email=, vérifié via sgVerifySub) doit rester')
assert.ok(/openAccessCheck/.test(codeOnly),
  'la restauration par email (?restore=1 / « Mon accès ») doit rester en place')

console.log('OK : ?pass= ne pose plus « Paiement validé » et ?paywall=1 n accorde plus le premium')
console.log('OK : le deep-link ?paywall=1&pass=p30 ouvre toujours le paywall avec p30 en avant')
console.log('OK : les chemins vérifiés (retour Mollie, sgVerifySub, restauration) sont intacts')
