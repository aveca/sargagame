#!/usr/bin/env node
'use strict'
// Cycle fuite stale (2026-12-21) — baseline : 80-87 % des ouvertures modale
// depuis map_stale_offer, modal→CTA stale 0,45 % historique (#1976/#1986 déjà
// live : offre stale visible hero mobile + bénéfice alerte en sous-titre).
// Au-delà : liste concrète de ce que le pass débloque au point de décision
// (lignes auditées CompareTable uniquement) + libellé CTA featured nommant
// l'alerte en contexte périmé. Honnêteté datée, prix et checkout inchangés,
// rollback ?pwstale=0 existant.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const code = fs.readFileSync(path.join(ROOT, 'src/PremiumModal.jsx'), 'utf8')
let n = 0
function t(c, l) { n++; assert.ok(c, l); console.log('OK  ' + l) }

// Liste gatée staleCtx, avant les passes, 3 langues, promesses auditées only.
const iList = code.indexOf('data-testid="pass-stale-unlocks"')
const iCards = code.indexOf('{orderedPassKeys.map((key) => {', code.indexOf('// ── V2 ──'))
t(iList > 0 && iList < iCards, 'liste unlocks avant les passes')
t(code.slice(Math.max(0, iList - 900), iList).includes('{(datedCtx || staleCtx) && ('), 'liste gatée datedCtx||staleCtx (12 h+, rollback ?pwstale=0)')
for (const s of [
  'Prévision 7 jours de toutes les plages, dès la prochaine mesure publiée',
  '7-day forecast for all beaches, from the next published reading',
  'Pronóstico de 7 días de todas las playas, desde la próxima medición publicada',
  'Alerte si ta plage bascule pendant la durée du pass',
  'Alert if your beach flips while your pass is valid',
  'Alerta si tu playa cambia mientras dure tu pase',
  'Accès immédiat après paiement, rien qui se renouvelle',
]) t(code.includes(s), 'copie : ' + s.slice(0, 48))

// CTA featured stale nomme durée + alerte + prix dérivé ; libellé historique
// conservé hors contexte périmé (garde S4).
for (const s of ['${days} jours + alerte — ${price}', '${days} days + alert — ${price}', '${days} días + alerta — ${price}',
  'Débloquer ${days} jours — ${price}', 'Unlock ${days} days — ${price}', 'Desbloquear ${days} días — ${price}'])
  t(code.includes(s), 'CTA : ' + s)
t(code.includes('(datedCtx || staleCtx) && featured'), 'libellé alerte featured en contexte daté/suspendu')
// 2026-12-22 front map_stale_offer : valeur concrète au moment daté 12-36 h
// (baseline 1 091 -> 6 = 0,55 % ; live 31 h unlocks absent avant).
for (const s of [
  'Le Veilleur te montre la prévision 7 jours datée de toutes les plages, dès maintenant',
  'The Watcher shows you the dated 7-day forecast for all beaches, right now',
  'El Vigía te muestra el pronóstico fechado de 7 días de todas las playas, ahora mismo',
  '`${days} jours — ${price} →`', '`${days} days — ${price} →`', '`${days} días — ${price} →`',
]) t(code.includes(s), 'daté : ' + s.slice(0, 52))

// Aucune fausse urgence / prix en dur ajouté dans le bloc.
const block = code.slice(iList, code.indexOf('</ul>', iList))
t(!/€|\$|urgent|countdown|plus que|only \d|dernière chance/i.test(block), 'bloc sans prix en dur ni urgence')

console.log(n + ' checks')
