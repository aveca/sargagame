'use strict'
// D6 : comparaison EXACTE des montants affichés avant (origin/main) / après.
const fs = require('fs')
const path = require('path')

const BEFORE = 'C:/Users/user/AppData/Local/Temp/opencode/d6-before-main'
const AFTER = 'C:/Users/user/AppData/Local/Temp/opencode/sg-d6-commercial-20261216'
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const ISO = '2026-12-10T12:00:00.000Z'
const MONEY = /\$\d+(?:[.,]\d{2})?|\d+(?:,\d{2})?\s?€|\d+(?:,\d{2})\s?\$/g
const money = (html) => (html.match(MONEY) || []).map((s) => s.replace(/\s+/g, ' ').trim()).sort()

const load = (root) => ({
  offers: require(path.join(root, 'scripts/lib/offers-page.cjs')).buildOffersPage,
  premium: require(path.join(root, 'scripts/lib/premium-page.cjs')).buildPage,
})
const before = load(BEFORE)
const after = load(AFTER)
const readRegion = (root, id) => JSON.parse(fs.readFileSync(path.join(root, 'regions', id + '.json'), 'utf8'))

let diffs = 0
const report = {}
for (const id of REGIONS) {
  const rb = readRegion(BEFORE, id)
  const ra = readRegion(AFTER, id)
  for (const [page, fb, fa] of [
    ['offres', before.offers(rb, ISO), after.offers(ra, ISO)],
    ['premium', before.premium(rb), after.premium(ra)],
  ]) {
    const mb = money(fb)
    const ma = money(fa)
    const same = JSON.stringify(mb) === JSON.stringify(ma)
    if (!same) diffs++
    report[id + '/' + page] = { same, before: mb, after: ma }
    console.log(`${same ? 'SAME' : 'DIFF'} ${id}/${page} : ${ma.join(' | ')}`)
  }
}
if (diffs) {
  console.error(`\n${diffs} page(s) avec un écart de montants :`)
  for (const [k, v] of Object.entries(report)) if (!v.same) console.error(k, JSON.stringify(v))
  process.exit(1)
}
console.log('\nPRIX_INCHANGES : 12/12 pages (6 régions × /offres/ + /premium/), multi-ensemble des montants identique avant/après')
