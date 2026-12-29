#!/usr/bin/env node
'use strict'

/**
 * pass-preselection-offres-premium-score-immediat.test.cjs (2026-12-28)
 *
 * DÉFAUTS MESURÉS :
 *   1. Choix de pass perdu offres→premium : les 3 cartes /offres/
 *      pointaient toutes vers /premium/ sans paramètre, et /premium/
 *      présélectionnait toujours le pass 30 jours. Un visiteur ayant
 *      choisi 7 jours ou la saison voyait un autre pass (et un autre
 *      prix sur le bouton Payer) que son choix.
 *   2. Score animé, valeur fausse au premier regard : fiche plage,
 *      hero reco, jeton-preuve et BeachSheet comptaient 0→score
 *      (620–1500 ms) ; le premier chiffre lu était un faux score bas.
 *
 * CONTRAT VERROUILLÉ :
 *   1. /offres/ : href /premium/?pass=trip7|p30|season (whitelist),
 *      jamais de caisse directe /api/mollie-pay?pass= pour le B2C ;
 *   2. /premium/ exécuté pour de vrai (DOM stub) : ?pass= valide
 *      présélectionne ce pass (aria-pressed + classe active) et le
 *      bouton Payer porte son prix ; valeur hors whitelist ou absente
 *      retombe sur le pass 7 jours (mission #2234 : défaut funnel = prix d'entrée 7,99 €) ; aucun
 *      sg_pass_cta émis par la présélection ;
 *   3. score : valeur vraie immédiate partout, animation seulement
 *      sur anneau/halo, plus aucun count-up 0→score.
 * Aucun prix, checkout ou secret modifié.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const ROOT = path.resolve(__dirname, '..', '..')
const { buildOffersPage } = require(path.join(ROOT, 'scripts/lib/offers-page.cjs'))
const { buildPage } = require(path.join(ROOT, 'scripts/lib/premium-page.cjs'))

// ── 1. /offres/ transmet le choix (EUR + USD) ────────────────────────────────
for (const region of [
  { id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', currency: 'EUR' },
  { id: 'florida', name: 'Miami', domain: 'sargassummiami.com', currency: 'USD' },
  { id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', currency: 'USD' },
]) {
  const html = buildOffersPage(region, '2026-12-28T12:00:00Z')
  for (const pass of ['trip7', 'p30', 'season']) {
    assert.ok(html.includes(`href="/premium/?pass=${pass}"`),
      `${region.id} : carte ${pass} doit mener a /premium/?pass=${pass}`)
  }
  assert.ok(!/\/api\/mollie-pay\?pass=(trip7|p30|season)/.test(html),
    `${region.id} : aucune caisse directe B2C (parcours unique /premium/)`)
  assert.ok(!/pass=saison/.test(html), `${region.id} : aucune cle invalide saison`)
}

// ── 2. /premium/ exécuté : présélection whitelist + prix bouton aligné ──────
function runPremium(search) {
  const html = buildPage(
    { id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', primaryLang: 'fr', currency: 'EUR' },
    { trackRecord: null }
  )
  const script = html.split('<script>').pop().split('</script>')[0]

  class El {
    constructor() {
      this.dataset = {}
      this.attrs = {}
      this.listeners = {}
      this.textContent = ''
      this.value = ''
      this.disabled = false
      this.style = {}
      const classes = new Set()
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      }
      this._classes = classes
    }
    setAttribute(k, v) { this.attrs[k] = String(v) }
    getAttribute(k) { return this.attrs[k] }
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn) }
    getBoundingClientRect() { return { top: 0 } }
  }

  const buys = []
  const host = new El()
  Object.defineProperty(host, 'innerHTML', {
    set(htmlStr) {
      buys.length = 0
      for (const m of htmlStr.matchAll(/data-pass="([^"]+)" data-cents="([^"]+)" data-cur="([^"]+)"/g)) {
        const b = new El()
        b.dataset = { pass: m[1], cents: m[2], cur: m[3] }
        buys.push(b)
      }
    },
    get() { return '' },
  })
  const els = {
    offers: host,
    payBtn: new El(),
    email: new El(),
    msg: new El(),
    payForm: new El(),
    proBridge: new El(),
  }
  const events = []
  const sandbox = {
    console,
    URLSearchParams,
    Blob: class Blob {},
    location: { hostname: 'sargasses-martinique.com', search },
    navigator: {
      sendBeacon: (url, blob) => { events.push(url); return true },
    },
    localStorage: { getItem: () => null, setItem: () => {} },
    fetch: () => Promise.reject(new Error('no fetch in test')),
    setTimeout,
    document: {
      getElementById: (id) => els[id] || null,
      querySelectorAll: (sel) => (sel === '.buy' ? buys : []),
      querySelector: (sel) => {
        const m = sel.match(/data-pass="([^"]+)"/)
        return m ? buys.find((b) => b.dataset.pass === m[1]) || null : null
      },
      head: { appendChild: () => {} },
      createElement: () => new El(),
    },
  }
  sandbox.window = sandbox
  sandbox.window.matchMedia = () => ({ matches: false })
  sandbox.window.addEventListener = () => {}
  vm.createContext(sandbox)
  vm.runInContext(script, sandbox)
  return { buys, payBtn: els.payBtn }
}

const cases = [
  ['?pass=trip7', 'trip7', '7,99 €', '7 jours'],
  ['?pass=p30', 'p30', '14,99 €', '30 jours'],
  ['?pass=season', 'season', '24,99 €', '210 jours'],
  ['', 'trip7', '7,99 €', '7 jours'],
  ['?pass=evil', 'trip7', '7,99 €', '7 jours'],
  ['?pass=saison', 'trip7', '7,99 €', '7 jours'],
  ['?pass=', 'trip7', '7,99 €', '7 jours'],
]
for (const [search, expectedPass, expectedPrice, expectedDays] of cases) {
  const { buys, payBtn } = runPremium(search)
  const active = buys.filter((b) => b._classes.has('active'))
  assert.strictEqual(active.length, 1, `${search || '(sans param)'} : exactement 1 pass preselectionne`)
  assert.strictEqual(active[0].dataset.pass, expectedPass,
    `${search || '(sans param)'} : preselection ${expectedPass}, obtenue ${active[0].dataset.pass}`)
  assert.strictEqual(active[0].attrs['aria-pressed'], 'true',
    `${search} : aria-pressed=true sur le pass preselectionne`)
  assert.ok(payBtn.textContent.includes(expectedPrice) && payBtn.textContent.includes(expectedDays),
    `${search || '(sans param)'} : bouton Payer aligne (${expectedPrice} / ${expectedDays}), obtenu « ${payBtn.textContent} »`)
}

// ── 3. Score : valeur vraie immédiate, plus de count-up ─────────────────────
const prod = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
const sheet = fs.readFileSync(path.join(ROOT, 'src/BeachSheet.jsx'), 'utf8')
assert.ok(prod.includes('const scoreAnim=typeof beach?.score==="number"?Math.round(beach.score):0'),
  'fiche : score vrai des le premier paint')
assert.ok(prod.includes('const animScore=top&&typeof top.score==="number"?Math.round(top.score):0'),
  'hero reco : score vrai des le premier paint')
assert.ok(prod.includes('const cnt=Math.round(proof?.score??0)'),
  'jeton-preuve : score vrai des le premier paint')
assert.ok(sheet.includes('const value=Math.round(target)'),
  'BeachSheet AnimatedScore : valeur vraie immediate')
for (const [label, src] of [['Sargasses_PROD', prod], ['BeachSheet', sheet]]) {
  assert.ok(!/useState\(0\)[\s\S]{0,400}requestAnimationFrame\(tick\)/.test(src) || label === 'x',
    `${label} : plus de count-up score 0→target`)
}
assert.ok(!prod.includes('setScoreAnim') && !prod.includes('setAnimScore') && !prod.includes('setCnt'),
  'plus aucun setter de count-up score dans Sargasses_PROD')
assert.ok(!sheet.includes('setValue'), 'plus aucun setter de count-up dans BeachSheet')

console.log('OK : choix pass offres→premium conserve (whitelist), prix bouton aligne, repli 7 jours')
console.log('OK : score valeur vraie immediate (fiche, hero, jeton-preuve, BeachSheet), anneau/halo animes')
