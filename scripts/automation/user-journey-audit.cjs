#!/usr/bin/env node
/**
 * user-journey-audit.cjs — parcours utilisateurs réels (mission #41).
 * Par domaine de la matrice officielle (regions/index.cjs, live!==false) :
 *   accueil → choix d'une plage (liste/carte/hero) → fiche détaillée (verdict,
 *   fraîcheur, pill) → retour → plage alternative.
 * Desktop (1280x800) + mobile (390x844). Capture console/erreurs réseau/HTTP,
 * screenshots, empreinte version. Rapport JSON dédupliquable (fingerprint
 * domaine+route+étape+type). Aucun achat réel. Headless, zéro vol de focus.
 *
 * Usage : node scripts/automation/user-journey-audit.cjs [--out report.json] [--domains a,b] [--viewport mobile|desktop]
 */
'use strict'
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..', '..')

function getRegions() {
  return require(path.join(ROOT, 'regions', 'index.cjs')).getAllRegions().filter(r => r.live !== false)
}

// Empreinte version du domaine (v + b) — lie le rapport au build réellement servi.
function fetchVersion(domain) {
  const { execFileSync } = require('child_process')
  try {
    const out = execFileSync('curl', ['-sL', '--max-time', '20', '-A', 'Mozilla/5.0 (compatible; SargaJourney/1.0)', `https://${domain}/version.json`], { encoding: 'utf8', timeout: 25000 })
    const j = JSON.parse(out)
    return { v: j.v || null, b: j.b || null }
  } catch (_) { return { v: null, b: null } }
}

// Clé de déduplication stable : domaine + route + étape + type + détail normalisé.
// L'âge mesuré varie entre mobile et desktop pendant un même audit ; il ne définit
// pas un nouveau défaut et ne doit pas créer un second incident pour le même état UI.
function dedupKey(item) {
  const detail = String(item.detail || '')
    .replace(/\bageMinutes=-?\d+(?:\.\d+)?/gi, 'ageMinutes=<age>')
    .slice(0, 320)
  return [item.domain, item.step, item.type, detail].join('|').toLowerCase()
}

// Cloudflare deliberately intercepts /api/b2b-* for sg-payments. The
// partner catalogue is consumed from /data/b2b-partners.json; this legacy mirror
// path is therefore an expected 404, not a broken visitor resource.
function isKnownOutOfScopeResponse(status, rawUrl) {
  if (status !== 404) return false;
  try {
    return new URL(String(rawUrl)).pathname.toLowerCase() === '/api/b2b-partners.json';
  } catch (_) {
    return false;
  }
}

// Contrat fraîcheur public (décision fondateur 2026-12-21, #2029) :
// <12 h courant, 12-36 h verdict DATÉ affiché avec âge réel (pas de
// suspension), >=36 h / inconnu / source non-live = suspension honnête.
// L'ancien critère exigeait l'écran de suspension dès 12 h -> faux blocants
// E2E #2033/#2034/#2035 en cadence satellite normale (~15-20 h d'âge).
function freshnessState(observation) {
  if (!observation || !observation.ok) return 'suspended'
  if (observation.source !== 'erddap-live' || observation.stale === true) return 'suspended'
  if (observation.ageMinutes === null || observation.ageMinutes === undefined ||
      !Number.isFinite(observation.ageMinutes) || observation.ageMinutes < 0) return 'suspended'
  if (observation.ageMinutes < 720) return 'current'
  if (observation.ageMinutes < 2160) return 'dated'
  return 'suspended'
}

function classify(defects) {
  const blocking = defects.filter(d => ['fatal-js', 'blank-page', 'nav-broken', 'misleading-state', 'stale-current-decision', 'primary-cta-dead'].includes(d.type))
  const ux = defects.filter(d => !blocking.includes(d))
  return { blocking, ux }
}

async function runJourney(browser, region, viewport) {
  const domain = region.domain
  const defects = []
  const steps = []
  const shotsDir = path.join(ROOT, 'scripts', 'automation', 'data', 'journeys')
  fs.mkdirSync(shotsDir, { recursive: true })
  const context = await browser.newContext({ viewport: viewport === 'mobile' ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1280, height: 800 }, locale: region.primaryLang === 'es' ? 'es' : region.primaryLang === 'en' ? 'en' : 'fr' })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', m => {
    if (m.type() !== 'error') return
    const message = m.text()
    // 404 console messages omit the URL; the response listener below records it.
    if (/server responded with a status of 404/i.test(message)) return
    consoleErrors.push(message.slice(0, 200))
  })
  page.on('pageerror', e => { defects.push({ domain, step: 'any', type: 'fatal-js', detail: String(e.message || e).slice(0, 200) }) })
  page.on('response', r => {
    const status = r.status()
    const url = r.url()
    if (status >= 400 && !isKnownOutOfScopeResponse(status, url)) {
      const type = status >= 500 ? 'server-error' : status === 404 ? 'http-404' : 'http-client-error'
      defects.push({ domain, step: 'any', type, detail: status + ' ' + url.slice(0, 220) })
    }
  })
  page.on('requestfailed', req => {
    const reason = req.failure()?.errorText || 'request failed'
    if (/ERR_ABORTED|NS_BINDING_ABORTED|ERR_CANCELED/i.test(reason)) return
    defects.push({ domain, step: 'any', type: 'request-failed', detail: reason + ' ' + req.url().slice(0, 220) })
  })

  try {
    // 1. Accueil
    await page.goto(`https://${domain}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForTimeout(9000)
    const bodyLen = await page.evaluate(() => document.body.innerText.length)
    if (bodyLen < 200) defects.push({ domain, step: 'home', type: 'blank-page', detail: `innerText=${bodyLen}` })
    steps.push({ step: 'home', ok: bodyLen >= 200 })

    // 1bis. Bannière cookies : elle couvre la page et avale les vrais clics
    // (Playwright actionability). Le visiteur accepte/refuse avant de naviguer.
    const cookie = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find(x => /^(Accepter|Accept|Aceptar)$/i.test((x.textContent || '').trim()))
      if (b) { b.click(); return 'accepted' }
      return 'none'
    })
    await page.waitForTimeout(1500)
    steps.push({ step: 'cookie-banner', ok: true, via: cookie })

    // 1ter. Bandeau hero HomeHeroV2 (BUG-2026-021, 100 % du trafic depuis
    // 2026-12-02) : .hh-root est un bandeau ancré en haut (position:absolute,
    // z-index 1425, max-height 58svh) qui RECOUVRE la porte d'offre stale —
    // celle-ci vit dans le header de la carte. visible() passe (style calculé
    // OK) mais le clic Playwright est intercepté → timeout → 12×
    // « primary-cta-dead » identiques (run 47192603054). Ce bandeau n'est PAS
    // un [role="dialog"] : closeChat() ne peut jamais l'atteindre. Le vrai
    // visiteur le ferme (X ou « Voir l'état des plages ») avant d'agir.
    const hero = await page.evaluate(() => {
      const root = document.querySelector('.hh-root')
      if (!root) return 'none'
      const x = root.querySelector('.hh-close') ||
        [...root.querySelectorAll('button, [role="button"]')].find(b => /fermer|close|cerrar/i.test(b.getAttribute('aria-label') || ''))
      if (x && typeof x.click === 'function') { x.click(); return 'closed' }
      const mapCta = root.querySelector('.hh-ghost')
      if (mapCta && typeof mapCta.click === 'function') { mapCta.click(); return 'map-cta' }
      return 'no-exit'
    })
    if (hero !== 'none') await page.waitForTimeout(1200)
    steps.push({ step: 'hero-banner', ok: hero !== 'no-exit', via: hero })

    // 2. Le parcours dépend de la fraîcheur réelle : en mode stale, la carte
    //    et les sélections de plage sont volontairement suspendues. Le contrat
    //    commercial à vérifier est alors la porte d'offre + l'ouverture du paywall.
    let observation = { ok: false, current: false, reason: 'API unavailable' }
    try {
      observation = await page.evaluate(async () => {
        const response = await fetch('/api/copernicus/sargassum.json', { cache: 'no-store' })
        if (!response.ok) return { ok: false, current: false, reason: 'HTTP ' + response.status }
        const payload = await response.json()
        const timestamp = Date.parse(payload.erddapTimestamp || '')
        const ageMinutes = Number.isFinite(timestamp) ? (Date.now() - timestamp) / 60000 : null
        const current = payload.source === 'erddap-live' && payload.stale === false &&
          ageMinutes !== null && ageMinutes >= 0 && ageMinutes < 720
        return { ok: true, current, ageMinutes, source: payload.source, stale: payload.stale }
      })
    } catch (error) {
      observation = { ok: false, current: false, reason: String(error?.message || error).slice(0, 160) }
    }

    // innerText est le texte RENDU (text-transform) : le match est insensible à
    // la casse, sinon « LE VEILLEUR » échoue au motif « Le Veilleur ».
    const closeChat = () => page.evaluate(() => {
      const dlgs = [...document.querySelectorAll('[role="dialog"]')]
      const chat = dlgs[dlgs.length - 1]
      if (chat && /le veilleur|the watchman|el vigía/i.test(chat.innerText)) {
        const x = [...chat.querySelectorAll('button, [role="button"]')].find(b => /✕|×|fermer|close|cerrar/i.test(b.getAttribute('aria-label') || '') || /^(✕|×)$/.test((b.textContent || '').trim()))
        if (x) x.click()
      }
    })

    const freshState = freshnessState(observation)
    if (freshState === 'dated') {
      // Verdict daté : l'explication + l'âge réel doivent être visibles
      // (hero avant fermeture, sinon avis daté carte / légende âge).
      const datedUi = await page.evaluate(() => {
        const visible = (el) => {
          if (!el) return false
          const style = window.getComputedStyle(el)
          return style.display !== 'none' && style.visibility !== 'hidden' &&
            Number(style.opacity || 1) > 0 && el.getClientRects().length > 0
        }
        const notice = document.querySelector('[data-testid="wm-dated-notice"]')
        const text = document.body.innerText || ''
        return {
          noticeVisible: visible(notice),
          datedText: /verdict daté|dated verdict|veredicto fechado|score daté|dated score/i.test(text),
          ageText: /il y a \d+ h|measured \d+ hrs ago|medido hace \d+ h|\d+ h ago|hace \d+ h/i.test(text),
        }
      })
      if (!datedUi.noticeVisible && !datedUi.datedText) {
        defects.push({ domain, step: 'stale-state', type: 'misleading-state', detail: 'état daté 12-36h sans explication de verdict daté visible' })
      }
      if (!datedUi.ageText) {
        defects.push({ domain, step: 'stale-state', type: 'misleading-state', detail: 'état daté 12-36h sans âge réel visible' })
      }
      steps.push({ step: 'dated-state', ok: datedUi.noticeVisible || datedUi.datedText, datedUi, observation })
    }
    if (freshState === 'suspended') {
      // Ne pas signaler « navigation cassée » lorsque le produit suspend
      // volontairement les choix de plage. Tester à la place le vrai chemin de vente.
      await closeChat()
      const staleUi = await page.evaluate(() => {
        const visible = (el) => {
          if (!el) return false
          const style = window.getComputedStyle(el)
          return style.display !== 'none' && style.visibility !== 'hidden' &&
            Number(style.opacity || 1) > 0 && el.getClientRects().length > 0
        }
        const root = document.querySelector('[data-testid="wm-stale-offer"]')
        const offer = document.querySelector('[data-testid="wm-stale-offer-cta"]')
        const lastObservation = document.querySelector('[data-testid="wm-stale-offer-last-observation"]')
        const message = document.querySelector('[data-testid="wm-stale-offer-message"]')
        return {
          staleScreenVisible: visible(root),
          offerVisible: visible(offer),
          lastObservationVisible: visible(lastObservation),
          messageVisible: visible(message),
          offerText: offer?.textContent?.trim() || ''
        }
      })
      if (!staleUi.staleScreenVisible) {
        defects.push({ domain, step: 'stale-state', type: 'misleading-state', detail: 'observation stale/unknown mais écran de suspension absent' })
      }
      if (!staleUi.lastObservationVisible) {
        defects.push({ domain, step: 'stale-state', type: 'misleading-state', detail: 'date de dernière observation non visible' })
      }
      if (!staleUi.messageVisible) {
        defects.push({ domain, step: 'stale-state', type: 'misleading-state', detail: 'explication de suspension des verdicts/prévisions absente' })
      }
      let clicked = false
      let paywallVisible = false
      if (!staleUi.offerVisible) {
        defects.push({ domain, step: 'stale-offer-entry', type: 'primary-cta-dead', detail: 'aucun CTA d’offre visible lorsque le verdict satellite est suspendu' })
      } else {
        try {
          await page.locator('[data-testid="wm-stale-offer-cta"]').click({ timeout: 5000 })
          clicked = true
        } catch (error) {
          defects.push({ domain, step: 'stale-offer-entry', type: 'primary-cta-dead', detail: 'CTA stale non cliquable : ' + String(error?.message || error).slice(0, 140) })
        }
        if (clicked) {
          try {
            await page.waitForSelector('.pww-wrap, .sg-modal-panel', { state: 'visible', timeout: 20000 })
            paywallVisible = true
          } catch (_) {}
        }
      }
      steps.push({ step: 'stale-offer-entry', ok: clicked, via: 'wm-stale-offer-cta', label: staleUi.offerText })
      steps.push({ step: 'paywall-open', ok: paywallVisible })
      if (clicked && !paywallVisible) {
        defects.push({ domain, step: 'paywall-open', type: 'primary-cta-dead', detail: 'le CTA stale est cliquable mais le paywall ne s’ouvre pas' })
      }
      steps.push({ step: 'freshness-contract', ok: !observation.current, verified: observation.ok, observation })
      steps.push({ step: 'beach-selection', ok: true, skipped: true, reason: 'sélection suspendue tant que l’observation ne permet pas un verdict courant' })
      await page.screenshot({ path: path.join(shotsDir, 'journey-' + region.id + '-' + viewport + '.png') }).catch(() => {})
    } else {
      // 3. Observation courante : le parcours normal plage → fiche reste exigé.
      // Le pin de carte (hit-zone svg circle r=22 cy=-9) ouvre la fiche via openBeachFromMap(b,"map_pin")
      // même quand les labels sont masqués (jour tout-clean, déclutter vue large). Il est placé en
      // premier car le fallback synthétique (dispatchEvent click) prend le premier sélecteur qui matche.
      const pickers = ['svg circle[r="22"][cy="-9"][fill="transparent"]', '.sg-maplabel:visible', 'g[data-wm-marker]:visible', '.sg-l-card:visible', 'button.lc-card:visible', '.blv-row:visible', '[data-beach]:visible', '.hj-card:visible']
      let opened = false
      for (let attempt = 0; attempt < 3 && !opened; attempt++) {
        await closeChat()
        await page.waitForTimeout(1200)
        for (const sel of pickers) {
          const locator = page.locator(sel).first()
          try {
            if (!(await locator.count())) continue
            // Playwright performs a real pointer click on a visible beach label or
            // visible SVG pin. Never click the invisible keyboard-only control or
            // dispatch a synthetic DOM event: that would fake a successful journey.
            await locator.click({ timeout: 4000 })
            opened = true
            steps.push({ step: 'pick-beach', ok: true, via: sel + (attempt ? '(retry' + attempt + ')' : '') })
            break
          } catch (_) {}
        }
      }
      await page.waitForTimeout(5000)
      const ficheOpen = await page.evaluate(() => /7 PROCHAINS JOURS|PRÉVISION 7 JOURS/i.test(document.body.innerText) || !!document.querySelector('.bsc-sheet, .lc-detail, .sheet'))
      if (!opened || !ficheOpen) defects.push({ domain, step: 'pick-beach', type: 'nav-broken', detail: 'aucune plage cliquable/fiche non ouverte (opened=' + opened + ', ficheOpen=' + ficheOpen + ')' })

      if (ficheOpen) {
        const fiche = await page.evaluate(() => {
          const t = document.body.innerText
          return {
            hasVerdict: /PROPRE|MODÉRÉ|À ÉVITER|CLEAN|MODERATE|AVOID|LIMPIA|EVITAR|ATTENTION|ÉVITER|À VÉRIFIER|CHECK REQUIRED|POR VERIFICAR/i.test(t),
            hasFreshness: /Mesuré au satellite|Dernière mesure|Dernier statut observé|ce matin|il y a|vérification|DATA DELAYED|DONNÉE EN RETARD|EN DIRECT|LIVE|EN VIVO|Verificación/i.test(t)
          }
        })
        const decisionUi = await page.evaluate(() => {
          const visible = (el) => {
            if (!el) return false
            const style = window.getComputedStyle(el)
            return style.display !== 'none' && style.visibility !== 'hidden' &&
              Number(style.opacity || 1) > 0 && el.getClientRects().length > 0
          }
          const head = document.querySelector('.lc-detail-head')?.textContent?.trim() || ''
          const score = document.querySelector('[data-testid="lc-detail-score"], .lc-detail-score')
          const scoreValue = score?.querySelector('.lc-detail-scnum')?.textContent?.trim() || ''
          const forecastCta = [...document.querySelectorAll('button, a')].find((el) =>
            visible(el) && /VOIR LES 7 PROCHAINS JOURS|SEE THE NEXT 7 DAYS|VER LOS 7 DÍAS/i.test((el.textContent || '').trim())
          )
          return {
            head,
            hasCurrentScore: visible(score) && /\d/.test(scoreValue.replace(/\/100/g, '')),
            scorePaused: visible(document.querySelector('[data-testid="lc-detail-score-paused"], .lc-detail-score-paused')),
            staleNotice: visible(document.querySelector('[data-testid="lc-detail-stale"], .lc-detail-stale')),
            hasForecast: visible(document.querySelector('.lc-detail-fc-row')),
            forecastPaused: visible(document.querySelector('[data-testid="lc-detail-forecast-paused"], .lc-detail-forecast-paused')),
            hasForecastCta: !!forecastCta
          }
        })
        if (!fiche.hasVerdict) defects.push({ domain, step: 'fiche', type: 'ux', detail: 'verdict absent de la fiche' })
        if (!fiche.hasFreshness) defects.push({ domain, step: 'fiche', type: 'misleading-state', detail: 'aucune mention de fraîcheur sur la fiche (état satellite trompeur)' })
        let staleContractOk = false
        if (freshState === 'suspended') {
          staleContractOk = !decisionUi.hasCurrentScore && decisionUi.scorePaused &&
            decisionUi.staleNotice && !decisionUi.hasForecast && decisionUi.forecastPaused &&
            !decisionUi.hasForecastCta &&
            /À VÉRIFIER|CHECK REQUIRED|POR VERIFICAR/i.test(decisionUi.head)
          if (!staleContractOk) defects.push({ domain, step: 'fiche', type: 'stale-current-decision', detail: 'observation stale/unknown (ageMinutes=' + observation.ageMinutes + ') mais UI non fail-closed: ' + JSON.stringify(decisionUi) })
        }
        steps.push({ step: 'fiche', ok: fiche.hasVerdict && fiche.hasFreshness, verdict: fiche.hasVerdict, freshness: fiche.hasFreshness })
        steps.push({ step: 'freshness-contract', ok: observation.ok && (freshState !== 'suspended' || staleContractOk), observation, decisionUi })
        await page.screenshot({ path: path.join(shotsDir, 'journey-' + region.id + '-' + viewport + '.png') }).catch(() => {})

        const closed = await page.evaluate(() => {
          const btn = document.querySelector('[aria-label="Fermer"], [aria-label="Close"], .lc-detail-x, .bsc-close')
          if (btn) { btn.click(); return true }
          return false
        })
        await page.waitForTimeout(2500)
        steps.push({ step: 'close-fiche', ok: closed })
        if (!closed) defects.push({ domain, step: 'close-fiche', type: 'nav-broken', detail: 'bouton fermeture fiche introuvable/inactif' })
      }
    }

    consoleErrors.slice(0, 10).forEach(txt => {
      // 404 connus hors périmètre (mission #41) : b2b-partners + referral PHP en preview.
      if (/b2b-partners|referral/i.test(txt)) return
      if (/Failed to load resource.*404|Uncaught|TypeError|ReferenceError/i.test(txt)) {
        defects.push({ domain, step: 'any', type: 'console-error', detail: txt })
      }
    })
  } catch (e) {
    defects.push({ domain, step: 'journey', type: 'fatal-js', detail: String(e.message || e).slice(0, 220) })
  } finally {
    await context.close().catch(() => {})
  }
  return { domain, viewport, steps, defects }
}

async function main() {
  const args = process.argv.slice(2)
  const A = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null }
  const outPath = A('out') || path.join(ROOT, 'scripts', 'automation', 'data', 'user-journey-report.json')
  const onlyDomains = A('domains') ? A('domains').split(',') : null
  const viewports = A('viewport') ? [A('viewport')] : ['mobile', 'desktop']

  let regions = getRegions()
  if (onlyDomains) regions = regions.filter(r => onlyDomains.includes(r.id))

  let chromium
  try { chromium = require('playwright').chromium } catch (_) { chromium = require(path.join(ROOT, 'node_modules', 'playwright')).chromium }
  const browser = await chromium.launch({ headless: true })

  const runs = []
  const allDefects = []
  for (const region of regions) {
    const version = fetchVersion(region.domain)
    for (const vp of viewports) {
      const r = await runJourney(browser, region, vp)
      r.version = version
      r.defects.forEach(d => { allDefects.push(d) })
      runs.push(r)
      console.log(`[${region.id}@${vp}] steps=${r.steps.length} defects=${r.defects.length}`)
    }
  }
  await browser.close()

  const { blocking, ux } = classify(allDefects)
  const report = {
    generatedAt: new Date().toISOString(),
    tool: 'user-journey-audit.cjs',
    domains: regions.map(r => r.domain),
    viewports,
    runs,
    summary: { runs: runs.length, defects: allDefects.length, blocking: blocking.length, ux: ux.length },
    defects: allDefects.map(d => ({ ...d, dedupKey: dedupKey(d) }))
  }
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2))
  console.log(`rapport: ${outPath} — parcours ${runs.length}, défauts ${allDefects.length} (bloquants ${blocking.length}, ux ${ux.length})`)
  process.exit(blocking.length > 0 ? 1 : 0)
}

if (require.main === module) main().catch(e => { console.error('ERREUR user-journey-audit :', e.message); process.exit(2) })
module.exports = { dedupKey, classify, isKnownOutOfScopeResponse, freshnessState }
