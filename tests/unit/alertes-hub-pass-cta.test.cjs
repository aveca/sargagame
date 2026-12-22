#!/usr/bin/env node
'use strict'
/**
 * alertes-hub-pass-cta.test.cjs — garde front /alertes/ (AlertHub).
 * Baseline 7 j (2026-12-22) : source alertes_landing = 23 ouvertures
 * modale -> 0 clic CTA ; tunnel global 1605 -> 34 -> 11 -> 0.
 * Defaut : CTA « Découvrir Premium » sans duree ni prix, juste apres une
 * capture email gratuite, et article SSR/noscript promettant
 * « 7 jours gratuits » vers la modale payante (pass one-time).
 * Verrouille : CTA valeur+duree+prix derives de pricing.js FR/EN/ES,
 * mode capture sans promesse de prix, source "alertes" inchangee,
 * SSR sans « gratuits », aucun prix en dur ajoute.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const hub = fs.readFileSync(path.join(ROOT, 'src/EngagementOverlays.jsx'), 'utf8')
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')

assert.ok(hub.includes('import { formatCents, passEffectiveCents } from "./lib/pricing.js"'),
  'prix doit etre derive de src/lib/pricing.js')
assert.ok(hub.includes('data-testid="alerts-hub-pass-cta"'), 'CTA AlertHub sans testid')
assert.ok(hub.includes('onPremium("alertes")'), 'source alertes modifiee (continuite mesure)')

for (const needle of [
  'Alertes + prévision 7 jours — 30 jours, ${formatCents(passEffectiveCents("p30",PAY_CUR),PAY_CUR,lang)} →',
  'Alerts + 7-day forecast — 30 days, ${formatCents(passEffectiveCents("p30",PAY_CUR),PAY_CUR,lang)} →',
  'Alertas + pronóstico 7 días — 30 días, ${formatCents(passEffectiveCents("p30",PAY_CUR),PAY_CUR,lang)} →',
]) assert.ok(hub.includes(needle), `CTA duree+prix manquant : ${needle}`)

// Mode capture : libelle historique conserve, aucune promesse de prix.
const i = hub.indexOf('data-testid="alerts-hub-pass-cta"')
const block = hub.slice(i, hub.indexOf('Pli 6', i))
assert.ok(block.includes('PAY_CAPTURE_ONLY'), 'gate capture absent du CTA')
assert.ok(block.includes('"Découvrir Premium"'), 'libelle capture historique perdu')
assert.ok(!/(\d+[,.]\d{2})\s*€|€\s*\d|\$\s*\d/.test(block),
  'prix en dur dans le bloc CTA AlertHub')
assert.ok(!/gratuits|free days|días gratis/i.test(block),
  'promesse gratuite dans le bloc CTA AlertHub')

// SSR/noscript /alertes/ : plus de « 7 jours gratuits » vers la modale payante.
assert.ok(!vite.includes('Activer Le Veilleur — 7 jours gratuits'),
  'SSR alertes promet encore 7 jours gratuits')
assert.ok(vite.includes('Activer Le Veilleur — pass 30 jours, paiement unique, sans abonnement →'),
  'SSR alertes : CTA honnete duree+paiement unique absent')

console.log('alertes-hub-pass-cta.test.cjs — OK (CTA valeur+duree+prix derives FR/EN/ES, capture sans prix, SSR sans gratuits, source inchangee)')
