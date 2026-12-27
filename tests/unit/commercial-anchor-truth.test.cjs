#!/usr/bin/env node
'use strict'

/**
 * commercial-anchor-truth.test.cjs — verrou SARG-PE2027-D5
 * (cohérence commerciale : €/jour attribué à son pass, preuve sociale unique,
 *  prévision suspendue dite honnêtement quand la donnée satellite est périmée).
 *
 * DÉFAUTS MESURÉS (Phase A/B, 2026-12-16) :
 *   a. trois ancres €/jour contradictoires le même jour, sans dire à quel pass
 *      elles se rapportent : fiche « ≈ 0,12 €/jour » (Saison), paywall
 *      « 0,50 €/jour » (30 j) et « 1,14 €/jour » (7 j) ;
 *   b. preuve sociale contradictoire : fiche « Rejoint par 200+ vacanciers »
 *      (littéral sans source) vs paywall « Déjà 650+ qui suivent leurs
 *      plages » (__COMM, calculé au build depuis les leads email réels) ;
 *   c. le paywall affichait « Prévision 7 jours ✓ inclus » alors que la fiche
 *      affiche « Prévisions suspendues » dès 12 h, sans jamais le mentionner.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. la source unique du libellé €/jour produit TOUJOURS « montant/jour ·
 *      pass N jours » (fixtures FR/EN/ES/EUR/USD) et ne rend jamais un
 *      montant orphelin ;
 *   2. le paywall V2 consomme cette source (aucun recalcul local) ;
 *   3. la fiche affiche son €/jour avec le pass Saison (3 langues), sans
 *      montant en dur, et ses constantes miroir de pricing.js sont EXACTES ;
 *   4. la preuve sociale n'a qu'une source (__COMM = plancher leads email
 *      calculé au build) : plus aucun littéral 200/650 dans les surfaces ;
 *   5. la suspension de la prévision est décidée au MÊME seuil de 12 h que la
 *      fiche, avec la copie honnête déjà auditée, aux deux endroits du
 *      paywall (offres + paiement) ; fixtures d'âge TEST.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n')

;(async () => {
  // ── 1. €/jour : source unique, TOUJOURS attribué à son pass ───────────────
  const { perDayPassLabel, PASS_BASE_CENTS, PASS_DAYS } = await import('../../src/lib/pricing.js')
  const FX = [
    // [cents, jours, devise, langue, attendu]
    [1499, 30, 'eur', 'fr', '0,50 €/jour · pass 30 jours'],
    [799, 7, 'eur', 'fr', '1,14 €/jour · pass 7 jours'],
    [2499, 210, 'eur', 'fr', '0,12 €/jour · pass 210 jours'],
    [1499, 30, 'eur', 'en', '€0.50/day · 30-day pass'],
    [1499, 30, 'eur', 'es', '0,50 €/día · pase 30 días'],
    [1699, 30, 'usd', 'en', '$0.57/day · 30-day pass'],
    [899, 7, 'usd', 'en', '$1.28/day · 7-day pass'],
  ]
  for (const [cents, days, cur, lang, want] of FX) {
    const got = perDayPassLabel(cents, days, cur, lang)
    assert.equal(got, want, `€/jour ${lang}/${cur} pour ${days} j : attendu « ${want} », obtenu « ${got} »`)
    // Jamais un montant orphelin : le pass et sa durée sont dans la chaîne.
    assert.match(got, /pass|pase|day pass/, `le €/jour doit nommer le pass concerné : « ${got} »`)
  }
  // Entrées incomplètes → aucun montant inventé.
  assert.equal(perDayPassLabel(null, 30, 'eur', 'fr'), '')
  assert.equal(perDayPassLabel(1499, 0, 'eur', 'fr'), '')
  assert.equal(perDayPassLabel(1499, undefined, 'eur', 'fr'), '')

  // ── 2. Le paywall V2 consomme cette source, pas un recalcul local ────────
  const modal = read('src/PremiumModalBody.jsx') + '\n' + read('src/PassStorefront.jsx') + '\n' + read('src/PremiumPaywallShared.jsx')
  assert.match(modal, /import \{[^}]*perDayPassLabel[^}]*\} from "\.\/lib\/pricing\.js"/,
    'le paywall doit importer perDayPassLabel (source unique src/lib/pricing.js)')
  assert.match(modal, /const perDayLabel=\(cents,days\)=>perDayPassLabel\(cents,days,cur,lang\)/,
    'le libellé €/jour du paywall doit passer par la source unique')
  assert.match(modal, /\{perDay\}/, 'le €/jour doit être rendu sur la carte du pass')
  assert.doesNotMatch(modal, /\{perDay\} · \{nbUnit\(copy\.days\)\}/,
    'le €/jour ne doit plus être suivi d\'une durée séparée : le pass est DANS le libellé (pas de doublon)')

  // ── 3. Fiche : €/jour contextualisé, zéro montant en dur, miroir exact ───
  const prod = read('src/Sargasses_PROD.jsx')
  for (const needle of ['Pass Saison (210 j)', 'Season pass (210 days)', 'Pase Temporada (210 días)']) {
    assert.ok(prod.includes(needle), `contexte du pass manquant dans la fiche (3 langues) : « ${needle} »`)
  }
  assert.ok(!prod.includes('pricePerDay()||"0,12 €"'),
    'aucun montant €/jour ne doit être écrit en dur en repli (le calcul est la seule source)')
  const mirror = prod.match(/const c=usd\?(\d+):(\d+), days=(\d+)/)
  assert.ok(mirror, 'les constantes du pass Saison doivent rester lisibles dans la fiche (miroir pricing.js)')
  assert.equal(Number(mirror[1]), PASS_BASE_CENTS.season.usd, 'fiche USD Saison ≠ pricing.js')
  assert.equal(Number(mirror[2]), PASS_BASE_CENTS.season.eur, 'fiche EUR Saison ≠ pricing.js')
  assert.equal(Number(mirror[3]), PASS_DAYS.season, 'fiche durée Saison ≠ pricing.js')

  // ── 4. Preuve sociale : UNE source (leads email au build), zéro littéral ─
  assert.match(prod, /const socialN=__COMM/,
    'la fiche doit lire __COMM (source unique du paywall), pas un littéral')
  assert.doesNotMatch(prod, /socialN=200/, 'l\'ancien 200+ sans source est interdit')
  assert.match(modal, /Déjà \$\{__COMM\}\+ qui suivent leurs plages/,
    'le paywall garde __COMM comme seule valeur de preuve sociale')
  assert.match(modal, /\{__COMM>0&&\(/, 'la preuve sociale reste conditionnée à une valeur réelle > 0')
  const vite = read('vite.config.js')
  assert.match(vite, /const _emails = _last && Number\(_last\.emails\)/,
    '__COMMUNITY__ doit venir des leads email réels (daily-metrics), pas d\'un littéral')
  assert.match(vite, /if \(_emails && _emails >= 50\) COMMUNITY = Math\.floor\(_emails \/ 10\) \* 10/,
    'le plancher communautaire doit rester un arrondi INFÉRIEUR à la dizaine, 0 sous 50')
  for (const rel of ['src/Sargasses_PROD.jsx', 'src/PremiumModalBody.jsx', 'src/PassStorefront.jsx']) {
    assert.doesNotMatch(read(rel), /Rejoint par 200\+|Déjà 650\+|650\+ qui suivent/,
      `littéral de communauté sans source dans ${rel}`)
    assert.doesNotMatch(read(rel), /socialN=200|__COMM=650/, `valeur de communauté en dur dans ${rel}`)
  }

  // ── 5. Suspension : même seuil 12 h que la fiche, copie honnête 3 langues ─
  const { satelliteVerdictFreshness, lcOfferCtaCopy } = await import('../../src/lib/format-freshness.mjs')
  const now = Date.parse('2026-12-16T12:00:00.000Z')
  const at = (h) => ({ erddapTimestamp: new Date(now - h * 3_600_000).toISOString() })
  // Fixtures TEST : le seuil est 12 h, pas 36 h (la fiche suspend dès 12 h).
  assert.equal(satelliteVerdictFreshness(at(11.99), now).showForecast, true, '11 h 59 : prévision disponible')
  assert.equal(satelliteVerdictFreshness(at(12), now).showForecast, true, '12 h : prévision datée')
  assert.equal(satelliteVerdictFreshness(at(36), now).showForecast, false, '36 h : prévision suspendue')
  assert.equal(satelliteVerdictFreshness(at(48), now).showForecast, false, '48 h : prévision suspendue')
  assert.equal(satelliteVerdictFreshness({}, now).showForecast, false, 'horodatage inconnu : pas de promesse')
  const note = (lang) => lcOfferCtaCopy(at(48), lang, now, false).note
  assert.match(note('fr'), /Prévision en pause/, 'la copie FR doit dire la pause')
  assert.match(note('en'), /Forecast paused/, 'la copie EN doit dire la pause')
  assert.match(note('es'), /Pronóstico en pausa/, 'la copie ES doit dire la pause')

  // Le paywall consomme ce prédicat aux DEUX endroits (offres + paiement).
  assert.match(modal, /const staleCtx=pwStale&&satAge!=null&&satAge>=36/,
    'le bloc des offres doit être gaté sur le même seuil de 12 h que la fiche')
  assert.match(modal, /const _payFcPaused=\(\(\)=>\{try\{const a=satelliteAgeHours\(sargData\);return a!=null&&a>=36\}catch\(_\)\{return false\}\}\)\(\)/,
    'l\'écran de paiement doit appliquer le même seuil de 12 h')
  assert.match(modal, /data-testid="pay-forecast-paused"/,
    'l\'écran de paiement doit afficher la suspension près des offres')
  assert.match(modal, /lcOfferCtaCopy\(sargData,lang,Date\.now\(\),false\)\.note/,
    'la copie de suspension doit venir du helper honnête partagé (BUG-2026-015), pas d\'une nouvelle promesse')
  // La fiche suspend bien ses prévisions à 12 h (même règle, pas 36 h).
  assert.match(prod, /const h=satelliteAgeHours\(sargData\),c=h!=null&&h<12/,
    'la fiche suspend ses prévisions dès 12 h : le paywall doit suivre ce seuil')
  // L'avantage bien réel n'est PAS retiré de la table de comparaison.
  assert.match(modal, /label=\{_t\(lang\s*,\s*"Prévision 7 jours"/,
    'la ligne « Prévision 7 jours » reste dans les offres : on explique la pause, on ne retire pas l\'avantage')

  console.log('commercial-anchor-truth.test.cjs — OK (€/jour attribué à son pass, preuve sociale unique, suspension dite honnêtement)')
})().catch((e) => {
  console.error('ERREUR FATALE:', e && e.message)
  process.exit(1)
})
