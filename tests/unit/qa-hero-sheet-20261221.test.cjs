#!/usr/bin/env node
'use strict'
// QA fondateur 2026-12-21 (suite) — home EN/ES + fiche mobile.
// Prouvé live (captures qa-sargasses-20261221) :
//  1. header home EN/ES : marque « LE VEILLEUR / SARGASSES » en français ;
//  2. Miami desktop : badge FLORIDA tronqué par le haut du cadre teal,
//     CTA hero « GET ALERTED… » coupé par le bas du panneau en état daté ;
//  3. fiche mobile : bloc vert « À VÉRIFIER · PROPRE » contradictoire,
//     bas de sheet « Voir la preuve » en texte-sur-texte, « Rejoint par
//     650+ vacanciers » (leads email présentés comme vacanciers).
// Seuil fraîcheur 12 h NON touché (décision fondateur isolée).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
let n = 0
function t(cond, label) { n++; assert.ok(cond, label); console.log('OK  ' + label) }

// 1. Marque localisée dans les 3 tables, rendue depuis la table.
t(hero.includes('brand: "Le Veilleur"') && hero.includes('brandSub: "Sargasses"'), 'FR : Le Veilleur / Sargasses')
t(hero.includes('brand: "The Watcher"') && hero.includes('brandSub: "Sargassum"'), 'EN : The Watcher / Sargassum')
t(hero.includes('brand: "El Vigía"') && hero.includes('brandSub: "Sargazo"'), 'ES : El Vigía / Sargazo')
t(hero.includes('<div className="hh-brand">{t.brand}</div>'), 'header rendu depuis la table de langue')
t(!hero.includes('<div className="hh-brand">Le Veilleur</div>'), 'plus de marque FR en dur dans le header')

// 2a. Badge dans le cadre, jamais en coordonnées négatives sous overflow:hidden.
t(!/\.hh-hero-badge\{[^}]*top:-/.test(hero), 'badge destination : plus de top négatif tronqué')
t(/\.hh-hero-badge\{\s*position:absolute;top:8px;left:10px/.test(hero), 'badge destination dans le cadre (8px/10px)')
t(hero.includes('padding:38px 18px 16px'), 'cadre destination : padding haut réservé au badge')

// 2b. Desktop état daté : sous-titre générique masqué, CTA dans le bandeau.
t(/@media \(min-width:641px\)\{[\s\S]*?\.hh-root\.hh-stale-on \.hh-sub\{display:none\}/.test(hero),
  'desktop daté : sous-titre générique masqué (CTA visible sans scroll)')
t(hero.includes('.hh-root.hh-stale-on .hh-hero-frame{padding:34px 18px 10px'),
  'desktop daté : cadre destination compacté')
t(/\.hh-root\{[^}]*max-height:min\(58svh,560px\)/.test(hero), 'bandeau toujours borné 58svh (BUG-2026-021)')

// 3a. Verdict daté neutre : fond sable, glyphe neutre, jamais le vert clean.
t(prod.includes('const datedNeutral=datedNoTerrain||status==="_loading"'), 'état daté/chargement = neutre')
t(prod.includes('const verdictBg=datedNeutral?"#F3E5C0"'), 'fond verdict neutre en état daté')
t(prod.includes('background:verdictBg'), 'bandeau verdict sur verdictBg')
t(prod.includes('<ComicStatusGlyph status={status}') && prod.includes('" · daté"'), 'chip daté : statut daté explicite, fond neutre (fresh36)')
t(prod.includes('background:datedNeutral?"#F3E5C0":sc'), 'chip en-tête neutre en état daté')
t(prod.includes('"Dernier relevé : "') && prod.includes('c:datedNoTerrain?COMIC.loading'),
  'chip facteurs daté : « Dernier relevé », pastille neutre')
t(prod.includes('!_terrainStatus&&c&&('), 'bandeau satBlind au présent seulement si verdict actuel')

// 3b. Bas de sheet opaque pleine largeur.
t(prod.includes('background:COMIC.cream,borderTop:`2.5px solid ${COMIC.ink}`'),
  'barre CTA collante opaque (plus de texte-sur-texte)')
t(!prod.includes('linear-gradient(to top, ${COMIC.cream} 72%, transparent)'),
  'dégradé transparent du bas de sheet retiré')

// 3c. Preuve sociale : même libellé que le paywall, source __COMM inchangée.
t(prod.includes('Déjà ${socialN}+ qui suivent leurs plages'), '650+ : libellé aligné paywall (leads, pas vacanciers)')
t(!prod.includes('vacanciers`,`Joined by'), '« Rejoint par … vacanciers » retiré')
t(prod.includes('const socialN=__COMM'), 'source unique __COMM inchangée')

// Seuil 12 h intact (décision fondateur isolée, non touchée par ce cycle).
t(prod.includes('const h=satelliteAgeHours(sargData),c=h!=null&&h<12'), 'seuil 12 h fiche inchangé')

console.log(n + ' checks')
