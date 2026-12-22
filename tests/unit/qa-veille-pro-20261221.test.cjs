#!/usr/bin/env node
'use strict'
// QA fondateur 2026-12-21 (suite) — /veille/ 404 USD + /pro/ palmarès.
// Prouvé live : /veille/ 404 sur Punta Cana/Miami/Cancún/Tulum (200 MQ/GP) ;
// /pro/ « 100% MQ + GP (2026-11-23 → 2026-12-22) » le 21 déc. sur tous les
// domaines, périmètre MQ+GP présenté sur les pro EN/ES comme preuve locale.
// Verrous : /veille/ générée EN/ES au packaging (jamais 404, jamais FR),
// island code régional, prix USD catalogué ; /pro/ USD demande le palmarès
// pour SA région (état honnête non-couvert, aucun taux inventé) ; fenêtre
// future masquée côté affichage et impossible côté générateur (dates
// cibles comparées, pas dates de snapshot UTC).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { writeVeillePage, renderVeillePage } = require('../../scripts/lib/veille-page.cjs')
const { localizeProHome } = require('../../scripts/lib/localize-pro-pricing.cjs')
const vm = require('node:vm')
const helperWindow = {}
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'public/b2b-data-freshness.js'), 'utf8'), { window: helperWindow })
const { getTrackRecordState } = helperWindow.SargagameB2BFreshness

const ROOT = path.resolve(__dirname, '..', '..')
let n = 0
function t(cond, label) { n++; assert.ok(cond, label); console.log('OK  ' + label) }

const EXPECT = {
  florida: { lang: 'en', island: 'FLORIDA', brand: 'The Watcher' },
  puntacana: { lang: 'en', island: 'PUNTACANA', brand: 'The Watcher' },
  rivieramaya: { lang: 'es', island: 'RIVIERAMAYA', brand: 'El Vigía' },
  tulum: { lang: 'es', island: 'TULUM', brand: 'El Vigía' },
}
for (const [id, exp] of Object.entries(EXPECT)) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-veille-'))
  const r = writeVeillePage(out, region, ROOT)
  const html = fs.readFileSync(path.join(out, 'veille', 'index.html'), 'utf8')
  const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script>[\s\S]*?<\/script>/g, '')
  t(r.written && r.lang === exp.lang, id + ' : /veille/ écrite en ' + exp.lang + ' (plus de 404)')
  t(html.includes('<html lang="' + exp.lang + '"'), id + ' : lang=' + exp.lang)
  t(visible.includes(exp.brand) && !visible.includes('Fais veiller') && !visible.includes('Commencer'),
    id + ' : marque localisée, aucun libellé FR visible')
  t(html.includes('var island="' + exp.island + '";'), id + ' : island code régional ' + exp.island)
  t(html.includes('$8.99') && !html.includes('7,99'), id + ' : prix Pass 7 j USD catalogué, aucun EUR')
  t(html.includes('id="f"') && html.includes('sg_email_submit'), id + ' : formulaire de capture conservé')

  // /pro/ du même domaine : palmarès demandé pour la vraie région.
  const pro = localizeProHome(out, region, ROOT)
  const proHtml = fs.readFileSync(path.join(out, 'pro', 'index.html'), 'utf8')
  t(pro.copied && proHtml.includes("getTrackRecordState(d,'" + id + "')"),
    id + ' : /pro/ demande le palmarès pour ' + id + ' (pas mq en dur)')
  fs.rmSync(out, { recursive: true, force: true })
}

// MQ/GP : /veille/ FR inchangée (aucune écriture au packaging régional).
for (const id of ['mq', 'gp']) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-veillefr-'))
  const r = writeVeillePage(out, region, ROOT)
  t(!r.written && r.lang === 'fr', id + ' : /veille/ FR inchangée')
  fs.rmSync(out, { recursive: true, force: true })
}

// Traduction fail-loud : un libellé source disparu casse le packaging,
// jamais de page FR servie en douce sur un domaine EN/ES.
assert.throws(() => renderVeillePage('<html lang="fr"></html>', 'en', 'florida'), /introuvable/)
t(true, 'renderVeillePage échoue bruyamment si la source FR change')

// Câblage packaging.
const prep = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
t(prep.includes('writeVeillePage(out, region, root)'), 'prepare-ftp câble writeVeillePage')
// Régression #2027 : l'appel était dans le chemin partagé MQ/GP (no-op fr),
// /veille/ restait 404 live. Il doit être DANS prepareNewRegion.
const newRegionFn = prep.slice(prep.indexOf('function prepareNewRegion'))
t(newRegionFn.includes('writeVeillePage(out, region, root)'),
  'writeVeillePage est appelé dans prepareNewRegion (pas le chemin MQ/GP)')

// Fenêtre future : masquée (taux + période), raison explicite.
const record = {
  generatedAt: '2026-12-22T00:19:50.000Z',
  window: { from: '2026-11-23', to: '2026-12-22' },
  sampleSize: 2856, regions: ['mq', 'gp'], freshness: { stale: false },
}
// 21 déc. 20:40 aux Antilles = 22 déc. 00:40 UTC : la fin de fenêtre est
// future pour ce visiteur (heure locale simulée via un now dont le jour
// local dépend du fuseau du runner — on force le cas générateur : fenêtre
// après la date de génération, futur dans tous les fuseaux).
const futureGen = { ...record, window: { from: '2026-11-23', to: '2026-12-23' } }
const stFuture = getTrackRecordState(futureGen, 'mq', Date.parse('2026-12-22T00:40:00Z'))
t(!stFuture.available && stFuture.reason === 'future-window' && stFuture.windowLabel === null,
  'fenêtre future : taux et période masqués, raison future-window')
// Région non couverte : état honnête, périmètre publié en méta, pas de taux.
const stMiami = getTrackRecordState(record, 'florida', Date.parse('2026-12-22T12:00:00Z'))
t(!stMiami.available && stMiami.reason === 'region-not-covered' && stMiami.scopeLabel === 'MQ + GP',
  'florida : non couvert, périmètre MQ + GP en méta seulement')
// MQ dans la fenêtre : toujours affichable (pas de régression de preuve).
const stMq = getTrackRecordState(record, 'mq', Date.parse('2026-12-22T12:00:00Z'))
t(stMq.available && stMq.windowLabel === '2026-11-23 → 2026-12-22', 'mq : palmarès affichable dans sa fenêtre')

// Générateur : la fenêtre publiée = dates cibles comparées, pas snapshots.
const backtest = fs.readFileSync(path.join(ROOT, 'scripts/automation/backtest-forecast.cjs'), 'utf8')
t(backtest.includes('results.pairs.map(p => p.targetDate)'),
  'backtest : fenêtre sur les dates cibles réellement comparées')

console.log(n + ' checks')
