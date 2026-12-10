#!/usr/bin/env node
// tests/unit/afai-grid-dated.test.cjs
//
// SARG-AFAI-DATED-LAYER-20261210-01 : la couche AFAI de la carte peut rester
// visible en état DATÉ 12–36 h (opacité réduite + horloge « il y a X h »)
// UNIQUEMENT si la grille porte un horodatage d'observation valide. Elle n'est
// JAMAIS présentée comme actuelle. Hors fenêtre ou sans horodatage : masquée
// (comportement historique, fail-safe). Les seuils 12 h/36 h/900 min sont
// inchangés.
//
// Le test inclut une MUTATION réelle : on copie le module, on casse les bornes
// (36 → 999 et 12 → 0) et on prouve que les assertions d'origine auraient
// attrapé la régression.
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

const grid = (h, { points = [[14.6, -61.0, 0.2]], extra = {} } = {}) => ({
  updatedAt: '2026-12-10T18:00:00.000Z',
  count: points.length,
  points,
  erddapTimestamp: h == null ? undefined : new Date(now - h * 3_600_000).toISOString(),
  ...extra,
})
const opts = (o = {}) => ({ now, decisionAvailable: false, ...o })

async function main() {
  const { afaiGridDisplayState, AFAI_GRID_DATED_OPACITY } = await import('../../src/lib/afai-grid-dated.mjs')

  // ── 1. Fenêtre exacte : daté seulement entre 12 h et 36 h ───────────────
  for (const h of [12, 13, 20, 30, 35.9]) {
    const s = afaiGridDisplayState(grid(h), opts())
    t(s.mode === 'dated', `${h} h : couche affichée en état DATÉ (information conservée)`)
    t(s.opacity === AFAI_GRID_DATED_OPACITY && s.opacity < 1, `${h} h : opacité réduite (${s.opacity})`)
    t(s.ageLabel && s.layerLabel, `${h} h : âge et libellé de couche exposés`)
  }
  for (const h of [36, 40, 72]) {
    t(afaiGridDisplayState(grid(h), opts()).mode === 'hidden', `${h} h (>=36 h) : masquée, seuil inchangé`)
  }

  // ── 2. Fail closed : jamais de fenêtre datée inventée ──────────────────
  t(afaiGridDisplayState(grid(null), opts()).mode === 'hidden', 'horodatage absent => masquée')
  t(afaiGridDisplayState(grid(20, { extra: { erddapTimestamp: 'not-a-date' } }), opts()).mode === 'hidden', 'horodatage invalide => masquée')
  t(afaiGridDisplayState(grid(20, { extra: { erddapTimestamp: new Date(now + 3_600_000).toISOString() } }), opts()).mode === 'hidden', 'horodatage futur => masquée')
  t(afaiGridDisplayState(grid(20, { points: [] }), opts()).mode === 'hidden', 'grille vide => masquée')
  t(afaiGridDisplayState(null, opts()).mode === 'hidden', 'grille absente => masquée')
  t(afaiGridDisplayState(grid(20), opts({ flagOff: true })).mode === 'hidden', 'rollback ?afaigrid=0 => masquée même à 20 h')

  // ── 3. Frais : comportement historique inchangé ────────────────────────
  const fresh = afaiGridDisplayState(grid(2), opts({ decisionAvailable: true }))
  t(fresh.mode === 'current' && fresh.opacity === 1, '2 h + décision courante => affichage plein (inchangé)')
  t(fresh.ageLabel === null && fresh.layerLabel === null, '2 h : aucun libellé daté ajouté')
  t(afaiGridDisplayState(grid(2), opts()).mode === 'hidden', '2 h sans décision courante => masquée (jamais peinte comme actuelle)')
  t(afaiGridDisplayState(grid(null), opts({ decisionAvailable: true })).mode === 'current', 'grille legacy sans timestamp + décision => comportement historique')
  t(afaiGridDisplayState(grid(null), opts()).mode === 'hidden', 'grille legacy sans timestamp sans décision => masquée')
  t(afaiGridDisplayState(grid(40), opts({ decisionAvailable: true })).mode === 'hidden', '40 h même avec décision : jamais peinte comme actuelle')
  t(afaiGridDisplayState(grid(20), opts({ decisionAvailable: true })).mode === 'dated', '20 h avec décision : la grille reste DATÉE (sa mesure fait foi)')

  // ── 4. Libellés : datés, jamais « actuel / aujourd'hui / live » ────────
  t(afaiGridDisplayState(grid(20), opts()).layerLabel === 'Couche AFAI · il y a 20 h', 'libellé français horodaté')
  t(afaiGridDisplayState(grid(20), opts({ lang: 'en' })).layerLabel === 'AFAI layer · 20h ago', 'libellé anglais horodaté')
  t(afaiGridDisplayState(grid(20), opts({ lang: 'es' })).layerLabel === 'Capa AFAI · hace 20 h', 'libellé espagnol horodaté')
  for (const lang of ['fr', 'en', 'es']) {
    const s = afaiGridDisplayState(grid(20), opts({ lang }))
    const all = `${s.ageLabel} ${s.layerLabel}`.toLowerCase()
    t(!/actuel|aujourd'hui|aujourd’hui|current|today|\bnow\b|\blive\b|en direct/.test(all), `${lang} : aucune formulation « actuel / aujourd'hui / live »`)
  }

  // ── 5. Re-évaluation programmée aux frontières (12 h / 36 h) ───────────
  const ts20 = Date.parse(grid(20).erddapTimestamp)
  t(afaiGridDisplayState(grid(20), opts()).nextChangeAt === ts20 + 36 * 3_600_000, '20 h : re-évaluation à la frontière 36 h')
  t(afaiGridDisplayState(grid(2), opts({ decisionAvailable: true })).nextChangeAt === Date.parse(grid(2).erddapTimestamp) + 12 * 3_600_000, '2 h : re-évaluation à la frontière 12 h')
  t(afaiGridDisplayState(grid(40), opts()).nextChangeAt === null, '40 h : plus rien à planifier')
  t(afaiGridDisplayState(grid(null), opts({ decisionAvailable: true })).nextChangeAt === null, 'legacy sans timestamp : pas de frontière inventée')

  // ── 6. Câblage UI : la carte consomme le contrat, avec rollback ─────────
  const wm = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')
  t(wm.includes('afaiGridDisplayState(afaiGrid, { now: Date.now(), decisionAvailable: wmDecisionAvailable'), 'carte : état couche dérivé du helper partagé')
  t(wm.includes('[?&]afaigrid=0'), 'carte : rollback ?afaigrid=0')
  t(wm.includes('data-testid="wm-afai-dated"'), 'carte : horloge datée rendue')
  t(wm.includes('data-afai-grid-state={afaiGridState.mode}'), 'carte : état exposé sur la couche')
  t(wm.includes('opacity={afaiGridState.opacity}'), 'carte : opacité datée appliquée à la couche')
  t(wm.includes('if(!afaiGridVisible||!toVB||!afaiGrid||!afaiGrid.points) return []'), 'carte : la couche suit le nouveau contrat')
  t(!wm.includes('if(!wmDecisionAvailable||!toVB||!afaiGrid||!afaiGrid.points) return []'), 'carte : ancien masquage 12 h retiré')

  // ── 7. MUTATION : les bornes 12 h et 36 h protègent vraiment ───────────
  const src = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'afai-grid-dated.mjs'), 'utf8')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'afai-grid-mutation-'))
  const mutated = path.join(dir, 'mutated.mjs')
  fs.writeFileSync(mutated, src.replace('ageHours >= STALE_HOURS', 'ageHours >= 999').replace('ageHours < FRESH_HOURS', 'ageHours < 0'))
  const mut = await import(pathToFileURL(mutated).href)
  t(mut.afaiGridDisplayState(grid(40), opts()).mode === 'dated', 'MUTATION attrapée : sans la borne 36 h, 40 h serait datée à tort')
  t(mut.afaiGridDisplayState(grid(2), opts()).mode === 'dated', 'MUTATION attrapée : sans la borne 12 h, 2 h serait datée à tort')
  fs.rmSync(dir, { recursive: true, force: true })

  console.log(`\nAFAI_GRID_DATED_TESTS PASS (${n} assertions)`)
}

main().catch(err => { console.error(err); process.exit(1) })
