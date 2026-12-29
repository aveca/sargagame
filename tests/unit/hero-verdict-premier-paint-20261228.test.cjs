#!/usr/bin/env node
/** Verrou micro-cycle 2026-12-28 : verdict/compteur premier écran, indice
 * immédiat (jamais 0→cible), popups non empilées, écran veille attract OFF
 * par défaut, assistant auto 1×/session et jamais après fermeture. */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '../..')
const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')

// Compteur propres/total réel, daté hors fenêtre de décision, au premier écran
assert.ok(hero.includes('data-testid="hh-clean-count"'), 'compteur hero présent')
assert.ok(hero.includes('t.cleanCount(cleanCount, cleanTotal, directClean, directTotal, estimatedTotal)'), 'compteur actuel direct vs estimé')
assert.ok(hero.includes('t.cleanCountDated(cleanCount, cleanTotal, directClean, directTotal, estimatedTotal)'), 'compteur daté honnête direct vs estimé')
assert.ok(hero.indexOf('hh-clean-count') < hero.indexOf('className="hh-acts'), 'compteur avant CTA')
for (const s of ['plages propres', 'clean beaches', 'playas limpias'])
  assert.ok(hero.includes(s), 'i18n compteur: ' + s)

// Indice immédiat : AnimatedNumber ne part plus de 0
const anim = prod.slice(prod.indexOf('function AnimatedNumber'), prod.indexOf('function SectionReveal'))
assert.ok(!anim.includes('useState(0)'), 'pas de départ à 0')
assert.ok(!anim.includes('requestAnimationFrame'), 'pas de count-up')
assert.ok(anim.includes('Math.round(n)'), 'valeur cible immédiate')

// Écran veille attract OFF par défaut, seul ?idle=1 arme
const attract = prod.slice(prod.indexOf('const attractEligible'), prod.indexOf('useEffect(()=>{\n    let idleT'))
assert.ok(attract.includes('idle=1'), '?idle=1 QA conservé')
assert.ok(/idle=1[^\n]*\n\s*return false/.test(attract), 'défaut OFF')

// Assistant : 1×/session, jamais après fermeture manuelle
assert.ok(prod.includes('sg_chat_auto_seen'), 'auto 1x/session')
assert.ok(prod.includes('sg_chat_dismissed'), 'respect fermeture')

// Popups non empilées : chaque surface cède devant chat/attract/exit/whatsnew
for (const gate of [
  'showExitCap&&!showHero&&!showPrevLanding&&!selectedBeach&&!showPremium&&!showChat&&!showAttract&&!whatsNew',
  'showExitVeilleur&&!showHero&&!showPrevLanding&&!selectedBeach&&!comicBeach&&!showPremium&&!showChat&&!showAttract&&!showExitCap&&!whatsNew',
  'showGameToast&&!showHero&&!showPrevLanding&&!selectedBeach&&!showPremium&&!showChat&&!showAttract&&!showExitCap&&!showExitVeilleur&&!whatsNew',
  'whatsNew&&!showHero&&!showPrevLanding&&!showOnboarding&&!showPremium&&!showCaptureGate&&!showWelcome&&!selectedBeach&&!showChat&&!showAttract',
  '!cookieConsent&&!showHero&&!showPremium&&!showSplash&&!showArenaOnb&&!showChat&&!showAttract',
]) assert.ok(prod.includes(gate), 'mutex popup: ' + gate.slice(0, 40))

console.log('hero-verdict-premier-paint-20261228: OK')
