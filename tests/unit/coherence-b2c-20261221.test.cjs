#!/usr/bin/env node
'use strict'

/**
 * coherence-b2c-20261221.test.cjs — garde « cohérence utile B2C » (2026-12-21).
 *
 * Trois incohérences corrigées, verrouillées ici :
 *  1. Interpolation IDW muette : une plage _src="interpolated" affichait le
 *     même chip qu'une lecture directe (hero + voisines ChasseHome). Le chip
 *     dit maintenant « estimé / estimated / estimado », aria-label inclus.
 *     La sentinelle (lecture directe, _src="live") reste inchangée.
 *  2. beaches-list.json statique portait status/afai figés sur 136 plages,
 *     relus en fallback clean/0.2 (vite SARGASSUM_REF + pages SEO, OG).
 *     Source = identité/géo seulement ; consommateurs = null / sans-verdict.
 *  3. history datée au jour de republication (fausse mesure à J pour une
 *     observation J-1, backtest scorant le futur). updateHistory date par le
 *     jour UTC de erddapTimestamp, purge les entrées postérieures à
 *     l'observation, et le backtest ne score que targetDate < jour UTC courant.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

;(async () => {
  // ── 1. Badge « estimé » hero + ChasseHome ────────────────────────────────
  const hero = read('src/HomeHeroV2.jsx')
  assert.match(hero, /estimated: "estimé"/, 'copie FR estimé')
  assert.match(hero, /estimated: "estimated"/, 'copie EN estimated')
  assert.match(hero, /estimated: "estimado"/, 'copie ES estimado')
  assert.match(hero, /const estimated = b\._src === "interpolated"/, 'carte hero : flag interpolation')
  assert.match(hero, /\{estimated \? ` · \$\{t\.estimated\}` : ""\}/, 'chip hero visible « estimé »')
  assert.match(hero, /aria-label=\{`\$\{b\.name\}[\s\S]*?estimated \? ` · \$\{t\.estimated\}`/, 'aria-label carte hero dit estimé')
  assert.match(hero, /best\.estimated \? ` · \$\{t\.estimated\}`/, 'synthèse hh-now dit estimé (chip + aria)')

  const { heroBestBeach } = await import('../../src/lib/hero-best-beach.mjs')
  const base = { id: 'mq014', name: 'Anse Charpentier', status: 'clean', score: 85 }
  assert.strictEqual(heroBestBeach({ ...base, _src: 'interpolated' }, true, 'il y a 2 h').estimated, true, 'interpolée => estimated')
  assert.strictEqual(heroBestBeach({ ...base, _src: 'live' }, true, 'il y a 2 h').estimated, false, 'sentinelle live => pas estimé')
  assert.strictEqual(heroBestBeach(base, true, 'il y a 2 h').estimated, false, 'sans _src => pas estimé')

  const chasse = read('src/ChasseHome.jsx')
  const estSpans = chasse.match(/lc-nr-est/g) || []
  assert.ok(estSpans.length >= 3, 'badge estimé visible sur les 2 rangées voisines + CSS')
  assert.strictEqual((chasse.match(/b\._src==="interpolated"&&<span className="lc-nr-est">/g) || []).length, 2,
    'badge estimé conditionné _src interpolated (datée + actuelle)')
  assert.strictEqual((chasse.match(/b\._src==="interpolated"\?" · "\+_t\(\{fr:"estimé",en:"estimated",es:"estimado"\}\)/g) || []).length, 2,
    'aria-label voisines dit estimé fr/en/es')

  // ── 2. beaches-list sans verdict figé + consommateurs null ──────────────
  const beaches = JSON.parse(read('public/data/beaches-list.json'))
  assert.strictEqual(beaches.length, 136, '136 plages conservées')
  for (const b of beaches) {
    assert.ok(!('status' in b), `${b.id}: aucun status figé`)
    assert.ok(!('afai' in b), `${b.id}: aucun afai figé`)
    assert.ok(b.id && b.name && typeof b.lat === 'number' && typeof b.lng === 'number', `${b.id}: identité/géo intactes`)
  }
  const vite = read('vite.config.js')
  assert.doesNotMatch(vite, /afai: b\.afai \?\? 0\.2/, 'vite : plus de défaut afai 0.2')
  assert.doesNotMatch(vite, /status: b\.status (\?\?|\|\|) 'clean'/, 'vite : plus de défaut status clean')
  assert.doesNotMatch(vite, /\|\| 'clean'/, 'vite : aucun fallback clean résiduel')
  assert.match(vite, /status: b\.status \?\? null/, 'vite SEO : status null sans live')
  assert.match(vite, /if \(typeof afai !== 'number' \|\| !Number\.isFinite\(afai\)\) continue/,
    'buildWeeklyBatch : aucune série fabriquée sans afai mesuré')
  const og = read('scripts/generate-beach-og.cjs')
  assert.doesNotMatch(og, /\|\| 'clean'|\|\| 0\.2/, 'OG : plus de défaut clean/0.2')
  assert.match(og, /const status = typeof b\.status === 'string' \? b\.status : null/, 'OG : verdict suspendu null')
  const { renderWidget } = require(path.join(ROOT, 'scripts/lib/widget-embed.cjs'))
  const wUnknown = renderWidget({ name: 'X', commune: 'Y' }, null, null, new Date().toISOString(), 'fr', 'mq')
  assert.match(wUnknown, /À VÉRIFIER/, 'widget sans statut : sans-verdict explicite')
  assert.doesNotMatch(wUnknown, /PROPRE/, 'widget sans statut : jamais PROPRE par défaut')
  // Intégration fresh36 : fraîcheur widget sur l'observation seule.
  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
  assert.match(viteCfg, /_w_updatedAt = _heroLive\.erddapTimestamp/, 'widget daté sur erddapTimestamp, pas updatedAt')
  const wDated = renderWidget({ name: 'X', commune: 'Y' }, 'clean', 80, new Date(Date.now() - 14 * 3.6e6).toISOString(), 'fr', 'mq')
  assert.match(wDated, /Verdict daté · il y a 14 h/, 'widget 14h : verdict daté')
  assert.doesNotMatch(wDated, /EN DIRECT/, 'widget 14h : jamais EN DIRECT')
  const wNoTs = renderWidget({ name: 'X', commune: 'Y' }, 'clean', 80, null, 'fr', 'mq')
  assert.doesNotMatch(wNoTs, /EN DIRECT|mise à jour récente/, 'widget sans horodatage : fail closed')

  // ── 3. History datée observation + backtest passé strict ────────────────
  const live = read('scripts/fetch-sargassum-live.cjs')
  assert.match(live, /function updateHistory\(dir, levels, erddapTimestamp\)/, 'updateHistory reçoit erddapTimestamp')
  assert.match(live, /const today = new Date\(obsMs\)\.toISOString\(\)\.slice\(0, 10\)/, 'datage = jour UTC observation')
  assert.match(live, /historyData\.history = historyData\.history\.filter\(h => h\.date <= today\)/, 'purge entrées > observation')
  assert.match(live, /historyData\.changes = historyData\.changes\.filter\(c => c\.date <= today\)/, 'purge changes > observation')
  assert.match(live, /updateHistory\(regionDir, rawLevels, erddapTimestamp\)/, 'call site région passe erddapTimestamp')
  assert.match(live, /updateHistory\(dir, rawLevels, erddapTimestamp\)/, 'call site racine passe erddapTimestamp')

  const bt = require(path.join(ROOT, 'scripts/automation/backtest-forecast.cjs'))
  assert.strictEqual(bt.isScorableTargetDate('2026-12-20', '2026-12-21'), true, 'cible passée scorable')
  assert.strictEqual(bt.isScorableTargetDate('2026-12-21', '2026-12-21'), false, 'jour UTC courant non scorable')
  assert.strictEqual(bt.isScorableTargetDate('2026-12-22', '2026-12-21'), false, 'futur non scorable')
  assert.strictEqual(bt.isScorableTargetDate(null, '2026-12-21'), false, 'cible absente non scorable')
  const btSrc = read('scripts/automation/backtest-forecast.cjs')
  assert.strictEqual((btSrc.match(/if \(!isScorableTargetDate\(/g) || []).length, 3,
    'garde appliquée fenêtre + lifetime + reforecast')

  console.log('PASS coherence-b2c-20261221')
})().catch((e) => { console.error('FAIL coherence-b2c-20261221:', e.message); process.exit(1) })
