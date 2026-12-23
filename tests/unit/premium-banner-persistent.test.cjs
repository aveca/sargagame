#!/usr/bin/env node
'use strict'

/**
 * premium-banner-persistent.test.cjs — verrou SG-CRO-PREMIUM-BANNER-001
 * (backlog P0 fondateur : « surface d'offre persistante pour les non-premium »).
 *
 * DÉFAUT MESURÉ (funnel LIVE Apps Script, relevé 2026-12-02) :
 *   1 907 ouvertures du paywall → 27 clics CTA (1,42 %). Les entrées sont
 *   CONTEXTUELLES (bandeau carte en retard, fiches, whisper…) : un visiteur qui
 *   erre sur l'app sans rencontrer de garde n'a AUCUNE offre visible. Le seul
 *   patron déjà prouvé dans le produit — une offre toujours présente sur une
 *   surface — est `map_stale_offer` : 640 des 1 907 ouvertures (33 %) depuis
 *   UN point d'entrée. Cette bannière généralise le patron à toutes les
 *   surfaces, pour les non-premium.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. une seule porte : onPremium(src) → openPremium("banner_persistent"),
 *      la porte canonique de l'app (même tracking funnel que les autres
 *      entrées, aucun nouveau chemin de paiement) ;
 *   2. PRIX D'ENTRÉE DÉRIVÉ du catalogue (front 2026-12-22) : le CTA nomme
 *      durée + prix du pass trip7 via src/lib/pricing.js (miroir serveur) et
 *      PAY_CUR (devise région) ; AUCUN montant littéral en dur. L'ancien
 *      verrou « zéro prix » reposait sur le mensuel 4,99 € retiré le
 *      2026-12-08. Régions sans caisse (PAY_CAPTURE_ONLY) : libellé
 *      historique sans prix ;
 *   3. rendu NULL pour les premium (jamais de re-proposition d'un achat
 *      déjà fait) ;
 *   4. rendu NULL quand `blocked` (paywall, modales, surfaces plein écran,
 *      fiche, referral, station) — la bannière CÈDE la place, jamais elle
 *      n'empile : `blocked` est passé par le parent, et l'impression n'est
 *      PAS trackée pendant qu'elle est masquée (pas de vue fantôme) ;
 *   5. rollback immédiat ?pbanner=0 (render null, aucun effet) ;
 *   6. dismiss utilisateur persistant — clé localStorage TTL 7 jours :
 *      un non-premium qui ferme la bannière ne la subit pas pendant 7 jours
 *      (jamais collant) ;
 *   7. imports lazy uniquement : react + pricing.js + PAY_CUR/PAY_CAPTURE_ONLY
 *      de l'hôte (chunk lazy, zéro octet sur le chemin critique eager) ;
 *   8. cibles tactiles ≥ 44 px (CTA et ✕) — règle du produit, identique à
 *      la bannière referral et au bandeau carte ;
 *   9. aucune urgence artificielle (pas de compte à rebours, pas de
 *      « dernier jour ») — le moat du produit est l'honnêteté ;
 *  10. le montage hôte est lazy (Suspense + ErrBound) et branché sur la
 *      porte canonique openPremium + le trackeur existant.
 *
 * Note de méthode : ce verrou lit le SOURCE BRUT (même choix que
 * paywall-stale-answer.test.cjs) car l'objet est de la COPIE et du câblage.
 * Les assertions « aucun prix / aucune urgence » portent sur le RENDU JSX
 * (texte à partir du `return(`), pas sur les commentaires — le fichier
 * d'en-tête cite lui-même les prix pour expliquer l'interdiction.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const raw = fs.readFileSync(path.join(ROOT, 'src', 'PremiumBanner.jsx'), 'utf8')
const code = raw.replace(/\r\n/g, '\n')

// Le RENDU = tout ce qui suit le `return(` de la fonction (exclut l'en-tête
// documentaire et les constantes).
const RETURN_AT = code.indexOf('\n  return(')
assert.ok(RETURN_AT > 0, 'le composant doit avoir un `return(` de rendu JSX')
const render = code.slice(RETURN_AT)

// ── 1. Le composant existe ; imports lazy uniquement ────────────────────────
assert.match(code, /export default function PremiumBanner\(\{[^}]*\}\)\{/,
  'le composant doit être un export default function PremiumBanner')
const imports = code.match(/^import .*$/gm) || []
assert.equal(imports.length, 3, `3 imports lazy attendus, trouvé : ${imports.join(' | ')}`)
assert.match(imports[0], /^import React,\{useState,useEffect\}from"react"$/,
  'import React (useState, useEffect) attendu en premier')
assert.equal(imports[1], 'import {PAY_CAPTURE_ONLY,PAY_CUR} from "./Sargasses_PROD.jsx"',
  'devise + capture-only viennent des exports de l\'hôte (patron EngagementOverlays), jamais d\'une liste de domaines en dur')
assert.equal(imports[2], 'import {PASS_DAYS,formatCents,passEffectiveCents} from "./lib/pricing.js"',
  'le prix vient de la source de vérité pricing.js (miroir serveur), jamais en dur')

// ── 2. Porte canonique unique : onPremium(SRC), SRC="banner_persistent" ────
assert.match(code, /const SRC="banner_persistent"/,
  'la source d\'entrée doit être la chaîne stable "banner_persistent"')
assert.ok(/onPremium&&onPremium\(SRC\)/.test(code),
  'la SEULE porte de sortie doit être onPremium(SRC) → openPremium("banner_persistent")')
assert.ok(!/mollie|stripe|paypal|checkout|paymentLink/i.test(render),
  'le rendu ne doit contenir AUCUN appel de paiement (la caisse ne passe pas par ici)')

// ── 3. PRIX D'ENTRÉE DÉRIVÉ (trip7, devise région), aucun montant en dur ───
assert.match(code, /const entryPrice=PAY_CAPTURE_ONLY\?null:formatCents\(passEffectiveCents\("trip7",PAY_CUR\),PAY_CUR,lang\)/,
  'le prix affiché doit être dérivé : passEffectiveCents("trip7", PAY_CUR) formaté, null en capture-only (pas de caisse, pas de promesse)')
assert.match(render, /PASS_DAYS\.trip7/,
  'la durée affichée doit venir de PASS_DAYS.trip7 (catalogue), pas d\'un littéral')
assert.ok(render.includes('Voir l\'offre') && render.includes('See the offer') && render.includes('Ver la oferta'),
  'le libellé historique sans prix doit rester le repli capture-only (3 langues)')
// On cible la COPIE (littéraux chaînes), pas les valeurs de style (les couleurs
// rgba(13,11,20,.06) contiennent des virgules+2 chiffres et ne sont pas des montants).
const literals = (code.match(/"[^"\n]*"/g) || []).join('\n')
assert.ok(!/[€$]\s*\d|EUR\s*\d|USD\s*\d/i.test(literals),
  'la copie ne doit contenir AUCUN montant littéral (€/$) — le seul montant affiché est dérivé du catalogue')
assert.ok(!/\d+[.,]\d{2}\s*(?:€|\$|EUR|USD)/i.test(literals),
  'la copie ne doit contenir aucun montant formaté')
assert.ok(!/à partir de|desde|starting at|from only/i.test(literals),
  'la copie ne doit contenir aucune amorce de prix (« à partir de… ») : le prix nommé est celui du pass d\'entrée, exact')
assert.ok(!/gratuit|free of charge|libre de cargo/i.test(literals),
  'pas de promesse de gratuité dans la copie : la bannière annonce une OFFRE, pas un accès')

// ── 4. Rendu null pour les premium + quand blocked (jamais d'empilement) ────
assert.match(code, /if\(BANNER_OFF\|\|isPremium\|\|blocked\|\|!visible\)return null/,
  'le rendu doit être null si BANNER_OFF || isPremium || blocked || !visible')
assert.match(code, /if\(BANNER_OFF\|\|isPremium\)return false/,
  'l\'état initial doit être fermé si BANNER_OFF ou isPremium')
// L'impression n'est trackée que si la bannière est RÉELLEMENT visible.
assert.match(code, /if\(!visible\|\|blocked\)return[\s\S]{0,80}sg_premium_banner_view/,
  'l\'impression ne doit PAS être trackée pendant un `blocked` (pas de vue fantôme)')

// ── 5. Rollback ?pbanner=0 ──────────────────────────────────────────────────
assert.match(code, /\/\[\?&\]pbanner=0\/\.test\(window\.location\.search\)/,
  'rollback ?pbanner=0 manquant (même pattern que les autres flags du produit)')

// ── 6. Dismiss persistant — TTL 7 jours, jamais collant ────────────────────
assert.match(code, /const LS_UNTIL="sg_premium_banner_until"/,
  'clé de dismiss localStorage manquante : sg_premium_banner_until')
assert.match(code, /const TTL_MS=7\*24\*3600\*1000/,
  'le TTL de dismiss doit être de 7 jours (persistant, pas collant)')
assert.match(code, /lsSet\(LS_UNTIL,String\(Date\.now\(\)\+TTL_MS\)\)/,
  'le dismiss doit écrire l\'échéance (maintenant + TTL) en localStorage')
assert.match(code, /const until=parseInt\(lsGet\(LS_UNTIL\)\|\|"0",10\)\s*\n\s*return !\(until>Date\.now\(\)\)/,
  'l\'état initial doit lire l\'échéance dismissed et rester fermé tant qu\'elle est dans le futur')

// ── 7. Mesure : 3 événements, tous attribués à src=SRC ─────────────────────
assert.match(code, /track&&track\("sg_premium_banner_view",\{src:SRC\}\)/,
  'impression non mesurée (sg_premium_banner_view)')
assert.match(code, /track&&track\("sg_premium_banner_cta",\{src:SRC\}\)/,
  'clic CTA non mesuré (sg_premium_banner_cta)')
assert.match(code, /track&&track\("sg_premium_banner_dismiss",\{src:SRC\}\)/,
  'dismiss non mesuré (sg_premium_banner_dismiss)')
assert.match(code, /track\(e,\{src:SRC\}|try\{track&&track\("sg_premium_banner_cta",\{src:SRC\}\)\}catch/,
  'chaque événement doit porter src=SRC (entrée lisible dans les MÊMES logs funnel que map_stale_offer)')

// ── 8. Géométrie : sous les fiches/modales, au-dessus du monde, pile bas libre ─
// REVUE INTERFACE 2026-12-22 (front 4) : l'ancien bottom:118px + flexWrap
// donnait 155px de haut à 390px et recouvrait pastilles jours + chip hôtel +
// légende (clic +2j intercepté) ; desktop 83px recouvrait aussi les
// pastilles. Nouvelle géométrie : barre slim une rangée à bottom:12px, SOUS
// Trouve ta plage (76-120) et les pastilles (120-164), remontée par
// --sg-consent-h avec le reste de la pile.
assert.match(code, /zIndex:1040/,
  'z-index 1040 attendu : sous les fiches (1050) et modales, au-dessus du monde (1005) et du FAB chat (1030)')
assert.match(code, /bottom:"calc\(12px \+ var\(--sg-consent-h,0px\) \+ env\(safe-area-inset-bottom\)\)"/,
  'bottom:12px + consentement attendu : barre slim sous la pile carte, jamais sur les pastilles jours')
assert.ok(!/bottom:"calc\(118px/.test(code),
  'ancien bottom:118px interdit : il plaçait la bannière SUR les pastilles jours (défaut mesuré 2026-12-22)')
assert.match(code, /animation:"slideUp \.4s ease"/,
  'animation slideUp .4s attendue (tuée globalement par prefers-reduced-motion, app-runtime.css)')

// ── 9. Cibles tactiles ≥ 44 px (CTA + ✕) ───────────────────────────────────
const ctaLine = render.split('\n').find(l => l.includes('premium-banner-cta'))
const ctaStyle = render.slice(render.indexOf('premium-banner-cta'), render.indexOf('premium-banner-dismiss'))
assert.match(ctaStyle, /minHeight:44/,
  'le CTA doit avoir une cible tactile ≥ 44 px de haut (minHeight:44)')
const dismissStyle = render.slice(render.indexOf('premium-banner-dismiss'))
assert.match(dismissStyle, /width:44,height:44/,
  'le ✕ doit faire 44×44 px (règle produit, identique à la bannière referral)')
assert.match(ctaLine, /type="button"/, 'le CTA doit être un <button type="button">')
assert.ok(ctaStyle.includes('background:GOLD'),
  'le CTA doit être peint en or (GOLD) — pas de bouton fantôme (blanc/transparent)')

// ── 10. Aucune urgence artificielle (moat = honnêteté) ─────────────────────
for (const banned of ['aujourd\'hui', 'aujourdhui', 'dernier jour', 'plus que', 'countdown', 'setTimeout', 'setInterval', 'expire', 'aujourd', 'today only', 'last chance']) {
  assert.ok(!new RegExp(banned, 'i').test(render), `urgence artificielle interdite dans le rendu : « ${banned} »`)
}
assert.ok(!/setTimeout|setInterval/.test(code),
  'aucun timer dans le composant : la bannière est persistante par état, pas par minuterie')

// ── 11. La copie annonce la valeur RÉELLE (prévision 7 jours), 3 langues ────
for (const [lang, needle] of [
  ['fr', 'Le Veilleur voit 7 jours d\'avance'],
  ['fr', 'Prévisions 7 jours et alertes personnalisées.'],
  ['en', 'The Watcher sees 7 days ahead'],
  ['en', '7-day forecasts and personal alerts.'],
  ['es', 'El Vigía ve 7 días por delante'],
  ['es', 'Pronósticos de 7 días y alertas personalizadas.'],
]) {
  assert.ok(code.includes(needle), `copie ${lang} manquante : « ${needle} »`)
}
assert.ok(code.includes('aria-label={_t(lang,"Offre premium","Premium offer","Oferta premium")}'),
  'le conteneur doit porter un aria-label traduit (lecteur d\'écran)')
assert.ok(code.includes('aria-label={_t(lang,"Fermer la bannière premium","Close the premium banner","Cerrar el banner premium")}'),
  'le ✕ doit porter un aria-label traduit')
assert.match(render, /role="status"\s*\n?\s*aria-live="polite"|role="status" aria-live="polite"/,
  'le conteneur doit être role=status aria-live=polite (annonce polie, pas d\'interruption)')

// ── 12. Le conteneur n'est PAS un bouton fantôme (pas d'onClick global) ────
assert.ok(!/<div data-testid="premium-banner"[^>]*onClick/.test(code),
  'le conteneur ne doit pas avoir d\'onClick global (seuls le CTA et le ✕ sont cliquables)')

// ── 13. Montage hôte : lazy + portes canoniques ─────────────────────────────
const host = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8').replace(/\r\n/g, '\n')
assert.match(host, /const LazyPremiumBanner=lazyWithRetry\(\(\)=>import\("\.\/PremiumBanner\.jsx"\)\)/,
  'la bannière doit être montée en LAZY (zéro octet sur le chemin critique eager)')
assert.match(host, /<ErrBound fallback=\{null\}><Suspense fallback=\{null\}>\s*\n\s*<LazyPremiumBanner lang=\{lang\} isPremium=\{isPremium\}/,
  'la bannière doit être montée sous Suspense + ErrBound (un échec = pas de bannière, jamais un crash)')
assert.match(host, /onPremium=\{openPremium\} track=\{track\}\/>/,
  'la bannière doit être branchée sur openPremium (porte canonique) et track (mesure existante)')
const mount = host.slice(host.indexOf('<LazyPremiumBanner'))
const blockedExpr = mount.match(/blocked=\{([^}]*)\}/)
assert.ok(blockedExpr, 'le montage doit passer `blocked`')
for (const mustHide of ['showPremium', 'showCaptureGate', 'showOnboarding', 'showHero', 'showPrevLanding', 'showWelcome', 'showWorld', 'showStation', 'diveBeach', 'comicBeach', 'selectedBeach', 'whatsNew', 'showReferralBanner']) {
  assert.ok(blockedExpr[1].includes(mustHide), `\`blocked\` doit inclure ${mustHide} (la bannière cède la place, jamais elle n'empile)`)
}
assert.ok(!/<LazyPremiumBanner[\s\S]{0,400}?price|formatCents/.test(mount),
  'le montage hôte ne doit passer AUCUN prix au composant')

// ── 14. Pas de régression du funnel : aucune autre entrée modifiée ─────────
// openPremium reste la porte unique : on vérifie qu'il n'existe qu'UNE
// définition (pas de porte parallèle créée pour la bannière).
const openPremiumDefs = host.match(/const openPremium=useCallback\(\(src\)=>\{/g) || []
assert.equal(openPremiumDefs.length, 1,
  'openPremium doit rester définie UNE fois (la bannière réutilise la porte canonique, elle n\'en crée pas une autre)')

// ── 15. TEXTE INTÉGRALEMENT LISIBLE (SARG-PREMIUM-BANNER-TRUNC-20261214-01) ─
// DÉFAUT MESURÉ (rapport front 2026-12-14, build local, 390x844) : la colonne
// texte tombait à 80 px (50 px à 360x640, 39 px en ES), les 2 lignes clampées
// cachaient le message (scrollHeight 47/41 px pour 31/27 px visibles).
// CAUSE : rangée flex unique où badge (28+10), CTA (112-123 px), gaps (2x10)
// et réserve du ✕ (padding droite 54) écrasaient la colonne texte.
// CE VERROU : la bannière doit pouvoir passer le CTA à la ligne (flexWrap),
// garder une base de colonne texte ≥ 160 px (jamais écrasée) et ne JAMAIS
// re-clamper le texte (pas de mécanisme de troncature).
// 2026-12-22 : flexWrap:"wrap" faisait grandir la barre à 155px sur les
// pastilles ; la rangée unique slim (nowrap, sous-titre masqué <1025px)
// garde le texte entier sans jamais recouvrir la pile carte.
assert.match(render, /gap:8,flexWrap:"nowrap"/,
  'le conteneur doit tenir en UNE rangée slim (flexWrap:"nowrap") : jamais 155px sur les pastilles jours')
assert.match(render, /className="sg-pbanner-sub" style=\{\{\s*\n\s*display:"none"/,
  'le sous-titre doit être masqué en slim (<1025px) : le titre porte l\'offre')
const colMatch = render.match(/flex:"1 1 (\d+)px",minWidth:0/)
assert.ok(colMatch, 'la colonne texte doit être flexible avec une base explicite (flex:"1 1 <n>px",minWidth:0)')
assert.ok(Number(colMatch[1]) >= 160,
  `la base de la colonne texte doit être ≥ 160 px (reçu ${colMatch[1]} px) : en dessous, le texte redevient illisible sur 390/360 px`)
assert.match(render, /flex:"0 0 auto",marginLeft:"auto"/,
  'le CTA doit être aligné à droite (marginLeft:"auto") quand il passe à la ligne')
assert.ok(!/WebkitLineClamp|-webkit-box|WebkitBoxOrient/.test(render),
  'AUCUN clamp de lignes dans le rendu : le texte de la bannière doit être intégralement lisible (défaut mesuré 2026-12-14)')
assert.equal((render.match(/overflowWrap:"break-word"/g) || []).length, 2,
  'les 2 blocs de texte doivent couper les mots très longs (overflowWrap:"break-word") au lieu de déborder')

// ── 16. PLANCHER TYPO MOBILE ≥ 14 px (SARG-FRONT-LOOP-20261216-01) ──────────
// DÉFAUT MESURÉ (build local, Chromium headless 390x844) : la copie de la
// bannière rendait à 12,5 px (titre), 10,5 px (sous-titre) et 12 px (CTA) —
// sous le plancher de lisibilité mobile de 14 px du produit.
// CE VERROU : aucune taille de police du rendu sous 14 px.
const fontSizes = [...render.matchAll(/font:[^,\n]*?(\d+(?:\.\d+)?)px|fontSize:(\d+(?:\.\d+)?)/g)]
  .map(m => Number(m[1] || m[2]))
assert.ok(fontSizes.length >= 3, `tailles de police attendues dans le rendu (trouvées : ${fontSizes.join(', ')})`)
for (const size of fontSizes) {
  assert.ok(size >= 14, `aucune taille de police du rendu sous 14 px (reçu ${size} px) : lisibilité mobile`)
}

console.log('OK — SG-CRO-PREMIUM-BANNER-001 : bannière premium persistante verrouillée (porte canonique unique, prix d\'entrée dérivé catalogue, zéro urgence, tap targets ≥44px, blocked respecté, rollback ?pbanner=0, dismiss 7 j).')