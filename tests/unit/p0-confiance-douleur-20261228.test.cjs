#!/usr/bin/env node
/** Verrou P0 2026-12-28 : carte après paywall, horloges uniques, douleur
 * tout-propre, afai traduit, reco géo ≤60 km, état GP dans l'URL. */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '../..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
const prod = read('src/Sargasses_PROD.jsx')
const hero = read('src/HomeHeroV2.jsx')
const planb = read('src/PlanBRail.jsx')

// Carte beige après paywall : fermeture rouvre la carte si non montée
assert.ok(prod.includes('if(view==="map"&&!showArchipel){archAutoRef.current=true;setShowArchipel(true)}'), 'retour carte après paywall')

// Horloges : heures complètes (floor) sur les surfaces d'âge, pas de round
for (const p of ['src/Conditions.jsx','src/PlanBRail.jsx','src/BriefMatin.jsx','src/WeekHub.jsx','src/lib/format-freshness.mjs']) {
  const s = read(p)
  assert.ok(!/Math\.round\((h|ageH|age)\)/.test(s), 'pas de round âge: ' + p)
}

// Douleur tout-propre + afai traduit + score expliqué
assert.ok(hero.includes('hh-all-clean-pain'), 'douleur tout propre')
assert.ok(hero.includes('cleanCount === cleanTotal ? t.allCleanPain'), 'condition tout propre')
assert.ok(!hero.includes('<b>afai'), 'plus de afai brut')
assert.ok(hero.includes('algues satellite : faible') && hero.includes('score baignade'), 'afai/score traduits FR')
assert.ok(hero.includes('satellite algae: low') && hero.includes('algas satélite: baja'), 'afai EN/ES')

// Reco géo : plafond 60 km depuis la plage, titre honnête sans géoloc
assert.ok(planb.includes('b._distBeach<=60'), 'cap 60 km')
assert.ok(planb.includes('à portée de ta plage'), 'titre sans géoloc honnête')

// État GP/MQ dans l'URL
assert.ok(prod.includes('searchParams.get("ile")') || prod.includes('get("ile")'), 'lecture ?ile=')
assert.ok(prod.includes('searchParams.set("ile",id)'), 'écriture ?ile=')
assert.ok(prod.includes('const switchIsland=useCallback'), 'handler unique switch')

console.log('p0-confiance-douleur-20261228: OK')
