'use strict'
// TEMP diagnostic 2026-12-28 : identifie le test rouge via annotations CI.
const { spawnSync } = require('node:child_process')
const path = require('node:path')
const CANDIDATES = ['b2b-capture-ack','b2b-data-freshness','b2b-hotels-cta-magnet','b2b-modal-ack','commercial-cta-prix-duree-20261223','commercial-offers-pages','commercial-oi-design-system','for-hotels-contrast','generated-share-metadata','i18n-dates-offers','llms-discovery','offers-fr-copy-grammar','offers-legal-footer','offers-pass-anchor','offres-beau-utile-cta','offres-cancun-title','offres-page-text-floor','offres-premium-revue-20261222','pages-code-only-change-guard','pass-preselection-offres-premium-score-immediat','paywall-value-clarity','premium-entry-links','previsions-hero-regional-paths','price-parity','pro-hotels-source-freshness','pro-self-serve','puntacana-bavaro-copy-freshness','regional-b2b-landing-freshness','remote-analytics-host','s5-pont-pro-premium','s6-pro-home-localized','s8-offres-hreflang-maillage-fr','seo-fr-confiance-20261228','share-metadata-coverage','stripe-public-cashier-surface','stripe-webhook-access','widget-partner-landing-freshness-copy','pro-honnete-20261228']
for (const name of CANDIDATES) {
  const r = spawnSync('node', [path.join(__dirname, name + '.test.cjs')], { encoding: 'utf8', timeout: 120000 })
  if (r.status !== 0) {
    const tail = String(r.stderr || r.stdout || '').split('\n').filter(Boolean).slice(-6).join(' | ').slice(0, 600)
    console.log('::error::DIAGFAIL ' + name + ' status=' + r.status + ' ' + tail.replace(/%/g, '%25'))
  } else {
    console.log('DIAGOK ' + name)
  }
}
