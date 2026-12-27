#!/usr/bin/env node
'use strict'

/**
 * paywall-stale-answer.test.cjs — verrou SG-CRO-PAYWALL-003
 * (volet « réponse honnête à l'entrée donnée-en-retard » + mesure complète des
 *  sorties du modal Premium).
 *
 * DÉFAUT MESURÉ (funnel LIVE Apps Script, relevé 2026-12-02) :
 *   1 907 ouvertures du paywall → 21 `premium_modal_cta` + 6 `pass_cta`
 *   = 27 clics pour 1 907 ouvertures → 1,42 % de clic CTA, 98,58 % d'abandon.
 *   La fuite est CONCENTRÉE : entrée `map_stale_offer` (bandeau de la carte
 *   monde quand l'observation satellite est en retard) = 640 ouvertures pour
 *   5 CTA = 0,79 %, contre 7,4 % depuis une fiche plage. L'utilisateur demande
 *   « quand reviennent mes prévisions ? » et tombait sur une liste de prix
 *   muette (titre générique « Choisis ton pass »).
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. le bloc n'existe que pour la bonne condition réelle (âge satellite
 *      ≥ 12 h = condition exacte de la fiche et du bandeau carte ; toute
 *      entrée depuis 2026-12-16) → jamais un statut figé si la donnée repart ;
 *   2. la date affichée vient de l'observation RÉELLE (erddapTimestamp), via
 *      le formateur PARTAGÉ avec la carte → aucune date fabriquée ;
 *   3. honnêteté dure : le bloc DIT que le pass n'accélère pas le satellite,
 *      qu'aucune date de retour n'est annoncée ; zéro urgence artificielle,
 *      zéro compte à rebours, zéro prix ajouté dans ce bloc ;
 *   4. rollback ?pwstale=0 documenté (même pattern SG_QS que les autres
 *      flags du paywall) ;
 *   5. le bloc est INFORMATIF : aucun onClick, aucun lien, aucun appel de
 *      paiement → la caisse, les prix et les webhooks ne sont PAS touchés ;
 *   6. les 4 voies de sortie du modal sont mesurées et attribuées (`via`) :
 *      Échap, ✕, backdrop l'étaient déjà ; le SWIPE-DOWN — sortie la plus
 *      naturelle sur mobile, écran principal du produit — ne l'était pas,
 *      donc l'abandon de 98,6 % était SOUS-MESURÉ ;
 *   7. aucune duplication événementielle : `sg_paywall_view` est déjà émis à
 *      l'ouverture (openPremium, Sargasses_PROD.jsx), `sg_paywall_cta_click`
 *      correspond aux événements existants `sg_pass_cta` /
 *      `sg_premium_modal_cta`, `sg_paywall_dismiss` correspond à
 *      `sg_premium_modal_close` → PremiumModal n'émet AUCUN événement
 *      `sg_paywall_*` et aucun NOUVEAU nom d'événement ;
 *   8. `sg_paywall_plan_view` n'est PAS émis : l'action « voir le détail d'un
 *      plan » n'existe pas dans le parcours (les cartes du storefront mènent
 *      directement au paiement) → inventer l'événement serait mentir sur la
 *      mesure ;
 *   9. les deux points de rendu du storefront reçoivent la donnée réelle.
 *  10. ORDRE (SARG-ACQUISITION-CONVERSION-20261213-01) : la réponse est
 *      rendue APRÈS les passes par défaut (le clic « Voir l'offre » atterrit
 *      sur l'offre) ; ?pwstaleorder=0 restaure l'ancienne position. Défaut
 *      mesuré : source map_stale_offer = 1 223 ouvertures → 1 CTA (0,08 %).
 *
 * Note de méthode : ce verrou lit le SOURCE BRUT (pas de strippeur de
 * commentaires) car l'objet du test est de la COPIE (chaînes) et du câblage ;
 * le strippeur « fait main » utilisé ailleurs dans le repo avale les chaînes
 * contenant des apostrophes typographiques et produisait des faux négatifs
 * (contrôlé : `stripComments()` maison perd « Observation satellite… » alors
 * que la chaîne est présente dans le fichier). Les assertions de copie sont
 * donc faites sur des extraits délimités par le RENDU, pas par des regex
 * globales.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PassStorefront.jsx'), 'utf8')
const code = modal.replace(/\r\n/g, '\n')
const modalBody = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModalBody.jsx'), 'utf8')
const codeBody = modalBody.replace(/\r\n/g, '\n')

// ── 0. La copie honnête existe, dans les 3 langues ──────────────────────────
const STALE_STATUS = [
  ["fr", "Observation satellite en retard ou en cours de vérification"],
  ["fr", "verdicts et prévisions suspendus"],
  ["fr", "Aucune date de retour n'est annoncée"],
  ["en", "Satellite observation delayed or being verified"],
  ["en", "verdicts and forecasts are paused"],
  ["en", "No return date is announced"],
  ["es", "Observación satelital atrasada o en verificación"],
  ["es", "veredictos y pronósticos suspendidos"],
  ["es", "No se anuncia fecha de regreso"],
]
for (const [lang, needle] of STALE_STATUS) {
  assert.ok(code.includes(needle), `copie ${lang} manquante dans le bloc donnée-en-retard : « ${needle} »`)
}

// L'offre annoncée est EXACTEMENT la ligne déjà auditée (prévision 7 jPremium)
// et le bloc DIT que le pass n'accélère pas le satellite (anti-surpromesse).
assert.ok(
  /Le pass n'accélère pas le satellite/.test(code) &&
  /A pass doesn't speed up the satellite/.test(code) &&
  /El pase no acelera el satélite/.test(code),
  'le bloc doit dire explicitement que le pass n\'accélère pas le satellite (honnêteté — moat du produit)'
)
assert.ok(
  /débloque la prévision 7 jours/.test(code) &&
  /unlocks the 7-day forecast/.test(code) &&
  /desbloquea el pronóstico de 7 días/.test(code),
  'le bloc doit annoncer la valeur RÉELLE et déjà auditée : prévision 7 jours (CompareTable TASK-P1-014)'
)

// ── 1. Gate : condition réelle (12 h) + rollback ───────────────────────────
// 2026-12-16 (SARG-PE2027-D5) : le gate n'est plus limité à l'entrée
// map_stale_offer. La fiche suspend ses prévisions dès 12 h ; le paywall doit
// le dire au même seuil pour TOUTE entrée, sinon il promet « Prévision 7 jours
// ✓ » pendant que la fiche affiche « suspendues ». ?pwstale=0 reste le rollback.
assert.match(code, /const datedCtx=pwStale&&satAge!=null&&satAge>=12&&satAge<36/,
  'bloc daté 12-36h')
assert.match(code, /const staleCtx=pwStale&&satAge!=null&&satAge>=36/,
  'le bloc doit être gaté sur l\'âge satellite ≥ 12 h (condition EXACTE de la fiche et du bandeau carte)')
assert.match(code, /\/\[\?&\]pwstale=0\(\?:&\|\$\)\/\.test\(SG_QS\(\)\)/,
  'rollback ?pwstale=0 manquant (même pattern SG_QS que les autres flags du paywall)')
// SARG-ACQUISITION-CONVERSION-20261213-01 : l'ordre est désormais l'offre
// d'abord, la réponse ensuite ; ?pwstaleorder=0 restaure l'ancienne position.
assert.match(code, /\/\[\?&\]pwstaleorder=0\(\?:&\|\$\)\/\.test\(SG_QS\(\)\)/,
  'rollback ?pwstaleorder=0 manquant (ancienne position de la réponse, avant les prix)')
assert.ok(code.includes('const satAge=(()=>{try{return satelliteAgeHours(sargData)}catch(_){return null}})()'),
  'l\'âge doit être calculé depuis la donnée réelle (satelliteAgeHours), jamais figé')
assert.match(code, /import \{[^}]*formatObservationTimestamp[^}]*satelliteAgeHours[^}]*\} from "\.\/lib\/format-freshness\.mjs"/,
  'la fraîcheur doit venir du helper PARTAGÉ avec la carte (src/lib/format-freshness.mjs)')

// ── 2. Extraction du bloc RENDU (bornes réelles, pas de regex globale) ──────
const iBlock = code.indexOf('const staleAnswer = (staleCtx||datedCtx) && (')
assert.ok(iBlock > 0, 'bloc de réponse (data-testid="pass-stale-answer") absent du rendu')
const iBlockEnd = code.indexOf('\n  )\n', iBlock)
assert.ok(iBlockEnd > iBlock, 'borne de fin du bloc de réponse introuvable')
const block = code.slice(iBlock, iBlockEnd)
assert.ok(block.includes('data-testid="pass-stale-answer"'), 'le bloc rendu doit porter son data-testid (mesure Playwright)')

// ── 2b. ORDRE rendu : l'offre d'abord, la réponse ensuite (défaut) ──────────
// Le bloc est défini UNE fois (source unique) et rendu à UNE des deux
// positions selon le flag : au-dessus des passes seulement en rollback
// (?pwstaleorder=0), après les passes par défaut.
const iV2 = code.indexOf('// ── V2 ──')
assert.ok(iV2 > 0, 'section V2 du storefront introuvable')
const iCards = code.indexOf('{PASS_KEYS.map((key) => {', iV2)
const iAbove = code.indexOf('{staleAnswerAbove && staleAnswer}')
const iBelow = code.indexOf('{!staleAnswerAbove && staleAnswer}')
assert.ok(iCards > iV2, 'liste des passes V2 introuvable')
assert.ok(iAbove > iV2 && iAbove < iCards,
  'en position legacy (?pwstaleorder=0) la réponse doit être rendue AVANT les passes')
assert.ok(iBelow > iCards,
  'par défaut la réponse doit être rendue APRÈS les passes (le clic « Voir l\'offre » atterrit sur l\'offre)')
assert.equal(code.split('const staleAnswer = (staleCtx||datedCtx) && (').length - 1, 1,
  'le bloc doit être défini UNE seule fois (pas de duplication du JSX entre les deux positions)')

// ── 3. Date RÉELLE, jamais fabriquée ───────────────────────────────────────
assert.ok(code.includes('formatObservationTimestamp(sat,"fr")') &&
          code.includes('formatObservationTimestamp(sat,"en")') &&
          code.includes('formatObservationTimestamp(sat,"es")'),
  'la dernière observation doit être formatée par le helper PARTAGÉ avec la carte (WorldMapView → même mesure affichée)')
assert.ok(block.includes('{lastObsLine && ('),
  'le bloc doit AFFICHER la dernière observation réelle (lastObsLine) quand elle existe')
assert.match(code, /const sat=sargData\?\.erddapTimestamp/,
  'la date doit venir de l\'observation satellite RÉELLE (erddapTimestamp), jamais de updatedAt seul')
assert.ok(!/\b\d{4}-\d{2}-\d{2}\b/.test(block), 'date ISO écrite en dur dans le bloc (interdite)')
assert.ok(!/\b\d{1,2}\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\b/i.test(block),
  'date en français écrite en dur dans le bloc (interdite)')
assert.ok(!/\b\d{1,2}[h:]\d{2}\b/.test(block), 'heure écrite en dur dans le bloc (interdite)')

// ── 4. Zéro urgence artificielle / zéro compte à rebours ───────────────────
const FAKE_URGENCY = [
  'dernière chance', 'dernière heure', 'il reste', 'heures restantes',
  'minutes restantes', 'expire', 'aujourd hui seulement', 'seulement aujourd hui',
  'reprens demain', 'sous 24 h', 'sous 48 h', 'garanti', 'garantie', 'offre limitée',
  'plus que', 'countdown', 'vite', 'maintenant ou jamais', 'stock', 'promo', 'soldé',
]
const blockLow = block.toLowerCase()
for (const bad of FAKE_URGENCY) {
  assert.ok(!blockLow.includes(bad), `urgence artificielle interdite dans le bloc : « ${bad} »`)
}
assert.ok(!/[🔥⏱⚡]/u.test(block), 'emoji d\'urgence interdit dans le bloc')

// ── 5. Aucun prix, aucun paiement, aucune interaction dans le bloc ─────────
assert.ok(!/(\d+[,.]\d{2})\s*€|€\s*\d|\$\s*\d/.test(block),
  'aucun montant ne doit apparaître dans le bloc (les prix restent sur les cartes, source unique src/lib/pricing.js)')
assert.ok(!/onClick|href=/.test(block), 'le bloc est INFORMATIF : aucun clic, aucun lien')
assert.ok(!/startCheckout|doSubscribe|setPayStep|window\.location|paylink/.test(block),
  'le bloc ne doit toucher NI la caisse NI le parcours de paiement')

// ── 6. Sorties du modal : toutes mesurées, attribuées par `via` ─────────────
const iSwipe = codeBody.indexOf('const onTouchEndModal=')
assert.ok(iSwipe > 0, 'handler de swipe introuvable')
const swipeFn = codeBody.slice(iSwipe, iSwipe + 900)
assert.match(swipeFn, /if\(dy>60\)\{const ts=Math\.round\(\(Date\.now\(\)-modalOpenedAt\.current\)\/1000\);const maxScroll=[\s\S]{0,340}?track\("sg_premium_modal_close"[\s\S]{0,220}?via:"swipe"[\s\S]{0,80}?onClose\(\)\}/,
  'la sortie par SWIPE doit être trackée (sg_premium_modal_close + via "swipe") AVANT onClose — sortie mobile invisible avant ce patch')
assert.ok(codeBody.includes('track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,scroll_depth:maxScroll,via:"backdrop"})'),
  'la sortie par BACKDROP doit porter via "backdrop" + scroll_depth')
assert.ok(codeBody.includes('time_spent:ts,scroll_depth:maxScroll,via:"escape"'),
  'la sortie par ÉCHAP doit porter via "escape" + scroll_depth')
assert.ok(codeBody.includes('via:"close_x"'), 'la sortie par le ✕ doit rester attribuée (close_x)')
assert.ok(codeBody.includes('via:"footer_close"'), 'la sortie par le bouton Fermer doit être attribuée (footer_close)')
// Chaque voie de fermeture du modal porte une attribution `via`.
const closeTracks = [...codeBody.matchAll(/track\("sg_premium_modal_close",\{([^}]*)\}/g)]
assert.ok(closeTracks.length >= 6, `6 voies de fermeture attendues, trouvées : ${closeTracks.length}`)
const withoutVia = closeTracks.filter(m => !/via:/.test(m[1]))
assert.equal(withoutVia.length, 0,
  'toute fermeture doit être attribuée (via) pour pouvoir imputer la fuite par chemin')

// ── 7. Aucun événement fabriqué, aucune duplication ────────────────────────
assert.ok(!/track\("sg_paywall_/.test(code),
  'PremiumModal ne doit émettre AUCUN événement sg_paywall_* : sg_paywall_view est déjà émis à l\'ouverture (openPremium), cta_click correspond aux événements existants sg_pass_cta/sg_premium_modal_cta, dismiss à sg_premium_modal_close — dupliquer casserait le funnel existant (Apps Script Code.js isMCta)')
assert.ok(!code.includes('sg_paywall_plan_view'),
  'sg_paywall_plan_view ne doit PAS être émis : l\'action « voir le détail d\'un plan » n\'existe pas dans le parcours réel — l\'inventer serait mentir sur la mesure')

// Allowlist figée au moment de ce patch : aucun NOUVEAU nom d'événement.
const NAMES = new Set([
  'checkout_started', 'CTA_click', 'sg_b2b_beach_pick', 'sg_b2b_capture_confirmed',
  'sg_b2b_capture_failed', 'sg_b2b_intent', 'sg_b2b_meeting_request', 'sg_b2b_offer_view',
  'sg_b2b_open', 'sg_b2b_paylink_click', 'sg_b2b_rel_click', 'sg_b2b_space_open',
  'sg_b2b_step', 'sg_b2b_step_back', 'sg_b2b_tier_select', 'sg_b2b_trial_activated',
  'sg_b2b_widget_preview', 'sg_checkout_redirect', 'sg_checkout_started', 'sg_conversion',
  'sg_gap_freemium_unlock', 'sg_pass_cta', 'sg_pass_offer_view', 'sg_pay_email_captured',
  'sg_pay_onsite_3ds', 'sg_pay_onsite_back', 'sg_pay_onsite_error', 'sg_pay_onsite_fail',
  'sg_pay_onsite_open', 'sg_pay_wallet_start', 'sg_payment_failed', 'sg_plan_toggle',
  'sg_prelude_back', 'sg_prelude_opened', 'sg_premium_already_click', 'sg_premium_already_failed',
  'sg_premium_already_success', 'sg_premium_feature_click', 'sg_premium_modal_close',
  'sg_premium_modal_cta', 'sg_price_mismatch', 'sg_referral_convert', 'sg_reliability_open',
  // 2026-12-17 — CONTRAT DE RELANCE RÉPARÉ. Ajout VOULU et mesuré (pas une
  // fabrication) : le client qui revient d'un paiement annulé/expiré/échoué
  // voyait un paywall MUET et cette étape du parcours n'était comptée nulle
  // part. `sg_payment_retry_view` compte les bannières de relance affichées.
  // Synchronisé sur les 3 moitiés du verrou : SG_FUNNEL_EVENTS (Sargasses_PROD),
  // FUNNEL_KEYS (scripts/automation/funnel-from-supabase.cjs) et cette allowlist.
  'sg_payment_retry_view',
])
const emitted = [...code.matchAll(/track\("([a-zA-Z_0-9]+)"/g)].map(m => m[1])
for (const name of new Set(emitted)) {
  assert.ok(NAMES.has(name), `nom d'événement NON PRÉVU émis par PremiumModal : ${name} (verrou anti-fabrication — si l'ajout est voulu, mettre à jour l'allowlist ET la convention Apps Script Code.js)`)
}

// ── 8. La donnée réelle est passée au point de rendu du storefront ────────────
// 2026-12-08 (paiement unique) : UN SEUL point de rendu survit — le rendu
// classique mort `{!PAY_CAPTURE_ONLY&&pwPass&&<PassStorefront…}` (jamais rendu :
// pwPass ⇒ passOnly) est supprimé. Le storefront unique reçoit sargData.
const callSites = codeBody.match(/<PassStorefront[^>]*sargData=\{sargData\}[^>]*\/>/g) || []
assert.equal(callSites.length, 1,
  'le point de rendu unique de PassStorefront (showPassStorefront) doit recevoir la donnée réelle (sargData)')
assert.match(code, /const PassStorefront = memo\(function PassStorefront\(\{ lang = "fr", currency = "eur", source = "unknown", setPayStep, passCtxRef, highlightedKey, sargData = null, onAlready \}\)/,
  'PassStorefront doit accepter la donnée réelle en prop (valeur par défaut neutre, aucune fabrication)')

// ── 9. Non-régression : le storefront V2 reste la surface rendue par défaut ─
assert.ok(code.includes('"Choisis ton pass"') && code.includes('"Choose your pass"') && code.includes('"Elige tu pase"'),
  'le titre du storefront doit rester inchangé (offres, prix et libellés NON touchés)')
assert.ok(code.includes('const passUIV2=(()=>{try{const q=SG_QS();return !/[?&]passui=0(?:&|$)/.test(q)}catch(_){return true}})()'),
  'le flag passUIV2 (surface rendue par défaut) doit rester intact')

console.log('paywall-stale-answer.test.cjs — OK (bloc donnée-en-retard honnête + 6 sorties mesurées, zéro événement fabriqué)')