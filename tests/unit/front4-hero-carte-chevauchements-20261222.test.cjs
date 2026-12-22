#!/usr/bin/env node
'use strict'
/**
 * front4-hero-carte-chevauchements-20261222 — revue interface 2026-12-22, front 4.
 *
 * DÉFAUTS MESURÉS (Playwright Chromium réel, build local, 390×844 + 1365×900) :
 *  1. Hero accueil recouvrait la navigation carte : recherche recouverte
 *     desktop+mobile (searchHit=false), segment MQ/GP + cluster
 *     alertes/accès/thème/langue invisibles sous le hero mobile.
 *  2. Carte offre (PremiumBanner, bottom:118px + flexWrap, 155px mobile /
 *     83px desktop) recouvrait pastilles jours (hit=false ×6), chip hôtel
 *     et légende après fermeture du hero.
 *  3. Recherche mobile : dropdown = largeur du champ (~140px), nom
 *     « Grande Anse du Carbet » enroulé sur 4 lignes (45×60px), input 19px.
 *  4. Frise pastilles sans --sg-consent-h : le CTA remonté par la bannière
 *     cookies la recouvrait.
 *
 * CORRECTIFS VERROUILLÉS : hero sous les rangées de nav (114px mobile /
 * 64px desktop), offre slim une rangée à bottom:12px sous la pile carte
 * (offre 12-72 · Trouve 76-120 · pastilles 120-164 · légende 164+),
 * dropdown recherche min(340px,100vw-24) ancré à droite, cibles ≥44px,
 * pile bas remontée d'un bloc par --sg-consent-h.
 * Aucun prix/checkout/secret/DNS touché ; rollback ?pbanner=0 / ?homeherov2=0.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n')
const hero = read('src/HomeHeroV2.jsx')
const banner = read('src/PremiumBanner.jsx')
const map = read('src/WorldMapView.jsx')
let n = 0
const t = (cond, msg) => { assert.ok(cond, msg); n++ }

// 1. Hero sous la navigation carte
t(/@media \(min-width:641px\)\{\.hh-root\{[^}]*top:calc\(64px \+ env\(safe-area-inset-top\)\)/.test(hero),
  'desktop : hero sous la rangée fraîcheur+recherche (top:64px)')
t(/top:calc\(114px \+ env\(safe-area-inset-top\)\);/.test(hero),
  'mobile : hero sous les deux rangées de nav (top:114px)')
t(/left:8px;right:8px;width:auto;/.test(hero),
  'mobile : hero carte flottante inset 8px, nav visible au-dessus')
t(/\.hh-root\{[^}]*max-height:min\(58svh,560px\)/.test(hero),
  'bandeau toujours borné 58svh (BUG-2026-021)')

// 2. Offre slim sous la pile carte
t(/bottom:"calc\(12px \+ var\(--sg-consent-h,0px\) \+ env\(safe-area-inset-bottom\)\)"/.test(banner),
  'offre ancrée bottom:12px + consentement, sous Trouve/pastilles')
t(/flexWrap:"nowrap"/.test(banner) && !/flexWrap:"wrap"/.test(banner),
  'offre une rangée slim, jamais 155px sur les pastilles')
t(/@media \(min-width:1025px\)\{\.sg-pbanner\{left:16px!important/.test(banner),
  'desktop large : offre bas-gauche, CTA carte centré libre')
t(!/position:"absolute",top:5,right:5/.test(banner),
  '✕ dans le flux (plus de réserve padding droite qui écrasait le texte)')
t(/@media \(max-width:640px\)\{\.sg-pbanner-badge\{display:none!important\}\}/.test(banner),
  'badge masqué mobile : titre EN/ES sur 2 lignes, barre 60px (vérif live Miami)')

// 3. Recherche élargie + cibles
t(/width:"min\(340px,calc\(100vw - 24px\)\)"/.test(map),
  'dropdown recherche min(340px,100vw-24) : nom de plage lisible mobile')
t(/role="listbox"/.test(map) && /role="option"/.test(map),
  'dropdown recherche listbox/option (clavier + lecteur d\'écran)')
t(/minHeight:44,boxSizing:"border-box",textAlign:"left"/.test(map),
  'résultat recherche cible ≥44px')
t(/minWidth:0,minHeight:32,background:"none"/.test(map),
  'input recherche ≥32px de haut dans sa pill 44px (avant 19px)')

// 4. Pile bas cohérente avec le consentement
t(/bottom:"calc\(120px \+ var\(--sg-consent-h,0px\) \+ env\(safe-area-inset-bottom\)\)"/.test(map),
  'frise pastilles remontée avec --sg-consent-h comme Trouve/légende')
t(/bottom:"calc\(76px \+ var\(--sg-consent-h,0px\)/.test(map),
  'Trouve ta plage 76px + consentement (pile inchangée au-dessus de l\'offre)')

console.log(`OK — front4 hero/carte/recherche 2026-12-22 : ${n}/${n} assertions (nav visible hero ouvert, offre slim sous pastilles, recherche 340px, pile consentement cohérente).`)
