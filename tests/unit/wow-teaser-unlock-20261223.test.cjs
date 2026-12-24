#!/usr/bin/env node
'use strict'
/** WOW-TEASER 2026-12-23 — la rangée teaser J+1..J+6 de ChasseDetail (fiche
 *  dive vivante) était tappable vers le paywall (openFc, rôle button) mais
 *  sans affordance visible : cadenas 11px, 0 texte « débloquer » (mesure
 *  Playwright 390px : rangée 354×59, hints=0, tap→paywall OK).
 *  Verrouille : pill explicite 44px blanche (pas d'or concurrent), même
 *  handler openFc, garde !isPremium, rollback ?wowteaser=0, aucun prix.
 *  Rendu prouvé par probe navigateur (before/after/rollback), pas ici. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..', '..')
const ch = fs.readFileSync(path.join(root, 'src/ChasseHome.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

t(ch.includes('data-testid="lc-fc-unlock-hint"'), 'pill débloque identifiable (data-testid)')
t(ch.includes('!isPremium&&wowTeaserOn'), 'pill réservée au non-premium, pilotée par le rollback')
t(ch.includes('className="lc-fc-unlock" onClick={()=>openFc("fcstrip_pill")}'), 'pill branchée sur openFc avec attribution propre (fcstrip_pill)')
t(ch.includes('onClick:()=>openFc("fcstrip")'), 'tap rangée : attribution fcstrip conservée (baseline inchangée)')
t(ch.includes('from:typeof from==="string"&&from?from:"fcstrip"'), 'openFc : défaut fcstrip si source absente (clavier inchangé)')
t(ch.includes('/[?&]wowteaser=0/'), 'rollback ?wowteaser=0 documenté dans le code')
t(ch.includes('Débloquer J+1 → J+6') && ch.includes('Unlock D+1 → D+6') && ch.includes('Desbloquear D+1 → D+6'),
  'libellé FR/EN/ES cohérent (J+1→J+6 verrouillés, J0 reste affiché)')
const css = ch.slice(ch.indexOf('.lc-fc-unlock{'))
t(css.startsWith('.lc-fc-unlock{') && css.includes('min-height:48px') && css.includes('box-sizing:border-box'), 'cible tactile 48px border-box (mesuré 43,2px sans border-box explicite, e2e 2026-12-24)')
t(css.includes('background:#fff') && !css.slice(0, 600).includes('FFC72C'), 'fond blanc : pas d\'or concurrent au CTA unique')
t((ch.match(/\{wowTeaserPill\}/g) || []).length >= 2, 'pill présente sur les 2 branches prévision (fc7 réel + repli cadenas)')
t(!/lc-fc-unlock[^}]*€/.test(ch.slice(ch.indexOf('.lc-fc-unlock{'), ch.indexOf('.lc-fc-unlock{') + 800)), 'aucun prix dans la pill (prix = paywall, source unique)')
// Attribution serveur (2026-12-24) : sans allowlist, sg_chasse_detail_premium
// n'atteint jamais analytics_events (source de vérité) — précédent S5/S7.
t(prod.includes('"sg_chasse_detail_premium",'), 'sg_chasse_detail_premium dans SG_FUNNEL_EVENTS (lignes Supabase réelles)')
t((prod.split('"sg_chasse_detail_premium"').length - 1) === 1, 'allowlist : entrée unique (pas de doublon)')
// Ordre verrouillé par s7-cleanlist-share (/"sg_share"\]/) : sg_share dernier
// du set — l'échec CI run 51496792852 venait de l'ordre inverse (2026-12-24).
t(prod.includes('"sg_share"])'), 'sg_share reste dernière entrée du set (contrat s7-cleanlist-share)')

console.log(`\n${n}/${n} checks OK`)
