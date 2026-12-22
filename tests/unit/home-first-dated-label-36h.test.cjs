'use strict'

// Garde incident 2026-12-21 23:28 -04 : la home Martinique affichait encore
// « Donnée satellite non actualisée » à 15 h 28 d'âge, après #2029 (verdict
// daté jusqu'à 36 h). Cause : scripts/lib/home-first.cjs (premier peint
// #sg-first des 6 homes + /offres/ + comparatif, via formatObservation /
// formatObservationHtml) pilotait la mention publique avec le SLA
// opérationnel pipeline (900 min = 15 h), non couvert par #2029.
// Contrat verrouillé ici, FR/EN/ES :
//   <12 h        : aucun libellé d'alarme, pas de mention datée ;
//   12–36 h      : « verdict daté, pas en direct » + date réelle, JAMAIS
//                  « non actualisée » / « périmé » / « en retard » (et
//                  équivalents EN/ES) — c'est la cadence quotidienne normale ;
//   >=36 h/futur : mention « non actualisée » honnête (suspension).
const assert = require('node:assert/strict')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const { formatObservation, formatObservationHtml, firstPaintInner } = require(path.join(ROOT, 'scripts/lib/home-first.cjs'))
const { PUBLIC_SHOWABLE_MINUTES, PUBLIC_DATED_FROM_MINUTES } = require(path.join(ROOT, 'scripts/lib/satellite-freshness.cjs'))

assert.equal(PUBLIC_DATED_FROM_MINUTES, 720)
assert.equal(PUBLIC_SHOWABLE_MINUTES, 2160)

const ALARM = {
  fr: /non actualisée|périmé|en retard/i,
  en: /not updated|outdated|delayed/i,
  es: /no actualizado|desactualizado|atrasado/i,
}
const DATED = {
  fr: /Verdict daté, pas en direct/,
  en: /Dated verdict, not live/,
  es: /Veredicto fechado, no en directo/,
}
const NOTICE = {
  fr: /non actualisée/,
  en: /not updated/,
  es: /no actualizado/,
}

function isoAgeMinutes(min) {
  return new Date(Date.now() - min * 60000).toISOString()
}

for (const lang of ['fr', 'en', 'es']) {
  // <12 h : courant, aucune mention.
  const fresh = formatObservation(isoAgeMinutes(11 * 60 + 59), lang)
  assert.doesNotMatch(fresh, ALARM[lang], `${lang} 11h59: no alarm label`)
  assert.doesNotMatch(fresh, DATED[lang], `${lang} 11h59: no dated mention yet`)

  // 12 h, 15 h 28 (âge exact de l'incident), 35 h 59 : daté, jamais d'alarme.
  for (const min of [12 * 60, 15 * 60 + 28, 35 * 60 + 59]) {
    const out = formatObservation(isoAgeMinutes(min), lang)
    assert.match(out, DATED[lang], `${lang} ${min}min: dated verdict mention`)
    assert.doesNotMatch(out, ALARM[lang], `${lang} ${min}min: no alarm label in dated window`)
    assert.match(out, /UTC/, `${lang} ${min}min: real observation date/time visible`)
    const html = formatObservationHtml(isoAgeMinutes(min), lang)
    assert.match(html, DATED[lang], `${lang} ${min}min html: dated verdict mention`)
    assert.doesNotMatch(html, ALARM[lang], `${lang} ${min}min html: no alarm label in dated window`)
    assert.match(html, /<time datetime="/, `${lang} ${min}min html: machine-readable real timestamp`)
  }

  // >=36 h : suspension honnête, mention d'alarme de retour.
  const suspended = formatObservation(isoAgeMinutes(36 * 60), lang)
  assert.match(suspended, NOTICE[lang], `${lang} 36h: honest not-updated notice`)
  assert.doesNotMatch(suspended, DATED[lang], `${lang} 36h: no dated-verdict claim`)

  // Futur : fail closed, jamais présenté comme courant/daté.
  const future = formatObservation(isoAgeMinutes(-60), lang)
  assert.match(future, NOTICE[lang], `${lang} future: fail-closed notice`)
  assert.doesNotMatch(future, DATED[lang], `${lang} future: no dated-verdict claim`)
}

// Premier peint complet (surface vue par Yacov) à l'âge de l'incident.
const firstPaint = firstPaintInner({ id: 'mq', name: 'Martinique', currency: 'EUR' }, isoAgeMinutes(15 * 60 + 28), 'fr')
assert.match(firstPaint, /Verdict daté, pas en direct/, 'first paint 15h28: dated verdict')
assert.doesNotMatch(firstPaint, ALARM.fr, 'first paint 15h28: no « non actualisée »/« périmé »/« en retard »')

console.log('HOME_FIRST_DATED_LABEL_36H PASS')
