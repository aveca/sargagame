'use strict'

// Régression E2E « bandeau hero avale le clic stale » :
//
//   HomeHeroV2 (BUG-2026-021) est monté en BANDEAU 100 % du trafic :
//   .hh-root{position:absolute;top:0;z-index:1425;max-height:min(58svh,560px)}
//   couvre le haut de l'écran — donc la porte d'offre stale, ancrée dans le
//   header de la carte (WorldMapView). visible() passe (style calculé OK) mais
//   le clic Playwright est intercepté → timeout 5 s → 12 défauts identiques
//   « primary-cta-dead » (1 par domaine/viewport, run 47192603054).
//
//   Cause = HARNAIS, pas produit : le bandeau n'est pas un [role="dialog"],
//   closeChat() ne l'atteignait jamais ; l'audit datait d'avant la promotion
//   du hero en bandeau (6682b7698, 2026-12-02).
//
// Ce garde-fou verrouille l'ORDRE réel du script : le bandeau doit être fermé
// AVANT le clic du CTA stale, et le harnais doit couvrir les deux sorties
// réelles du bandeau (.hh-close / .hh-ghost).
//
// Rollback produit : ?homeherov2=0 (Sargasses_PROD.jsx).

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const audit = fs.readFileSync(path.join(root, 'scripts/automation/user-journey-audit.cjs'), 'utf8')
const homeHero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')

// --- Contrat produit : le bandeau expose toujours au moins une sortie -------
assert.ok(
  homeHero.includes('className="hh-close"'),
  'HomeHeroV2 expose la sortie .hh-close',
)
assert.ok(
  homeHero.includes('className="gbtn hh-go"') && homeHero.includes('className="hh-ghost"'),
  'HomeHeroV2 expose les CTA hero (.hh-go) et secondaire (.hh-ghost)',
)
assert.ok(
  /onShowMap=\{(\(\)=>)?\{[^}]*setHeroDismissed\(true\)/.test(prod),
  'Sargasses_PROD démonte le bandeau via setHeroDismissed(true) (onShowMap)',
)

// --- Contrat harnais : fermeture AVANT le clic stale -------------------------
const dismissAt = audit.indexOf('.hh-close')
const clickAt = audit.indexOf('[data-testid="wm-stale-offer-cta"]\').click')
const ghostAt = audit.indexOf('.hh-ghost')
const rootAt = audit.indexOf('.hh-root')

assert.ok(rootAt > -1, 'le harnais détecte le bandeau via .hh-root')
assert.ok(dismissAt > -1, 'le harnais ferme le bandeau via .hh-close')
assert.ok(ghostAt > -1, 'le harnais retombe sur la sortie secondaire .hh-ghost')
assert.ok(clickAt > -1, 'le harnais clique le CTA stale (contrat inchangé)')
assert.ok(
  dismissAt < clickAt,
  'la fermeture du bandeau PRÉCÈDE le clic stale (sinon clic intercepté → faux primary-cta-dead)',
)
assert.ok(
  ghostAt < clickAt,
  'la sortie secondaire est aussi définie avant le clic stale',
)

// --- Contrat harnais : closeChat() reste opérant sur les dialogs rendus ------
// en capitales (innerText = texte rendu) et sur les fermetures non-<button>.
assert.ok(
  audit.includes('/le veilleur|the watchman|el vigía/i'),
  'closeChat() matche le nom du bandeau dialog insensible à la casse',
)
assert.ok(
  audit.includes("querySelectorAll('button, [role=\"button\"]')"),
  'closeChat() accepte aussi les fermetures [role="button"]',
)

console.log('OK — garde bandeau hero / user-journey-audit (ordre + sorties)')