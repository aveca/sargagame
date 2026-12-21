'use strict'
// Perf 2026-12-21 — split JS eager <170 Ko gzip (baseline 180,9 Ko).
// CaptureGateModal, ExitEmailBand, ExitVeilleurCard, FeedbackWidget et
// AlertHub ne sont rendus que conditionnellement (intention de sortie,
// interception forecast, visites >= 3, route /alertes/) : leur code vit
// dans src/EngagementOverlays.jsx, chargé en LAZY au premier montage.
// Verrous :
//  - aucun de ces composants n'est redéfini dans Sargasses_PROD.jsx (eager) ;
//  - aucun import STATIQUE de ./EngagementOverlays.jsx dans le shell ;
//  - les 11 entrées lazy passent par lazyWithRetry ;
//  - chaque montage est sous Suspense local (fallback null) ;
//  - InstallPrompt reste EAGER (listener beforeinstallprompt permanent).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
const overlays = fs.readFileSync(path.join(ROOT, 'src/EngagementOverlays.jsx'), 'utf8')

const NAMES = ['CaptureGateModal', 'ExitEmailBand', 'ExitVeilleurCard', 'FeedbackWidget', 'AlertHub', 'InlineEmailCapture', 'FavToast', 'PushPrimer', 'BeachPhotoScan', 'ScoreReveal', 'AlertCapture']
for (const name of NAMES) {
  assert.ok(!new RegExp(`^function ${name}\\(`, 'm').test(app),
    `${name} redéfini dans Sargasses_PROD.jsx : retour dans le bundle eager`)
  assert.ok(new RegExp(`^export function ${name}\\(`, 'm').test(overlays),
    `${name} absent de EngagementOverlays.jsx`)
  assert.ok(app.includes(`const Lazy${name}=lazyWithRetry(()=>import("./EngagementOverlays.jsx")`),
    `Lazy${name} doit être chargé en lazy via lazyWithRetry`)
  assert.ok(app.includes(`<Lazy${name}`), `Lazy${name} non monté dans le shell`)
}
assert.ok(!/import\s[^;]*from\s*["']\.\/EngagementOverlays\.jsx["']/.test(app),
  'EngagementOverlays importé statiquement : retour dans le bundle eager')
assert.ok(/^function InstallPrompt\(/m.test(app),
  'InstallPrompt doit rester eager (listener beforeinstallprompt permanent)')
const suspenseCount = (app.match(/<Suspense fallback=\{null\}><Lazy(CaptureGateModal|ExitEmailBand|ExitVeilleurCard|FeedbackWidget|AlertHub|InlineEmailCapture|FavToast|PushPrimer|BeachPhotoScan|ScoreReveal|AlertCapture)/g) || []).length
assert.equal(suspenseCount, 11, 'chaque overlay lazy doit monter sous Suspense local fallback null')

console.log('ENGAGEMENT_OVERLAYS_LAZY PASS (47 assertions)')
