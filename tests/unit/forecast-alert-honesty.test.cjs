#!/usr/bin/env node
'use strict'

/**
 * forecast-alert-honesty.test.cjs - SARG-SCIENTIFIC-DATA-CAPTURE-20261215-01
 *
 * MESURE (rapport #1807) : en régime calme, les ALERTES de prévision à
 * confiance 0-39 étaient justes 0 % du temps (MAE 0.13-0.16).
 *
 * CONTRAT : là où une alerte de prévision est affichée, une confiance < 40
 * est dite INCERTAINE (« alerte à confiance basse - à vérifier »), sans
 * supprimer l'alerte et sans toucher aux seuils de statut.
 *
 * MUTATION : confiance 30 => mention présente ; confiance 60 => aucune
 * mention ; frontière 39/40 pinnée. Le rendu réel de la fiche (esbuild +
 * react-dom/server) est vérifié dans les deux sens.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')

let n = 0
function t(cond, label) {
  n++
  assert.ok(cond, label)
  console.log('OK  ' + label)
}

async function main() {
  const {
    LOW_CONFIDENCE_ALERT_THRESHOLD,
    isForecastAlert,
    lowConfidenceAlertLabel,
    lowConfidenceAlertText,
    hasLowConfidenceAlert,
  } = await import('../../src/lib/forecast-alert-honesty.mjs')

  // 1. Seuil mesuré.
  t(LOW_CONFIDENCE_ALERT_THRESHOLD === 40, 'seuil = 40 (plage de justesse mesurée 0 %)')

  // 2. Statut d'alerte = non propre (même définition que le backtest).
  t(isForecastAlert('moderate') && isForecastAlert('avoid'), 'moderate/avoid = alertes')
  t(!isForecastAlert('clean') && !isForecastAlert(undefined), 'clean/absent != alerte')

  // 3. MUTATION-SENSIBLE : 30 => mention, 60 => pas de mention.
  t(lowConfidenceAlertLabel('avoid', 30, 'fr') === 'alerte à confiance basse - à vérifier',
    'confiance 30 + alerte => mention incertaine FR')
  t(lowConfidenceAlertLabel('moderate', 30, 'en') === 'low-confidence alert - check it',
    'mention EN localisée')
  t(lowConfidenceAlertLabel('avoid', 30, 'es') === 'alerta de baja confianza - a verificar',
    'mention ES localisée')
  t(lowConfidenceAlertLabel('avoid', 60, 'fr') === null, 'confiance 60 => AUCUNE mention')
  t(lowConfidenceAlertLabel('moderate', 60, 'en') === null, 'confiance 60 (moderate) => aucune mention')

  // 4. Frontière pinnée : 39 incertain, 40 non.
  t(lowConfidenceAlertLabel('avoid', 39, 'fr') !== null, '39 => mention (strictement < 40)')
  t(lowConfidenceAlertLabel('avoid', 40, 'fr') === null, '40 => aucune mention')

  // 5. Jamais de mention sur une plage propre, ni sans confiance utilisable.
  t(lowConfidenceAlertLabel('clean', 10, 'fr') === null, 'statut propre => aucune mention')
  t(lowConfidenceAlertLabel('avoid', null, 'fr') === null, 'confiance absente => aucune mention (pas inventée)')
  t(lowConfidenceAlertLabel('avoid', NaN, 'fr') === null, 'confiance NaN => aucune mention')
  t(lowConfidenceAlertLabel('avoid', '30', 'fr') === null, 'confiance non numérique => aucune mention')
  t(lowConfidenceAlertLabel('avoid', 30, 'xx') === lowConfidenceAlertText('fr'),
    'locale inconnue => repli FR')

  // 6. Série : au moins un jour incertain.
  const low = [{ status: 'clean', confidence: 70 }, { status: 'avoid', confidence: 30 }]
  const high = [{ status: 'clean', confidence: 70 }, { status: 'avoid', confidence: 60 }]
  t(hasLowConfidenceAlert(low) === true, 'série avec alerte confiance 30 => incertaine')
  t(hasLowConfidenceAlert(high) === false, 'série avec alerte confiance 60 => non incertaine')
  t(hasLowConfidenceAlert(null) === false, 'série absente => false')

  // 7. RENDU RÉEL de la fiche (ChasseDetail) : la mention apparaît / disparaît.
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'))
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const SRC = path.join(ROOT, 'src', 'ChasseHome.jsx')
  const out = path.join(ROOT, 'node_modules', '.cache', `forecast-alert-honesty-${process.pid}.cjs`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  await esbuild.build({
    entryPoints: [SRC],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    loader: { '.jsx': 'jsx' },
    external: ['react'],
    outfile: out,
    logLevel: 'error',
  })
  try {
    const { ChasseDetail } = require(out)
    const now = new Date().toISOString()
    const sargData = { source: 'erddap-live', stale: false, erddapTimestamp: now, updatedAt: now }
    const beach = { id: 'mq014', name: 'Grande Anse', status: 'clean', score: 72, commune: 'Sainte-Anne' }
    const forecast = (alertConf) => [
      { status: 'clean', date: now.slice(0, 10), confidence: 70, type: 'observation' },
      { status: 'avoid', date: new Date(Date.now() + 864e5).toISOString().slice(0, 10), confidence: alertConf, type: 'tendance' },
      { status: 'moderate', date: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), confidence: 55, type: 'tendance' },
    ]
    const render = (fc, lang = 'fr') => renderToStaticMarkup(React.createElement(ChasseDetail, {
      beach: { ...beach, forecast: fc },
      lang,
      isPremium: false,
      sargData,
      onClose() {}, onPremium() {}, pool: [], favorites: [],
    }))
    const lowHtml = render(forecast(30))
    const highHtml = render(forecast(60))
    t(lowHtml.includes('alerte à confiance basse - à vérifier'),
      'RENDU fiche : alerte confiance 30 => mention incertaine visible')
    t(!highHtml.includes('alerte à confiance basse - à vérifier'),
      'RENDU fiche : alerte confiance 60 => aucune mention')
    t(/title="alerte à confiance basse - à vérifier"/.test(lowHtml),
      'RENDU fiche : la pastille incertaine porte la mention en title')
    t(!/title="alerte à confiance basse - à vérifier"/.test(highHtml),
      'RENDU fiche : pas de title incertain à confiance 60')
  } finally {
    try { fs.rmSync(out, { force: true }) } catch (_) {}
  }

  // 8. Contrat source de la frise carte (pastilles) : la mention est branchée
  //    dans la frise, pas seulement importée.
  const map = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')
  const friseStart = map.indexOf('LA FRISE (Premium)')
  const friseEnd = map.indexOf('Confiance forte J0-J2', friseStart)
  const frise = friseStart >= 0 && friseEnd > friseStart ? map.slice(friseStart, friseEnd) : ''
  t(frise.includes('lowConfidenceAlertLabel(st,cf,lang)'),
    'FRISE carte : le jour est évalué par le helper partagé')
  t(frise.includes('${unc?" · "+unc:""}'),
    'FRISE carte : la mention entre dans le nom accessible (pas supprimée)')
  t(frise.includes('lowConfidenceAlertText(lang)'),
    'FRISE carte : mention visible sous la frise quand un jour est incertain')

  console.log(`\n${n}/${n} assertions passed`)
}

main().catch(err => { console.error(err); process.exit(1) })
