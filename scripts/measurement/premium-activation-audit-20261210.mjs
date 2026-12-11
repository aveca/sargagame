#!/usr/bin/env node
/**
 * MESURE premium/activation UX (lecture seule, aucun paiement réel).
 * Deux scénarios indépendants, mobile 390x844 (iPhone 12, WebKit) :
 *   A. flux de paiement déterministe  : /?paywall=1 -> pass -> étape paiement
 *      -> (réponses serveur MOCKÉES) -> activation -> « Mon accès », retour,
 *      restauration par email, activation refusée.
 *   B. chemin utilisateur fidèle      : arrivée -> carte -> fiche -> CTA fiche
 *      -> paywall, avec hit-test réel du bouton du pass (empilement).
 *
 * Aucune requête Mollie réelle : /api/mollie.php est intercepté.
 * Usage : node scripts/measurement/premium-activation-audit-20261210.mjs [baseUrl]
 */
import { webkit, devices } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.argv[2] || 'http://localhost:4173'
const OUT = path.resolve('scripts/measurement/reports/premium-audit-20261210')
fs.mkdirSync(OUT, { recursive: true })

const SARG = JSON.parse(fs.readFileSync(path.resolve('dist/api/copernicus/sargassum.json'), 'utf8'))
SARG.erddapTimestamp = new Date().toISOString()
SARG.updatedAt = SARG.erddapTimestamp
SARG.stale = false

const report = { base: BASE, at: new Date().toISOString(), stages: {} }
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false }).catch(() => {})
const visButtons = (page) => page.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('button, a[href], [role="button"]')) {
    const r = el.getBoundingClientRect(); const st = getComputedStyle(el)
    if (r.width < 2 || r.height < 2 || st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue
    const t = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 110)
    if (t) out.push({ tag: el.tagName.toLowerCase(), text: t, href: el.getAttribute && el.getAttribute('href') || null })
  }
  return out
})
const hitTest = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel)
  if (!el) return { found: false }
  const r = el.getBoundingClientRect()
  const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2)
  const hit = document.elementFromPoint(x, y)
  const z = (e) => { try { return getComputedStyle(e).zIndex } catch (_) { return '?' } }
  return { found: true, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    hitTag: hit ? hit.tagName : null, hitCls: hit ? String(hit.className).slice(0, 90) : null,
    hitIsSelfOrChild: hit ? (hit === el || el.contains(hit)) : false, selfZ: z(el), hitZ: hit ? z(hit) : null }
}, selector)

const browser = await webkit.launch()
const newPage = async () => {
  const context = await browser.newContext({ ...devices['iPhone 12'], serviceWorkers: 'block' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 140)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 140)) })
  await page.route('**/api/copernicus/sargassum.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SARG) }))
  await page.route('**/api/copernicus/forecast*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false,"reason":"audit_offline"}' }))
  for (const u of ['**/collect.php', '**/api/track*', '**/api/lead*', '**/send-email*', '**/script.google.com/**', '**/api/jev-intent*'])
    await page.route(u, (route) => route.fulfill({ status: 204, body: '' }))
  const mock = { passEnd: Date.parse('2027-01-09T12:00:00Z'), granted: true, paid: true, calls: [] }
  await page.route('**/api/mollie.php', async (route) => {
    let body = {}
    try { body = JSON.parse(route.request().postData() || '{}') } catch (_) {}
    mock.calls.push(body.action)
    const json = (o) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) })
    if (body.action === 'create_payment') return json({ checkoutUrl: null, paymentId: 'tr_MOCK_AUDIT_1', provider: 'mollie', amount: { value: '14.99', currency: 'EUR' }, pass: body.pass, days: 30 })
    if (body.action === 'payment_status') return json({ paid: mock.paid, status: mock.paid ? 'paid' : 'open', paymentId: body.paymentId, mode: 'live', terminal: false, granted: mock.granted,
      grant: mock.granted ? { granted: true, kind: 'b2c_pass', pass: 'p30', email: body.email, expiresAt: new Date(mock.passEnd).toISOString() } : { granted: false, error: 'mock_activation_refused' },
      pass: 'p30', passEnd: mock.passEnd })
    if (body.action === 'verify_subscription') return json({ active: true, kind: 'pass', pass: 'p30', passEnd: mock.passEnd, status: 'paid' })
    return json({ error: 'audit_unmocked_' + body.action })
  })
  return { page, errors, mock, context }
}
const readLS = (p) => p.evaluate(() => {
  const o = {}
  for (const k of ['sg_premium', 'sg_premium_pass_end', 'sg_premium_email', 'sg_email', 'sg_premium_welcome', 'sg_mollie_pending', 'sg_mollie_done_tr_MOCK_AUDIT_1'])
    o[k] = localStorage.getItem(k)
  return o
})
const iso = (ms) => (Number(ms) ? new Date(Number(ms)).toISOString() : null)

// ═════════════ SCÉNARIO A : flux de paiement (paywall direct) ═════════════
try {
  const { page, errors, mock } = await newPage()
  const A = report.stages.A = {}
  await page.goto(BASE + '/?paywall=1', { waitUntil: 'load', timeout: 60000 })
  await page.waitForSelector('.sg-pass-storefront', { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1500)
  A.paywall = {
    visible: await page.locator('.sg-pass-storefront').first().isVisible().catch(() => false),
    cards: await page.locator('.sg-pass-storefront [data-pass]').evaluateAll((els) => els.map((el) => ({ pass: el.getAttribute('data-pass'), text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 200) }))),
    collapsesOthers: await page.locator('.sg-pass-storefront [data-pass="trip7"]').first().isVisible().catch(() => false),
    buttons: await visButtons(page),
    dialogText: (await page.locator('[role="dialog"]').first().innerText().catch(() => '')).slice(0, 2400),
  }
  await shot(page, 'A1-paywall')

  const p30 = '.sg-pass-storefront [data-pass="p30"] button'
  A.p30Hit = await hitTest(page, p30)
  await page.locator(p30).first().click({ timeout: 10000 }).catch(() => {})
  // L'overlay de paiement est rendu HORS du panel du modal (z 1300) : il se cible
  // par son bouton de paiement et son champ email, pas par .sg-v2-checkout-panel.
  await page.getByRole('button', { name: /^Payer/ }).first().waitFor({ timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(900)
  const emailInput = page.locator('input[type="email"]').first()
  A.paymentStep = {
    visible: await page.locator('button.sg-paygold').first().isVisible().catch(() => false),
    heading: (await page.locator('button.sg-paygold').first().locator('xpath=ancestor::div[2]').innerText().catch(() => '')).slice(0, 1800),
    emailFieldVisible: await emailInput.isVisible().catch(() => false),
    consentCheckbox: await page.locator('input[type="checkbox"]').count(),
    buttons: await visButtons(page),
  }
  await shot(page, 'A2-payment')

  await emailInput.fill('audit+pass@example.com').catch(() => {})
  const consent = page.locator('input[type="checkbox"]').first()
  if (await consent.count()) await consent.check().catch(() => {})
  const payBtn = page.locator('button.sg-paygold').first()
  A.payLabel = await payBtn.innerText().catch(() => '')
  await payBtn.click().catch(() => {})
  await page.waitForTimeout(2800)
  const lsA = await readLS(page)
  A.afterMockedPayment = { localStorage: lsA, passEndIso: iso(lsA.sg_premium_pass_end), serverPassEndIso: new Date(mock.passEnd).toISOString(), mollieCalls: [...mock.calls] }
  await shot(page, 'A3-after-payment')

  // « Mon accès » après activation (le modal se ferme seul après succès).
  await page.waitForTimeout(1200)
  const acct = page.locator('button.sg-util-acct').first()
  if (await acct.count()) await acct.click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(900)
  A.accountSheet = { visible: await page.locator('[role="dialog"][aria-label]').first().isVisible().catch(() => false), text: (await page.locator('[role="dialog"]').last().innerText().catch(() => '')).slice(0, 1400) }
  await shot(page, 'A4-account')
  A.jsErrors = errors.slice(0, 20)
} catch (e) { report.stages.A = { fatal: String(e && e.message || e).slice(0, 500) } }

// ═════════════ SCÉNARIO B : retour, restauration, activation refusée ══════
try {
  const { page, errors, mock } = await newPage()
  const B = report.stages.B = {}
  // Retour ?mollie_return=1 avec pending en storage
  await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 })
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('sg_mollie_pending', JSON.stringify({ paymentId: 'tr_MOCK_AUDIT_1', pass: 'p30', days: 30, email: 'audit+pass@example.com' })) })
  await page.goto(BASE + '/?mollie_return=1', { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(3500)
  B.mollieReturnFront = { localStorage: await readLS(page), passEndIso: iso((await readLS(page)).sg_premium_pass_end), serverPassEndIso: new Date(mock.passEnd).toISOString(), url: page.url() }
  // Restauration par email
  await page.evaluate(() => localStorage.clear())
  await page.goto(BASE + '/?premium_email=' + encodeURIComponent('audit+pass@example.com'), { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(3000)
  B.restoreByEmail = { localStorage: await readLS(page), passEndIso: iso((await readLS(page)).sg_premium_pass_end), serverPassEndIso: new Date(mock.passEnd).toISOString() }
  // Activation REFUSÉE côté serveur : le client est-il débloqué quand même ?
  mock.granted = false
  await page.evaluate(() => localStorage.clear())
  await page.goto(BASE + '/?paywall=1', { waitUntil: 'load', timeout: 60000 })
  await page.waitForSelector('.sg-pass-storefront', { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1200)
  await page.locator('.sg-pass-storefront [data-pass="p30"] button').first().click().catch(() => {})
  await page.getByRole('button', { name: /^Payer/ }).first().waitFor({ timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(800)
  await page.locator('input[type="email"]').first().fill('audit+refus@example.com').catch(() => {})
  const c2 = page.locator('input[type="checkbox"]').first()
  if (await c2.count()) await c2.check().catch(() => {})
  await page.locator('button.sg-paygold').first().click().catch(() => {})
  await page.waitForTimeout(2600)
  const lsB = await readLS(page)
  B.paymentWithoutGrant = { localStorage: lsB, passEndIso: iso(lsB.sg_premium_pass_end), dialogTextAfter: (await page.locator('button.sg-paygold').first().locator('xpath=ancestor::div[2]').innerText().catch(() => '')).slice(0, 900) }
  await shot(page, 'B3-payment-without-grant')
  B.jsErrors = errors.slice(0, 20)
} catch (e) { report.stages.B = { fatal: String(e && e.message || e).slice(0, 500) } }

// ═════════════ SCÉNARIO C : arrivée -> carte -> fiche -> CTA -> paywall ═══
try {
  const { page, errors } = await newPage()
  const C = report.stages.C = {}
  await page.goto(BASE + '/?maplabelcap=0', { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(1600)
  C.heroVisible = await page.locator('.hh-root').first().isVisible().catch(() => false)
  if (C.heroVisible) {
    await page.locator('.hh-ghost').first().click({ timeout: 8000 }).catch(() => {})
    await page.waitForTimeout(1000)
    C.heroAfterDismiss = await page.locator('.hh-root').first().isVisible().catch(() => false)
  }
  await page.waitForSelector('.sg-maplabel', { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(1200)
  let opened = false
  for (const l of await page.locator('.sg-maplabel').all()) {
    if (await l.isVisible().catch(() => false)) { opened = !!(await l.click({ timeout: 6000 }).then(() => true).catch(() => false)); if (opened) break }
  }
  C.labelClicked = opened
  await page.waitForSelector('.lc-detail', { timeout: 12000 }).catch(() => {})
  await page.waitForTimeout(1300)
  C.ficheVisible = await page.locator('.lc-detail').first().isVisible().catch(() => false)
  C.ficheText = (await page.locator('.lc-detail').first().innerText().catch(() => '')).slice(0, 1200)
  await shot(page, 'C1-fiche')
  const cta = page.getByRole('button', { name: /VOIR LES 7 PROCHAINS JOURS/i }).first()
  C.ficheCtaVisible = await cta.isVisible().catch(() => false)
  if (C.ficheCtaVisible) await cta.click({ timeout: 8000 }).catch(() => {})
  await page.waitForSelector('.sg-pass-storefront', { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(1200)
  C.afterFicheCta = {
    ficheStillOpen: await page.locator('.lc-detail').first().isVisible().catch(() => false),
    storefrontVisible: await page.locator('.sg-pass-storefront').first().isVisible().catch(() => false),
    p30Hit: await hitTest(page, '.sg-pass-storefront [data-pass="p30"] button'),
    topAtCenter: await page.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return e ? { tag: e.tagName, cls: String(e.className).slice(0, 90) } : null }),
  }
  await shot(page, 'C2-paywall-from-fiche')
  // La fiche est-elle au-dessus ? On la ferme et on re-teste (mesure, pas contournement).
  if (C.afterFicheCta.ficheStillOpen) {
    await page.locator('.lc-detail-x').first().click({ timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(900)
    C.afterClosingFiche = { p30Hit: await hitTest(page, '.sg-pass-storefront [data-pass="p30"] button') }
    await shot(page, 'C3-paywall-fiche-closed')
  }
  C.jsErrors = errors.slice(0, 20)
} catch (e) { report.stages.C = { fatal: String(e && e.message || e).slice(0, 500) } }

await browser.close()
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))
const compact = JSON.parse(JSON.stringify(report))
for (const s of Object.values(compact.stages)) { delete s.buttons; delete s.dialogText; delete s.text; delete s.ficheText }
console.log(JSON.stringify(compact, null, 2))
console.log('\nREPORT → ' + path.join(OUT, 'report.json'))
