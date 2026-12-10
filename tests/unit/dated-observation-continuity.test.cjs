#!/usr/bin/env node
// tests/unit/dated-observation-continuity.test.cjs
//
// SARG-BEACH-INFO-CONTINUITY-20261210-01 (décision fondateur 2026-12-10 :
// « il faut toujours avoir des infos sur les plages et l'état actuel »).
//
// Contrat verrouillé : entre 12 h et 36 h d'âge de l'observation satellite,
// le produit affiche un ÉTAT DATÉ explicite (date UTC + âge en heures + statut
// de la dernière observation) au lieu de tout masquer. Il ne présente JAMAIS
// cet état comme actuel. Les fenêtres existantes sont intactes :
//   - <12 h  → décision courante (seule autorité inchangée)
//   - 12–36 h → état daté (nouveau, informatif seulement)
//   - >=36 h → stale public (aucun état daté)
// Aucun seuil (12 h, 36 h / 2160 min, SLA 900 min) n'est modifié.
//
// Le test inclut une MUTATION réelle : on copie le helper, on casse la borne
// (36 → 999 et 12 → 0) et on prouve que le test d'origine aurait attrapé la
// régression (le helper muté renvoie un état daté hors fenêtre).
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..', '..')
const now = Date.parse('2026-12-10T18:00:00.000Z')
let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

const payload = (h, extra = {}) => ({
  source: 'erddap-live', stale: false,
  erddapTimestamp: new Date(now - h * 3_600_000).toISOString(),
  ...extra,
})

async function main() {
  const { datedObservationView } = await import('../../src/lib/format-freshness.mjs')

  // ── 1. Fenêtre exacte : 12–36 h seulement ────────────────────────────────
  for (const h of [0, 2, 6, 11.99]) {
    t(datedObservationView(payload(h), 'fr', now) === null, `${h} h (<12 h) : aucun état daté (décision courante seule)`)
  }
  for (const h of [12, 13, 18, 20, 30, 35.9]) {
    const d = datedObservationView(payload(h), 'fr', now)
    t(d !== null && Math.round(d.ageHours * 10) / 10 === Math.round(h * 10) / 10, `${h} h : état DATÉ exposé (aucune information plage perdue)`)
  }
  for (const h of [36, 40, 72]) {
    t(datedObservationView(payload(h), 'fr', now) === null, `${h} h (>=36 h) : stale public, aucun état daté (seuil inchangé)`)
  }

  // ── 2. Fail closed : rien d'inventé ──────────────────────────────────────
  t(datedObservationView({}, 'fr', now) === null, 'horodatage absent => null')
  t(datedObservationView(payload(20, { erddapTimestamp: 'not-a-date' }), 'fr', now) === null, 'horodatage invalide => null')
  t(datedObservationView(payload(20, { erddapTimestamp: new Date(now + 3.6e6).toISOString() }), 'fr', now) === null, 'horodatage futur => null')
  t(datedObservationView(payload(20, { source: 'cached-fallback' }), 'fr', now) === null, 'source non live => null')
  t(datedObservationView(payload(20, { stale: true }), 'fr', now) === null, 'payload stale=true => null (à 20 h comme ailleurs)')
  t(datedObservationView(payload(20), 'fr', NaN) === null, 'horloge de rendu invalide => null')

  // ── 3. Contenu : daté, précis, jamais « actuel » ─────────────────────────
  const d20 = datedObservationView(payload(20), 'fr', now)
  t(/^0?9 déc\. 22:00 UTC$/.test(d20.dateLabel), `date UTC explicite de la mesure (${d20.dateLabel})`)
  t(d20.ageLabel === 'il y a 20 h', 'âge en heures pleines, pas en jours')
  t(d20.statusLabel === 'MESURE SATELLITE', 'statut neutre partagé (jamais EN DIRECT)')
  const d30 = datedObservationView(payload(30), 'fr', now)
  t(d30.ageLabel === 'il y a 30 h', '30 h reste affiché en heures')
  t(datedObservationView(payload(20), 'en', now).ageLabel === '20h ago', 'libellé âge anglais')
  t(datedObservationView(payload(20), 'es', now).ageLabel === 'hace 20 h', 'libellé âge espagnol')
  for (const lang of ['fr', 'en', 'es']) {
    const d = datedObservationView(payload(20), lang, now)
    const all = (d.dateLabel + ' ' + d.ageLabel + ' ' + d.statusLabel).toLowerCase()
    t(!/aujourd'hui|aujourd’hui|\bactuel|current\b|en direct|\blive\b|\bnow\b|today/.test(all), `${lang} : aucune formulation « actuel / aujourd'hui / en direct »`)
  }

  // ── 4. Câblage source : carte + fiche consomment le même contrat ─────────
  const wm = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')
  const chasse = fs.readFileSync(path.join(ROOT, 'src', 'ChasseHome.jsx'), 'utf8')
  t(wm.includes('datedObservationView({ source, erddapTimestamp }, lang)'), 'carte : état daté dérivé du helper partagé')
  t(wm.includes('datedObsOff ? null : datedObservationView'), 'carte : rollback ?datedobs=0')
  t(wm.includes('const currentStatus=(wmDecisionAvailable||datedStatus)&&b.status||null'), 'carte : dernier état daté seulement dans la fenêtre du helper')
  t(wm.includes('{dated?wmDated.ageLabel:STATUS_LBL[st]?.[li]}'), 'carte : le libellé daté est l âge, jamais GO/ÉVITER')
  t(chasse.includes('datedObservationView(sargData,lang)'), 'fiche : état daté dérivé du helper partagé')
  t(chasse.includes('data-testid="lc-detail-dated"'), 'fiche : bloc daté explicite rendu')
  t(chasse.includes('data-testid="lc-nearby-row-dated"'), 'fiche : alternatives voisines datées disponibles')
  t(chasse.includes('[?&]datedobs=0'), 'fiche : rollback ?datedobs=0')
  const from = chasse.indexOf('data-testid="lc-detail-dated"')
  const to = chasse.indexOf('data-testid="lc-nearby-row-dated"')
  const block = chasse.slice(from, to > from ? to : from + 3500)
  t(!/aujourd'hui|aujourd’hui|en direct|\bactuel\b|aujourd’hui|today|\blive\b/i.test(block), 'fiche : le bloc daté n emploie jamais « actuel / aujourd hui / en direct »')
  t(/Dernière mesure satellite/.test(block) && /Dernier état observé/.test(block) && /indice observé/.test(block) && /confiance/.test(block), 'fiche : date + âge + confiance + dernier état + indice présents')

  // ── 5. MUTATION : la borne 36 h et la borne 12 h protègent vraiment ─────
  const src = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'format-freshness.mjs'), 'utf8')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dated-mutation-'))
  const mutated = path.join(dir, 'mutated.mjs')
  fs.writeFileSync(mutated, src.replace('ageHours < 36', 'ageHours < 999').replace('ageHours >= 12', 'ageHours > 0'))
  const mut = await import(pathToFileURL(mutated).href)
  t(mut.datedObservationView(payload(40), 'fr', now) !== null, 'MUTATION attrapée : sans la borne 36 h, 40 h serait daté à tort')
  t(mut.datedObservationView(payload(2), 'fr', now) !== null, 'MUTATION attrapée : sans la borne 12 h, 2 h serait daté à tort')
  fs.rmSync(dir, { recursive: true, force: true })

  console.log(`\nDATED_OBSERVATION_CONTINUITY_TESTS PASS (${n} assertions)`)
}

main().catch(err => { console.error(err); process.exit(1) })
