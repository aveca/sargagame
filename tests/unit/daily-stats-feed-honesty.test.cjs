#!/usr/bin/env node
'use strict'

/**
 * daily-stats-feed-honesty.test.cjs — verrou de la mesure (agent data, 2026-12-02).
 *
 * DÉFAUT MESURÉ (LIVE, pas théorisé) : `?action=funnel` répond en 35-48 s chaîne
 * complète (302 → googleusercontent → 200, JSON valide) ; l'ancien timeout de
 * 10 000 ms tuait la requête AVANT le 302 → fetch null → carry-forward silencieux
 * → la série `funnel` de daily-metrics.json est restée FIGÉE du 2026-11-24 au
 * 2026-12-02 (mêmes valeurs, dates qui avancent) : 8+ jours de mesure fantôme.
 * Second défaut : les vrais cumuls email servis par `?action=email_stats`
 * (LIVE : 836 delivered / 907 opens / 538 clics) étaient jetés — `opened: 0` et
 * `clicked: 0` à l'écrit alors que la source les sert.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. plus aucun timeout à 10 000 ms (contrôle négatif : réinjecter le défaut
 *      fait tomber le test) — le timeout par défaut est ≥ 60 000 ms, mesuré
 *      contre la latence réelle, et surchargeable par env (STATS_TIMEOUT_MS) ;
 *   2. une seconde tentative en cas d'échec réel (cold start), JAMAIS sur une
 *      réponse valide ;
 *   3. chaque ligne écrite porte `dataQuality` (live | carry | missing par
 *      source) + `staleSources` : plus aucune ligne « fraîche » ne peut porter
 *      des valeurs anciennes en silence ;
 *   4. les compteurs endpoint (delivered/opened/clicked/bounced) sont persistés
 *      et nommés (`endpoint_cumul_resend`), la vérité du jour restant le pixel
 *      first-party quand il existe ;
 *   5. NON-RÉGRESSION : la forme des blocs `funnel`, `stripe`, `mollie`, `ga4`
 *      est inchangée (ajout de champs seulement), et le carry-forward lui-même
 *      est conservé (une source en panne ne clobbe jamais par null).
 *
 * Portée : scripts/automation/daily-stats-check.cjs uniquement — aucun prix,
 * aucun parcours de paiement, aucune donnée scientifique touchée.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..', '..')
const SRC = path.join(ROOT, 'scripts', 'automation', 'daily-stats-check.cjs')
const src = fs.readFileSync(SRC, 'utf8')

// 0. Le fichier doit rester du JavaScript valide (le correctif est exécuté tel
//    quel par la CI quotidienne — une erreur de syntaxe = plus aucune mesure).
execFileSync(process.execPath, ['--check', SRC])
console.log('OK syntaxe (node --check)')

// 1. Timeout réaliste (le défaut d'origine : 10 000 ms < latence réelle 35-48 s)
assert.ok(
  !/setTimeout\((\s*)10000/.test(src),
  'RÉGRESSION : un timeout de 10 000 ms est encore présent — il tue la requête funnel (35-48 s réels) et fige la série en carry-forward silencieux',
)
const m = src.match(/Number\(process\.env\.STATS_TIMEOUT_MS\s*\|\|\s*(\d+)\)/)
assert.ok(m, 'le timeout doit être configurable via STATS_TIMEOUT_MS (CI tunable sans changement de code)')
const timeoutDefault = Number(m[1])
assert.ok(
  timeoutDefault >= 60000,
  `timeout par défaut = ${timeoutDefault} ms — insuffisant : la latence mesurée de ?action=funnel est de 35-48 s (marge cold start requise, ≥ 60 000 ms)`,
)
assert.ok(
  /setTimeout\(FETCH_TIMEOUT_MS/.test(src),
  'le setTimeout doit utiliser FETCH_TIMEOUT_MS',
)
console.log(`OK timeout configurable, défaut ${timeoutDefault} ms (≥ 60 000, latence réelle 35-48 s)`)

// 2. Nouvelle tentative sur échec réel uniquement
assert.ok(/function fetchJSON\(url, attempt = 0\)/.test(src), 'fetchJSON doit accepter un compteur de tentative')
assert.ok(/return fetchJSON\(url, attempt \+ 1\)/.test(src), 'une seconde tentative doit être lancée')
assert.ok(/r != null \|\| attempt > 0/.test(src), 'le retry ne doit jamais se déclencher sur une réponse valide (pas de double lecture)')
console.log('OK retry unique sur échec réel')

// 3. Estampillage honnête de chaque ligne
assert.ok(/\bdataQuality\b/.test(src), 'chaque ligne écrite doit porter dataQuality')
assert.ok(/\bstaleSources\b/.test(src), 'chaque ligne écrite doit porter staleSources')
assert.ok(/const mark = \(live, field\)/.test(src), 'un estampilleur de fraîcheur (mark) doit exister')
assert.ok(/'live'/.test(src), 'mark() doit produire "live"')
assert.ok(/'carry'/.test(src) && /'missing'/.test(src), 'mark() doit différencier carry (valeur antérieure) et missing (jamais mesuré)')
assert.ok(/MESURE PARTIELLE/.test(src), 'un report de valeur doit être ANNONCÉ dans les logs (le défaut d\'origine était muet)')
console.log('OK estampillage dataQuality/staleSources + avertissement de report')

// 4. Compteurs email endpoint persistés et nommés
assert.ok(/emailStats\.counts\.delivered/.test(src), 'delivered doit être persisté depuis l\'endpoint')
assert.ok(/emailStats\.counts\.opened/.test(src), 'opened doit être persisté depuis l\'endpoint')
assert.ok(/emailStats\.counts\.clicked/.test(src), 'clicked doit être persisté depuis l\'endpoint')
assert.ok(/endpoint_cumul_resend/.test(src), 'les cumuls endpoint doivent être NOMMÉS (tracking honnête, distinct du pixel first-party)')
assert.ok(/pixel_first_party/.test(src), 'la vérité du jour (pixel first-party) doit rester prioritaire quand elle existe')
console.log('OK cumuls email endpoint persistés + nommés (niveau redevenu mesurable)')

// 5. Non-régression structurelle
for (const f of ['session_start', 'premium_modal_open', 'premium_modal_cta', 'checkout_redirect', 'conversion']) {
  assert.ok(src.includes(`funnel.${f}`), `le bloc funnel doit continuer de lire funnel.${f} (forme inchangée)`)
}
assert.ok(/lastKnown\('funnel'\)/.test(src), 'le carry-forward du funnel doit être CONSERVÉ (pas de clobber par null en cas de panne)')
assert.ok(/lastKnown\('stripe'\)/.test(src), 'le carry-forward du bloc stripe doit être conservé')
assert.ok(/lastKnown\('mollie'\)/.test(src), 'le carry-forward du bloc mollie doit être conservé')
// Les lectures money restent des GET en lecture seule sur les mêmes hôtes.
assert.ok(src.includes('api.stripe.com'), 'la lecture Stripe (lecture seule) doit rester en place')
assert.ok(src.includes('api.mollie.com'), 'la lecture Mollie (caisse active, lecture seule) doit rester en place')
console.log('OK non-régression : blocs funnel/stripe/mollie + carry-forward inchangés, lectures money intactes')

console.log('\nTous les verrous de la mesure quotidienne tiennent.')