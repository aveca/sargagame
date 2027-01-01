/* PremiumModal — surface de paiement (PASS-ONLY Mollie on-site) + paywalls associés.
 * EXTRAIT de Sargasses_PROD.jsx (perf #173) pour sortir ~215 Ko de JS du chemin
 * critique : ce module est chargé en LAZY (lazyWithRetry) à l'ouverture du paywall.
 * ⚠️ CHEMIN DE L'ARGENT — code déplacé À L'IDENTIQUE. Les helpers/constantes partagés
 * (track, _t, C, T, abVariant, loadMollieJs/Stripe, pricing…)
 * sont importés depuis Sargasses_PROD.jsx via exports nommés (mêmes singletons).
 * 2026-12-08 — PAIEMENT UNIQUE : l'abonnement 4,99 €/49 € est retiré (aucun
 * checkout fonctionnel, diagnostic sargagame-paywall). Seule offre : les passes. */
import React,{useState,useEffect,useMemo,useRef,useCallback,memo,Component} from "react"
import {SeqDots} from "./SeqPrimitives.jsx"
import { legalHref as _legalHref } from "./lib/legal-links.js"
// Source de vérité des prix B2C (miroir du serveur) — voir src/lib/pricing.js.
import { PASS_DAYS, PASS_KEYS, passBaseCents, passCopy, passEffectiveCents, formatCents, perDayPassLabel, resolvePass } from "./lib/pricing.js"
import { getSegment } from "./lib/segment.js"
import { selectB2bPaylink } from "./lib/b2b-paylink-offer.mjs"
// Copies d'erreur de paiement localisées + actionnables (jamais le jargon brut
// « Failed to fetch » ni une impasse « Paiement impossible »). Aucune logique.
import { paymentErrorCopy } from "./lib/payment-error-copy.mjs"
// Âge réel de l'observation satellite + libellé de date — MÊME source que le
// bandeau de la carte monde (WorldMapView → format-freshness.mjs) : les deux
// surfaces doivent dire la même chose, jamais une fraîcheur inventée.
import { formatObservationTimestamp, lcOfferCtaCopy, nextObservationLine, satelliteAgeHours } from "./lib/format-freshness.mjs"
// Accusés serveur réels du parcours B2B (lead + essai) : le succès n'est
// affiché qu'après confirmation de persistance. Même règle que les pages
// statiques /pro/** (public/b2b-capture.js, PR #1412).
import { submitB2BWithAck, b2bAckMessage } from "./lib/b2b-ack.js"
import * as SG from "./Sargasses_PROD.jsx"
const {
  BEACHES_FALLBACK, BEACH_TO_SARG, C, COMIC, EUR_TRIP_CENTS, IS_NEW_REGION,
  MOLLIE_PROFILE, MOLLIE_TESTMODE, MOL_FIELD,
  PAY_CAPTURE_ONLY, PAY_CUR, PAY_LABEL, PAY_PROVIDER, PRICE_TRIP, PRICE_TRIP_EUR,
  REGION, SARG_TO_BEACH, STRIPE_PK, SUPPORT_EMAIL, T, TRIP_CENTS,
  VEILLEUR_MOOD, __COMM, __REL, _t, abVariant, fmtPassPrice, loadMollieJs,
  loadStripeJs, miVeil, moodFromStatus, sgMyReferralCode, sgReferredBy, sgToast, sgVerifySub, submitLead,
  track, walletAvail
} = SG

/* SG-P1-002 — query ORIGINE, capturée par main.jsx:14 AVANT les replaceState qui
   nettoient l'URL des deep-links (?paywall=1 → pathname nu, Sargasses_PROD.jsx:11764
   et 13817). PremiumModal est un chunk LAZY monté APRÈS ce nettoyage : lire
   window.location.search ici rendait les ?flag=0 silencieusement inopérants sur
   un deep-link (ex. ?paywall=1&passui=0). `passUIV2` (l.81) utilisait déjà ce
   pattern ; on le généralise à tous les flags de rollback UI du paywall. Le
   fallback location.search préserve le comportement historique des parcours
   par clic (URL jamais nettoyée). Aucun prix, offre, caisse ou webhook touché. */
const SG_QS = () => { try { return (window.__SG_INITIAL_QS || window.location.search || "") } catch (_) { return "" } }

// Comparatif Gratuit/Premium — rollback ?premiumcompare=0 (même pattern SG_QS
// que passUIV2 : survit au nettoyage des deep-links ?paywall=1). Table auditée
// 2026-12-01 : chaque ligne vérifiée contre le code réel (voir commentaire dans
// PremiumModal). Aucune offre, prix ou caisse touchée.
const compareTableOn=(()=>{try{return !/[?&]premiumcompare=0(?:&|$)/.test(SG_QS())}catch(_){return true}})()

// SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 — honnêteté de la promesse de
// paiement (UI seulement : aucun prix, montant, moyen serveur, endpoint, webhook,
// grant, secret ni locale du Worker touché).
// Preuves LIVE 2026-12-13 (GET /v2/methods, clé restreinte) : le profil Mollie
// n'active QUE `creditcard` ; le device peut supporter Apple/Google Pay, Mollie
// ne les accepte pas. /remboursement ne promet PAS « remboursé sous 48h » et la
// garantie a été retirée le 2026-06-29.
// Défaut ON ; rollback ?pwhonest=0 = affichage précédent à l'identique.
const PAY_PROMISE_HONEST=(()=>{try{return !/[?&]pwhonest=0(?:&|$)/.test(SG_QS())}catch(_){return true}})()
// Wallets Mollie RÉELLEMENT activés sur le profil LIVE ? Non (creditcard only,
// GET /v2/methods 2026-12-13). À passer à `true` UNIQUEMENT quand Mollie les
// active réellement (preuve API), jamais sur la seule capacité du device.
const MOLLIE_WALLETS_ENABLED=false
// SARG-CONV-CHECKOUT-20261215-01 : récap de ce que le pass DÉBLOQUE à l'étape
// paiement (le contenu du paywall est derrière l'overlay au moment de payer).
// UI seulement : promesses auditée (TASK-P1-014) + durée réelle du pass
// (passCtxRef), aucun prix en dur, aucun moyen de paiement, aucun champ.
// 2026-12-21 (front argent) : récap redondant à l'étape paiement — le visiteur
// vient de choisir durée + prix dans la modale, le répéter repoussait le bouton
// Payer sous le pli en 390 px. Défaut OFF ; ?payrecap=1 réaffiche le récap.
// La note d'honnêteté « prévision en pause » est DÉCOUPLÉE de ce flag (toujours
// affichée quand elle s'applique). UI pure, mécanisme Mollie inchangé.
const PAY_VALUE_RECAP=(()=>{try{return /[?&]payrecap=1(?:&|$)/.test(SG_QS())}catch(_){return false}})()

// Simple media query hook (no deps)
function useMediaQuery(query){
  const [matches, setMatches] = useState(false)
  useEffect(()=>{
    if(typeof window==="undefined") return
    const mq = window.matchMedia(query)
    setMatches(mq.matches)
    const handler = (e)=>setMatches(e.matches)
    mq.addEventListener?.("change", handler)
    return ()=>mq.removeEventListener?.("change", handler)
  },[query])
  return matches
}

// CompareRow for Gratuit vs Premium table. `ink` = variante peau CLAIRE
// (skins comic WorldPaywall/ComicPaywall : fond doré, texte encre) ; défaut =
// peaux sombres (PassStorefront, flux classique, overlay capture).
// ACCESSIBILITÉ (TASK-P1-014, déc. 2026) : les glyphes ✓/✗ sont décoratifs pour
// les lecteurs d'écran (`aria-hidden`) et doublés d'un texte visuellement caché
// (« inclus / non inclus ») — sans ça, un utilisateur de NVDA/VoiceOver
// entendait le libellé de la ligne puis RIEN (les glyphes Unicode sont annoncés
// de façon erratique selon le couple lecteur/voix). Pattern « visuellement
// caché » repris tel quel de Sargasses_PROD.jsx:13950 (pas de classe créée).
// Aucun changement visuel : les glyphes restent rendered à l'identique.
const CompareRow=({label,free,pro,ink,lang})=>(
  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",alignItems:"center",borderTop:`1px solid ${ink?"rgba(13,11,20,.12)":"rgba(255,255,255,.04)"}`,padding:"7px 4px",gap:4}}>
    <div style={{color:ink?"rgba(13,11,20,.75)":"rgba(255,255,255,.5)",fontSize:14}}>{label}</div>
    <div style={{textAlign:"center",color:free?(ink?"#15803D":"#22C55E"):(ink?"#B42318":"#E8522A"),fontSize:14}}><span aria-hidden="true">{free?"✓":"✗"}</span><span style={{position:"absolute",width:"1px",height:"1px",overflow:"hidden",clip:"rect(0,0,0,0)",whiteSpace:"nowrap"}}>{_t(lang,free?"inclus":"non inclus",free?"included":"not included",free?"incluido":"no incluido")}</span></div>
    <div style={{textAlign:"center",color:pro?(ink?"#15803D":"#22C55E"):(ink?"#B42318":"#E8522A"),fontSize:14}}><span aria-hidden="true">{pro?"✓":"✗"}</span><span style={{position:"absolute",width:"1px",height:"1px",overflow:"hidden",clip:"rect(0,0,0,0)",whiteSpace:"nowrap"}}>{_t(lang,pro?"inclus":"non inclus",pro?"included":"not included",pro?"incluido":"no incluido")}</span></div>
  </div>
)

// Comparatif Gratuit/Premium — DÉFINITION UNIQUE (TASK-P1-014).
// Une seule source de vérité pour les 4 lignes, réutilisée par CHAQUE surface du
// paywall (PassStorefront, skins classiques, overlay capture) : impossible
// qu'une surface raconte autre chose qu'une autre. Rollback : ?premiumcompare=0.
// Chaque ligne est vérifiée contre le code VIVANT, jamais contre l'envie de vendre.
// AUDIT ADVERSARIAL 2026-12-01 (TASK-P1-014) : 2 preuves citées étaient du CODE
// MORT — recâblées ici sur les fichiers réellement rendus :
// · « Verdict jour » gratuit ✓ : verdict rendu à tous, aucun gate isPremium
//   (WorldMapView.jsx:235 ne gate que la couche prévision ; ChasseDetail
//   ChasseHome.jsx:587 rend verdict/score/fraîcheur sans condition premium).
//   Si données périmées : verdict suspendu pour TOUT LE MONDE (offre honnête).
// · « Prévision 7 jours » gratuit ✗ : J+0 net, J1..J6 floutés dans la fiche
//   réellement montée, BeachSheetComic (Sargasses_PROD.jsx:4757
//   `gated=!isPremium&&i>0`, bouton l.4778, cellules neutres l.4606 — aucune
//   valeur fabriquée). Même gate sur ChasseDetail (ChasseHome.jsx:818).
//   [ancienne preuve BeachSheet.jsx:541/:430 = fichier mort, importé nulle part]
// · « Alerte si ta plage bascule » gratuit ✗ : l'alerte ciblée par plage est
//   RÉSERVÉE aux Premium par le code (send-notifications.cjs:595-597, tag
//   sg_premium) et AUCUN job planifié ne la déclenche : morning-brief.yml ne
//   fait que le brief quotidien (retour anticipé send-notifications.cjs:1025,
//   avant detectChanges l.1031 / sendAllFavoriteAlerts l.1108) ; seuls
//   push-debug.yml --test-fav-alert (manuel) et le journal des envois figé au
//   2026-08-05 (dernier commit du fichier `4759ef67d`) le confirment.
//   ⇒ gratuit ✗ certain ; Premium ✓ = intent
//   design (copie du paywall alignée), LIVRAISON NON CÂBLÉE = BUG-2026-019 (P0).
// · « Détail complet de la plage » gratuit ✓ : le bouton « Fiche complète → »
//   (ChasseHome.jsx:873-875) n'a AUCUNE condition premium — un gratuit ouvre la
//   fiche réelle en un tap. Distinction HONNÊTE à ne pas confondre : le CTA
//   proéminent « VOIR LE DÉTAIL JOUR PAR JOUR » (ChasseHome.jsx:851-853) est
//   bien réservé Premium (`satelliteDecisionCurrent && isPremium && fullDetailOn`),
//   mais c'est un RACCOURCI, pas l'accès : le même `onFull()` reste ouvert à tous
//   via la rangée d'actions. Le seul contenu réservé Premium DANS la fiche = le
//   flou J+1..J+6, déjà couvert par la ligne « Prévision 7 jours » (pas de double
//   facturation de la même promesse). L'ancien ✗ sous-estimait le gratuit
//   (sur-promesse inversée) ⇒ corrigé en ✓.
// SUPPRIMÉ car non honnête : « Historique 30j » (fonctionnalité inexistante —
// aucune vue/export/API dans src/), « Sans pub » (aucune pub servie dans l'app),
// « Prévision 3j » (palier fictif). En mode capture (PAY_CAPTURE_ONLY, ex. Tulum),
// l'offre = « 7 jours premium offerts, email seul » : les 4 lignes restent
// exactes (le pass offert débloque ce que la colonne Premium promet).
// SUPPRIMÉ car non honnête : « Historique 30j » (fonctionnalité inexistante —
// aucune vue/export/API dans src/), « Sans pub » (aucune pub servie dans l'app),
// « Prévision 3j » (palier fictif). En mode capture (PAY_CAPTURE_ONLY, ex. Tulum),
// l'offre = « 7 jours premium offerts, email seul » : les 4 lignes restent
// exactes (le pass offert débloque ce que la colonne Premium promet).
const CompareTable=({lang,ink})=>(
  <div style={{marginTop:12,fontSize:14,color:ink?"rgba(13,11,20,.75)":"rgba(234,247,244,.72)",border:`1px solid ${ink?"rgba(13,11,20,.18)":"rgba(255,255,255,.08)"}`,borderRadius:10,overflow:"hidden"}}>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",textAlign:"center",background:ink?"rgba(13,11,20,.05)":"rgba(255,255,255,.03)"}}>
      <div style={{padding:"8px 4px",color:ink?"rgba(13,11,20,.4)":"rgba(255,255,255,.4)"}}></div>
      <div style={{padding:"8px 4px",fontWeight:600,color:ink?"#5A3A00":"#FFC72C"}}>{_t(lang,"Gratuit","Free","Gratis")}</div>
      <div style={{padding:"8px 4px",fontWeight:600,color:ink?"#0d0b14":"#fff"}}>{_t(lang,"Premium","Premium","Premium")}</div>
    </div>
    <CompareRow lang={lang} ink={ink} label={_t(lang,"Verdict jour","Daily verdict","Veredicto diario")} free={true} pro={true}/>
    <CompareRow lang={lang} ink={ink} label={_t(lang,"Prévision 7 jours","7-day forecast","Pronóstico 7 días")} free={false} pro={true}/>
    <CompareRow lang={lang} ink={ink} label={_t(lang,"Alerte si ta plage bascule","Alert when your beach flips","Alerta si tu playa cambia")} free={false} pro={true}/>
    <CompareRow lang={lang} ink={ink} label={_t(lang,"Détail complet de la plage","Full beach detail","Detalle completo de la playa")} free={true} pro={true}/>
  </div>
)

// Skeleton during prewarm — premium golden-hour shimmer
const PremiumModalSkeleton=()=>(<div style={{display:"flex",flexDirection:"column",gap:16,padding:16}}>
  <div style={{height:14,borderRadius:999,background:"linear-gradient(90deg,rgba(255,199,44,.06) 25%,rgba(255,199,44,.14) 50%,rgba(255,199,44,.06) 75%)",backgroundSize:"200% 100%",animation:"sg-skeleton 1.5s ease-in-out infinite",width:"40%"}}/>
  <div style={{height:28,borderRadius:8,background:"linear-gradient(90deg,rgba(255,255,255,.04) 25%,rgba(255,255,255,.10) 50%,rgba(255,255,255,.04) 75%)",backgroundSize:"200% 100%",animation:"sg-skeleton 1.5s ease-in-out infinite"}}/>
  <div style={{height:14,borderRadius:999,background:"linear-gradient(90deg,rgba(255,255,255,.03) 25%,rgba(255,255,255,.08) 50%,rgba(255,255,255,.03) 75%)",backgroundSize:"200% 100%",animation:"sg-skeleton 1.5s ease-in-out infinite",width:"70%"}}/>
  {[1,2].map(i=>(<div key={i} style={{height:56,borderRadius:14,border:"1px solid rgba(255,255,255,.08)",background:"linear-gradient(90deg,rgba(255,255,255,.03) 25%,rgba(255,255,255,.07) 50%,rgba(255,255,255,.03) 75%)",backgroundSize:"200% 100%",animation:"sg-skeleton 1.5s ease-in-out infinite"}}/>))}
  <div style={{height:48,borderRadius:14,border:"1.5px solid rgba(255,199,44,.25)",background:"linear-gradient(90deg,rgba(255,199,44,.06) 25%,rgba(255,199,44,.12) 50%,rgba(255,199,44,.06) 75%)",backgroundSize:"200% 100%",animation:"sg-skeleton 1.5s ease-in-out infinite"}}/>
</div>)

// ── B2C Pass storefront : les 3 passes de src/lib/pricing.js (trip7 en avant) ──
// Un pass = une durée fixe = un paiement unique, SANS abonnement.
// Le clic pose passCtxRef puis ouvre l'écran de paiement (Mollie/Stripe/PayPal).
// Beacon de segmentation vers Apps Script (même endpoint que src/PassOffer.jsx).
const SEG_URL = "https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec"
function sbeacon(p) { try { const b = JSON.stringify({ type: "analytics_event", e: "sg_pass_seg", p: p || {}, t: Date.now() }); if (typeof navigator !== "undefined" && navigator.sendBeacon) navigator.sendBeacon(SEG_URL, b); else fetch(SEG_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: b }).catch(() => {}) } catch (_) {} }

const PassStorefront = memo(function PassStorefront({ lang = "fr", currency = "eur", source = "unknown", setPayStep, passCtxRef, highlightedKey, sargData = null, onAlready }) {
  const cur = currency === "usd" ? "usd" : "eur"
  const featuredKey = "trip7" // produit mis en avant : pass 7 jours recommandé/présélectionné (2026-12-29)
  // S4 (plan CEO 2026-12-20) : modale directe sans interposition — les 3 durées
  // visibles d'emblée (plus de bouton « autres durées »), trip7 présélectionné,
  // CTA nommant durée + prix dérivés. Baseline modal→CTA 0,54 %, lecture J+7
  // par source/langue. Rollback ?passmore=0 (repli) inchangé.
  const seg = getSegment()
  // Copy A/B : 85 % benefit-first, 15 % control. Override query pour QA/rollback.
  const copyVariant = (() => { try { const assigned = abVariant("pass_copy", ["control", "benefit"], [0.15, 0.85]); const q = typeof window !== "undefined" ? SG_QS() : ""; if (/[?&]passcopy=1(?:&|$)/.test(q)) return "benefit"; if (/[?&]passcopy=0(?:&|$)/.test(q)) return "control"; return assigned } catch (_) { return "control" } })()
  // CRO CTA prix transparent (Variant A) — 50/50 control / price_in_cta. Rollback ?crocta=0.
  const ctaVariant = (() => { try { const q = typeof window !== "undefined" ? SG_QS() : ""; if (/[?&]crocta=0(?:&|$)/.test(q)) return "control"; const assigned = abVariant("cro_cta_price", ["control", "price_in_cta"], [0.5, 0.5]); return assigned } catch (_) { return "control" } })()
  // E1 — CTA spécifique (durée + prix réels) sur TOUTES les cartes pass.
  // ?cta_copy=0 = repli sur l'ancien libellé court (rollback documenté).
  const ctaCopyOff = (() => { try { const q = typeof window !== "undefined" ? SG_QS() : ""; return /[?&]cta_copy=0(?:&|$)/.test(q) } catch (_) { return false } })()
  // E1 analytics (2026-12-31, PR #2261) : prop `cta_copy` sur les events du
  // storefront — 1 = libellé « Débloquer X j — prix » (défaut), 0 = repli
  // legacy (?cta_copy=0). Instrumentation additive, aucun libellé modifié.
  // NB : les contextes featured/deeplink/stale et l'A/B cro_cta_price
  // affichent aussi durée+prix sous ?cta_copy=0 — le prop porte l'état du
  // flag E1 (bras de l'expérience), pas le libellé exact de chaque carte.
  const ctaCopyArm = ctaCopyOff ? 0 : 1
  const money = (c) => formatCents(c, cur, lang)
  // ── V2 (2026-11-28) : dérivés UNIQUEMENT de src/lib/pricing.js ─────────────
  // €/jour et économie chiffrée ne sont JAMAIS écrits en dur : si la grille
  // serveur change, l'affichage suit (prix inchangés ici, miroir du serveur).
  // Snapshot de la query d'entrée (src/main.jsx) : il survit au replaceState
  // des deep-links (?paywall=1 → URL nue), sinon le rollback ?passui=0 serait
  // lu APRÈS nettoyage et donc ignoré sans trace.
  const passUIV2=(()=>{try{const q=SG_QS();return !/[?&]passui=0(?:&|$)/.test(q)}catch(_){return true}})()
  // SARG-PAYWALL-VARIANT-A-20261212 : VARIANTE A « L'essentiel » (choix
  // fondateur) — une offre en avant, les 2 autres durées VISIBLES mais
  // discrètes (plus de repli par défaut). Aucun prix, CTA, tracking ni checkout
  // modifié : les mêmes cartes se rendent, simplement visibles.
  // Rollback : ?passmore=0 replie les autres durées (ancien affichage V2) ;
  // ?passui=0 = V1 classique. NB : PR #1722 (draft, non mergée) faisait
  // l'inverse (repli + ouverture sur ?pass=) ; cette variante la supersède.
  const otherPassKeys=PASS_KEYS.filter(k=>k!==featuredKey)
  // Ordre modale uniquement : recommandé 7 jours d'abord, puis 30 jours/saison.
  // PASS_KEYS (pricing.js) reste inchangé pour les autres surfaces.
  const orderedPassKeys=[featuredKey,...otherPassKeys]
  const [showOtherPasses]=useState(()=>{try{return !/[?&]passmore=0(?:&|$)/.test(SG_QS())}catch(_){return true}})
  // ── Réponse honnête « observation en retard » (SG-CRO-PAYWALL-003) ─────────
  // Le modal s'ouvre AUSSI depuis la carte monde quand l'observation satellite
  // est en retard (source `map_stale_offer` — mesure live 2026-12-02 : 640
  // ouvertures pour 5 CTA = 0,79 %, contre 7,4 % depuis une fiche plage).
  // L'utilisateur demande « quand reviennent mes prévisions ? » et tombait sur
  // une liste de prix muette = 33 % des ouvertures du paywall sans réponse.
  // On répond à SA question avec l'état RÉEL (même seuil 12 h et même
  // vocabulaire que le bandeau de la carte) puis l'offre réelle (prévision
  // 7 jours, ligne auditée TASK-P1-014). Aucune date de retour inventée,
  // aucune urgence, aucun prix ajouté, aucune promesse non vérifiée.
  // Le pass n'accélère PAS le satellite — c'est écrit, pas masqué.
  // Rollback : ?pwstale=0.
  const pwStale=(()=>{try{return !/[?&]pwstale=0(?:&|$)/.test(SG_QS())}catch(_){return true}})()
  const satAge=(()=>{try{return satelliteAgeHours(sargData)}catch(_){return null}})()
  // Âge RÉEL ≥ 12 h = exactement la condition du bandeau carte et de la fiche
  // (worldMapFreshness / BeachSheetComic : décision courante seulement < 12 h).
  // 2026-12-16 (SARG-PE2027-D5) : généralisé à TOUTES les entrées, pas
  // seulement `map_stale_offer` — la fiche suspend ses prévisions à 12 h, le
  // paywall doit le dire au même seuil quelle que soit la porte d'entrée, sinon
  // il promet « Prévision 7 jours ✓ » pendant que la fiche affiche « suspendues ».
  // Si la donnée est repartie entre-temps, le bloc ne s'affiche plus — jamais
  // de statut figé.
  const datedCtx=pwStale&&satAge!=null&&satAge>=12&&satAge<36
  const staleCtx=pwStale&&satAge!=null&&satAge>=36 // suspension seulement >=36h
  // Front deeplink (2026-12-22) : baseline 7 j source `deeplink` (?paywall=1
  // sans utm_source, liens directs/partages) = 217 ouvertures -> 3 clics CTA
  // (1,4 %). Ce visiteur atterrit A FROID sur la modale, sans plage ni contexte :
  // titre generique + premiere ligne = age de l'observation. On lui donne le
  // recit + la valeur concrete d'abord, honnetete datee conservee (12-36 h
  // date, >=36 h suspendu, jamais de verdict actuel promis). Gate strictement
  // source deeplink* : map_stale_offer / value_moment_verdict / autres sources
  // rendent a l'identique. Rollback ?pwdeeplink=0.
  const deeplinkCtx=(()=>{try{return !/[?&]pwdeeplink=0(?:&|$)/.test(SG_QS())&&/^deeplink(_|$)/.test(String(source||""))}catch(_){return false}})()
  // SARG-ACQUISITION-CONVERSION-20261213-01 : la réponse honnête « donnée en
  // retard » ne s'interpose plus entre l'entrée et l'offre. Mesure Supabase
  // 14 j : source map_stale_offer = 1 223 ouvertures du paywall → 1 clic CTA
  // (0,08 %), alors que les entrées intentionnelles convertissent à 15-20 %
  // avec le MÊME storefront. Le clic « Voir l'offre » doit atterrir sur
  // l'offre ; l'explication complète reste sur la MÊME surface, juste après
  // les passes. Rollback : ?pwstaleorder=0 (ancienne position), ?pwstale=0
  // (bloc masqué). Aucun prix, offre, checkout ni événement modifié.
  const staleAnswerAbove=(()=>{try{return /[?&]pwstaleorder=0(?:&|$)/.test(SG_QS())}catch(_){return false}})()
  // Dernière observation RÉELLE (jamais de date fabriquée) — même formateur que
  // WorldMapView pour que carte et modal affichent la même mesure.
  const lastObsLine=(()=>{
    try{
      if(!staleCtx&&!datedCtx)return null
      const sat=sargData?.erddapTimestamp
      if(!sat)return null
      return _t(lang,
        `Dernière observation satellite : ${formatObservationTimestamp(sat,"fr")}`,
        `Last satellite observation: ${formatObservationTimestamp(sat,"en")}`,
        `Última observación satelital: ${formatObservationTimestamp(sat,"es")}`)
    }catch(_){return null}
  })()
  // Prochaine mesure attendue (meme libelle honnete que la fiche plage) :
  // date d'observation J+1, publiee apres traitement, sans heure garantie.
  const nextObsLine=(()=>{try{return (staleCtx||datedCtx)?nextObservationLine(sargData,lang):null}catch(_){return null}})()
  const pdCents=(k)=>passEffectiveCents(k,cur)/100/PASS_DAYS[k]
  // Une seule recommandation affichée (pass 7 jours) ; le €/jour reste un calcul.
  // Économie vs le pass juste en dessous (arithmétique exacte, et vérifiable
  // à l'écran : les deux €/jour sont affichés côte à côte).
  const REF_BELOW={p30:"trip7",season:"p30"}
  const savingEur=(k)=>{const r=REF_BELOW[k];if(!r)return null;const v=pdCents(r)*PASS_DAYS[k]-passEffectiveCents(k,cur)/100;return v>0.005?v:null}
  // €/jour TOUJOURS attribué à son pass (« 0,50 €/jour · pass 30 jours ») :
  // un €/jour orphelin se comparait à celui d'un autre pass comme s'ils
  // parlaient du même produit (défaut mesuré 2026-12-16). Implémentation
  // unique dans src/lib/pricing.js, dérivée des prix réels, jamais en dur.
  const perDayLabel=(cents,days)=>perDayPassLabel(cents,days,cur,lang)
  // Unités de durée incassables : « Prévision 7 j » ne doit JAMAIS se couper
  // en « Prévision 7 » / « j » seul sur la ligne (défaut mesuré sur la carte
  // 30 j à 390×844). Espace insécable entre le nombre et son unité.
  const nbUnit=(s)=>String(s).replace(/(\d)\s+(j|d|jours?|days?|d[ií]as?)\b/gi,"$1 $2")
  // Exposition du storefront : sg_pass_offer_view + sbeacon view (mesure d'impression).
  useEffect(() => {
    try { sbeacon({ stage: "view", segment: seg, model: "oneprice", pass: featuredKey, copy_variant: copyVariant, cta_copy: ctaCopyArm }) } catch (_) {}
    try { track("sg_pass_offer_view", { segment: seg, model: "oneprice", pass: featuredKey, cents: passEffectiveCents(featuredKey, cur), copy_variant: copyVariant, cta_copy: ctaCopyArm }) } catch (_) {}
  }, [])
  // A1 — capture email AVANT le CTA pass (surface par défaut) : l'user peut
  // laisser son email sans choisir de pass → lead enrôlé (submitLead
  // "paywall_lead") + panier abandonné armé, même sans achat. Dédup par email
  // via sg_email ; le checkout pré-remplit depuis ce même localStorage.
  const paywallEmailRef=useRef(null)
  const paywallEmailDebounceRef=useRef(null)
  const paywallEmailCapturedRef=useRef("")
  const capturePaywallEmail=useCallback(()=>{
    try{
      const email=(paywallEmailRef.current?.value||"").trim()
      if(!email||!email.includes("@")||!email.includes("."))return
      if(paywallEmailCapturedRef.current===email)return
      paywallEmailCapturedRef.current=email
      try{localStorage.setItem("sg_email",email)}catch(_){}
      try{submitLead(email,"paywall_lead")}catch(_){}
      try{localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email,ts:Date.now()}))}catch(_){}
      // Mesure : submitLead(email,"paywall_lead") émet déjà sg_email_submit avec
      // source=paywall_lead (Supabase + Apps Script) — aucun event sg_paywall_*
      // nouveau (contrat funnel : tests/unit/paywall-stale-answer.test.cjs).
    }catch(_){}
  },[source])
  const onPaywallEmailInput=useCallback(()=>{
    clearTimeout(paywallEmailDebounceRef.current)
    paywallEmailDebounceRef.current=setTimeout(()=>{capturePaywallEmail()},800)
  },[capturePaywallEmail])
  const paywallEmailBlock=(
    <div style={{margin:"0 0 12px"}}>
      <input ref={paywallEmailRef} type="email" inputMode="email" autoComplete="email"
        onBlur={capturePaywallEmail} onChange={onPaywallEmailInput}
        defaultValue={typeof localStorage!=="undefined"?(localStorage.getItem("sg_email")||""):""}
        placeholder={_t(lang,"ton@email.com","you@email.com","tu@email.com")}
        aria-label={_t(lang,"Ton email — on te prévient si ça change","Your email — we'll ping you if it changes","Tu email — te avisamos si cambia")}
        style={{width:"100%",boxSizing:"border-box",padding:"13px 14px",borderRadius:12,
          fontSize:16,fontFamily:"inherit",outline:"none",
          border:"1px solid rgba(255,255,255,.16)",background:"#13261F",color:"#e6edf3"}}/>
      <div style={{fontSize:12,color:"rgba(255,255,255,.4)",marginTop:6}}>
        {_t(lang,"Laisse ton email — on te prévient si tes plages changent, même sans payer.","Leave your email — we'll ping you when your beaches change, even without paying.","Deja tu email — te avisamos si cambian tus playas, aunque no pagues.")}
      </div>
    </div>
  )
  const onBuy = (key) => {
    const base = passBaseCents(key, cur)
    const eff = passEffectiveCents(key, cur)
    const days = PASS_DAYS[key] || 30
    passCtxRef.current = { pass: key, cents: base, eff, days, cur }
    try { sbeacon({ stage: "cta", segment: seg, pass: key, cents: eff, base_cents: base, copy_variant: copyVariant, cta_copy: ctaCopyArm }) } catch (_) {}
    // UNE seule émission sg_pass_cta par clic, avec l'attribution COMPLÈTE
    // (copy_variant + segment + source + bras E1 cta_copy). Jamais de doublon depuis PremiumModal.
    try { track("sg_pass_cta", { pass: key, cents: eff, base_cents: base, segment: seg, copy_variant: copyVariant, cta_variant: ctaVariant, cta_copy: ctaCopyArm, source, onsite: 1, method: "card" }) } catch (_) {}
    try { track("CTA_click", { livemode: true, correlation_id: (typeof crypto !== "undefined" && crypto.randomUUID && crypto.randomUUID()) || String(Date.now()), pass: key }) } catch (_) {}
    try { localStorage.setItem("sg_checkout_abandoned", JSON.stringify({ email: localStorage.getItem("sg_email") || "", ts: Date.now() })) } catch (_) {}
    setPayStep(true)
  }
  // Lien discret Pro (2026-12-08, décision coordinateur) : le Pro B2B vit sur
  // /pro/pricing/ (79 €/mois ou 690 €/an ; 89 $/mois ou 790 $/an en USD).
  // AUCUN checkout Pro dans le modal — simple lien vers la page de tarifs.
  const proHref=lang==="en"?"/pro/en/pricing/":lang==="es"?"/pro/es/pricing/":"/pro/pricing/"
  const proLink=(
    <a href={proHref} target="_blank" rel="noopener noreferrer" onClick={()=>{try{track("sg_b2b_open",{source:source||"unknown",from:"pass_storefront_pro"})}catch(_){}}}
      style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:44,margin:"4px 0 0",padding:"10px 6px",fontSize:14,fontWeight:700,color:"rgba(234,247,244,.75)",textDecoration:"underline",textUnderlineOffset:3,lineHeight:1.35}}>
      {cur==="usd"
        ?_t(lang,"Hôtel ou pro ? Pro : 89 $/mois ou 790 $/an →","Hotel or pro? Pro: $89/mo or $790/yr →","¿Hotel o pro? Pro: 89 $/mes o 790 $/año →")
        :_t(lang,"Hôtel ou pro ? Pro : 79 €/mois ou 690 €/an →","Hotel or pro? Pro: €79/mo or €690/yr →","¿Hotel o pro? Pro: 79 €/mes o 690 €/año →")}
    </a>
  )
  // Récupération d'un pass existant (2026-12-08) : le storefront est la vue
  // par défaut du modal — sans ce lien, un détenteur de pass n'avait aucun
  // moyen de retrouver son accès depuis l'écran principal.
  const alreadyLink=onAlready&&(
    <button type="button" onClick={onAlready}
      style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:44,margin:"0 auto",padding:"10px 6px",background:"none",border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:14,fontWeight:700,color:"rgba(234,247,244,.75)",textDecoration:"underline",textUnderlineOffset:3,lineHeight:1.35}}>
      {_t(lang,"J'ai déjà un pass","I already have a pass","Ya tengo un pase")}
    </button>
  )
  // ROLLBACK documenté (contrat AGENTS.md) : ?passui=0 sert la mise en page
  // d'origine, conservée intacte ci-dessous.
  if (!passUIV2) return (
    <section className="sg-pass-storefront" style={{ marginBottom: 22, color: "#e6edf3" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#FFC72C", display: "inline-block" }} />
        <h2 style={{ font: "800 20px/1.1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: "-.01em", color: "#fff", margin: 0 }}>
          {_t(lang, "Choisis ton pass", "Choose your pass", "Elige tu pase")}
        </h2>
      </div>
      {paywallEmailBlock}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
        {orderedPassKeys.map((key) => {
          const base = passBaseCents(key, cur)
          const eff = passEffectiveCents(key, cur)
          const days = PASS_DAYS[key] || 30
          const copy = passCopy(key, lang)
          const featured = key === featuredKey
          const highlighted = Boolean(highlightedKey) && highlightedKey === key && !featured
          const price = money(eff)
          return (
            <div key={key} style={{
              position: "relative", borderRadius: 16, padding: "15px 13px 17px",
              background: featured ? "linear-gradient(165deg,rgba(255,199,44,.15),rgba(255,199,44,.04))" : "rgba(255,255,255,.04)",
              border: featured ? "2px solid #FFC72C" : "1px solid rgba(255,255,255,.09)",
              boxShadow: featured ? "0 8px 28px rgba(255,199,44,.13),inset 0 0 0 1px rgba(255,199,44,.10)" : "0 4px 14px rgba(0,0,0,.22)",
              display: "flex", flexDirection: "column", gap: 7, minHeight: 300
            }}>
              {featured && (
                <span style={{ position: "absolute", top: 10, left: 12, zIndex: 2, font: "700 11px/1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: ".08em", textTransform: "uppercase", color: "#FFC72C", background: "rgba(13,11,20,.72)", padding: "3px 8px", borderRadius: 999, border: "1px solid rgba(255,199,44,.35)" }}>
                  {_t(lang, "Le plus populaire", "Most popular", "Más popular")}
                </span>
              )}
              <h3 style={{ margin: "0 0 5px", font: "800 16px/1.15 'Bricolage Grotesque',system-ui,sans-serif", color: "#fff", letterSpacing: "-.005em" }}>{copy.title}</h3>
              <p style={{ margin: "0 0 9px", fontSize: 12.5, lineHeight: 1.4, color: "rgba(234,247,244,.62)" }}>{copy.sub}</p>
              <div className="anton" style={{ fontSize: 30, lineHeight: 1, color: "#FFC72C", marginBottom: 3, letterSpacing: "-.01em" }}>{price}</div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "rgba(234,247,244,.6)", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 10 }}>{copy.days}</div>
              <button onClick={() => onBuy(key)} style={{
                width: "100%", cursor: "pointer", fontFamily: "inherit",
                font: "800 14px/1 'Bricolage Grotesque',system-ui,sans-serif", borderRadius: 12, padding: "12px",
                background: highlighted ? "linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317)" : "linear-gradient(180deg,#0B2230,#08251F)",
                color: highlighted ? "#0D0D0D" : "#fff", boxShadow: highlighted ? "0 2px 0 0 rgba(0,0,0,.20)" : "1px 1px 0 rgba(255,255,255,.09)",
                border: highlighted ? "none" : "1px solid rgba(255,255,255,.12)"
              }}>
                {ctaCopyOff
                  ? _t(lang, "Débloquer →", "Unlock →", "Desbloquear →")
                  : _t(lang, `Débloquer ${days} j — ${price} →`, `Unlock ${days} d — ${price} →`, `Desbloquear ${days} d — ${price} →`)}
              </button>
              <div style={{ marginTop: "auto", fontSize: 12, color: "rgba(234,247,244,.6)", lineHeight: 1.4 }}>
                {_t(lang, "Paiement unique · sans engagement", "One-time · no commitment", "Pago único · sin compromiso")}
              </div>
            </div>
          )
        })}
      </div>
      <p style={{ fontSize: 12, opacity: .55, margin: "9px 0 0", textAlign: "center" }}>
        {_t(lang, "Mollie · paiement sécurisé · accès immédiat", "Mollie · secure payment · instant access", "Mollie · pago seguro · acceso inmediato")}
      </p>
      {proLink}
      {alreadyLink}
    </section>
  )
  // ── V2 ────────────────────────────────────────────────────────────────────
  // Objectif fondateur : « checkout plus beau / plus convertissant », SANS
  // toucher à l'argent. Prix, API, webhooks, passCtxRef et tracking sont
  // STRICTEMENT identiques à la version d'origine ci-dessus.
  // 1. la promesse est lue AVANT les prix (l'œil tombait sur 3 colonnes de
  //    chiffres sans savoir ce qu'on achetait) ;
  // 2. chaque pass affiche son €/jour (calculé) → comparaison immédiate ;
  // 3. l'économie du pass mis en avant est chiffrée et vérifiable à l'écran ;
  // 4. les 3 cartes disent enfin des choses différentes (sub + €/jour +
  //    usage) au lieu de répéter « Toutes les plages » ;
  // 5. la réassurance est UNE ligne lisible (+ preuve tiers consultable),
  //    pas 3 lignes grises 10,5 px répétées sous chaque bouton ;
  // 6. a11y : 3 CTA au nom accessible identique = piège lecteur d'écran →
  //    aria-label distinct par pass ; cibles tactiles ≥ 44 px ;
  // 7. mobile : carte mise en avant + 2 lignes compactes → les 3 passes
  //    tiennent dans le premier écran (390×844), la Saison n'est plus sous
  //    le pli.
  const trustRow = (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "4px 10px", margin: "12px 0 0", fontSize: 14, fontWeight: 700, lineHeight: 1.5, color: "rgba(234,247,244,.72)" }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="4" y="10" width="16" height="10" rx="2" stroke="rgba(124,224,176,.9)" strokeWidth="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="rgba(124,224,176,.9)" strokeWidth="2" />
        </svg>
        {PAY_LABEL}
      </span>
      <span aria-hidden="true">·</span>
      <span>{_t(lang, "Paiement unique", "One-time payment", "Pago único")}</span>
      <span aria-hidden="true">·</span>
      <span>{_t(lang, "Accès immédiat", "Instant access", "Acceso inmediato")}</span>
      <span aria-hidden="true">·</span>
      <span>{_t(lang, "Sans engagement", "No commitment", "Sin compromiso")}</span>
    </div>
  )
  // Réponse à la question réelle de l'entrée « donnée en retard » (cf.
  // staleCtx plus haut) : état RÉEL de l'observation + date réelle + ce que
  // le pass fait VRAIMENT (auditable, CompareTable TASK-P1-014). Rendu par
  // défaut APRÈS les passes (l'entrée a déjà vu l'état sur la carte) ; en
  // ancienne position avec ?pwstaleorder=0. Rollback global : ?pwstale=0.
  const staleAnswer = (staleCtx||datedCtx) && (
    <div data-testid="pass-stale-answer" style={{
      margin: "0 0 11px", padding: "9px 11px", borderRadius: 12, textAlign: "left",
      background: "rgba(255,199,44,.07)", border: "1px solid rgba(255,199,44,.30)",
      display: "flex", flexDirection: "column", gap: 5,
    }}>
      <span data-testid="pass-stale-answer-status" style={{
        font: "800 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color: "#FFD27A",
      }}>
        {"⏳ "}{(satAge != null && satAge >= 12 && satAge < 36)
          ? _t(lang,
            "Dernière mesure satellite datée — verdict daté, pas en retard. La prochaine mesure satellite fait foi.",
            "Latest satellite reading is dated — dated verdict, not delayed. The next satellite reading decides.",
            "Última medición satelital fechada — veredicto fechado, sin retraso. Decide la próxima medición satelital.")
          : _t(lang,
            "Observation satellite en retard ou en cours de vérification — verdicts et prévisions suspendus. Aucune date de retour n'est annoncée : la prochaine mesure satellite fait foi.",
            "Satellite observation delayed or being verified — verdicts and forecasts are paused. No return date is announced: the next satellite reading decides.",
            "Observación satelital atrasada o en verificación — veredictos y pronósticos suspendidos. No se anuncia fecha de regreso: decide la próxima medición satelital.")}
      </span>
      {lastObsLine && (
        <span data-testid="pass-stale-answer-last" style={{
          font: "700 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color: "rgba(234,247,244,.68)",
        }}>{lastObsLine}</span>
      )}
      {nextObsLine && (
        <span data-testid="pass-stale-answer-next" style={{
          font: "700 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color: "rgba(234,247,244,.68)",
        }}>{nextObsLine}</span>
      )}
      <span data-testid="pass-stale-answer-offer" style={{
        font: "700 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color: "rgba(234,247,244,.78)",
      }}>
        {_t(lang,
          "Le pass n'accélère pas le satellite : il débloque la prévision 7 jours de toutes les plages, à chaque mesure publiée pendant sa durée.",
          "A pass doesn't speed up the satellite: it unlocks the 7-day forecast for all beaches, on every measurement published while it is valid.",
          "El pase no acelera el satélite: desbloquea el pronóstico de 7 días de todas las playas, en cada medición publicada mientras siga vigente.")}
      </span>
    </div>
  )
  return (
    <section className="sg-pass-storefront" style={{ marginBottom: 18, color: "#e6edf3" }}>
      {/* Revue 2026-12-22 (mobile 390x844) : le CTA Saison etait coupe/sous le
          pli (Miami y=804-852, MQ hors 1er ecran) — les 3 passes doivent tenir
          sans scroll. Compaction presentation seulement (<=767 px) : panneau,
          sous-titre, liste datee, cartes et CTA resserres, badge recommandation
          sur une ligne. Texte, prix, aria et checkout inchanges ; plancher
          texte 14 px et cibles >= 44 px conserves. */}
      <style>{`@media (max-width:767px){
        .sg-modal-panel{padding:12px 16px 14px!important}
        .sg-pass-storefront{margin-bottom:10px!important}
        .sg-pass-subtitle{font-size:14px!important;line-height:1.35!important;margin-bottom:6px!important}
        .sg-pass-unlocks{gap:2px!important;line-height:1.3!important;margin-bottom:6px!important}
        .sg-pass-cards{gap:6px!important}
        .sg-pass-featured{padding:9px 11px 10px!important}
        .sg-pass-badge{white-space:nowrap;letter-spacing:.02em!important;padding:4px 8px!important}
        .sg-pass-featured-title{margin:4px 0 1px!important}
        .sg-pass-perday{margin-top:2px!important}
        .sg-pass-save{margin-top:4px!important}
        .sg-pass-cta-wrap{margin-top:6px!important}
        .sg-pass-secondary{padding:7px 10px!important;flex-wrap:wrap}
        .sg-pass-cta{max-width:100%;white-space:normal!important}
        .sg-pass-sub{line-height:1.3!important}
        .sg-pass-cta{padding:11px 12px!important;font-size:15px!important}
        /* Funnel : le bouton « Payer » reste visible sans scroll sur mobile
           (baseline modal→CTA 2,03 %, frottement = bouton sous le pli sur 390 px).
           Sticky bottom + padding-bottom sur le conteneur pour ne pas cacher le
           contenu quand l'écran est court. Rollback : supprimer ces deux règles
           et le className sg-pay-sticky. */
        .sg-pay-sticky{position:sticky!important;bottom:12px!important;z-index:30!important;width:100%!important}
        .sg-pay-sticky-wrap{padding-bottom:86px!important}
      }`}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 5 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#FFC72C", display: "inline-block" }} />
        <h2 style={{ font: "800 20px/1.1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: "-.01em", color: "#fff", margin: 0 }}>
          {deeplinkCtx
            ? _t(lang, "Ta plage, 7 jours d'avance", "Your beach, 7 days ahead", "Tu playa, 7 días por delante")
            : _t(lang, "Choisis ton pass", "Choose your pass", "Elige tu pase")}
        </h2>
      </div>
      {/* Sous-titre daté en contexte périmé (baseline 2026-12-19 : source
          map_stale_offer = 75 % des ouvertures, modal→CTA 0,45 %). Une ligne
          au point de décision : âge réel assumé + valeur du pass pour la
          suite ; le bloc staleAnswer détaillé reste après les passes.
          Frais (< 12 h) = sous-titre historique inchangé. Rollback ?pwstale=0. */}
      {deeplinkCtx ? (
      <p className="sg-pass-subtitle" data-testid="pass-deeplink-value" style={{ margin: "0 0 8px", fontSize: 15, lineHeight: 1.4, color: "rgba(234,247,244,.68)" }}>
        {datedCtx
          ? _t(lang,
              `Le Veilleur débloque la prévision 7 jours de toutes les plages + l'alerte si ta plage bascule. Dernière mesure il y a ${Math.floor(satAge)} h — verdict daté, pas en direct. Prix fixe, sans abonnement.`,
              `The Watchman unlocks the 7-day forecast for all beaches + an alert if your beach flips. Last reading ${Math.floor(satAge)}h ago — dated verdict, not live. Fixed price, no subscription.`,
              `El Vigía desbloquea el pronóstico de 7 días de todas las playas + la alerta si tu playa cambia. Última medición hace ${Math.floor(satAge)} h — veredicto fechado, no en directo. Precio fijo, sin suscripción.`)
          : staleCtx
          ? _t(lang,
              `Dernière mesure il y a ${Math.floor(satAge)} h : verdicts suspendus, aucun verdict actuel à vendre. Le pass prépare la suite — prévision 7 jours dès la prochaine mesure publiée + alerte si ta plage bascule. Prix fixe, sans abonnement.`,
              `Last reading ${Math.floor(satAge)}h ago: verdicts paused, no current verdict to sell. The pass is for what comes next — the 7-day forecast as soon as the next reading is published + an alert if your beach flips. Fixed price, no subscription.`,
              `Última medición hace ${Math.floor(satAge)} h: veredictos suspendidos, sin veredicto actual que vender. El pase es para lo que viene — pronóstico de 7 días en cuanto se publique la próxima medición + alerta si tu playa cambia. Precio fijo, sin suscripción.`)
          : _t(lang,
              "Le Veilleur débloque la prévision 7 jours de toutes les plages + l'alerte si ta plage bascule, dès l'accès ouvert. Prix fixe, sans abonnement.",
              "The Watchman unlocks the 7-day forecast for all beaches + an alert if your beach flips, as soon as access opens. Fixed price, no subscription.",
              "El Vigía desbloquea el pronóstico de 7 días de todas las playas + la alerta si tu playa cambia, en cuanto se abra el acceso. Precio fijo, sin suscripción.")}
      </p>
      ) : (
      <p className="sg-pass-subtitle" data-testid="pass-storefront-subtitle" style={{ margin: "0 0 8px", fontSize: 15, lineHeight: 1.4, color: "rgba(234,247,244,.68)" }}>
        {datedCtx
          ? _t(lang,
              `Observation il y a ${Math.floor(satAge)} h : verdict et prévision 7 jours datés, pas en direct. Le pass les débloque dès maintenant, avec alerte si ta plage bascule. Prix fixe, sans abonnement.`,
              `Observation ${Math.floor(satAge)}h ago: dated verdict and 7-day forecast, not live. The pass unlocks them now, with an alert if your beach flips. Fixed price, no subscription.`,
              `Observación hace ${Math.floor(satAge)} h: veredicto y pronóstico de 7 días fechados, no en directo. El pase los desbloquea ahora, con alerta si tu playa cambia. Precio fijo, sin suscripción.`)
          : staleCtx
          ? _t(lang,
              `Observation il y a ${Math.floor(satAge)} h : aucun verdict actuel à vendre. Le pass prépare la suite — prévision 7 jours dès la prochaine mesure publiée et alerte si ta plage bascule. Prix fixe, sans abonnement.`,
              `Observation ${Math.floor(satAge)}h ago: no current verdict to sell. The pass is for what comes next — the 7-day forecast as soon as the next reading is published, and an alert if your beach flips. Fixed price, no subscription.`,
              `Observación hace ${Math.floor(satAge)} h: sin veredicto actual que vender. El pase es para lo que viene — pronóstico de 7 días en cuanto se publique la próxima medición y alerta si tu playa cambia. Precio fijo, sin suscripción.`)
          : _t(lang, "Un prix fixe pour une durée fixe. Pas d'abonnement, rien qui se renouvelle.", "One fixed price for a fixed duration. No subscription, nothing renews.", "Un precio fijo por una duración fija. Sin suscripción, nada se renueva.")}
      </p>
      )}
      {/* Ancienne position (rollback ?pwstaleorder=0) : la réponse avant les
          prix. Par défaut l'offre passe d'abord
          (SARG-ACQUISITION-CONVERSION-20261213-01). */}
      {/* Cycle fuite stale (2026-12-21, baseline modal→CTA map_stale_offer
          0,45 %) : ce que le pass débloque CONCRÈTEMENT, au point de décision
          et avant les prix — uniquement les 2 lignes auditées CompareTable
          (prévision 7 jours, alerte bascule) + accès immédiat déjà promis par
          trustRow. Aucune promesse nouvelle, aucune urgence. Rollback
          ?pwstale=0 (staleCtx faux = sous-titre, liste et libellé CTA
          historiques). */}
      {/* 2026-12-22 (front map_stale_offer, baseline 7 j : 1 091 ouvertures
          → 6 CTA = 0,55 %) : la liste de valeur n'existait qu'à ≥ 36 h,
          alors que le moment DATÉ 12-36 h est le régime normal (mesuré live
          31 h : unlocks absent, CTA secondaires sans durée). Même liste
          auditée en contexte daté, 1re ligne adaptée : la prévision datée
          est débloquée dès maintenant, jamais présentée en direct.
          Rollback ?pwstale=0 inchangé. */}
      {(datedCtx || staleCtx) && (
        <ul className="sg-pass-unlocks" data-testid="pass-stale-unlocks" style={{ margin: "0 0 8px", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 3, fontSize: 14, fontWeight: 700, lineHeight: 1.35, color: "rgba(234,247,244,.82)" }}>
          <li>{"✓ "}{datedCtx
            ? _t(lang, "Le Veilleur te montre la prévision 7 jours datée de toutes les plages, dès maintenant", "The Watcher shows you the dated 7-day forecast for all beaches, right now", "El Vigía te muestra el pronóstico fechado de 7 días de todas las playas, ahora mismo")
            : _t(lang, "Prévision 7 jours de toutes les plages, dès la prochaine mesure publiée", "7-day forecast for all beaches, from the next published reading", "Pronóstico de 7 días de todas las playas, desde la próxima medición publicada")}</li>
          <li>{"✓ "}{_t(lang, "Alerte si ta plage bascule pendant la durée du pass", "Alert if your beach flips while your pass is valid", "Alerta si tu playa cambia mientras dure tu pase")}</li>
          <li>{"✓ "}{_t(lang, "Accès immédiat après paiement, rien qui se renouvelle", "Instant access after payment, nothing renews", "Acceso inmediato tras el pago, nada se renueva")}</li>
        </ul>
      )}
      {staleAnswerAbove && staleAnswer}
      {/* 2026-12-21 : les 3 durées visibles d'un coup en 390 px (friction
          prouvée, baseline modal→CTA 0,54 %) — espacements resserrés, CTA
          secondaires courts, panneau 92vh. Prix/durées/aria inchangés. */}
      {paywallEmailBlock}
      <div className="sg-pass-cards" style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        {orderedPassKeys.map((key) => {
          const base = passBaseCents(key, cur)
          const eff = passEffectiveCents(key, cur)
          const days = PASS_DAYS[key] || 30
          const copy = passCopy(key, lang)
          const featured = key === featuredKey
          const highlighted = Boolean(highlightedKey) && highlightedKey === key && !featured
          const price = money(eff)
          const perDay = perDayLabel(eff, days)
          const save = savingEur(key)
          const refDays = REF_BELOW[key] ? PASS_DAYS[REF_BELOW[key]] : null
          const aria = _t(lang, `Débloquer ${copy.title} — ${price}`, `Unlock ${copy.title} — ${price}`, `Desbloquear ${copy.title} — ${price}`)
          {/* CTA : contrôle garde le libellé actuel ; Variant A (prix transparent)
              ajoute systématiquement la durée + le prix dans le libellé. */}
          const ctaLabel = (() => {
            const forceDuration = ctaVariant === "price_in_cta"
            if ((datedCtx || staleCtx) && featured) {
              return _t(lang, `${days} jours + alerte — ${price} →`, `${days} days + alert — ${price} →`, `${days} días + alerta — ${price} →`)
            }
            if (featured) {
              return _t(lang, `Débloquer ${days} jours — ${price} →`, `Unlock ${days} days — ${price} →`, `Desbloquear ${days} días — ${price} →`)
            }
            if (deeplinkCtx) {
              return _t(lang, `Débloquer ${days} j — ${price} →`, `Unlock ${days} d — ${price} →`, `Desbloquear ${days} d — ${price} →`)
            }
            if (datedCtx || staleCtx) {
              return _t(lang, `${days} jours — ${price} →`, `${days} days — ${price} →`, `${days} días — ${price} →`)
            }
            if (forceDuration||!ctaCopyOff) {
              return _t(lang, `Débloquer ${days} j — ${price} →`, `Unlock ${days} d — ${price} →`, `Desbloquear ${days} d — ${price} →`)
            }
            return _t(lang, `Débloquer — ${price} →`, `Unlock — ${price} →`, `Desbloquear — ${price} →`)
          })()
          const cta = (
            <button className="sg-pass-cta" onClick={() => onBuy(key)} aria-label={aria} data-pass={key} style={{
              cursor: "pointer", fontFamily: "inherit", minHeight: 44,
              font: "800 16px/1 'Bricolage Grotesque',system-ui,sans-serif", borderRadius: 12, padding: "13px 18px",
              background: (highlighted || featured) ? "linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317)" : "linear-gradient(180deg,#1A5852,#3fd07f)",
              color: (highlighted || featured) ? "#0D0D0D" : "#fff",
              boxShadow: (highlighted || featured) ? "0 3px 0 0 rgba(0,0,0,.30),0 8px 20px rgba(232,168,0,.22)" : "1px 1px 0 rgba(255,255,255,.09)",
              border: (highlighted || featured) ? "none" : "1px solid rgba(255,255,255,.14)",
              ...(deeplinkCtx && !featured ? { padding: "13px 12px", font: "800 15px/1 'Bricolage Grotesque',system-ui,sans-serif", whiteSpace: "nowrap" } : {})
            }}>
              {ctaLabel}
            </button>
          )
          if (featured) return (
            <div key={key} className="sg-pass-featured" data-pass={key} data-preselected="true" style={{
              position: "relative", borderRadius: 18, padding: "11px 12px 12px",
              background: "linear-gradient(165deg,rgba(255,199,44,.16),rgba(255,199,44,.03) 62%,transparent)",
              border: "2px solid #FFC72C",
              boxShadow: "0 6px 0 0 rgba(0,0,0,.28),0 16px 40px rgba(232,168,0,.16),inset 0 0 0 1px rgba(255,228,122,.14)"
            }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  {/* Plancher de lisibilité mobile 14 px (SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01) */}
                  <span className="sg-pass-badge" style={{ display: "inline-block", font: "800 14px/1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: ".08em", textTransform: "uppercase", color: "#0D0D0D", background: "linear-gradient(135deg,#FFE47A,#FFC72C)", padding: "5px 10px", borderRadius: 999 }}>
                    {_t(lang, "Notre recommandation", "Our recommendation", "Nuestra recomendación")}
                  </span>
                  <h3 className="sg-pass-featured-title" style={{ margin: "5px 0 2px", font: "800 18px/1.15 'Bricolage Grotesque',system-ui,sans-serif", color: "#fff", letterSpacing: "-.005em" }}>{copy.title}</h3>
                  {/* Méta-ligne UNIFIÉE : les 3 cartes lisent désormais la même
                      règle (sous-titre → « €/jour · durée », prix à droite).
                      La durée de la carte recommandée manquait avant ce polish. */}
                  <p className="sg-pass-sub" style={{ margin: 0, fontSize: 14, lineHeight: 1.4, color: "rgba(234,247,244,.66)", textWrap: "balance" }}>{nbUnit(copy.sub)}</p>
                  <div className="sg-pass-perday" style={{ marginTop: 4, fontSize: 14, fontWeight: 800, color: "rgba(234,247,244,.78)" }}>{perDay}</div>
                </div>
                <div style={{ flexShrink: 0, textAlign: "right" }}>
                  <div className="anton" style={{ fontSize: 32, lineHeight: .95, color: "#FFC72C", letterSpacing: "-.01em" }}>{price}</div>
                </div>
              </div>
              {save != null && (
                <div className="sg-pass-save" style={{ marginTop: 6, display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 800, color: "#7CE0A0" }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M20 6 9 17l-5-5" stroke="#7CE0A0" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  {_t(lang, `${money(Math.round(save * 100))} de moins qu'au tarif ${refDays} jours`, `${money(Math.round(save * 100))} less than the ${refDays}-day rate`, `${money(Math.round(save * 100))} menos que la tarifa de ${refDays} días`)}
                </div>
              )}
              {/* CTA pleine largeur (zone du pouce — HIG Apple / Material) sur
                  la carte mise en avant : c'est l'action principale de l'écran. */}
              <div className="sg-pass-cta-wrap" style={{ marginTop: 8 }}>{React.cloneElement(cta, { style: { ...cta.props.style, width: "100%" } })}</div>
            </div>
          )
          // Simplification : les durées secondaires restent repliées tant que
          // l'utilisateur ne demande pas à les voir (mêmes cartes, mêmes prix).
          if (!showOtherPasses) return null
          return (
            <div key={key} className="sg-pass-secondary" data-pass={key} style={{
              display: "flex", alignItems: "center", gap: 10, borderRadius: 15, padding: "9px 11px",
              background: highlighted ? "rgba(255,199,44,.09)" : "rgba(255,255,255,.04)",
              border: highlighted ? "1.5px solid rgba(255,199,44,.5)" : "1px solid rgba(255,255,255,.09)"
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  <h3 style={{ margin: 0, font: "800 14px/1.15 'Bricolage Grotesque',system-ui,sans-serif", color: "#fff" }}>{copy.title}</h3>
                </div>
                <p className="sg-pass-sub" style={{ margin: "3px 0 0", fontSize: 14, lineHeight: 1.35, color: "rgba(234,247,244,.68)", textWrap: "balance" }}>{nbUnit(copy.sub)}</p>
                <div className="sg-pass-perday" style={{ marginTop: 4, fontSize: 14, fontWeight: 800, color: "rgba(234,247,244,.78)" }}>{perDay}</div>
              </div>
              <div style={{ flexShrink: 0, textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 7 }}>
                <div className="anton" style={{ fontSize: 21, lineHeight: 1, color: "#FFC72C" }}>{price}</div>
                {cta}
              </div>
            </div>
          )
        })}
      </div>
      {/* Réponse honnête rendue APRÈS l'offre par défaut (rollback
          ?pwstaleorder=0 pour l'ancienne position avant les prix). */}
      {!staleAnswerAbove && staleAnswer}
      {/* Preuve tiers AU-DESSUS de la bande de réassurance : le lien porte le
          moat (honnêteté) et doit être lu au point de doute, pas en footer. */}
      <a href={lang === "en" ? "/reliability/" : lang === "es" ? "/fiabilidad/" : "/fiabilite/"} rel="noopener"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44, margin: "8px 0 0", padding: "10px 6px", fontSize: 14, fontWeight: 800, color: "#FFC72C", textDecoration: "underline", textUnderlineOffset: 3, lineHeight: 1.35 }}>
        {_t(lang, "Méthode, précision mesurée et limites →", "Method, measured accuracy & limitations →", "Método, precisión medida y límites →")}
      </a>
      {trustRow}
      {proLink}
      {alreadyLink}
      {/* Comparatif Gratuit / Premium — AUDIT HONNÊTETÉ 2026-12-01 (TASK-P1-014).
          Surface RÉELLEMENT affichée (PassStorefront = flux par défaut du modal).
          AUDIT ADVERSARIAL 2026-12-01 : chaque ligne recâblée sur le code VIVANT
          (les 2 preuves d'origine étaient du code mort — voir Commentaire de
          définition CompareTable, plus haut, pour le détail des fichiers/lignes) :
          · « Verdict jour » gratuit ✓ : verdict rendu à tous, aucun gate premium.
          · « Prévision 7 jours » gratuit ✗ : flou J+1..J6 (BeachSheetComic
            Sargasses_PROD.jsx:4757/4778/4606 — PAS BeachSheet.jsx, fichier mort).
          · « Alerte si ta plage bascule » gratuit ✗ : réservée Premium par le code
            (send-notifications.cjs:595-597) et AUCUN cron ne la déclenche
            (morning-brief.yml = brief seul ; retour l.1025 avant la détection) ⇒
            BUG-2026-019 (P0) si la copie Premium est gardée telle quelle.
          · « Détail complet de la plage » gratuit ✓ : bouton « Fiche complète → »
            sans condition premium (ChasseHome.jsx:873-875) — l'ancien ✗ sous-
            estimait le gratuit.
          SUPPRIMÉ car non honnête : « Historique 30j » (fonctionnalité inexistante —
          aucune vue/export/API dans src/), « Sans pub » (aucune pub servie dans l'app),
          « Prévision 3j » (palier fictif). Rollback : ?premiumcompare=0. */}
      {compareTableOn && <CompareTable lang={lang}/>}
    </section>
  )
})

// Route de la page « fiabilité » selon région/langue (miroir de reliabilityHref
// dans Sargasses_PROD.jsx, non exporté) : MQ/GP → /fiabilite/, régions US → EN/ES.
const _relHref=(l)=>IS_NEW_REGION?(l==="es"?"/fiabilidad/":"/reliability/"):"/fiabilite/"

// useModalA11y — plancher a11y des modales du chemin de l'argent (paywall B2C + B2BModal).
// Plancher dur CLAUDE.md : role=dialog (posé inline sur le panel) + Échap + focus-trap +
// restauration du focus au close. Léger (zéro dep — ce chunk est budget-sensible), même
// esprit que les modales de ChasseHome (Escape + focus initial) mais avec un VRAI piège Tab.
// - panelRef : ref du conteneur du dialog (où vivent les éléments focusables).
// - onClose : appelé sur Échap (passe `false` à `escClose` si l'Échap est déjà géré ailleurs,
//   ex. PremiumModal a son propre handler tracké → on ne double pas le close).
function useModalA11y(panelRef,onClose,escClose=true){
  useEffect(()=>{
    const panel=panelRef.current
    const prevFocus=(typeof document!=="undefined"&&document.activeElement)||null
    const SEL='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    const focusables=()=>panel?Array.prototype.filter.call(panel.querySelectorAll(SEL),el=>el.offsetParent!==null||el===document.activeElement):[]
    // Focus initial DANS le dialog (1er focusable) sans voler le focus à un champ déjà actif.
    try{if(panel&&!panel.contains(document.activeElement)){const f=focusables();(f[0]||panel).focus&&(f[0]||panel).focus()}}catch(_){}
    const onKey=e=>{
      // Si un AUTRE dialog est ouvert PAR-DESSUS ce panel (ex. B2BModal au-dessus du paywall),
      // ne pas piéger : la cible vit dans un dialog distinct → on laisse le dialog du dessus gérer.
      const inOther=(()=>{try{const t=e.target;const d=t&&t.closest&&t.closest('[role="dialog"][aria-modal="true"]');return d&&panel&&d!==panel&&!panel.contains(d)}catch(_){return false}})()
      if(e.key==="Escape"){if(escClose&&!inOther){e.stopPropagation();onClose&&onClose()}return}
      if(e.key!=="Tab"||!panel||inOther)return
      const f=focusables();if(!f.length){e.preventDefault();return}
      const first=f[0],last=f[f.length-1],a=document.activeElement
      if(e.shiftKey&&(a===first||!panel.contains(a))){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&a===last){e.preventDefault();first.focus()}
    }
    document.addEventListener("keydown",onKey,true)
    return()=>{document.removeEventListener("keydown",onKey,true)
      try{prevFocus&&prevFocus.focus&&prevFocus.focus()}catch(_){}}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[])
}

// B2BModal — OFFRE PRO réelle et chiffrée (pivot B2B, juin 2026). 3 tiers (Widget
// gratuit / Pro Alertes 79€/mois / Territoire sur devis). Capture d'INTENTION HAUTE
// (pas juste « brief gratuit ») : le pro choisit un tier payant → on enregistre
// source distincte (b2b_pro_alertes / b2b_territoire / b2b_widget) + event
// sg_b2b_intent avec le prix → mesure la WILLINGNESS-TO-PAY sur 2-3 semaines.
// Vente B2B early = concierge (démo→facture) : le CTA capte l'intent, l'onboarding
// est manuel au début. ZÉRO logique de paiement touchée (capture, pas billing).
// Funnel HYBRIDE Territoire (mairies/offices/groupes hôteliers) : l'accès essai 30 j est
// DÉJÀ ouvert (token émis) ; CE bloc est un OPT-IN pur « programmons un point » — le secteur
// public a besoin d'un devis / bon de commande / interlocuteur qu'un clic ne remplace pas.
// POST /api/b2b-meeting.php → email au fondateur (zéro paiement, zéro engagement). Synthèse
// panel adverse 2026-06-29 (copywriter secteur public + DGS/office sceptiques) : accès
// DÉCOUPLÉ de l'ask, « aucun prélèvement automatique » dit noir sur blanc, RGPD inline,
// tarif indicatif HT, téléphone facultatif, lien /fiabilite/ avant de décider.
function TerritoireMeeting({lang,email,org}){
  const I=COMIC
  const [littoral,setLittoral]=useState("")
  const [phone,setPhone]=useState("")
  const [sent,setSent]=useState(false)
  const [busy,setBusy]=useState(false)
  const [err,setErr]=useState("")
  const submit=()=>{
    if(sent||busy)return
    setBusy(true)
    setErr("")
    const island=(REGION&&REGION.id?String(REGION.id):"MQ").toUpperCase()
    // ACCUSÉ RÉEL : le succès n'est affiché qu'après confirmation serveur
    // (lead persisté + demande de RDV acceptée). Avant, `setSent(true)` était
    // appelé MÊME sur erreur réseau → un prospect perdu se voyait comme
    // enregistré (faux succès, issue #1273).
    submitB2BWithAck({
      lead:{email,island,source:"b2b_territoire_meeting",org},
      meeting:{email,org,littoral:littoral.trim(),phone:phone.trim(),island},
    }).then(res=>{
      setBusy(false)
      if(res.ok){
        setSent(true)
        try{track("sg_b2b_meeting_request",{})}catch(_){}
      }else{
        setErr(b2bAckMessage(res.reason,lang,res.stage))
        try{track("sg_b2b_capture_failed",{stage:res.stage,reason:res.reason})}catch(_){}
      }
    }).catch(()=>{
      setBusy(false)
      setErr(b2bAckMessage("network",lang))
    })
  }
  if(sent)return(
    <div style={{marginTop:14,padding:"13px 14px",borderRadius:14,border:`2.5px solid ${I.ink}`,background:"#fff",boxShadow:`2px 2px 0 ${I.ink}`}}>
      <div style={{font:"800 14px/1.3 'Bricolage Grotesque'",color:"#1c8f4e"}}>{_t(lang,"C'est noté ✓","Noted ✓","Anotado ✓")}</div>
      <div style={{font:"600 12.5px/1.5 'Bricolage Grotesque'",color:"#41414a",marginTop:5}}>{_t(lang,"On vous écrit pour caler 15 min et préparer votre devis (PDF). Votre accès reste ouvert en attendant.","We'll email you to set up 15 min and prepare your quote (PDF). Your access stays open meanwhile.","Le escribimos para reservar 15 min y preparar su presupuesto (PDF). Su acceso sigue abierto mientras tanto.")}</div>
    </div>
  )
  return(
    <div style={{marginTop:14,padding:"14px",borderRadius:14,border:`2.5px solid ${I.ink}`,background:I.blue,boxShadow:`3px 3px 0 ${I.ink}`}}>
      <div style={{font:"800 14.5px/1.2 'Bricolage Grotesque'",color:"#fdfcf7"}}>🏛️ {_t(lang,"Programmons un point","Let's schedule a call","Programemos un punto")}</div>
      <div style={{font:"600 12px/1.5 'Bricolage Grotesque'",color:"#eef9f6",margin:"5px 0 10px"}}>{_t(lang,"Votre accès est déjà ouvert — explorez seul si vous préférez. Un échange de 15 min seulement si VOUS le souhaitez : on cale vos plages, votre devis et votre bon de commande. L'essai ne déclenche aucun prélèvement.","Your access is already open — explore on your own if you prefer. A 15-min call only if YOU want it: we scope your beaches, your quote and your purchase order. The trial triggers no charge.","Su acceso ya está abierto — explore solo si prefiere. Una llamada de 15 min solo si USTED quiere: definimos sus playas, su presupuesto y su orden de compra. La prueba no genera ningún cobro.")}</div>
      <input value={littoral} onChange={e=>setLittoral(e.target.value)} placeholder={_t(lang,"Votre littoral (commune ou nb de plages)","Your coastline (town or # of beaches)","Su litoral (municipio o nº de playas)")} aria-label={_t(lang,"Votre littoral (commune ou nb de plages)","Your coastline (town or # of beaches)","Su litoral (municipio o nº de playas)")} style={{width:"100%",boxSizing:"border-box",padding:"11px 13px",borderRadius:11,border:`2px solid ${I.ink}`,background:"#fff",font:"700 16px/1 'Bricolage Grotesque'",color:I.ink,marginBottom:8}}/>
      <input value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder={_t(lang,"Téléphone (facultatif)","Phone (optional)","Teléfono (opcional)")} aria-label={_t(lang,"Téléphone (facultatif)","Phone (optional)","Teléfono (opcional)")} style={{width:"100%",boxSizing:"border-box",padding:"11px 13px",borderRadius:11,border:`2px solid ${I.ink}`,background:"#fff",font:"700 16px/1 'Bricolage Grotesque'",color:I.ink,marginBottom:10}}/>
      <button onClick={submit} disabled={busy} style={{width:"100%",textAlign:"center",font:"800 14px/1 'Bricolage Grotesque'",padding:13,borderRadius:12,border:`2.5px solid ${I.ink}`,boxShadow:`2px 2px 0 ${I.ink}`,background:I.gold,color:I.ink,cursor:busy?"default":"pointer"}}>{busy?_t(lang,"Envoi…","Sending…","Enviando…"):_t(lang,"Planifier un point · recevoir un devis →","Schedule a call · get a quote →","Reservar · recibir presupuesto →")}</button>
      {err?<p role="alert" style={{font:"700 12px/1.45 'Bricolage Grotesque'",color:"#b42318",background:"#fff",border:`2px solid ${I.ink}`,borderRadius:10,padding:"9px 11px",marginTop:9}}>{err}</p>:null}
      <div style={{font:"600 10.5px/1.4 'Bricolage Grotesque'",color:"#dff1ec",marginTop:9}}>{_t(lang,"Données satellite publiques (Copernicus/NOAA), auditables · Devis, bon de commande, facture — conforme RGPD & marché public · Un interlocuteur dédié. Tarif indicatif HT.","Public satellite data (Copernicus/NOAA), auditable · Quote, purchase order, invoice — GDPR & public-procurement compliant · A dedicated contact. Indicative price excl. tax.","Datos satelitales públicos (Copernicus/NOAA), auditables · Presupuesto, orden de compra, factura — conforme RGPD · Un interlocutor dedicado. Precio indicativo sin IVA.")}</div>
      <div style={{font:"600 10.5px/1.4 'Bricolage Grotesque'",color:"#cfe9e3",marginTop:6}}>{_t(lang,"Vos coordonnées servent uniquement à vous recontacter (intérêt légitime), conservées 12 mois, supprimées sur simple demande.","Your details are used only to contact you (legitimate interest), kept 12 months, deleted on request.","Sus datos solo se usan para contactarle (interés legítimo), conservados 12 meses, eliminados a petición.")} <a href="/fiabilite/" style={{color:"#fdfcf7",textDecoration:"underline"}}>{_t(lang,"Voyez d'abord ce qu'on vaut →","See what we're worth first →","Vea primero lo que valemos →")}</a></div>
    </div>
  )
}

// ── Primitives de SÉQUENCE (SeqDots + .sgseq-*) : SOURCE UNIQUE dans SeqPrimitives.jsx
//    (extraites ici #425, demande fondateur 2026-07-02 « réutiliser pour scaler le B2C » ;
//    B2BModal comic ET PassOffer premium sombre l'importent désormais telles quelles).

function B2BModal({lang,onClose,sargData=null,island=null,beach=null,source=""}){
  const dlgRef=useRef(null)
  useModalA11y(dlgRef,onClose)   // role/aria-modal posés sur le panel ; Échap + focus-trap + restauration
  const [tier,setTier]=useState("pro")
  const [email,setEmail]=useState("")
  const [org,setOrg]=useState("")
  const [sent,setSent]=useState(false)
  const [token,setToken]=useState("")   // token Pro 30 j renvoyé par b2b-trial.php (essai INSTANTANÉ)
  // Consentement MARKETING — case par DÉFAUT NON COCHÉE (l'essai est
  // transactionnel : il ne doit JAMAIS dépendre d'un opt-in). Si l'hôtelier
  // coche, le flag part avec le trial (version + horodatage + source côté
  // serveur). Aucun email marketing n'est envoyé par ce flux.
  const [mktConsent,setMktConsent]=useState(false)
  const [busy,setBusy]=useState(false)
  // Erreur VISIBLE : le serveur a refusé / le réseau a coupé / le délai a expiré
  // → aucun succès affiché, les champs restent, l'hôtelier peut réessayer.
  const [err,setErr]=useState("")
  // Querystring EFFECTIVE : le handler deeplink ?pro=1 fait replaceState AVANT le mount
  // lazy de ce chunk → location.search est déjà vidé. Il stashe search dans
  // sessionStorage sg_b2b_qs (pattern sg_deep_plan) : flags + ?beach= y survivent.
  const QS=(()=>{try{return (SG_QS()||"")+" "+(sessionStorage.getItem("sg_b2b_qs")||"")}catch(_){try{return window.location.search||""}catch(_2){return ""}}})()
  // Flag rollback ?b2bseq=0 → écran unique d'origine (la séquence est le défaut).
  const seqOn=!/[?&]b2bseq=0/.test(QS)
  // Flag rollback : ?b2btrial=0 → retombe sur l'ancien comportement (capture lead + « on
  // vous recontacte sous 24h »), sans appel à l'endpoint. Loi : pas de flag = pas de merge.
  // (Lit QS et plus location.search : l'angle mort deeplink ?pro=1&b2btrial=0 est réparé.)
  const instantTrial=!/[?&]b2btrial=0/.test(QS)
  const valid=/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
  const I=COMIC
  // ── Étape courante de la SÉQUENCE (1 constat/cadeau → 2 renversement/preuve →
  //    3 offre → 4 ask). Succès/24h = états sent/token existants, inchangés.
  const [step,setStep]=useState(1)
  // ── Contexte data (props ADDITIVES, dégradation gracieuse si null) ─────────
  const isl=island||((REGION&&REGION.id)?String(REGION.id).toLowerCase():"mq")
  const _lvls=Object.values(sargData?.levels||{})
  const islandLvls=_lvls.filter(b=>isl==="gp"?b.id?.startsWith("gp-"):!b.id?.startsWith("gp-"))
  const cleanCount=islandLvls.filter(b=>b.status==="clean").length
  const totalCount=islandLvls.length
  // Plage active : contexte (prop beach) > deeplink ?beach=<id-sarg> > choix select > rien.
  const [pickedId,setPickedId]=useState("")
  const ctxSargId=beach?(IS_NEW_REGION?beach.id:(BEACH_TO_SARG[beach.id]||null)):null
  const qBeachId=(()=>{const m=QS.match(/[?&]beach=([a-z0-9-]{1,60})/i);return m?m[1]:""})()
  const lvlById=id=>id?islandLvls.find(l=>l.id===id)||null:null
  const activeSargId=ctxSargId||(lvlById(qBeachId)?qBeachId:"")||pickedId||""
  const pickMode=ctxSargId?"ctx":(lvlById(qBeachId)?"query":(pickedId?"picked":"none"))
  const lvl=lvlById(activeSargId)
  // Nom canonique (dérivation dupliquée de _nameOf — closures de PremiumModal inaccessibles ici).
  const nameOf=lv=>{
    if(!lv||!lv.id)return null
    if(IS_NEW_REGION)return REGION.beaches?.find(b=>b.id===lv.id)?.name||null
    return BEACHES_FALLBACK.find(b=>b.id===SARG_TO_BEACH[lv.id])?.name
      ||lv.id.replace(/^gp-/,"").split("-").map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(" ")||null
  }
  const bName=lvl?nameOf(lvl):(beach&&beach.name)||null
  // Fraîcheur HONNÊTE : erddapTimestamp = « Vu du satellite » ; sinon updatedAt =
  // « Données mises à jour » — jamais l'inverse (fausse fraîcheur interdite, loi moat).
  const freshLine=(()=>{
    const sat=sargData?.erddapTimestamp||null,up=sargData?.updatedAt||null
    const src=sat||up;if(!src)return null
    const h=Math.max(1,Math.round((Date.now()-new Date(src).getTime())/3.6e6))
    if(!isFinite(h))return null
    return sat?_t(lang,`Vu du satellite il y a ${h} h`,`Seen by satellite ${h}h ago`,`Visto por satélite hace ${h} h`)
      :_t(lang,`Données mises à jour il y a ${h} h`,`Data updated ${h}h ago`,`Datos actualizados hace ${h} h`)
  })()
  const STATUS={
    clean:{c:"#27c46b",l:_t(lang,"Propre aujourd'hui","Clean today","Limpia hoy")},
    moderate:{c:"#e8a800",l:_t(lang,"Algues modérées","Moderate seaweed","Algas moderadas")},
    avoid:{c:"#e8522a",l:_t(lang,"À éviter aujourd'hui","Avoid today","Evitar hoy")},
  }
  const stOf=lv2=>STATUS[lv2&&lv2.status]||null
  // Grille É2 : la plage active si elle a un forecast, sinon la MEILLEURE plage de
  // l'île qui en a un (nommée — jamais une grille anonyme), sinon pas de grille.
  const fcLvl=(()=>{
    const has=l2=>!!(l2&&sargData?.weekly?.[l2.id]?.forecast?.length)
    if(has(lvl))return lvl
    return [...islandLvls].sort((a,b)=>(b.score||0)-(a.score||0)).find(has)||null
  })()
  const fcName=fcLvl?nameOf(fcLvl):null
  const fcDays=fcLvl?(sargData.weekly[fcLvl.id].forecast||[]).slice(0,2):[]
  // Preuve auditée : fetch PROPRE (les closures _trackRec/_recordProof de PremiumModal
  // sont inaccessibles depuis ce composant frère — duplication ciblée assumée).
  const [trackRec,setTrackRec]=useState(null)
  useEffect(()=>{let ok=true;fetch("/api/copernicus/track-record.json").then(r=>r.json()).then(d=>{if(ok)setTrackRec(d)}).catch(()=>{});return()=>{ok=false}},[])
  const proofLine=(()=>{
    try{
      const r=trackRec;if(!r||!r.byRegime)return null
      const ent=Object.entries(r.byRegime).filter(([,x])=>x&&x.cleanSamples>0).sort((a,b)=>b[1].cleanSamples-a[1].cleanSamples)[0]
      if(!ent||!ent[1].cleanReliabilityPct)return null
      const[reg,best]=ent
      const nf=best.cleanSamples.toLocaleString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR")
      // Loi claim hedgé : un « 100 % » ne part JAMAIS nu — le régime est nommé quand
      // c'est le calme (data-driven, jamais un label plaqué), et la bande tous-régimes
      // 76-79 % + la mention confiance l'accompagnent toujours (ligne sous ce chiffre).
      const calm=reg==="calm"?_t(lang," (saison calme)"," (calm season)"," (temporada tranquila)"):""
      return _t(lang,
        `${best.cleanReliabilityPct} % justes${calm} · ${nf} prévisions « mer propre » vérifiées · registre public`,
        `${best.cleanReliabilityPct}% correct${calm} · ${nf} “clean water” forecasts satellite-checked · public record`,
        `${best.cleanReliabilityPct} % correctos${calm} · ${nf} pronósticos “agua limpia” verificados · registro público`)
    }catch(_){return null}
  })()
  // Liens de paiement Mollie (self-service in-app) — chargés depuis le JSON publié par
  // mollie-paylinks.cjs. Permet de PAYER l'année directement, sans humain.
  const [paylinks,setPaylinks]=useState(null)
  useEffect(()=>{try{track("sg_b2b_offer_view",{})}catch(_){}
    try{track("sg_b2b_beach_pick",{mode:pickMode})}catch(_){}
    try{fetch("/api/b2b-paylinks.json",{cache:"no-store"}).then(r=>r.json()).then(d=>setPaylinks(d&&d.links||{})).catch(()=>{})}catch(_){}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[])
  // {url, montant} devise-aware : domaines USD → entrée `${key}_usd` du JSON (790/390 $),
  // montant rendu depuis value (jamais en dur). Territoire = JAMAIS de paylink carte
  // (verdict panel : un paiement CB juxtaposé au parcours devis/BDC décrédibilise les 2).
  const payOf=t=>selectB2bPaylink(paylinks,t,IS_NEW_REGION)
  const payUrlOf=t=>{const p=payOf(t);return p?p.url:null}   // compat écran unique (?b2bseq=0)
  // ── Navigation de séquence : events funnel par étape + focus titre (a11y — le
  //    focus-trap de useModalA11y ne focus qu'au mount, pas au swap d'étape).
  const ctxKind=lvl?"beach":(totalCount>0?"island":"nodata")
  const stepTitleRef=useRef(null)
  const stepMounted=useRef(false)
  useEffect(()=>{
    if(!stepMounted.current){stepMounted.current=true;return}
    try{stepTitleRef.current&&stepTitleRef.current.focus()}catch(_){}
  },[step])
  const goStep=n=>{setStep(n);try{track("sg_b2b_step",{step:n,ctx:ctxKind,tier,source:source||"unknown"})}catch(_){}}
  const goBack=from=>{setStep(Math.max(1,from-1));try{track("sg_b2b_step_back",{from})}catch(_){}}
  // Swipe-down close (copie du pattern éprouvé de PremiumModal, même fichier) : 4e voie
  // de sortie (✕ / Échap / backdrop / swipe). Guard scrollTop : ne pas voler le scroll.
  const swipeY=useRef(0)
  const onTS=e=>{swipeY.current=e.touches[0].clientY}
  const onTM=e=>{
    if(dlgRef.current&&dlgRef.current.scrollTop>5)return
    const dy=e.touches[0].clientY-swipeY.current
    if(dy>0&&dlgRef.current)dlgRef.current.style.transform=`translateY(${dy}px)`
  }
  const onTE=e=>{
    if(dlgRef.current&&dlgRef.current.scrollTop>5){if(dlgRef.current)dlgRef.current.style.transform="";return}
    const dy=(e.changedTouches[0]?.clientY||0)-swipeY.current
    if(dy>60)onClose()
    else if(dlgRef.current){dlgRef.current.style.transition="transform .3s cubic-bezier(.32,.72,0,1)";dlgRef.current.style.transform="";setTimeout(()=>{if(dlgRef.current)dlgRef.current.style.transition=""},300)}
  }
  const typedRef=useRef(false)
  const onOrgChange=e=>{
    setOrg(e.target.value)
    if(!typedRef.current&&e.target.value.trim().length>=3){typedRef.current=true;try{track("sg_b2b_widget_preview",{typed:1})}catch(_){}}
  }
  // Grille B2B (pricing arrêté panel 2026-06-29) : 3 tiers payants, essai 30j sans carte,
  // annuel = 2 mois offerts. PAS de widget gratuit (donner le hook gratis ne prouve
  // aucune WTP — c'est exactement ce qui a échoué). Le hook = l'essai 30j time-boxé.
  const TIERS=[
    {id:"pro",icon:"🔔",name:_t(lang,"Pro","Pro","Pro"),price:_t(lang,"79 €/mois","€79/mo","79 €/mes"),featured:true,
      pitch:_t(lang,"Devenez LA référence sargasses de votre plage : mis en avant dans l'app au moment où le voyageur vérifie avant de réserver, brief du matin, alertes, prévision 7 j, et un encart à vos couleurs sur votre propre site. Pour hôtels & resorts.","Become THE sargassum reference for your beach: featured in the app right when travelers check before booking, morning brief, alerts, 7-day forecast, and a panel in your own colors on your website. For hotels & resorts.","Conviértase en LA referencia de sargazo de su playa: destacado en la app justo cuando el viajero comprueba antes de reservar, informe matinal, alertas, pronóstico 7 días, y un panel con sus colores en su propia web. Para hoteles y resorts."),
      cta:_t(lang,"Démarrer l'essai 30 j","Start 30-day trial","Empezar prueba 30 días"),source:"b2b_pro"},
    {id:"brief",icon:"📩",name:_t(lang,"Brief","Brief","Brief"),price:_t(lang,"29 €/mois","€29/mo","29 €/mes"),
      pitch:_t(lang,"Brief quotidien de vos plages + alerte échouage par email. Pour gîtes, restos, clubs plage.","Daily brief of your beaches + landing alert by email. For guesthouses, restaurants, beach clubs.","Informe diario de sus playas + alerta por email. Para alojamientos, restaurantes, clubes."),
      cta:_t(lang,"Démarrer l'essai 30 j","Start 30-day trial","Empezar prueba 30 días"),source:"b2b_brief"},
    {id:"territoire",icon:"🏛️",name:_t(lang,"Territoire","Territory","Territorio"),price:_t(lang,"dès 199 €/mois HT","from €199/mo excl. tax","desde 199 €/mes sin IVA"),
      pitch:_t(lang,"Multi-plages + rapports + API + widget public. Pour communes & offices de tourisme.","Multi-beach + reports + API + public widget. For towns & tourism boards.","Multi-playa + informes + API + widget público. Para municipios y oficinas."),
      cta:_t(lang,"Démarrer l'essai 30 j","Start 30-day trial","Empezar prueba 30 días"),source:"b2b_territoire"},
  ]
  const cur=TIERS.find(t=>t.id===tier)||TIERS[1]
  const submit=()=>{
    if(!valid||sent||busy)return
    try{localStorage.setItem("sg_b2b_lane",tier)}catch(_){}
    // submitLead() reste appelé : il porte l'event GA4 `sg_email_submit` +
    // l'event Supabase du funnel + le beacon de secours (le sink déduplique
    // par email → aucun doublon possible avec l'appel accusé ci-dessous).
    try{submitLead(email.trim(),cur.source)}catch(_){}
    try{track("sg_b2b_intent",{tier:cur.id,price:cur.price,org:org.trim()?1:0})}catch(_){}
    // TOUS les tiers (Brief/Pro/Territoire) = essai 30 j émis INSTANTANÉMENT par
    // /api/b2b-trial.php (zéro call, zéro attente, zéro humain) → accès Pro tout de suite +
    // lien de paiement annuel direct. Territoire inclus (décision fondateur : tout self-serve).
    // Flag ?b2btrial=0 → ancien flux capture-lead + message 24 h.
    const island=(REGION&&REGION.id?String(REGION.id):"MQ").toUpperCase()
    setBusy(true)
    setErr("")
    // ACCUSÉ RÉEL (2 étapes, l'ordre compte) :
    //   (1) le LEAD est écrit dans le sink des prospects et l'on exige son
    //       accusé {ok:true} → un prospect n'est JAMAIS perdu en silence ;
    //   (2) l'ESSAI est activé et l'on exige son accusé {ok:true,token}.
    // Le succès n'est affiché qu'après les DEUX accusés. Un échec → message
    // explicite + formulaire conservé + réessai possible (sans doublon).
    const lead={email:email.trim(),island,source:cur.source,org:org.trim()}
    const req=instantTrial
      ? {lead,trial:{email:email.trim(),name:org.trim(),island,marketingConsent:mktConsent?1:0,consentSource:"b2b_trial_form"}}
      : {lead}
    submitB2BWithAck(req).then(res=>{
      setBusy(false)
      if(res.ok){
        if(res.token){setToken(res.token)}
        setSent(true)
        // Lead CONFIRMÉ par le serveur → aiguille duale de `sg_b2b_capture_failed`
        // (le lead existe, pas seulement l'intention). `sg_b2b_signup` reste un
        // événement d'INTENTION émis au submit (pages statiques) : on ne le fait
        // pas basculer ici, sinon les intentions ne seraient plus comparables
        // entre le modal et les pages /pro/**.
        try{track("sg_b2b_capture_confirmed",{stage:res.stage,tier:cur.id,island})}catch(_){}
        // L'essai n'existe QUE si un token a été émis : en rollback
        // (?b2btrial=0) le lead est capturé mais AUCUN trial n'est activé →
        // pas d'`sg_b2b_trial_activated` (sinon conversion fictive).
        if(res.token){try{track("sg_b2b_trial_activated",{tier:cur.id})}catch(_){}}
      }else{
        setErr(b2bAckMessage(res.reason,lang,res.stage))
        try{track("sg_b2b_capture_failed",{stage:res.stage,reason:res.reason,tier:cur.id})}catch(_){}
      }
    }).catch(()=>{
      setBusy(false)
      setErr(b2bAckMessage("network",lang))
    })
  }
  // ── Styles partagés de la séquence. Anti-thème OBLIGATOIRE : .theme-comic button
  //    {background:var(--sg-card)!important} repeint les boutons inline (la sélection
  //    OR du tier était invisible en prod — une des causes du « bizarre »). Recette
  //    checklist : classes DOUBLÉES (0,2,0) battent .theme-comic button (0,1,1).
  //    .sgseq-* = primitives génériques réutilisables (scaler le B2C, fondateur 2026-07-02).
  const CSS_B2F=`
  .b2f-cta.b2f-cta{width:100%;text-align:center;font:800 16px/1 'Bricolage Grotesque',sans-serif!important;padding:16px;border-radius:15px!important;border:3px solid ${I.ink}!important;box-shadow:3px 3px 0 ${I.ink}!important;background:linear-gradient(180deg,#ffe06a,#ffc72c 55%,#e8a800)!important;color:${I.ink}!important;-webkit-text-fill-color:${I.ink}!important;text-shadow:none!important;cursor:pointer;letter-spacing:0}
  .b2f-cta.b2f-cta:disabled{background:#e7e2d4!important;opacity:.7;cursor:default}
  .b2f-cta.b2f-cta:active{transform:translate(3px,3px);box-shadow:0 0 0 ${I.ink}!important}
  .b2f-hero.b2f-hero{display:block;text-align:left;width:100%;box-sizing:border-box;background:linear-gradient(160deg,#fff3c8,#ffe08a)!important;border:3px solid ${I.ink}!important;box-shadow:4px 4px 0 ${I.ink}!important;border-radius:16px!important;color:${I.ink}!important;-webkit-text-fill-color:${I.ink}!important;text-shadow:none!important;padding:13px 14px;position:relative}
  .b2f-row.b2f-row{display:block;text-align:left;width:100%;box-sizing:border-box;background:#fff!important;border:2.5px solid ${I.ink}!important;box-shadow:1px 1px 0 ${I.ink}!important;border-radius:12px!important;color:${I.ink}!important;-webkit-text-fill-color:${I.ink}!important;text-shadow:none!important;padding:10px 12px;min-height:44px;cursor:pointer}
  .b2f-row.b2f-row:active{transform:translate(1px,1px);box-shadow:0 0 0 ${I.ink}!important}
  .b2f-x.b2f-x{position:absolute;top:11px;right:11px;width:44px;height:44px;border-radius:50%!important;border:2.5px solid ${I.ink}!important;background:#fff!important;box-shadow:2px 2px 0 ${I.ink}!important;font-size:17px;font-weight:900;color:${I.ink}!important;-webkit-text-fill-color:${I.ink}!important;cursor:pointer;line-height:1;text-shadow:none!important;padding:0}
  .b2f-back.b2f-back{position:absolute;top:11px;left:11px;width:44px;height:44px;border-radius:12px!important;border:2.5px solid ${I.ink}!important;background:#fff!important;box-shadow:2px 2px 0 ${I.ink}!important;font-size:20px;font-weight:900;color:${I.ink}!important;-webkit-text-fill-color:${I.ink}!important;cursor:pointer;line-height:1;text-shadow:none!important;padding:0}
  .b2f-fc{border:2.5px solid ${I.ink};border-radius:14px;overflow:hidden;box-shadow:3px 3px 0 ${I.ink};background:#fff;margin:11px 0 10px}
  .b2f-fc-top{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:8px 11px;background:#10343a;color:#fdfcf7;font:800 10px/1.25 'Bricolage Grotesque',sans-serif;letter-spacing:.07em;text-transform:uppercase;border-bottom:2.5px solid ${I.ink}}
  .b2f-fc-grid{display:grid;grid-template-columns:repeat(7,1fr)}
  .b2f-fc-day{padding:8px 2px 9px;text-align:center;border-right:1.5px solid rgba(13,11,20,.12)}
  .b2f-fc-day:last-child{border-right:none}
  .b2f-fc-lab{font:800 9.5px/1 'Bricolage Grotesque',sans-serif;color:#52525b;text-transform:uppercase;margin-bottom:6px}
  .b2f-fc-dot{width:14px;height:14px;border-radius:50%;border:2px solid ${I.ink};margin:0 auto}
  .b2f-fc-conf{font:800 9px/1 'Bricolage Grotesque',sans-serif;color:#52525b;margin-top:5px}
  .b2f-fc-day.lock{background:repeating-linear-gradient(45deg,#f3ecd9,#f3ecd9 4px,#eae1c8 4px,#eae1c8 8px)}
  .b2f-sel.b2f-sel{width:100%;box-sizing:border-box;min-height:44px;padding:10px 12px;border-radius:12px!important;border:2.5px solid ${I.ink}!important;background:#fff!important;font:700 15px/1.2 'Bricolage Grotesque',sans-serif!important;color:${I.ink}!important;margin-top:9px}
  @media (prefers-reduced-motion:no-preference){.sgseq-step{animation:sgseqIn .16s cubic-bezier(.16,1,.3,1) both}}
  @keyframes sgseqIn{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
  `
  const titleStyle={fontFamily:"'Anton',sans-serif",fontSize:"clamp(20px,6.2vw,25px)",lineHeight:.98,textTransform:"uppercase",letterSpacing:"-.5px",color:I.ink,margin:"13px 0 8px",outline:"none"}
  const bodyStyle={font:"600 13px/1.45 'Bricolage Grotesque'",color:"#41414a",marginBottom:11}
  const inputStyle={width:"100%",boxSizing:"border-box",padding:"12px 14px",borderRadius:13,border:`2.5px solid ${I.ink}`,background:"#fff",font:"700 16px/1 'Bricolage Grotesque'",color:I.ink,marginBottom:9,boxShadow:`inset 2px 2px 0 rgba(13,11,20,.06)`}
  // Consentement MARKETING — case OPTIONNELLE, JAMAIS pré-cochée (checked=false par
  // défaut). L'essai 30 j est transactionnel : il s'active sans cocher. Le flag
  // n'est envoyé que si l'utilisateur coche (version/horodatage/source côté serveur).
  const consentBox=(
    <label style={{display:"flex",alignItems:"flex-start",gap:8,marginTop:9,cursor:"pointer"}}>
      <input type="checkbox" checked={mktConsent} onChange={e=>setMktConsent(e.target.checked)}
        style={{width:18,height:18,minWidth:18,margin:"1px 0 0",accentColor:"#1c8f4e",flexShrink:0}}/>
      <span style={{font:"600 11px/1.45 'Bricolage Grotesque'",color:"#52525b"}}>
        {_t(lang,"Oui, recevoir les alertes et les conseils Veilleur pour mon établissement (newsletter). Facultatif — désinscription en un clic.","Yes, receive Veilleur alerts and tips for my property (newsletter). Optional — one-click unsubscribe.","Sí, recibir alertas y consejos Veilleur para mi establecimiento (newsletter). Opcional — baja en un clic.")}
      </span>
    </label>)
  // Bandeau d'erreur (serveur refusé / réseau coupé / délai dépassé) : il
  // remplace l'ancien faux succès. Le formulaire reste affiché, les champs
  // sont conservés et le bouton est réactivé → réessai possible (le sink
  // déduplique par email → aucun doublon).
  const errBox=err?(
    <p role="alert" style={{font:"700 12.5px/1.45 'Bricolage Grotesque'",color:"#b42318",background:"#fff",border:`2.5px solid ${I.ink}`,borderRadius:12,padding:"10px 12px",marginTop:9,boxShadow:`2px 2px 0 ${I.ink}`}}>{err}</p>
  ):null
  // Chip prix = INFORMATION dès É1 (règle « prix tôt »), jamais un lien (l'ASK vit à É4).
  const proPay=payOf("pro")
  const priceChip=(
    <div style={{display:"flex",justifyContent:"center",marginTop:12}}>
      <span style={{font:"800 11px/1.4 'Bricolage Grotesque'",color:I.ink,background:"#fff",border:`2px solid ${I.ink}`,borderRadius:999,padding:"6px 12px",boxShadow:`2px 2px 0 ${I.ink}`,textAlign:"center"}}>
        {_t(lang,"Pro · 79 €/mois · essai 30 j sans carte","Pro · €79/mo · 30-day trial, no card","Pro · 79 €/mes · prueba 30 días sin tarjeta")}
        {proPay&&proPay.amt?_t(lang,` · ou ${proPay.amt}/an`,` · or ${proPay.amt}/yr`,` · o ${proPay.amt}/año`):""}
      </span>
    </div>)
  // Sélecteur de plage (entrée sans contexte) : options = plages de l'île AYANT un
  // verdict, dédupliquées par id satellite. Optionnel — avancer sans choisir reste possible.
  const pickable=(()=>{
    const seen=new Set(),out=[]
    const src=IS_NEW_REGION?(REGION.beaches||[]).map(b=>({sid:b.id,name:b.name}))
      :BEACHES_FALLBACK.filter(b=>b.island===isl&&BEACH_TO_SARG[b.id]).map(b=>({sid:BEACH_TO_SARG[b.id],name:b.name}))
    for(const o of src){if(!o.sid||!o.name||seen.has(o.sid))continue;if(!islandLvls.some(l=>l.id===o.sid))continue;seen.add(o.sid);out.push(o)}
    return out.sort((a,b)=>a.name.localeCompare(b.name))
  })()
  const st1=stOf(lvl)
  const dayLab=i=>i===0?_t(lang,"Auj","Today","Hoy"):i===1?_t(lang,"Dem","Tom","Mañ"):"J+"+i
  return(
    <div className="bsc-sheet" onClick={onClose} style={{position:"fixed",inset:0,zIndex:1100,background:"rgba(11,7,22,.62)",backdropFilter:"blur(2px)",WebkitBackdropFilter:"blur(2px)",display:"flex",alignItems:"center",justifyContent:"center",padding:18,animation:"bscFade .22s ease both"}}>
      <div ref={dlgRef} role="dialog" aria-modal="true" aria-label={_t(lang,"Offre Pro — Hôtels & collectivités","Pro offer — Hotels & towns","Oferta Pro — Hoteles y municipios")} onClick={e=>e.stopPropagation()}
        onTouchStart={onTS} onTouchMove={onTM} onTouchEnd={onTE}
        style={{width:"100%",maxWidth:430,maxHeight:"92svh",overflowY:"auto",overflowX:"hidden",position:"relative",
        background:I.cream,backgroundImage:`radial-gradient(${I.ink}0d 1.3px,transparent 1.5px)`,backgroundSize:"11px 11px",
        border:`3px solid ${I.ink}`,borderRadius:22,boxShadow:`6px 6px 0 ${I.ink}`,padding:"20px 18px calc(18px + env(safe-area-inset-bottom))",
        fontFamily:"'Bricolage Grotesque',system-ui,sans-serif",animation:"bscPop .42s cubic-bezier(.16,1,.3,1) both"}}>
        <style>{CSS_B2F}</style>
        <button className="b2f-x" onClick={onClose} aria-label={_t(lang,"Fermer","Close","Cerrar")}>✕</button>
        {seqOn&&!sent&&step>1&&<button className="b2f-back" onClick={()=>goBack(step)} aria-label={_t(lang,"Retour","Back","Atrás")}>‹</button>}
        <div style={{display:"inline-flex",alignItems:"center",gap:6,font:"800 10px/1 'Bricolage Grotesque'",letterSpacing:".09em",textTransform:"uppercase",color:I.ink,background:I.blue,border:`2px solid ${I.ink}`,borderRadius:6,padding:"4px 8px",boxShadow:`2px 2px 0 ${I.ink}`,marginLeft:seqOn&&!sent&&step>1?46:0}}>🏨 {_t(lang,"Pro · Hôtels & collectivités","Pro · Hotels & towns","Pro · Hoteles y municipios")}</div>
        {seqOn&&!sent&&<SeqDots n={4} at={step} ink={I.ink} gold={I.gold}/>}
        {!sent&&!seqOn?<>
          {/* ── ÉCRAN UNIQUE D'ORIGINE (rollback ?b2bseq=0) — structure intacte, seul le
              titre-peur est corrigé (promesse positive = loi, le contrôle ne doit pas
              mesurer un message qui viole la doctrine). ── */}
          <div style={{fontFamily:"'Anton',sans-serif",fontSize:25,lineHeight:.98,textTransform:"uppercase",letterSpacing:"-.5px",color:I.ink,margin:"13px 0 6px"}}>{_t(lang,"Connaissez la fin de l'histoire avant vos invités.","Know the end of the story before your guests do.","Conozca el final de la historia antes que sus huéspedes.")}</div>
          <div style={{font:"600 13px/1.45 'Bricolage Grotesque'",color:"#41414a",marginBottom:14}}>{_t(lang,"Surveillance satellite de VOS plages : prévenez avant l'échouage, rassurez clients et administrés.","Satellite monitoring of YOUR beaches: warn before sargassum lands, reassure guests and citizens.","Monitoreo satelital de SUS playas: avise antes de la llegada, tranquilice a clientes y ciudadanos.")}</div>
          <div style={{display:"flex",flexDirection:"column",gap:9,marginBottom:13}}>
            {TIERS.map(t=>(
              <button key={t.id} onClick={()=>setTier(t.id)} style={{textAlign:"left",position:"relative",padding:"12px 13px",borderRadius:14,cursor:"pointer",
                border:`2.5px solid ${I.ink}`,background:tier===t.id?(t.featured?I.gold:"#fff"):"#fff",
                boxShadow:tier===t.id?`3px 3px 0 ${I.ink}`:`1px 1px 0 ${I.ink}`,transition:"transform .08s ease",
                outline:tier===t.id?`0`:"0",opacity:1}}>
                {t.featured&&<span style={{position:"absolute",top:-9,right:12,font:"800 9px/1 'Bricolage Grotesque'",letterSpacing:".06em",textTransform:"uppercase",background:I.ink,color:I.gold,padding:"3px 7px",borderRadius:5}}>{_t(lang,"Populaire","Popular","Popular")}</span>}
                <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:8}}>
                  <span style={{font:"800 15px/1.1 'Bricolage Grotesque'",color:I.ink}}>{t.icon} {t.name}</span>
                  <span style={{font:"800 14px/1 'Bricolage Grotesque'",color:I.ink,whiteSpace:"nowrap"}}>{t.price}</span>
                </div>
                <div style={{font:"600 12px/1.4 'Bricolage Grotesque'",color:"#52525b",marginTop:4}}>{t.pitch}</div>
              </button>
            ))}
          </div>
          <input value={org} onChange={e=>setOrg(e.target.value)}
            placeholder={_t(lang,"Nom de l'établissement (optionnel)","Property name (optional)","Nombre del establecimiento (opcional)")}
            aria-label={_t(lang,"Nom de l'établissement (optionnel)","Property name (optional)","Nombre del establecimiento (opcional)")}
            style={inputStyle}/>
          <input type="email" inputMode="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter")submit()}}
            placeholder={_t(lang,"Votre email pro","Your work email","Su email de trabajo")}
            aria-label={_t(lang,"Votre email pro","Your work email","Su email de trabajo")}
            style={{...inputStyle,padding:"14px 15px",marginBottom:11}}/>
          <button onClick={submit} disabled={!valid||busy} style={{width:"100%",textAlign:"center",font:"800 16px/1 'Bricolage Grotesque'",padding:16,borderRadius:15,border:`3px solid ${I.ink}`,boxShadow:`3px 3px 0 ${I.ink}`,background:valid?I.gold:"#e7e2d4",color:I.ink,cursor:valid&&!busy?"pointer":"default",opacity:valid?1:.7}}>{busy?_t(lang,"Activation…","Activating…","Activando…"):cur.cta}</button>
          {errBox}
          <div style={{font:"700 11px/1.3 'Bricolage Grotesque'",color:I.sub,textAlign:"center",marginTop:9}}>{_t(lang,"Essai 30 j, sans carte, aucun prélèvement automatique · −2 mois en annuel · stop quand vous voulez","30-day trial, no card, no auto-charge · 2 months free yearly · stop anytime","Prueba 30 días, sin tarjeta, sin cobro automático · 2 meses gratis al año · pare cuando quiera")}</div>
          {consentBox}
          {payUrlOf(tier)&&<div style={{textAlign:"center",marginTop:8}}>
            <a href={payUrlOf(tier)} onClick={()=>{try{track("sg_b2b_paylink_click",{tier})}catch(_){}}} style={{font:"800 12.5px/1 'Bricolage Grotesque'",color:I.ink,textDecoration:"underline"}}>{_t(lang,"Ou payez l'année directement →","Or pay yearly directly →","O paga el año directamente →")}</a>
          </div>}
        </>:!sent&&step===1?<div key={1} className="sgseq-step">
          {/* ── É1 CONSTAT + CADEAU (temps 1+2+3) : le verdict RÉEL, gratuit, avant tout ask. ── */}
          <div ref={stepTitleRef} tabIndex={-1} style={titleStyle}>{bName
            ?_t(lang,`${bName}, ce matin. Mesurée, pas devinée.`,`${bName}, this morning. Measured, not guessed.`,`${bName}, esta mañana. Medida, no adivinada.`)
            :_t(lang,"Vos plages, ce matin. Mesurées, pas devinées.","Your beaches, this morning. Measured, not guessed.","Sus playas, esta mañana. Medidas, no adivinadas.")}</div>
          {lvl&&st1?<>
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px 13px",border:`2.5px solid ${I.ink}`,borderRadius:14,background:"#fff",boxShadow:`3px 3px 0 ${I.ink}`}}>
              <span style={{width:16,height:16,borderRadius:"50%",background:st1.c,border:`2px solid ${I.ink}`,flexShrink:0}} aria-hidden="true"/>
              <div style={{minWidth:0}}>
                <div style={{font:"800 14.5px/1.2 'Bricolage Grotesque'",color:I.ink}}>{bName||nameOf(lvl)} · {st1.l}</div>
                <div style={{font:"700 11px/1.4 'Bricolage Grotesque'",color:"#52525b",marginTop:3}}>
                  {lvl.confidence?_t(lang,`confiance ${lvl.confidence} %`,`${lvl.confidence}% confidence`,`confianza ${lvl.confidence} %`):null}
                  {lvl.confidence&&freshLine?" · ":null}{freshLine}
                </div>
              </div>
            </div>
          </>:totalCount>0?<>
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px 13px",border:`2.5px solid ${I.ink}`,borderRadius:14,background:"#fff",boxShadow:`3px 3px 0 ${I.ink}`}}>
              <span style={{fontSize:20,flexShrink:0}} aria-hidden="true">🛰️</span>
              <div>
                <div style={{font:"800 14.5px/1.2 'Bricolage Grotesque'",color:I.ink}}>{_t(lang,`${cleanCount}/${totalCount} plages propres ce matin`,`${cleanCount}/${totalCount} beaches clean this morning`,`${cleanCount}/${totalCount} playas limpias esta mañana`)}</div>
                {freshLine&&<div style={{font:"700 11px/1.4 'Bricolage Grotesque'",color:"#52525b",marginTop:3}}>{freshLine}</div>}
              </div>
            </div>
            {pickable.length>0&&<select className="b2f-sel" value={pickedId} aria-label={_t(lang,"Votre plage (optionnel)","Your beach (optional)","Su playa (opcional)")}
              onChange={e=>{setPickedId(e.target.value);if(e.target.value){try{track("sg_b2b_beach_pick",{mode:"picked"})}catch(_){}}}}>
              <option value="">{_t(lang,"Votre plage (optionnel)…","Your beach (optional)…","Su playa (opcional)…")}</option>
              {pickable.map(o=><option key={o.sid} value={o.sid}>{o.name}</option>)}
            </select>}
          </>:<>
            <div style={{padding:"12px 13px",border:`2.5px solid ${I.ink}`,borderRadius:14,background:"#fff",boxShadow:`3px 3px 0 ${I.ink}`,font:"700 13px/1.45 'Bricolage Grotesque'",color:"#41414a"}}>
              🛰️ {_t(lang,"Nous vérifions régulièrement si une nouvelle observation satellite est disponible. L'heure de la dernière observation est affichée…","We check for new source observations several times a day. The latest observation time is shown…","Comprobamos varias veces al día si hay nuevas observaciones de la fuente. Se muestra la hora de la última observación…")}
            </div>
          </>}
          <div style={{...bodyStyle,marginTop:11}}>{_t(lang,"Ce verdict est public et gratuit — vos clients comme vos administrés le consultent déjà avant de venir.","This verdict is public and free — your guests and your citizens already check it before coming.","Este veredicto es público y gratuito — sus clientes y sus ciudadanos ya lo consultan antes de venir.")}</div>
          <div style={{font:"700 13px/1.4 'Bricolage Grotesque'",color:I.ink,marginBottom:13}}>{_t(lang,"Personne n'aime le découvrir dans un avis client.","No one likes finding out in a guest review.","A nadie le gusta descubrirlo en una reseña.")}</div>
          <button className="b2f-cta" onClick={()=>goStep(2)}>{bName
            ?_t(lang,`Voir la semaine propre de ${bName} →`,`See the clean week for ${bName} →`,`Ver la semana de ${bName} →`)
            :_t(lang,"Voir la semaine de vos plages →","See the week for your beaches →","Ver la semana de sus playas →")}</button>
          {priceChip}
        </div>:!sent&&step===2?<div key={2} className="sgseq-step">
          {/* ── É2 RENVERSEMENT + HONNÊTETÉ AUDITÉE (temps 4+5) : la semaine réelle
              verrouillée (Auj/Dem = SEULS jours réels du JSON — jamais une couleur
              fabriquée sur J+2…J+6, loi moat) + le registre d'erreurs public. ── */}
          <div ref={stepTitleRef} tabIndex={-1} style={titleStyle}>{_t(lang,"La fin de l'histoire, avant vos invités.","The end of the story — before your guests.","El final de la historia — antes que sus huéspedes.")}</div>
          <div style={bodyStyle}>{_t(lang,"Le satellite voit les bancs au large des jours avant la côte. Vous préparez, vous informez — clients comme administrés.","The satellite spots offshore rafts days before they reach the coast. You prepare, you inform — guests and citizens alike.","El satélite ve los bancos en alta mar días antes de que lleguen a la costa. Usted se prepara, usted informa — clientes y ciudadanos por igual.")}</div>
          {fcLvl&&fcDays.length>0&&<div className="b2f-fc">
            <div className="b2f-fc-top"><span>{_t(lang,"Prévision 7 jours","7-day forecast","Pronóstico 7 días")}</span><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{fcName}</span></div>
            <div className="b2f-fc-grid">
              {Array.from({length:7},(_,i)=>{
                const d=i<2?fcDays[i]:null
                const stc=d?(STATUS[d.status]||null):null
                return(<div key={i} className={"b2f-fc-day"+(d?"":" lock")}>
                  <div className="b2f-fc-lab">{dayLab(i)}</div>
                  {d&&stc?<><div className="b2f-fc-dot" style={{background:stc.c}}/><div className="b2f-fc-conf">{d.confidence?d.confidence+" %":""}</div></>
                    :<div aria-hidden="true" style={{fontSize:13,lineHeight:"14px",color:"#6a6478"}}>🔒</div>}
                </div>)
              })}
            </div>
          </div>}
          <div style={{font:"800 12px/1.4 'Bricolage Grotesque'",color:I.ink,background:`linear-gradient(180deg,#ffe9a8,#ffd75e)`,border:`2.5px solid ${I.ink}`,borderRadius:11,boxShadow:`2px 2px 0 ${I.ink}`,padding:"9px 12px",marginBottom:12}}>
            {_t(lang,"Les 7 jours, plage par plage — inclus dans l'essai 30 j","All 7 days, beach by beach — included in the 30-day trial","Los 7 días, playa por playa — incluidos en la prueba de 30 días")}
          </div>
          <div style={{padding:"11px 12px",border:`2.5px solid ${I.ink}`,borderRadius:14,background:"#fff",boxShadow:`2px 2px 0 ${I.ink}`,marginBottom:12}}>
            {proofLine&&<div style={{font:"800 12.5px/1.4 'Bricolage Grotesque'",color:I.ink}}>{proofLine}</div>}
            <div style={{font:"700 11px/1.45 'Bricolage Grotesque'",color:"#52525b",marginTop:proofLine?5:0}}>{_t(lang,"Périmètre, fenêtre et erreurs dans le registre · confiance affichée sur chaque alerte","Scope, window and misses in the record · confidence shown on every alert","Alcance, ventana y errores en el registro · confianza en cada alerta")}</div>
            <a href={_relHref(lang)} target="_blank" rel="noopener" onClick={()=>{try{track("sg_b2b_rel_click",{step:2})}catch(_){}}} style={{display:"inline-block",font:"800 12px/1.4 'Bricolage Grotesque'",color:I.ink,textDecoration:"underline",marginTop:6}}>{_t(lang,"Vérifier le registre public →","Check the public record →","Ver el registro público →")}</a>
          </div>
          <button className="b2f-cta" onClick={()=>goStep(3)}>{_t(lang,"Voir l'offre Pro →","See the Pro offer →","Ver la oferta Pro →")}</button>
          <div style={{font:"600 11px/1.4 'Bricolage Grotesque'",color:"#6a6478",fontStyle:"italic",textAlign:"center",marginTop:10}}>{_t(lang,"Il regarde la mer, jamais vos clients.","He watches the sea, never your guests.","Mira el mar, nunca a sus clientes.")}</div>
        </div>:!sent&&step===3?<div key={3} className="sgseq-step">
          {/* ── É3 OFFRE HIÉRARCHISÉE (temps 6a) : UNE décision — le format. Pro héros,
              Brief/Territoire = rangées compactes visibles SANS clic (WTP non biaisée). ── */}
          <div ref={stepTitleRef} tabIndex={-1} style={titleStyle}>{_t(lang,"Choisissez votre format. L'essai est offert.","Pick your format. The trial is on us.","Elija su formato. La prueba es gratis.")}</div>
          <div className="b2f-hero" style={{marginBottom:9}}>
            {cur.featured&&<span style={{position:"absolute",top:-9,right:12,font:"800 9px/1 'Bricolage Grotesque'",letterSpacing:".06em",textTransform:"uppercase",background:I.ink,color:I.gold,padding:"3px 7px",borderRadius:5}}>{_t(lang,"Populaire","Popular","Popular")}</span>}
            <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:8}}>
              <span style={{font:"800 16px/1.1 'Bricolage Grotesque'",color:I.ink}}>{cur.icon} {cur.name}</span>
              <span style={{font:"800 13.5px/1.2 'Bricolage Grotesque'",color:I.ink,whiteSpace:"nowrap"}}>{cur.id==="pro"&&proPay&&proPay.amt
                ?_t(lang,`79 €/mois ou ${proPay.amt}/an`,`€79/mo or ${proPay.amt}/yr`,`79 €/mes o ${proPay.amt}/año`)
                :cur.price}</span>
            </div>
            {cur.id==="pro"?<ul style={{margin:"8px 0 2px",padding:"0 0 0 16px",font:"600 12.5px/1.5 'Bricolage Grotesque'",color:"#33333c"}}>
              <li>{_t(lang,"Mis en avant dans l'app au moment où le voyageur vérifie avant de réserver","Featured in the app right when travelers check before booking","Destacado en la app justo cuando el viajero comprueba antes de reservar")}</li>
              <li>{_t(lang,"Brief du matin + alerte avant l'échouage","Morning brief + alert before it lands","Informe matinal + alerta antes de la llegada")}</li>
              <li>{_t(lang,"Prévision 7 jours + encart à vos couleurs sur votre site","7-day forecast + a panel in your colors on your website","Pronóstico 7 días + panel con sus colores en su web")}</li>
            </ul>:<div style={{font:"600 12.5px/1.5 'Bricolage Grotesque'",color:"#33333c",marginTop:7}}>{cur.pitch}</div>}
            <div style={{font:"700 11px/1.3 'Bricolage Grotesque'",color:"#6a6478",marginTop:6}}>{cur.id==="pro"?_t(lang,"Pour hôtels & resorts. 2 mois offerts en annuel.","For hotels & resorts. 2 months free yearly.","Para hoteles y resorts. 2 meses gratis al año."):null}</div>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:7,marginBottom:12}}>
            {TIERS.filter(t=>t.id!==tier).map(t=>(
              <button key={t.id} className="b2f-row" onClick={()=>{setTier(t.id);try{track("sg_b2b_tier_select",{tier:t.id})}catch(_){}}}>
                <span style={{font:"800 13px/1.35 'Bricolage Grotesque'"}}>{t.icon} {t.name} — {t.price}</span>
                <span style={{font:"600 12px/1.35 'Bricolage Grotesque'",color:"#52525b",display:"block"}}>{t.id==="brief"
                  ?_t(lang,"Le brief quotidien par email. Gîtes, restos, clubs plage.","The daily brief by email. Guesthouses, restaurants, beach clubs.","El informe diario por email. Alojamientos, restaurantes, clubes de playa.")
                  :t.id==="territoire"?_t(lang,"Communes & offices de tourisme : multi-plages, rapports, API.","Towns & tourism boards: multi-beach, reports, API.","Municipios y oficinas de turismo: multi-playa, informes, API.")
                  :_t(lang,"Hôtels & resorts : app + brief + alertes + widget.","Hotels & resorts: app + brief + alerts + widget.","Hoteles y resorts: app + informe + alertas + widget.")}</span>
              </button>
            ))}
          </div>
          <button className="b2f-cta" onClick={()=>goStep(4)}>{_t(lang,"Démarrer l'essai 30 j — sans carte →","Start the 30-day trial — no card →","Empezar la prueba de 30 días — sin tarjeta →")}</button>
          <div style={{font:"700 11px/1.3 'Bricolage Grotesque'",color:I.sub,textAlign:"center",marginTop:9}}>{_t(lang,"Essai 30 j, sans carte, aucun prélèvement automatique · stop quand vous voulez","30-day trial, no card, no auto-charge · stop anytime","Prueba 30 días, sin tarjeta, sin cobro automático · pare cuando quiera")}</div>
        </div>:!sent?<div key={4} className="sgseq-step">
          {/* ── É4 L'ASK ISOLÉ (temps 6b) : le SEUL écran qui demande quelque chose.
              submit() STRICTEMENT INCHANGÉ (money-path). Paylink = 1re apparition. ── */}
          <div ref={stepTitleRef} tabIndex={-1} style={titleStyle}>{_t(lang,"Votre accès s'ouvre maintenant.","Your access opens now.","Su acceso se abre ahora.")}</div>
          <button className="b2f-row" onClick={()=>goBack(4)} style={{marginBottom:10}} aria-label={_t(lang,"Modifier le format","Change format","Cambiar formato")}>
            <span style={{font:"800 12.5px/1.35 'Bricolage Grotesque'"}}>{cur.icon} {cur.name} · {cur.id==="pro"&&proPay&&proPay.amt?_t(lang,`79 €/mois ou ${proPay.amt}/an`,`€79/mo or ${proPay.amt}/yr`,`79 €/mes o ${proPay.amt}/año`):cur.price} · {_t(lang,"essai 30 j sans carte","30-day trial, no card","prueba 30 días sin tarjeta")}</span>
            <span style={{font:"800 12px/1.35 'Bricolage Grotesque'",color:"#6a6478",display:"block",marginTop:2}}>{_t(lang,"Modifier ‹","Change ‹","Cambiar ‹")}</span>
          </button>
          {tier==="pro"&&<>
            <div style={{border:`2.5px solid ${I.ink}`,borderRadius:14,overflow:"hidden",boxShadow:`3px 3px 0 ${I.ink}`,background:"#fff",marginBottom:5}}>
              <div style={{padding:"8px 12px",background:"#0a1620",color:"#fdfcf7",display:"flex",justifyContent:"space-between",gap:8}}>
                <span style={{font:"800 12px/1.3 'Bricolage Grotesque'",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{org.trim()||_t(lang,"Votre établissement","Your property","Su establecimiento")}</span>
                <span style={{font:"700 10.5px/1.4 'Bricolage Grotesque'",opacity:.75,whiteSpace:"nowrap"}}>{_t(lang,"par Le Veilleur","by Le Veilleur","por Le Veilleur")}</span>
              </div>
              <div style={{padding:"9px 12px",display:"flex",alignItems:"center",gap:8}}>
                {lvl&&st1?<><span style={{width:12,height:12,borderRadius:"50%",background:st1.c,border:`2px solid ${I.ink}`,flexShrink:0}} aria-hidden="true"/>
                  <span style={{font:"800 12.5px/1.3 'Bricolage Grotesque'",color:I.ink}}>{(bName||nameOf(lvl))} · {st1.l}</span></>
                  :<span style={{font:"700 12px/1.4 'Bricolage Grotesque'",color:"#52525b"}}>{_t(lang,"Le verdict satellite du jour de votre plage","Today's satellite verdict for your beach","El veredicto satelital del día de su playa")}</span>}
              </div>
            </div>
            <div style={{font:"700 10.5px/1.3 'Bricolage Grotesque'",color:"#6a6478",marginBottom:10}}>{_t(lang,"Votre encart, à vos couleurs, sur votre site.","Your panel, in your colors, on your website.","Su panel, con sus colores, en su web.")}</div>
          </>}
          <input value={org} onChange={onOrgChange}
            placeholder={_t(lang,"Nom de l'établissement ou de la collectivité (optionnel)","Property or organization name (optional)","Nombre del establecimiento o de la entidad (opcional)")}
            aria-label={_t(lang,"Nom de l'établissement ou de la collectivité (optionnel)","Property or organization name (optional)","Nombre del establecimiento o de la entidad (opcional)")}
            style={inputStyle}/>
          <input type="email" inputMode="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter")submit()}}
            placeholder={_t(lang,"Votre email pro","Your work email","Su email de trabajo")}
            aria-label={_t(lang,"Votre email pro","Your work email","Su email de trabajo")}
            style={{...inputStyle,padding:"14px 15px",marginBottom:11}}/>
          <button className="b2f-cta" onClick={submit} disabled={!valid||busy}>{busy?_t(lang,"Activation…","Activating…","Activando…"):_t(lang,"Activer mon essai 30 j →","Activate my 30-day trial →","Activar mi prueba de 30 días →")}</button>
          {errBox}
          <div style={{font:"700 11px/1.4 'Bricolage Grotesque'",color:I.sub,textAlign:"center",marginTop:9}}>{_t(lang,"Accès immédiat — aucun email de confirmation à cliquer · premier brief demain matin à 7 h","Instant access — no confirmation email to click · first brief in your inbox tomorrow at 7am","Acceso inmediato — sin email de confirmación · primer informe mañana a las 7 h")}</div>
          <div style={{font:"600 10.5px/1.45 'Bricolage Grotesque'",color:"#6a6478",textAlign:"center",marginTop:7}}>{_t(lang,"Votre email sert à ouvrir votre accès et vous envoyer le brief (intérêt légitime) · conservé 12 mois · supprimé sur simple demande.","Your email is used to open your access and send your brief (legitimate interest) · kept 12 months · deleted on request.","Su email sirve para abrir su acceso y enviarle el informe (interés legítimo) · conservado 12 meses · eliminado a petición.")}</div>
          {consentBox}
          {(tier==="pro"||tier==="brief")&&payOf(tier)&&<div style={{textAlign:"center",marginTop:9}}>
            <a href={payOf(tier).url} onClick={()=>{try{track("sg_b2b_paylink_click",{tier,at:"ask"})}catch(_){}}} style={{font:"800 12.5px/1.5 'Bricolage Grotesque'",color:I.ink,textDecoration:"underline"}}>{_t(lang,`Déjà décidé ? Payez l'année directement — ${payOf(tier).amt} (2 mois offerts) →`,`Already decided? Pay the year directly — ${payOf(tier).amt} (2 months free) →`,`¿Ya decidido? Pague el año directamente — ${payOf(tier).amt} (2 meses gratis) →`)}</a>
          </div>}
        </div>:token?<>
          {/* Essai activé INSTANTANÉMENT : token Pro 30 j en main → on envoie l'hôtel
             droit dans son espace (?k=token) déjà marque-blanche. Zéro attente, zéro call. */}
          <div style={{fontFamily:"'Anton',sans-serif",fontSize:26,lineHeight:1,textTransform:"uppercase",letterSpacing:"-.5px",color:"#1c8f4e",margin:"15px 0 8px"}}>{_t(lang,"Essai activé ✓","Trial activated ✓","Prueba activada ✓")}</div>
          <div style={{font:"600 14px/1.5 'Bricolage Grotesque'",color:"#41414a",marginBottom:8}}>{_t(lang,"Votre accès Pro 30 jours est actif. Ouvrez votre espace pour brancher votre widget et vos alertes — on vient aussi de vous l'envoyer par email.","Your 30-day Pro access is live. Open your space to set up your widget and alerts — we've also just emailed it to you.","Su acceso Pro de 30 días está activo. Abra su espacio para configurar su widget y alertas — también se lo enviamos por email.")}</div>
          <div style={{font:"700 12.5px/1.4 'Bricolage Grotesque'",color:I.ink,marginBottom:14}}>{_t(lang,"Premier brief demain matin dans votre boîte.","First brief lands in your inbox tomorrow morning.","Primer informe mañana por la mañana en su correo.")}</div>
          <a href={`/pro/espace/?k=${encodeURIComponent(token)}`} onClick={()=>{try{track("sg_b2b_space_open",{tier:cur.id})}catch(_){}}} style={{display:"block",width:"100%",boxSizing:"border-box",textAlign:"center",textDecoration:"none",font:"800 16px/1 'Bricolage Grotesque'",padding:16,borderRadius:15,border:`3px solid ${I.ink}`,boxShadow:`3px 3px 0 ${I.ink}`,background:I.gold,color:I.ink,cursor:"pointer"}}>{_t(lang,"Ouvrir mon espace Pro →","Open my Pro space →","Abrir mi espacio Pro →")}</a>
          {/* Paylink annuel au PIC DE CONVICTION (post-activation, réciprocité maximale) —
             pro/brief seulement, JAMAIS territoire (le parcours devis/BDC occupe la place). */}
          {(tier==="pro"||tier==="brief")&&payOf(tier)&&<div style={{textAlign:"center",marginTop:10}}>
            <a href={payOf(tier).url} onClick={()=>{try{track("sg_b2b_paylink_click",{tier,at:"confirm"})}catch(_){}}} style={{font:"800 12.5px/1.5 'Bricolage Grotesque'",color:I.ink,textDecoration:"underline"}}>{_t(lang,`Vous savez déjà que vous resterez ? L'année : ${payOf(tier).amt} (2 mois offerts) →`,`Already know you'll stay? The year: ${payOf(tier).amt} (2 months free) →`,`¿Ya sabe que se quedará? El año: ${payOf(tier).amt} (2 meses gratis) →`)}</a>
          </div>}
          {/* Territoire (mairies/communes) : accès déjà ouvert + opt-in « programmons un point »
             → demande de devis/RDV transférée au fondateur (b2b-meeting.php). Funnel hybride. */}
          {tier==="territoire"&&<TerritoireMeeting lang={lang} email={email.trim()} org={org.trim()}/>}
        </>:<>
          <div style={{fontFamily:"'Anton',sans-serif",fontSize:26,lineHeight:1,textTransform:"uppercase",letterSpacing:"-.5px",color:"#1c8f4e",margin:"15px 0 8px"}}>{_t(lang,"Bien reçu ✓","Got it ✓","¡Recibido ✓")}</div>
          <div style={{font:"600 14px/1.5 'Bricolage Grotesque'",color:"#41414a",marginBottom:16}}>{tier==="territoire"
            ? _t(lang,"On vous recontacte sous 24h pour cadrer votre déploiement multi-plages.","We'll get back to you within 24h to scope your multi-beach rollout.","Le contactamos en 24h para definir su despliegue multiplaya.")
            : _t(lang,"On vous recontacte sous 24h pour activer votre surveillance et démarrer.","We'll get back to you within 24h to set up your monitoring.","Le contactamos en 24h para activar su monitoreo.")}</div>
          <button onClick={onClose} style={{width:"100%",textAlign:"center",font:"800 15px/1 'Bricolage Grotesque'",padding:15,borderRadius:15,border:`3px solid ${I.ink}`,boxShadow:`3px 3px 0 ${I.ink}`,background:I.gold,color:I.ink,cursor:"pointer"}}>{_t(lang,"Fermer","Close","Cerrar")}</button>
        </>}
      </div>
    </div>
  )
}

// ── WorldPaywall — skin « continuité du monde SVG » (A/B pw_world). Jury winner.
// MÊME signature de props que ComicPaywall → ZÉRO logique de paiement ici (le CTA
// onStart ouvre le storefront des passes — paiement unique, 2026-12-08). Le paywall
// PROLONGE l'univers
// de la carte : même mer golden-hour, même langage comic, même Veilleur. On VEND la prévision
// en la MONTRANT (aperçu 7 jours, Auj/Dem révélés verts, J+2…J+6 verrouillés). Classes .pww-*
// pour ne pas collisionner avec ComicPaywall (.pwx-*). reduced-motion respecté (tableau, pas
// aquarium). Asset validé : design/wow-candidates/paywall-world-continuity.html.
function WorldPaywall({lang,beach,topName,topScore,exSwitch,wkend,ctxName,ctxStatus,cleanCount,totalCount,recordProof,allCalm,pwCalm,seasonMsg,onStart,onAlready,onClose,onB2B,onSeason,captureMode}){
   // Verdict plage (depuis le contexte d'ouverture) → loc affichée dans l'aperçu 7 jours.
   const ST=ctxStatus||(beach&&beach.status)||null
   const ctxLoc=ctxName||topName||null
   // RETIRÉ 2026-12-08 (paiement unique) : les dérivations d'abonnement (pMo/pYr/
  // saveYr/eqMo/perDay/ctaSub) et le toggle Mensuel/Annuel. L'abonnement 4,99 €/49 €
  // n'a jamais eu de checkout fonctionnel (diagnostic sargagame-paywall) ; le CTA
  // ouvre désormais le storefront des passes (onStart → showPass, parent).
  // Cadenas SVG réutilisé (jours verrouillés + bandeau + footer secure).
  const Lock=({s})=>(<svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>)
  // Aperçu 7 jours = STATIQUE / illustratif (pas de fausse donnée live), Auj/Dem verts.
  const dayNames=lang==="en"?["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]:lang==="es"?["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"]:["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"]
  const today=new Date().getDay() // 0=Dim
  const dn=i=>{if(i===0)return _t(lang,"Auj","Today","Hoy");if(i===1)return _t(lang,"Dem","Tom","Mañ");return dayNames[(today+i)%7]}
  const previewDots=["ok","ok","mod","bad","bad","mod","ok"] // illustratif
  return(<>
    <style>{`
      .pww-wrap{--bg:#FDFCF7;--gold:#E8A800;--goldL:#FFC72C;--goldLL:#FFE47A;--teal:#009E8E;--tealL:#1EC8B0;--green:#22C55E;--coral:#E8522A;--ink:#0D0D0D;--mid:#5A5A5A;
        font-family:"Bricolage Grotesque",system-ui,sans-serif;color:var(--ink);margin:-28px -24px -20px;position:relative;
        background:var(--bg);
        background-image:radial-gradient(rgba(13,13,13,.045) 1.1px,transparent 1.2px) 0 0/7px 7px,radial-gradient(rgba(13,13,13,.045) 1.1px,transparent 1.2px) 3.5px 3.5px/7px 7px}
      .pww-anton{font-family:"AntonLC","Anton",Impact,"Arial Narrow",sans-serif;font-weight:400;text-transform:uppercase;letter-spacing:-.02em}
      /* HERO */
      .pww-hero{position:relative;height:150px;border-bottom:3px solid var(--ink);overflow:hidden}
      .pww-hero>svg.pww-sc{position:absolute;inset:0;width:100%;height:100%;display:block}
      .pww-eyebrow{position:absolute;left:12px;top:12px;z-index:4;font-size:10px;letter-spacing:1.3px;padding:4px 9px;border-radius:6px;color:var(--ink);background:var(--goldL);border:2px solid var(--ink);box-shadow:2px 2px 0 var(--ink)}
      .pww-season{position:absolute;right:12px;top:14px;z-index:4;font-size:9.5px;font-weight:800;color:#fff;background:rgba(13,13,13,.62);border:1.5px solid rgba(255,255,255,.85);border-radius:20px;padding:3px 9px;letter-spacing:.3px}
      .pww-veil{position:absolute;left:50%;bottom:-2px;transform:translateX(-50%);z-index:3;filter:drop-shadow(2px 3px 0 rgba(13,13,13,.45))}
      .pww-vbubble{position:absolute;right:10px;top:30px;z-index:5;max-width:150px;background:#fff;border:2.5px solid var(--ink);border-radius:14px;padding:7px 10px;font-size:11px;font-weight:700;line-height:1.28;color:var(--ink);box-shadow:3px 3px 0 rgba(13,13,13,.9)}
      .pww-vbubble b{color:var(--coral)}
      .pww-vbubble:after{content:"";position:absolute;left:24px;bottom:-12px;width:16px;height:13px;background:#fff;border-left:2.5px solid var(--ink);border-bottom:2.5px solid var(--ink);transform:skewX(-18deg)}
      /* BODY */
      .pww-body{position:relative;z-index:1;padding:15px 17px 16px}
      .pww-title{font-size:30px;line-height:.96;margin:2px 0 8px;color:var(--ink);text-shadow:2px 2px 0 var(--goldLL)}
      .pww-title em{font-style:normal;color:var(--coral);text-shadow:2px 2px 0 var(--goldLL),4px 4px 0 var(--ink)}
      .pww-sub{font-size:13px;font-weight:600;color:#1c2c2c;margin:0 0 13px;line-height:1.32}
      .pww-sub b{color:var(--ink)}
      /* APERÇU 7 JOURS */
      .pww-fcast{position:relative;border:2.5px solid var(--ink);border-radius:16px;overflow:hidden;box-shadow:4px 4px 0 var(--ink);background:#fff;margin-bottom:13px;cursor:pointer}
      .pww-fcast:focus-visible{outline:2px solid var(--gold,#FFC72C);outline-offset:2px}
      .pww-fcast-top{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:linear-gradient(180deg,#10343a,#0c272b);border-bottom:2.5px solid var(--ink)}
      .pww-fcast-top .ttl{font-size:11px;letter-spacing:.6px;color:#fff}
      .pww-fcast-top .loc{font-size:10px;font-weight:800;color:var(--goldL)}
      .pww-fcast-curve{position:absolute;left:0;right:0;top:40px;height:50px;z-index:0;pointer-events:none}
      .pww-days{position:relative;z-index:1;display:grid;grid-template-columns:repeat(7,1fr);gap:0;padding:9px 4px 10px}
      .pww-day{text-align:center;position:relative}
      .pww-day .ddn{font-size:8.5px;font-weight:800;color:var(--mid);text-transform:uppercase;letter-spacing:.1px}
      .pww-day .ddot{width:16px;height:16px;border-radius:50%;border:2px solid var(--ink);margin:6px auto 4px;box-shadow:1.5px 1.5px 0 rgba(13,13,13,.22)}
      .pww-day .dvd{font-size:7.5px;font-weight:800;color:var(--ink);line-height:1}
      .pww-day .ddot.ok{background:var(--green)}.pww-day .ddot.mod{background:var(--goldL)}.pww-day .ddot.bad{background:var(--coral)}
      .pww-day.lock{filter:saturate(.22);opacity:.92}
      .pww-day.lock .ddot{background:repeating-linear-gradient(45deg,#cfcabb,#cfcabb 3px,#e4e0d4 3px,#e4e0d4 6px)}
      .pww-day.lock .dvd{display:flex;justify-content:center;color:#9a9484}
      .pww-lockdiv{position:absolute;z-index:2;top:38px;bottom:9px;left:calc(2/7*100%);border-left:2.5px dashed var(--ink);opacity:.7;pointer-events:none}
      /* .pww-lockbar (ex-.pww-lockcta) : RENOMMÉE pour échapper à .theme-X [class*="cta"]
         qui en faisait un CTA plein recoloré (manga noir, arcade magenta, sticker rose)
         avec un <b> ink illisible. Garde le bandeau golden + texte ink (>9:1). */
      .pww-lockbar{position:relative;z-index:3;display:flex;align-items:center;justify-content:center;gap:7px;padding:7px 10px;background:linear-gradient(180deg,var(--goldLL),var(--goldL));border-top:2.5px solid var(--ink);color:var(--ink)}
      .pww-lockbar b{font-size:10.5px;font-weight:800;color:var(--ink);letter-spacing:.2px}
      /* PERKS */
      /* Économie annuelle (mesurée, calculée depuis les prix réels de la région) */
  .pww-save{display:block;margin-top:3px;font:800 10px/1.25 "Bricolage Grotesque",sans-serif;color:#0b6b3a;letter-spacing:.2px}
  .pww-perks{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
      .pww-perk{display:flex;align-items:center;gap:10px;background:#fff;border:2.5px solid var(--ink);border-radius:13px;padding:9px 12px;box-shadow:3px 3px 0 var(--ink)}
      .pww-perk .pic{flex:0 0 auto;width:34px;height:34px;border-radius:9px;border:2.5px solid var(--ink);display:grid;place-items:center;box-shadow:2px 2px 0 var(--ink)}
      .pww-perk.a .pic{background:var(--goldLL)}.pww-perk.b .pic{background:var(--tealL)}.pww-perk.c .pic{background:#ffd0c2}
      .pww-perk b{display:block;font-size:13px;font-weight:800;color:var(--ink);line-height:1.15}
      .pww-perk em{display:block;font-style:normal;font-size:11px;font-weight:600;color:var(--mid);margin-top:1px;line-height:1.25}
      .pww-proof{display:flex;align-items:center;justify-content:center;gap:6px;margin:0 0 15px;font-size:11px;font-weight:700;color:#1c2c2c;text-align:center}
      .pww-proof .pls{width:8px;height:8px;border-radius:50%;background:var(--green);flex:0 0 auto;box-shadow:0 0 0 0 rgba(34,197,94,.5);animation:pwwPulse 2.4s infinite}
      /* .pww-record : palmarès audité (moat « publie aussi ses erreurs », temps #5)
         — miroir ADDITIF de .pwx-record (ComicPaywall) aux tokens golden/ink de World. */
      .pww-record{display:flex;align-items:center;gap:9px;margin:0 0 15px;padding:9px 12px;border-radius:12px;background:#fdf6e3;border:2.5px solid var(--ink);box-shadow:3px 3px 0 var(--ink)}
      .pww-record .pww-rdot{color:var(--green);font-size:11px;flex:0 0 auto;filter:drop-shadow(0 0 3px rgba(34,197,94,.7))}
      .pww-record b{display:block;font-size:12px;font-weight:800;color:var(--ink);line-height:1.25}
      .pww-record em{display:block;font-style:normal;font-size:10.5px;font-weight:700;color:#1f3a28;margin-top:2px}
      .pww-record a{display:inline-block;margin-top:4px;font-size:10.5px;font-weight:800;color:var(--green);text-decoration:underline}
      @keyframes pwwPulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.45)}70%{box-shadow:0 0 0 7px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
      /* PLANS */
      .pww-plans{display:flex;gap:9px;margin-bottom:12px}
      .pww-plan{flex:1;border:2.5px solid var(--ink);border-radius:13px;padding:13px 9px 11px;cursor:pointer;position:relative;text-align:center;background:#fff;color:var(--ink);box-shadow:2px 2px 0 var(--ink);font-family:inherit;forced-color-adjust:none;transition:transform .09s,box-shadow .09s,background .12s}
      .pww-plan:active{transform:translate(1px,1px)}
      .pww-plan.on{background:linear-gradient(180deg,var(--goldLL),var(--goldL));box-shadow:0 4px 0 var(--ink)}
      .pww-plan .pww-pn{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.4px;color:var(--ink)}
      .pww-plan .pww-pr{display:block;margin-top:3px;font-family:"AntonLC","Anton",Impact,sans-serif;font-size:21px;line-height:1}
      .pww-plan .pww-pr small{font-size:11px;font-weight:600;letter-spacing:0;font-family:"Bricolage Grotesque",system-ui,sans-serif}
      .pww-plan .pww-eq{display:block;font-size:9.5px;font-weight:800;color:#8a6a12;margin-top:3px}
      .pww-plan.on .pww-eq{color:#7a5a06}
      .pww-plan .pww-none{display:block;font-size:9.5px;font-weight:700;color:transparent;margin-top:3px;user-select:none}
      .pww-slam{position:absolute;top:-15px;right:-13px;z-index:5;width:50px;height:50px;display:grid;place-items:center;transform:rotate(-14deg);pointer-events:none}
      .pww-slam svg{position:absolute;inset:0;width:100%;height:100%}
      .pww-slam span{position:relative;font-family:"AntonLC","Anton",Impact,sans-serif;font-size:14px;color:#fff;line-height:.9;text-align:center;text-shadow:1.5px 1.5px 0 rgba(0,0,0,.35);letter-spacing:.2px}
      .pww-selck{position:absolute;top:7px;left:7px;width:19px;height:19px;border-radius:50%;border:2.5px solid var(--ink);background:var(--goldL);display:grid;place-items:center;box-shadow:1.5px 1.5px 0 var(--ink);opacity:0;transform:scale(.55);transition:opacity .12s,transform .12s}
      .pww-selck svg{width:11px;height:11px;display:block}
      .pww-plan.on .pww-selck{opacity:1;transform:scale(1)}
      /* CTA */
      /* CTA premium = OR dans TOUS les arms du A/B thèmes (bible : or = action premium).
         .pww-wrap .pww-gobtn (0,2,0) + !important bat les règles .theme-X button (0,1,1) ;
         le nom sans "cta" échappe à .theme-X [class*="cta"]. */
      .pww-wrap .pww-gobtn{display:block;width:100%;border:3px solid var(--ink)!important;border-radius:15px!important;padding:14px 16px 13px;cursor:pointer;font-family:inherit;text-align:center;background:linear-gradient(180deg,var(--goldLL) 0%,var(--goldL) 55%,var(--gold) 100%)!important;color:var(--ink)!important;box-shadow:0 6px 0 var(--ink),0 13px 22px rgba(13,13,13,.34)!important;transition:transform .08s,box-shadow .08s}
      .pww-gobtn:active{transform:translateY(5px);box-shadow:0 1px 0 var(--ink),0 4px 10px rgba(13,13,13,.3)}
      .pww-gobtn .big{display:block;font-size:18px;line-height:1.02}
      .pww-gobtn .s1{display:block;font-size:12px;font-weight:800;margin-top:5px}
      .pww-wrap .pww-gobtn .s2{display:block;font-size:10.5px;font-weight:700;color:var(--ink)!important;margin-top:1px;opacity:.82}
      /* TRUST */
      .pww-trust{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:13px}
      .pww-tc{background:#fff;border:2.5px solid var(--ink);border-radius:12px;padding:8px 5px;text-align:center;box-shadow:2px 2px 0 var(--ink)}
      .pww-tc .ic{width:20px;height:20px;margin:0 auto;display:block}
      .pww-tc b{display:block;font-size:10px;font-weight:800;color:var(--ink);margin-top:3px}
      .pww-tc em{display:block;font-style:normal;font-size:8.5px;font-weight:700;color:var(--mid);line-height:1.2;margin-top:1px}
      /* GARANTIE */
      .pww-guar{display:flex;align-items:center;gap:10px;margin-top:12px;padding:10px 12px;border-radius:13px;background:rgba(34,197,94,.13);border:2.5px solid var(--green);box-shadow:3px 3px 0 var(--ink)}
      .pww-guar .gic{flex:0 0 auto;width:34px;height:34px;border-radius:50%;background:var(--green);border:2.5px solid var(--ink);display:grid;place-items:center;box-shadow:1.5px 1.5px 0 var(--ink)}
      .pww-guar .gic svg{width:18px;height:18px;display:block}
      .pww-guar b{display:block;font-size:12px;font-weight:800;color:var(--ink)}
      .pww-guar em{display:block;font-style:normal;font-size:10.5px;font-weight:600;color:#1f5132;margin-top:1px;line-height:1.3}
      /* LIENS */
      .pww-links{display:flex;flex-direction:column;align-items:center;gap:9px;margin-top:14px}
      .pww-link{background:none;border:none;cursor:pointer;font-family:inherit;font-size:12.5px;font-weight:800;color:#16323a;text-decoration:underline;text-underline-offset:2px}
      .pww-link.b2b{color:var(--teal)}
      .pww-season-alt{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;margin-top:12px;padding:11px 13px;border-radius:12px;cursor:pointer;border:1.5px dashed rgba(13,13,13,.34);background:rgba(13,13,13,.04);font-family:inherit;text-align:left}
      .pww-secure{display:flex;align-items:center;justify-content:center;gap:5px;text-align:center;font-size:9.5px;font-weight:700;color:var(--mid);margin-top:13px;letter-spacing:.2px}
      .pww-secure svg{width:11px;height:11px;display:block}
      .pww-breathe{animation:pwwBreathe 6s ease-in-out infinite;transform-origin:60px 70px}
      @keyframes pwwBreathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
      @media(prefers-reduced-motion:reduce){.pww-breathe{animation:none}.pww-proof .pls{animation:none}}
      /* ═══ BLINDAGE PAYWALL vs A/B THÈMES ═══
         Les <button> non-primaires (.pww-plan / .pww-season-alt / .pww-link) sont captés
         par .theme-X button{bg/color/border !important} → fond imposé (manga noir, arcade
         magenta, sticker rose) avec texte ink hardcodé illisible (≈1:1). On RE-SPÉCIFIE
         le fond papier/none + couleur des enfants à spécificité (0,2,x) qui bat .theme-X
         button (0,1,1), avec !important. Même stratégie éprouvée que .pww-gobtn. */
      .pww-wrap .pww-plan{background:#fff!important;color:var(--ink)!important;border:2.5px solid var(--ink)!important;border-radius:13px!important;box-shadow:2px 2px 0 var(--ink)!important;text-shadow:none!important;text-transform:none!important;letter-spacing:normal!important;font-family:inherit!important}
      .pww-wrap .pww-plan.on{background:linear-gradient(180deg,var(--goldLL),var(--goldL))!important;box-shadow:0 4px 0 var(--ink)!important}
      .pww-wrap .pww-plan .pww-pn,.pww-wrap .pww-plan .pww-pr,.pww-wrap .pww-plan .pww-pr small{color:var(--ink)!important;-webkit-text-fill-color:var(--ink)!important}
      .pww-wrap .pww-plan .pww-eq{color:#8a6a12!important}
      .pww-wrap .pww-plan.on .pww-eq{color:#7a5a06!important}
      .pww-wrap .pww-season-alt{background:rgba(13,13,13,.04)!important;border:1.5px dashed rgba(13,13,13,.34)!important;border-radius:12px!important;box-shadow:none!important;text-shadow:none!important;text-transform:none!important;letter-spacing:normal!important;font-family:inherit!important}
      .pww-wrap .pww-season-alt b,.pww-wrap .pww-season-alt span{color:var(--ink)!important;-webkit-text-fill-color:var(--ink)!important}
      .pww-wrap .pww-season-alt em{color:#5A5A5A!important;-webkit-text-fill-color:#5A5A5A!important}
      /* Les liens secondaires ne doivent JAMAIS devenir des pavés pleins → fond/bordure neutralisés,
         couleur encre lisible sur papier (le teal b2b vire encre aussi pour battre arcade/sticker). */
       .pww-wrap .pww-link{background:none!important;border:none!important;box-shadow:none!important;color:#16323a!important;-webkit-text-fill-color:#16323a!important;text-shadow:none!important;text-transform:none!important;letter-spacing:normal!important;border-radius:0!important;font-family:inherit!important}
       .pww-wrap .pww-link.b2b{color:#0f3d38!important;-webkit-text-fill-color:#0f3d38!important}
     `}</style>
    <div className="pww-wrap">
      {/* HERO : la même mer golden-hour que la carte */}
      <div className="pww-hero">
        <svg className="pww-sc" viewBox="0 0 380 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="pwwSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0B2230"/><stop offset=".42" stopColor="#155A5A"/>
              <stop offset=".74" stopColor="#C97E3A"/><stop offset="1" stopColor="#F2B05E"/>
            </linearGradient>
            <linearGradient id="pwwSea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1A5852"/><stop offset="1" stopColor="#08251F"/>
            </linearGradient>
            <radialGradient id="pwwGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#FFE9B0"/><stop offset="1" stopColor="#FFD884" stopOpacity="0"/>
            </radialGradient>
          </defs>
          <rect width="380" height="150" fill="url(#pwwSky)"/>
          <circle cx="276" cy="86" r="58" fill="url(#pwwGlow)"/>
          <circle cx="276" cy="86" r="27" fill="#FFE08A"/>
          <circle cx="276" cy="86" r="27" fill="none" stroke="#0D0D0D" strokeWidth="2.5"/>
          <g stroke="#FFF" strokeOpacity=".22" strokeWidth="2">
            <line x1="20" y1="30" x2="118" y2="24"/><line x1="14" y1="48" x2="92" y2="44"/><line x1="22" y1="66" x2="80" y2="64"/>
          </g>
          <path d="M0 100 H380 V150 H0 Z" fill="url(#pwwSea)"/>
          <path d="M0 100 Q95 90 190 100 t190 0 V118 H0 Z" fill="#0F3D39" opacity=".7"/>
          <g fill="#FFD884" opacity=".8">
            <rect x="266" y="104" width="20" height="3" rx="1.5"/><rect x="262" y="112" width="28" height="3" rx="1.5"/>
            <rect x="258" y="121" width="36" height="3.5" rx="1.5"/><rect x="252" y="131" width="48" height="4" rx="2"/>
          </g>
          <path d="M0 100 H380" stroke="#0D0D0D" strokeWidth="2" opacity=".55"/>
          <g transform="translate(70,112)">
            <path d="M-17 6 Q0 17 17 6 L13 0 H-13 Z" fill="#E8522A" stroke="#0D0D0D" strokeWidth="2"/>
            <path d="M-13 0 H13" stroke="#0D0D0D" strokeWidth="1.5"/>
            <line x1="0" y1="0" x2="0" y2="-16" stroke="#0D0D0D" strokeWidth="2"/>
            <path d="M0 -16 L11 -3 L0 -3 Z" fill="#FFE47A" stroke="#0D0D0D" strokeWidth="1.6"/>
          </g>
        </svg>
        <span className="pww-eyebrow pww-anton">{_t(lang,"Le Veilleur — Pass","The Watcher — Pass","El Vigía — Pase")}</span>
        <span className="pww-season">{seasonMsg||_t(lang,"La saison est là","Season is here","La temporada está aquí")}</span>
        <div className="pww-vbubble">{_t(lang,<>Ta plage, vérifiée chaque matin — <b>avant</b> que tu partes.</>,<>Your beach, checked every morning — <b>before</b> you leave.</>,<>Tu playa, verificada cada mañana — <b>antes</b> de que salgas.</>)}</div>
        <span className="pww-veil">
          <svg viewBox="0 0 120 90" width="78" height="58" aria-hidden="true">
            <g className="pww-breathe">
              <g stroke="#0D0D0D" strokeWidth="2.5">
                <rect x="6" y="44" width="19" height="20" rx="2" fill="#1EC8B0"/>
                <rect x="95" y="44" width="19" height="20" rx="2" fill="#1EC8B0"/>
                <line x1="15.5" y1="44" x2="15.5" y2="64"/><line x1="104.5" y1="44" x2="104.5" y2="64"/>
                <line x1="25" y1="54" x2="38" y2="54"/><line x1="95" y1="54" x2="82" y2="54"/>
              </g>
              <circle cx="60" cy="56" r="30" fill="#FDFCF7" stroke="#0D0D0D" strokeWidth="3"/>
              <line x1="60" y1="26" x2="60" y2="13" stroke="#0D0D0D" strokeWidth="3"/>
              <circle cx="60" cy="10" r="5" fill="#FFC72C" stroke="#0D0D0D" strokeWidth="2.5"/>
              <path d="M44 52 Q60 44 76 52" fill="none" stroke="#0D0D0D" strokeWidth="3" strokeLinecap="round"/>
              <ellipse cx="62" cy="58" rx="13" ry="9" fill="#0D0D0D"/>
              <circle cx="64" cy="58" r="5.5" fill="#FFC72C"/>
              <circle cx="65.5" cy="56.5" r="1.8" fill="#fff"/>
              <path d="M49 52 Q62 49 75 53" fill="#FDFCF7"/>
              <path d="M49 52 Q62 49 75 53" fill="none" stroke="#0D0D0D" strokeWidth="2.5" strokeLinecap="round"/>
              <path d="M52 72 Q60 78 68 72" fill="none" stroke="#0D0D0D" strokeWidth="2.5" strokeLinecap="round"/>
              <path d="M74 64 L104 86 L84 88 Z" fill="#FFD884" opacity=".5"/>
            </g>
          </svg>
        </span>
      </div>

      {/* BODY */}
      <div className="pww-body">
        <h2 className="pww-title pww-anton">{_t(lang,<>Vois ta plage<br/><em>7 jours d'avance</em></>,<>See your beach<br/><em>7 days ahead</em></>,<>Ve tu playa<br/><em>7 días antes</em></>)}</h2>
        <p className="pww-sub">{_t(lang,<>Le gratuit te dit <b>aujourd'hui</b>. Le Veilleur te montre toute ta semaine — et t'alerte le jour où ça bascule.</>,<>Free tells you <b>today</b>. The Watcher shows you your whole week — and alerts you the day it flips.</>,<>Lo gratis te dice <b>hoy</b>. El Vigía te muestra toda tu semana — y te avisa el día que cambia.</>)}</p>

        {/* APERÇU PRÉVISION 7 JOURS — illustratif (Auj/Dem verts, J+2…J+6 verrouillés) */}
        <div className="pww-fcast" role="button" tabIndex={0} onClick={()=>onStart()} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onStart()}}} aria-label={_t(lang,"Aperçu de la prévision 7 jours — débloquer","7-day forecast preview — unlock","Vista previa pronóstico 7 días — desbloquear")}>
          <div className="pww-fcast-top">
            <span className="ttl pww-anton">{_t(lang,"Ta prévision · 7 jours","Your forecast · 7 days","Tu pronóstico · 7 días")}</span>
            {ctxLoc&&<span className="loc">{ctxLoc}</span>}
          </div>
          <svg className="pww-fcast-curve" viewBox="0 0 340 64" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="pwwCv" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#22C55E"/><stop offset=".34" stopColor="#22C55E"/>
                <stop offset=".5" stopColor="#FFC72C"/><stop offset=".72" stopColor="#E8522A"/><stop offset="1" stopColor="#FFC72C"/>
              </linearGradient>
              <linearGradient id="pwwCvf" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFD884" stopOpacity=".34"/><stop offset="1" stopColor="#FFD884" stopOpacity="0"/>
              </linearGradient>
            </defs>
            <path d="M0 44 C40 42 60 40 97 40 C140 39 150 24 194 22 C235 20 250 8 292 14 C320 18 330 26 340 30 L340 64 L0 64 Z" fill="url(#pwwCvf)"/>
            <path d="M0 44 C40 42 60 40 97 40 C140 39 150 24 194 22 C235 20 250 8 292 14 C320 18 330 26 340 30" fill="none" stroke="url(#pwwCv)" strokeWidth="3.5" strokeLinecap="round"/>
          </svg>
          <div className="pww-days">
            <span className="pww-lockdiv"></span>
            {previewDots.map((st,i)=>(
              <div key={i} className={"pww-day"+(i>=2?" lock":"")}>
                <span className="ddn">{dn(i)}</span>
                <span className={"ddot "+st}></span>
                <span className="dvd">{i<2?_t(lang,"Net","Clear","Limpio"):<Lock s={9}/>}</span>
              </div>
            ))}
          </div>
          <div className="pww-lockbar"><Lock s={13}/><b>{_t(lang,"Vois 5 jours d'avance","See 5 days ahead","Ve 5 días por delante")}</b></div>
        </div>

        {/* 3 PERKS */}
        <div className="pww-perks">
          <div className="pww-perk c">
            <span className="pic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#0D0D0D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="17" rx="2"/><path d="M3 9h18M8 2.5v4M16 2.5v4"/><path d="M7.5 14h3M13.5 14h3M7.5 18h3"/></svg></span>
            <span><b>{wkend?_t(lang,`Samedi : ${wkend.name}`,`Saturday: ${wkend.name}`,`El sábado: ${wkend.name}`):_t(lang,"Toute ta semaine, plage par plage","Your whole week, beach by beach","Toda tu semana, playa por playa")}</b><em>{_t(lang,"Cale ton weekend sur 7 jours vérifiés satellite.","Plan your weekend on 7 satellite-verified days.","Planifica tu finde con 7 días verificados por satélite.")}</em></span>
          </div>
        </div>
<div className="pww-perk a">
            <span className="pic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#0D0D0D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 18a5 5 0 0 0-10 0"/><path d="M12 9V2M12 2 9.5 4.5M12 2l2.5 2.5"/><path d="M2 18h2M20 18h2M4.5 11.5 6 13M19.5 11.5 18 13M1 22h22"/></svg></span>
            <span><b>{_t(lang,"Ton brief chaque matin · 7h","Your brief every morning · 7am","Tu resumen cada mañana · 7h")}</b><em>{_t(lang,"Ta meilleure plage du jour, prête avant ton café.","Your best beach of the day, ready before your coffee.","Tu mejor playa del día, lista antes de tu café.")}</em></span>
          </div>
<div className="pww-perk b">
            <span className="pic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#0D0D0D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg></span>
            <span><b>{_t(lang,"Alerte le jour où ça bascule","Alert the day it flips","Alerta el día que cambia")}</b><em>{exSwitch?_t(lang,`Ta plage favorite change ? Va plutôt à ${exSwitch}.`,`Your favorite beach changes? Switch to ${exSwitch}.`,`¿Tu playa favorita cambia? Mejor ve a ${exSwitch}.`):_t(lang,"Ta plage favorite change ? Tu le sais avant d'y aller.","Your favorite beach changes? You know before you go.","¿Tu playa favorita cambia? Lo sabes antes de ir.")}</em></span>
          </div>

        {/* PREUVE — palmarès AUDITÉ prioritaire (le moat : « publie aussi ses erreurs »,
            doctrine storytelling temps #5), sinon repli sur le clean-count live. Miroir
            ADDITIF du bloc .pwx-record de ComicPaywall pour restaurer la preuve-moat sur
            l'écran de décision de l'arm World (capture/rollback). Gate lien = ?pwrel=0. */}
        {recordProof
          ?<div className="pww-record"><span className="pww-rdot">●</span><span><b>{recordProof}</b><em>{_t(lang,"La seule carte qui publie aussi ses erreurs.","The only map that also publishes its misses.","El único mapa que también publica sus errores.")}</em>{(typeof window==="undefined"||!/[?&]pwrel=0/.test(SG_QS()))&&<a href={_relHref(lang)} target="_blank" rel="noopener noreferrer" onClick={()=>{try{track("sg_reliability_open",{from:"paywall_world_record"})}catch(_){}}}>{_t(lang,"Vérifier le registre →","Check the record →","Ver el registro →")}</a>}</span></div>
          :totalCount>0&&<div className="pww-proof"><span className="pls"></span>{cleanCount>0
          ?_t(lang,`${cleanCount}/${totalCount} plages propres en ce moment · dernière observation satellite`,`${cleanCount}/${totalCount} beaches clean right now · latest satellite observation`,`${cleanCount}/${totalCount} playas limpias ahora · última observación satelital`)
          :_t(lang,`${totalCount} plages suivies · dernière observation satellite`,`${totalCount} beaches tracked · latest satellite observation`,`${totalCount} playas seguidas · última observación satelital`)}</div>}

        {/* PLANS — masqués en mode capture : rien n'est facturé (la 2e étape offre 7 j
            contre l'email), donc afficher des prix serait du bait-and-switch + plombe le
            clic modal→CTA. Réversible avec tout le reste via ?pay_capture=0. */}

        {/* CTA — en capture, framing GRATUIT (juste l'email, sans carte) = exactement ce
            que la 2e étape délivre, et lève la friction prix du goulot modal→CTA. */}
        <button type="button" className="pww-gobtn" onClick={()=>onStart()}>
          <span className="big pww-anton">{captureMode
            ?_t(lang,"Débloquer 7 jours — offert →","Unlock 7 days — on us →","Desbloquear 7 días — gratis →")
            :wkend&&wkend.name
?_t(lang,`Vérifier ${wkend.name} pour ma plage →`,`Check ${wkend.name} for my beach →`,`Ver ${wkend.name} para mi playa →`)
:_t(lang,"Vérifier la prévision de ma plage →","Check the forecast for my beach →","Ver el pronóstico de mi playa →")}</span>
          <span className="s1">{captureMode
            ?_t(lang,"Juste ton email · sans carte","Just your email · no card","Solo tu email · sin tarjeta")
            :PAY_CUR==="usd"
            ?_t(lang,"Pass dès 8,99 $ · paiement unique, sans abonnement","Pass from $8.99 · one-time, no subscription","Pase desde 8,99 $ · pago único, sin suscripción")
            :_t(lang,"Pass dès 7,99 € · paiement unique, sans abonnement","Pass from €7.99 · one-time, no subscription","Pase desde 7,99 € · pago único, sin suscripción")}</span>
        </button>

        {/* 3 RASSURANCES — en capture, on remplace les rassurances « paiement » (sécurisé /
            remboursé / annule) par les rassurances « gratuit » (offert / sans carte / sans
            engagement). Mêmes icônes, texte honnête vis-à-vis de ce qui se passe réellement. */}
        <div className="pww-trust">
          <div className="pww-tc"><svg className="ic" viewBox="0 0 24 24" fill="none" stroke="#0D0D0D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 8.5 8 11 4.6-2.5 8-6 8-11V5l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg><b>{captureMode?_t(lang,"Offert","On us","Gratis"):PAY_LABEL}</b><em>{captureMode?_t(lang,"7 jours premium","7 days premium","7 días premium"):_t(lang,"Paiement sécurisé","Secure payment","Pago seguro")}</em></div>
          <div className="pww-tc"><svg className="ic" viewBox="0 0 24 24" fill="none" stroke="#009E8E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/></svg><b>{captureMode?_t(lang,"Sans carte","No card","Sin tarjeta"):_t(lang,"Paiement unique","One-time","Pago único")}</b><em>{captureMode?_t(lang,"juste ton email","just your email","solo tu email"):_t(lang,"Sans abonnement","No subscription","Sin suscripción")}</em></div>
          <div className="pww-tc"><svg className="ic" viewBox="0 0 24 24" fill="none" stroke="#22C55E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg><b>{captureMode?_t(lang,"Sans engagement","No strings","Sin compromiso"):_t(lang,"Accès immédiat","Instant access","Acceso inmediato")}</b><em>{captureMode?_t(lang,"stop quand tu veux","stop anytime","para cuando quieras"):_t(lang,"Dès le paiement","Right after payment","Nada más pagar")}</em></div>
        </div>

        {/* Comparatif Gratuit/Premium honnête — MÊME table que PassStorefront
            (CompareTable, définition unique des 4 lignes). Rendu AUSSI en mode
            capture (ex. Tulum, région sans caisse Mollie) : les 4 lignes y
            restent exactes — le pass 7 j offert débloque exactement ce que la
            colonne Premium promet. Rollback : ?premiumcompare=0. */}
        {compareTableOn&&<CompareTable lang={lang} ink/>}

        {/* Garantie « satisfait ou remboursé » RETIRÉE (décision 2026-06-29) : modèle pass
            one-time, accès numérique consommé immédiatement → pas de garantie de remboursement
            volontaire. Réassurance honnête portée par le CTA + les 3 badges ci-dessus. */}

        {/* A/B pw_season : alternative pass saison (cash d'avance, zéro churn) */}
        {onSeason&&<button type="button" className="pww-season-alt" onClick={onSeason}>
          <span style={{display:"flex",flexDirection:"column",gap:2,minWidth:0}}>
            <b style={{fontSize:13.5,color:"#0D0D0D",fontWeight:800}}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0D0D0D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign:"-2px",marginRight:3}}><path d="M12 5v2M6 11l1 1M2 18h20M18 11l-1 1M8.5 18a3.5 3.5 0 0 1 7 0"/></svg>{_t(lang,"Plutôt un pass saison ?","Prefer a season pass?","¿Mejor un pase de temporada?")}</b>
            <em style={{fontSize:12,color:"#5A5A5A",fontStyle:"normal"}}>{_t(lang,"24,99 € une fois · soit 0,12 €/jour · toute la saison · sans abonnement","€24.99 once · €0.12/day · all season · no subscription","24,99 € una vez · 0,12 €/día · toda la temporada · sin suscripción")}</em>
          </span>
          <span style={{fontSize:18,fontWeight:800,color:"#0D0D0D",flexShrink:0}}>→</span>
        </button>}

        {/* LIENS SECONDAIRES */}
        <div className="pww-links">
          <button type="button" className="pww-link" onClick={onAlready}>{_t(lang,"J'ai déjà un pass","I already have a pass","Ya tengo un pase")}</button>
          {onB2B&&<button type="button" className="pww-link b2b" onClick={onB2B}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign:"-2px",marginRight:4}}><rect x="6" y="3" width="12" height="18" rx="1"/><path d="M10.5 21v-3h3v3"/></svg>{_t(lang,"Hôtel ou collectivité ? →","Hotel or town? →","¿Hotel o municipio? →")}</button>}
        </div>

        <div className="pww-secure"><Lock s={11}/>{captureMode
          ?_t(lang,"Accès offert le temps qu'on rouvre · sans carte","Free access while we reopen · no card","Acceso gratis mientras reabrimos · sin tarjeta")
          :_t(lang,"Paiement sécurisé "+PAY_LABEL+" · Sans engagement","Secure "+PAY_LABEL+" payment · No commitment","Pago seguro "+PAY_LABEL+" · Sin compromiso")}</div>
      </div>
    </div>
  </>)
}

// ── ComicPaywall — skin BD du paywall (A/B pw_comic). PRODUCT.md §6 / pivot 19/06.
// PUREMENT VISUEL : reçoit toutes les portes (onStart → storefront des passes,
 // onAlready, onClose, onB2B, onSeason) du PremiumModal parent → ZÉRO logique de
 // paiement ici (paiement unique, 2026-12-08).
// Tokens .lc- (paper/ink/yel) + scène golden-hour + cases BD, miroir de ChasseDetail.
// Asset validé : design/proto-paywall-comic.html (vérifié navigateur 2026-06-19).
// Header variants: scene (golden-hour), constel (constellation map), beat (beat panel).
function ComicPaywall({lang,beach,topName,topScore,exSwitch,wkend,ctxName,ctxStatus,cleanCount,totalCount,recordProof,allCalm,pwCalm,seasonMsg,onStart,onAlready,onClose,onB2B,onSeason,captureMode,headerVariant="scene"}){
   const ST=ctxStatus||(beach&&beach.status)||null
   const stCls=ST==="avoid"?"bad":ST==="moderate"?"mod":"ok"
   const iris=ST==="avoid"?"#e8322a":ST==="moderate"?"#ffd23f":"#27c46b"
   const vLbl=ST==="avoid"?_t(lang,"à éviter","avoid","evitar"):ST==="moderate"?_t(lang,"à surveiller","watch it","a vigilar"):_t(lang,"propre","clean","limpia")
   const ctx=ctxName||topName
   const best=topName
   // Pivot saison-calme (A/B pw_calm, calculé dans PremiumModal) : en mer calme (≥80%
  // propre, ~64% du temps) la promesse de PEUR « avant que ta plage tourne » contredit
  // l'observation → dissonance → pas de clic. On bascule vers la value-prop POSITIVE que
  // le gratuit n'a PAS (la prévision DEMAIN). Honnête : on n'invente aucun danger.
  const calm=pwCalm&&allCalm===true
  // RETIRÉ 2026-12-08 (paiement unique) : les dérivations d'abonnement (pMo/pYr/
  // eqMo/perDay/ctaSub) et le toggle Mensuel/Annuel — voir WorldPaywall.
  const panel=(num,gold,kicker,line,meta,featureKey)=>(
    <div className={"pwx-panel"+(gold?" gold":"")} onClick={()=>{if(featureKey){try{track("sg_premium_feature_click",{feature:featureKey,source:source||"unknown"})}catch(_){}}}} style={{cursor:pointer}}>
      <span className="pwx-num">{num}</span>
      <span className="pwx-pc">
        <span className="pwx-kick">{kicker}</span>
        <span className="pwx-line">{line}</span>
        {meta&&<span className="pwx-meta">{meta}</span>}
      </span>
    </div>
  )
  return(<>
    <style>{`
      .pwx-wrap{--ink:#0d0b14;--paper:#fdf6e3;--red:#e8322a;--yel:#ffd23f;--org:#ff8a3d;--grn:#27c46b;--punch:cubic-bezier(.34,1.56,.64,1);
        font-family:"Bricolage Grotesque",system-ui,sans-serif;color:var(--ink);margin:-28px -24px -20px;position:relative}
      .pwx-hero{position:relative;height:188px;border-bottom:3px solid var(--ink);overflow:hidden}
      .pwx-hero>svg.sc{position:absolute;inset:0;width:100%;height:100%}
      .pwx-veil{position:absolute;left:50%;top:46%;transform:translate(-50%,-58%);z-index:2;filter:drop-shadow(2px 4px 0 rgba(13,11,20,.4))}
      .pwx-eyebrow{position:absolute;left:12px;top:14px;z-index:3;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:var(--ink);background:var(--yel);border:2px solid var(--ink);padding:3px 9px;border-radius:5px;box-shadow:2px 2px 0 var(--ink)}
      .pwx-verdict{position:absolute;left:12px;bottom:10px;z-index:3;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:12px;color:#fff;border:2.5px solid var(--ink);border-radius:9px;padding:4px 11px;box-shadow:3px 3px 0 var(--ink);transform:rotate(-1.5deg)}
      .pwx-verdict.ok{background:var(--grn)}.pwx-verdict.mod{background:var(--org)}.pwx-verdict.bad{background:var(--red)}
      .pwx-season{position:absolute;right:12px;bottom:10px;z-index:3;font-size:10px;font-weight:800;color:#fff;background:rgba(13,11,20,.7);border:2px solid #fff;border-radius:14px;padding:3px 9px;letter-spacing:.3px}
      .pwx-body{padding:16px 22px 14px}
      @keyframes pwxChroma{0%{text-shadow:-1.5px 0 rgba(255,0,92,.55),1.6px 0 rgba(0,214,255,.55),2px 2px 0 #fff}100%{text-shadow:-2.6px .5px rgba(255,0,92,.6),2.6px -.5px rgba(0,214,255,.6),2px 2px 0 #fff}}
      /* BD motion (one-shot, opt-in @media no-preference) — w028yid5c */
      @keyframes pwxSlamFrame{from{opacity:0;transform:translateY(-10px) scale(.985)}60%{opacity:1;transform:translateY(2px) scale(1.004)}to{opacity:1;transform:translateY(0) scale(1)}}
      @keyframes pwxRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
      @keyframes pwxVeilDrop{from{opacity:0;transform:translate(-50%,-72%)}to{opacity:1;transform:translate(-50%,-58%)}}
      @keyframes pwxStamp{0%{clip-path:inset(0 100% 0 0);transform:rotate(-1.5deg) scale(.94)}70%{clip-path:inset(0 0 0 0);transform:rotate(-1.5deg) scale(1.06)}100%{clip-path:inset(0 0 0 0);transform:rotate(-1.5deg) scale(1)}}
      @keyframes pwxCtaIn{from{opacity:0;transform:translateY(12px) rotate(-.8deg)}to{opacity:1;transform:translateY(0) rotate(-.8deg)}}
      @keyframes pwxInkOdd{0%{opacity:0;transform:translateY(14px) scale(.94) rotate(-3deg);clip-path:inset(0 100% 0 0)}55%{opacity:1}80%{transform:translateY(0) scale(1) rotate(-1.4deg);clip-path:inset(0 0 0 0)}100%{opacity:1;transform:translateY(0) scale(1) rotate(-.7deg);clip-path:inset(0 0 0 0)}}
      @keyframes pwxInkEven{0%{opacity:0;transform:translateY(14px) scale(.94) rotate(3deg);clip-path:inset(0 100% 0 0)}55%{opacity:1}80%{transform:translateY(0) scale(1) rotate(1.4deg);clip-path:inset(0 0 0 0)}100%{opacity:1;transform:translateY(0) scale(1) rotate(.7deg);clip-path:inset(0 0 0 0)}}
      @keyframes pwxIrisVeil{0%{opacity:1}100%{opacity:0}}
      @keyframes pwxPow{0%{opacity:0;transform:scale(0) rotate(-12deg)}45%{opacity:1;transform:scale(1.15) rotate(2deg)}70%{opacity:1;transform:scale(1) rotate(0)}100%{opacity:0;transform:scale(1.04) rotate(0)}}
      .pwx-iris-veil{opacity:0}
      .pwx-title{font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:26px;line-height:1.03;margin:6px 0 8px;color:var(--ink);text-shadow:2px 2px 0 #fff;animation:pwxChroma 1.6s steps(3) 6 alternate}
      .pwx-title em{font-style:normal;color:var(--red)}
      .pwx-sub{font-size:13.5px;font-weight:700;color:#0d2330;margin:0 0 15px;line-height:1.35}
      .pwx-panel{position:relative;display:flex;align-items:center;gap:13px;background:var(--paper);border:2.5px solid var(--ink);border-radius:14px;padding:12px 14px;margin-bottom:11px;box-shadow:4px 4px 0 var(--ink)}
      .pwx-panel:nth-child(odd){transform:rotate(-.7deg)}.pwx-panel:nth-child(even){transform:rotate(.7deg)}
      .pwx-panel.gold{background:linear-gradient(180deg,#fff6d6,#ffe9a6)}
      .pwx-num{flex:0 0 auto;width:38px;text-align:center;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:30px;line-height:1;color:var(--ink);text-shadow:2px 2px 0 var(--yel)}
      .pwx-panel.gold .pwx-num{text-shadow:2px 2px 0 var(--org)}
      .pwx-pc{flex:1;min-width:0}
      .pwx-kick{display:block;font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#9a5b12;margin-bottom:3px;text-transform:uppercase}
      .pwx-line{display:block;font-size:14.5px;font-weight:800;color:var(--ink);line-height:1.2}
      .pwx-meta{display:block;font-size:12px;font-weight:700;color:#5a5566;margin-top:3px}
      .pwx-proof{text-align:center;font-size:12px;font-weight:700;color:#0d2330;margin:4px 0 14px;opacity:.85}
      .pwx-record{display:flex;align-items:center;gap:9px;margin:6px 0 14px;padding:9px 12px;border-radius:12px;background:#fdf6e3;border:2.5px solid var(--ink);box-shadow:3px 3px 0 var(--ink)}
      .pwx-record .pwx-rdot{color:var(--grn);font-size:11px;flex:0 0 auto;filter:drop-shadow(0 0 3px rgba(39,196,107,.7))}
      .pwx-record b{display:block;font-size:12px;font-weight:800;color:var(--ink);line-height:1.25}
      .pwx-record em{display:block;font-style:normal;font-size:10.5px;font-weight:700;color:#1f3a28;margin-top:2px}
      .pwx-perday{text-align:center;font-size:12px;font-weight:800;color:var(--yel);margin-top:9px;letter-spacing:.2px}
      .pwx-act{margin:2px -22px 0;padding:16px 22px 22px;background:linear-gradient(180deg,rgba(13,11,20,0),rgba(13,11,20,.06) 8%,#0d0b14 26%);border-radius:18px 18px 0 0}
      .pwx-plans{display:flex;gap:9px;margin-bottom:13px}
      .pwx-plan{flex:1;border:2.5px solid var(--ink);border-radius:12px;padding:10px 8px;cursor:pointer;position:relative;background:var(--paper);color:var(--ink);box-shadow:2px 2px 0 var(--ink);font-family:inherit;forced-color-adjust:none;transition:transform .1s,box-shadow .1s}
      .pwx-plan.on{background:linear-gradient(180deg,#ffe07a,var(--yel));box-shadow:0 4px 0 var(--ink)}
      .pwx-plan b{display:block;font-size:13px;font-weight:800}
      .pwx-plan .pwx-pr{display:block;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:19px;margin-top:2px;letter-spacing:.3px}
      .pwx-plan .pwx-pr small{font-size:11px;font-weight:400;font-family:"Bricolage Grotesque",system-ui,sans-serif}
      .pwx-plan .pwx-eq{display:block;font-size:9px;font-weight:700;color:#7a6a2a;margin-top:1px}
      .pwx-badge{position:absolute;top:-9px;right:7px;background:var(--red);color:#fff;font-size:9px;font-weight:800;padding:2px 7px;border-radius:100px;border:2px solid var(--ink)}
      .pwx-cta{display:block;width:100%;border:2.5px solid var(--ink);border-radius:14px;padding:15px 18px;cursor:pointer;font-family:"AntonLC","Anton",system-ui,sans-serif;letter-spacing:.5px;text-transform:uppercase;text-align:center;background:linear-gradient(180deg,#ffe07a,var(--yel));color:var(--ink);box-shadow:0 5px 0 var(--ink),0 11px 20px rgba(13,11,20,.4);transform:rotate(-.8deg);forced-color-adjust:none;position:relative;overflow:visible;transition:transform .14s var(--punch),box-shadow .14s ease}
      @media(hover:hover){.pwx-cta:hover{transform:rotate(0deg) translateY(-2px);box-shadow:0 7px 0 var(--ink),0 14px 24px rgba(13,11,20,.45)}}
      .pwx-cta:active{transform:rotate(-.8deg) translateY(5px);box-shadow:0 1px 0 var(--ink);transition:transform .09s ease-out}
      .pwx-pow{position:absolute;left:50%;top:50%;width:130px;height:130px;margin:-65px 0 0 -65px;pointer-events:none;z-index:5;opacity:0;transform:scale(0) rotate(-12deg)}
      .pwx-cta.pow .pwx-pow{animation:pwxPow .42s var(--punch) both;will-change:transform,opacity}
      .pwx-cta .big{display:block;font-size:18px;line-height:1.05}
      .pwx-cta .sm{display:block;font-family:"Bricolage Grotesque",system-ui,sans-serif;font-size:12px;font-weight:700;text-transform:none;opacity:.82;margin-top:4px}
      .pwx-trust{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:14px}
      .pwx-tc{background:var(--paper);border:2.5px solid var(--ink);border-radius:11px;padding:9px 6px;text-align:center;box-shadow:2px 2px 0 var(--ink)}
      .pwx-tc .ic{font-size:17px}.pwx-tc b{display:block;font-size:10.5px;color:var(--ink);margin-top:2px}
      .pwx-tc em{display:block;font-style:normal;font-size:9px;color:#5a5566;font-weight:700;line-height:1.25;margin-top:1px}
      .pwx-guar{display:flex;align-items:center;gap:11px;margin-top:13px;padding:11px 13px;border-radius:13px;background:#fdf6e3;border:2.5px solid var(--ink);box-shadow:3px 3px 0 var(--ink)}
      .pwx-guar .gic{font-size:19px}.pwx-guar b{display:block;font-size:12.5px;color:var(--ink)}
      .pwx-guar em{display:block;font-style:normal;font-size:11px;color:#1f3a28;font-weight:700;margin-top:1px}
      .pwx-foot{display:block;width:100%;margin-top:11px;background:none;border:none;color:#fff;font-weight:800;font-size:12.5px;text-decoration:underline;cursor:pointer;font-family:inherit;opacity:.9}
      .pwx-secure{text-align:center;font-size:10px;color:rgba(255,255,255,.7);font-weight:700;margin-top:9px}
      @media(prefers-reduced-motion:no-preference){
        .pwx-hero{animation:pwxSlamFrame .42s var(--punch) both;will-change:transform}
        .pwx-veil{animation:pwxVeilDrop .42s var(--punch) .05s both}
        .pwx-verdict{animation:pwxStamp .42s cubic-bezier(.34,1.4,.64,1) .1s both;will-change:clip-path,transform}
        .pwx-title{animation:pwxRise .3s ease-out .12s both,pwxChroma 1.6s steps(3) 6 alternate .55s}
        .pwx-sub{animation:pwxRise .3s ease-out .18s both}
        .pwx-panel{animation:pwxInkOdd .34s var(--punch) both;will-change:transform,clip-path}
        .pwx-panel:nth-child(3){animation-delay:.26s}
        .pwx-panel:nth-child(4){animation-delay:.345s;animation-name:pwxInkEven}
        .pwx-panel:nth-child(5){animation-delay:.43s}
        .pwx-iris-veil{animation:pwxIrisVeil .5s ease-out .12s both}
        .pwx-act{animation:pwxRise .34s var(--punch) .5s both}
        .pwx-cta{animation:pwxCtaIn .34s var(--punch) .56s both}
      }
       @media(prefers-reduced-motion:reduce){.pwx-title{animation:none;text-shadow:2px 2px 0 #fff}.pwx-plan{transition:none}.pwx-cta{transition:none}.pwx-pow{display:none}}
     `}</style>
    <div className="pwx-wrap">
      {(()=>{
        // SCENE variant — golden-hour scene (original)
        if(headerVariant==="scene"||!headerVariant){
          return(
            <div className="pwx-hero">
              <svg className="sc" viewBox="0 0 430 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <defs><linearGradient id="pwxSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#0B2230"/><stop offset=".5" stopColor="#155A5A"/>
                  <stop offset=".78" stopColor="#ffb267"/><stop offset="1" stopColor="#ff8a3d"/></linearGradient></defs>
                <rect width="430" height="200" fill="url(#pwxSky)"/>
                <circle cx="330" cy="120" r="46" fill="#ffe08a" opacity=".5"/>
                <circle cx="330" cy="120" r="28" fill="#fff2c4"/>
                <g stroke="#fff" strokeOpacity=".28" strokeWidth="1.6"><line x1="20" y1="36" x2="120" y2="31"/><line x1="14" y1="54" x2="96" y2="50"/></g>
                <path d="M0 138 H430 V200 H0 Z" fill="#1A5852"/>
                <path d="M0 138 q110 -10 215 0 t215 0 V160 H0 Z" fill="#1A5852" opacity=".6"/>
                <path d="M0 176 Q215 168 430 182 V200 H0 Z" fill="#f3d9a3"/>
                <path d="M0 176 Q215 168 430 182" fill="none" stroke="#0d0b14" strokeWidth="1.6"/>
              </svg>
              <span className="pwx-veil">
                <svg viewBox="0 0 120 120" width="72" height="72" aria-hidden="true">
                  <g stroke="#0d0b14" strokeWidth="2.5">
                    <rect x="6" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                    <rect x="94" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                    <line x1="26" y1="61" x2="40" y2="61"/><line x1="94" y1="61" x2="80" y2="61"/>
                  </g>
                  <circle cx="60" cy="62" r="34" fill="#fdf6e3" stroke="#0d0b14" strokeWidth="3"/>
                  <line x1="60" y1="28" x2="60" y2="14" stroke="#0d0b14" strokeWidth="3"/>
                  <circle cx="60" cy="11" r="5" fill="#ffd23f" stroke="#0d0b14" strokeWidth="2.5"/>
                  <circle cx="60" cy="62" r="20" fill="#0d0b14"/>
                  <circle cx="60" cy="62" r="14" fill={iris}/>
                  <circle className="pwx-iris-veil" cx="60" cy="62" r="14" fill="#cfc7d8"/>
                  <circle cx="60" cy="62" r="6" fill="#0d0b14"/>
                  <circle cx="64" cy="58" r="2.5" fill="#fff"/>
                  <path d="M44 40 Q60 34 76 40" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                  <path d="M50 86 Q60 92 70 86" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                </svg>
              </span>
              <span className="pwx-eyebrow">{_t(lang,"Le Veilleur — Pass","The Watcher — Pass","El Vigía — Pase")}</span>
              {ctx&&<span className={"pwx-verdict "+stCls}>{ctx}{ST?" · "+vLbl:""}</span>}
            </div>
          )
        }
        // CONSTEL variant — constellation map (from pwConstel)
        if(headerVariant==="constel"){
          const m=VEILLEUR_MOOD[moodFromStatus(_islandLvls.some(b=>b.status==="avoid")?"avoid":_islandLvls.some(b=>b.status==="moderate")?"moderate":"clean")]||VEILLEUR_MOOD.serein
          const propres=_t(lang,"propres","clean","limpias")
          const seed=n=>{const x=Math.sin(n*127.1+74.7)*43758.5453;return x-Math.floor(x)}
          const _constel=[..._islandLvls].sort((a,b)=>((b.status==="avoid")-(a.status==="avoid"))||((b.score||0)-(a.score||0))).slice(0,14)
            .map((b,i)=>{const row=i%3;const x=18+seed(i+1)*364;const y=111+row*10+seed(i+50.3)*5;const col=b.status==="clean"?"#3fd07f":b.status==="moderate"?"#FFD27A":"#F4845F";return{x:+x.toFixed(1),y:+y.toFixed(1),col,top:!!(_topBeach&&b.id===_topBeach.id)}})
          const guide=_constel.find(p=>p.top)
          return(
            <div className="pwx-hero" style={{height:150}}>
              <style>{`@keyframes pcDot{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}.pc-dot{animation:pcDot .42s ease-out both}@keyframes pcStar{0%{transform:scale(1)}45%{transform:scale(1.18)}100%{transform:scale(1)}}.pc-star{animation:pcStar .7s ease-out 1 both;transform-origin:center;transform-box:fill-box}@media(prefers-reduced-motion:reduce){.pc-dot,.pc-star{animation:none}}`}</style>
              <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" style={{width:"100%",height:"100%",display:"block"}} aria-hidden="true">
                <defs>
                  <linearGradient id="pcSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B2230"/><stop offset=".48" stopColor="#155A5A"/><stop offset=".82" stopColor="#C97E3A"/><stop offset="1" stopColor="#F2B05E"/></linearGradient>
                  <linearGradient id="pcSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1A5852"/><stop offset="1" stopColor="#08251F"/></linearGradient>
                </defs>
                <rect width="400" height="150" fill="url(#pcSky)"/>
                <circle cx="200" cy="106" r="58" fill="#FFD884" opacity=".2"/><circle cx="200" cy="106" r="32" fill="#FFD884" opacity=".4"/>
                <rect y="106" width="400" height="44" fill="url(#pcSea)"/>
                <line x1="0" y1="106" x2="400" y2="106" stroke="#FFD884" strokeWidth="1" opacity=".5"/>
                <line x1="200" y1="106" x2="186" y2="150" stroke="#FFD884" strokeWidth="3" strokeDasharray="2 7" opacity=".28"/>
                <line x1="200" y1="106" x2="214" y2="150" stroke="#FFD884" strokeWidth="3" strokeDasharray="2 7" opacity=".28"/>
                {_constel.map((p,i)=>(<circle key={i} className="pc-dot" style={{animationDelay:(i*38)+"ms"}} cx={p.x} cy={p.y} r={p.top?4:2.4} fill={p.col}/>))}
                {guide&&<circle className="pc-star" cx={guide.x} cy={guide.y} r="9" fill={m.lens} opacity=".22"/>}
                <g>{miVeil(200,48,m.wing,m.lens)}</g>
                <g><rect x="128" y="120" width="144" height="18" rx="9" fill="#0D0D0D" opacity=".4"/><text x="200" y="133" fontFamily="ui-monospace,monospace" fontSize="11" fill="#9ADCD4" opacity=".92" textAnchor="middle">{cleanCount}/{totalCount} {propres}</text></g>
              </svg>
              <div aria-hidden style={{position:"absolute",left:0,right:0,bottom:0,height:42,background:"linear-gradient(180deg,transparent,#0B2230)"}}/>
            </div>
          )
        }
        // BEAT variant — beat panel (from PanelStoryEngine)
        if(headerVariant==="beat"){
          const rp=recordProof||_t(lang,"Registre public daté · erreurs publiées","Dated public record · misses published","Registro público fechado · errores publicados")
          const beats=[
            {eyebrow:_t(lang,"LE VEILLEUR","THE WATCHER","EL VIGÍA"),heading:_t(lang,"Ton Pass","Your Pass","Tu Pase"),sub:_t(lang,"7 jours de prévision + alerte le jour où ça bascule","7-day forecast + alert the day it flips","7 días de pronóstico + alerta el día que cambia")},
            {eyebrow:_t(lang,"HONNÊTETÉ","HONESTY","HONESTIDAD"),heading:_t(lang,"On publie nos erreurs","We publish our misses","Publicamos nuestros errores"),sub:rp},
            {eyebrow:_t(lang,"OFFRE","OFFER","OFERTA"),heading:_t(lang,"Débloque tout","Unlock everything","Desbloquea todo"),sub:_t(lang,"Prévision 7 j · Alerte · Brief matin · Pas d'abo","7-day forecast · Alert · Morning brief · No subscription","Pronóstico 7 d · Alerta · Brief matutino · Sin suscripción"),cta:_t(lang,"Vérifier la prévision de ma plage →","Check the forecast for my beach →","Ver el pronóstico de mi playa →")},
          ]
          return(
            <div className="pwx-hero" style={{height:"auto",minHeight:188,paddingBottom:16}}>
              <style>{`
                .pwx-beat{--ink:#0d0b14;--paper:#fdf6e3;--yel:#ffd23f;--grn:#27c46b;
                  font-family:"Bricolage Grotesque",system-ui,sans-serif;color:var(--ink);
                  padding:16px 22px 12px;background:linear-gradient(180deg,#fff3c8 0%,#ffe9a6 60%,#fdf6e3 100%);
                  border-bottom:3px solid var(--ink)}
                .pwx-beat-head{display:flex;align-items:center;gap:10;margin-bottom:14}
                .pwx-beat-veil{width:56px;height:56px;flex-shrink:0;filter:drop-shadow(2px 4px 0 rgba(13,11,20,.4))}
                .pwx-beat-title{flex:1;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:26px;line-height:1.03;color:var(--ink);text-shadow:2px 2px 0 #fff}
                .pwx-beat-title em{font-style:normal;color:var(--red)}
                .pwx-beat-sub{font-size:13.5px;font-weight:700;color:#0d2330;line-height:1.35}
                .pwx-beat-row{display:flex;gap:10;margin-top:12}
                .pwx-beat-card{flex:1;background:var(--paper);border:2.5px solid var(--ink);border-radius:14px;padding:12px 14px;box-shadow:4px 4px 0 var(--ink);cursor:pointer}
                .pwx-beat-card:nth-child(odd){transform:rotate(-.7deg)}.pwx-beat-card:nth-child(even){transform:rotate(.7deg)}
                .pwx-beat-card:last-child{transform:rotate(.3deg)}
                .pwx-beat-kick{display:block;font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#9a5b12;margin-bottom:3px;text-transform:uppercase}
                .pwx-beat-line{display:block;font-size:14.5px;font-weight:800;color:var(--ink);line-height:1.2}
                .pwx-beat-meta{display:block;font-size:12px;font-weight:700;color:#5a5566;margin-top:3px}
                .pwx-beat-cta{margin-top:16px;display:block;width:100%;border:2.5px solid var(--ink);border-radius:14px;padding:15px 18px;cursor:pointer;font-family:"AntonLC","Anton",system-ui,sans-serif;letter-spacing:.5px;text-transform:uppercase;text-align:center;background:linear-gradient(180deg,#ffe07a,var(--yel));color:var(--ink);box-shadow:0 5px 0 var(--ink),0 11px 20px rgba(13,11,20,.4);transform:rotate(-.8deg)}
                @media(prefers-reduced-motion:no-preference){
                  .pwx-beat-card{animation:pwxInkOdd .34s var(--punch) both}
                  .pwx-beat-card:nth-child(2){animation-name:pwxInkEven}
                  .pwx-beat-cta{animation:pwxCtaIn .34s var(--punch) .4s both}
                }
              `}</style>
              <div className="pwx-beat">
                <div className="pwx-beat-head">
                  <span className="pwx-beat-veil">
                    <svg viewBox="0 0 120 120" width="56" height="56" aria-hidden="true">
                      <g stroke="#0d0b14" strokeWidth="2.5">
                        <rect x="6" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                        <rect x="94" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                        <line x1="26" y1="61" x2="40" y2="61"/><line x1="94" y1="61" x2="80" y2="61"/>
                      </g>
                      <circle cx="60" cy="62" r="34" fill="#fdf6e3" stroke="#0d0b14" strokeWidth="3"/>
                      <line x1="60" y1="28" x2="60" y2="14" stroke="#0d0b14" strokeWidth="3"/>
                      <circle cx="60" cy="11" r="5" fill="#ffd23f" stroke="#0d0b14" strokeWidth="2.5"/>
                      <circle cx="60" cy="62" r="20" fill="#0d0b14"/>
                      <circle cx="60" cy="62" r="14" fill={iris}/>
                      <circle className="pwx-iris-veil" cx="60" cy="62" r="14" fill="#cfc7d8"/>
                      <circle cx="60" cy="62" r="6" fill="#0d0b14"/>
                      <circle cx="64" cy="58" r="2.5" fill="#fff"/>
                      <path d="M44 40 Q60 34 76 40" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                      <path d="M50 86 Q60 92 70 86" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                    </svg>
                  </span>
                  <h2 className="pwx-beat-title">{beats[0].heading} <em>{beats[0].eyebrow}</em></h2>
                </div>
                <p className="pwx-beat-sub">{beats[0].sub}</p>
                <div className="pwx-beat-row">
                  {beats.slice(1).map((bt,i)=>(
                    <div key={i} className="pwx-beat-card">
                      <span className="pwx-beat-kick">{bt.eyebrow}</span>
                      <span className="pwx-beat-line">{bt.heading}</span>
                      <span className="pwx-beat-meta">{bt.sub}</span>
                    </div>
                  ))}
                </div>
                <button type="button" className="pwx-beat-cta"
                  onClick={e=>{const b=e.currentTarget;b.classList.remove("pow");void b.offsetWidth;b.classList.add("pow");onStart(e)}}
                  onAnimationEnd={e=>{if(e.animationName==="pwxPow")e.currentTarget.classList.remove("pow")}}>
                  <span className="big">{wkend&&wkend.name
?_t(lang,`Vérifier ${wkend.name} pour ma plage →`,`Check ${wkend.name} for my beach →`,`Ver ${wkend.name} para mi playa →`)
:_t(lang,"Vérifier la prévision de ma plage →","Check the forecast for my beach →","Ver el pronóstico de mi playa →")}</span>
                  <span className="sm">{PAY_CUR==="usd"
                    ?_t(lang,"Pass dès 8,99 $ · paiement unique, sans abonnement","Pass from $8.99 · one-time, no subscription","Pase desde 8,99 $ · pago único, sin suscripción")
                    :_t(lang,"Pass dès 7,99 € · paiement unique, sans abonnement","Pass from €7.99 · one-time, no subscription","Pase desde 7,99 € · pago único, sin suscripción")}</span>
                  <svg className="pwx-pow" viewBox="0 0 130 130" aria-hidden="true">
                    <polygon points="65,4 76,40 112,30 86,58 122,72 84,74 96,112 65,86 34,112 46,74 8,72 44,58 18,30 54,40" fill="var(--yel)" stroke="#0d0b14" strokeWidth="3" strokeLinejoin="round"/>
                    <g fill="#0d0b14"><circle cx="91" cy="65" r="2.4"/><circle cx="83.4" cy="83.4" r="2.4"/><circle cx="65" cy="91" r="2.4"/><circle cx="46.6" cy="83.4" r="2.4"/><circle cx="39" cy="65" r="2.4"/><circle cx="46.6" cy="46.6" r="2.4"/><circle cx="65" cy="39" r="2.4"/><circle cx="83.4" cy="46.6" r="2.4"/></g>
                  </svg>
                </button>
              </div>
            </div>
          )
        }
      })()}
      <div className="pwx-body">
        <h2 className="pwx-title">{calm
          ?_t(lang,<>Sache où sera la mer <em>demain</em><br/>pas juste aujourd'hui</>,<>Know where the sea will be <em>tomorrow</em><br/>not just today</>,<>Sabe dónde estará el mar <em>mañana</em><br/>no solo hoy</>)
          :_ctxStatus==="avoid"?_t(lang,<>Évite les plages <em>chargées</em><br/>pendant ton séjour</>,<>Avoid <em>sargassum-heavy</em><br/>beaches on your trip</>,<>Evita playas <em>con sargazo</em><br/>durante tu estancia</>)
          :_ctxStatus==="moderate"?_t(lang,<>Surveille ta plage <em>avant</em><br/>qu'elle ne bascule</>,<>Watch your beach <em>before</em><br/>it flips</>,<>Vigila tu playa <em>antes</em><br/>de que cambie</>)
          :_t(lang,<>Sois <em>prévenu</em><br/>avant que ta plage tourne</>,<>Know <em>before</em><br/>your beach turns</>,<>Entérate <em>antes</em><br/>de que tu playa cambie</>)}</h2>
        <p className="pwx-sub">{calm
          ?_t(lang,<>Le gratuit te montre aujourd'hui. Le Veilleur te montre les <b>7 prochains jours</b> — et t'écrit le matin où ça vaut le détour.</>,<>Free shows you today. The Watcher shows you the <b>next 7 days</b> — and emails you the morning it's worth the trip.</>,<>Lo gratis te muestra hoy. El Vigía te muestra los <b>próximos 7 días</b> — y te avisa la mañana que vale la pena.</>)
          :_ctxStatus==="avoid"?_t(lang,<>Cette plage est <b>saturée</b> aujourd'hui. Le Veilleur te prévient quand une <b>plage voisine redevient propre</b>.</>,<>This beach is <b>heavy</b> today. The Watcher alerts you when a <b>nearby beach clears up</b>.</>,<>Esta playa está <b>cargada</b> hoy. El Vigía te avisa cuando una <b>playa cercana mejora</b>.</>)
          :_ctxStatus==="moderate"?_t(lang,<>Le gratuit te dit aujourd'hui. Le Veilleur te dit <b>demain</b> — et t'alerte le jour où ça bascule.</>,<>Free tells you today. The Watcher tells you <b>tomorrow</b> — and alerts you the day it flips.</>,<>Lo gratis te dice hoy. El Vigía te dice <b>mañana</b> — y te avisa el día que cambia.</>)
          :_t(lang,<>Le gratuit te dit aujourd'hui. Le Veilleur te dit <b>demain</b> — et t'alerte le jour où ça bascule.</>,<>Free tells you today. The Watcher tells you <b>tomorrow</b> — and alerts you the day it flips.</>,<>Lo gratis te dice hoy. El Vigía te dice <b>mañana</b> — y te avisa el día que cambia.</>)}</p>

        {panel("01",true,_t(lang,"Chaque matin · 7h","Every morning · 7am","Cada mañana · 7am"),
          best?_t(lang,`Ta meilleure plage : ${best}`,`Your best beach: ${best}`,`Tu mejor playa: ${best}`):_t(lang,"Ta meilleure plage du jour","Your best beach today","Tu mejor playa de hoy"),
          topScore?_t(lang,`Score ${topScore}/100 · vérifié satellite`,`Score ${topScore}/100 · satellite-verified`,`Score ${topScore}/100 · verificado satélite`):_t(lang,"Vérifié au satellite","Satellite-verified","Verificado por satélite"),"daily_brief")}
        {calm
          ?panel("02",false,_t(lang,"Quand ça change","When it changes","Cuando cambia"),
            _t(lang,"Tes plages favorites, surveillées","Your saved beaches, watched","Tus playas favoritas, vigiladas"),
            _t(lang,"Le jour où une bascule, tu le sais avant de partir","The day one flips, you know before you go","El día que una cambia, lo sabes antes de salir"),"favorites")
          :panel("02",false,_t(lang,"Alerte instantanée","Instant alert","Alerta instantánea"),
            _t(lang,"Ta plage favorite a changé","Your saved beach just changed","Tu playa favorita cambió"),
            exSwitch?_t(lang,`Propre → Modéré — va plutôt à ${exSwitch}`,`Clean → Moderate — switch to ${exSwitch}`,`Limpia → Moderada — mejor ve a ${exSwitch}`):_t(lang,"Propre → Modéré, on te prévient","Clean → Moderate, you're warned","Limpia → Moderada, te avisamos"),"alerts")}
        {panel("03",false,_t(lang,"Le weekend","Weekend forecast","El fin de semana"),
          wkend?_t(lang,`Samedi : ${wkend.name}`,`Saturday: ${wkend.name}`,`El sábado: ${wkend.name}`):_t(lang,"Samedi : ta meilleure plage","Saturday: your top beach","El sábado: tu mejor playa"),
          wkend?(wkend.allClean?_t(lang,`Propre tout le weekend${wkend.kids?" · idéal enfants":""}`,`Clean all weekend${wkend.kids?" · great for kids":""}`,`Limpia todo el finde${wkend.kids?" · ideal niños":""}`):_t(lang,"Calculé depuis la prévision 7 jours","From the 7-day forecast","Según el pronóstico de 7 días")):_t(lang,"Calculé depuis la prévision 7 jours","From the 7-day forecast","Según el pronóstico de 7 días"),"forecast_7d")}

        {/* Preuve au point de décision : le PALMARÈS auditable (note + volume +
            registre public) > snapshot du jour. « mesuré au satellite, pas deviné ». */}
        {recordProof
          ?<div className="pwx-record"><span className="pwx-rdot">●</span><span><b>{recordProof}</b><em>{_t(lang,"La seule carte qui publie aussi ses erreurs.","The only map that also publishes its misses.","El único mapa que también publica sus errores.")}</em>{(typeof window==="undefined"||!/[?&]pwrel=0/.test(SG_QS()))&&<a href={_relHref(lang)} target="_blank" rel="noopener noreferrer" onClick={()=>{try{track("sg_reliability_open",{from:"paywall_record"})}catch(_){}}} style={{display:"inline-block",marginTop:4,fontSize:12,fontWeight:800,color:"var(--grn)",textDecoration:"underline"}}>{_t(lang,"Vérifier le registre →","Check the record →","Ver el registro →")}</a>}</span></div>
          :totalCount>0&&<div className="pwx-proof">{cleanCount>0
            ?_t(lang,`${cleanCount}/${totalCount} plages propres en ce moment · dernière observation satellite`,`${cleanCount}/${totalCount} beaches clean right now · latest satellite observation`,`${cleanCount}/${totalCount} playas limpias ahora · última observación satelital`)
            :_t(lang,`${totalCount} plages suivies · dernière observation satellite · prévision 7 jours`,`${totalCount} beaches tracked · latest satellite observation · 7-day forecast`,`${totalCount} playas · última observación satelital · pronóstico 7 días`)}</div>}

        <div className="pwx-act">
          <button type="button" className="pwx-cta"
            onClick={e=>{const b=e.currentTarget;b.classList.remove("pow");void b.offsetWidth;b.classList.add("pow");onStart(e)}}
            onAnimationEnd={e=>{if(e.animationName==="pwxPow")e.currentTarget.classList.remove("pow")}}>
            <span className="big">{captureMode
              ?_t(lang,"Débloquer 7 jours — offert →","Unlock 7 days — on us →","Desbloquear 7 días — gratis →")
              :wkend&&wkend.name
?_t(lang,`Vérifier ${wkend.name} pour ma plage →`,`Check ${wkend.name} for my beach →`,`Ver ${wkend.name} para mi playa →`)
:_t(lang,"Vérifier la prévision de ma plage →","Check the forecast for my beach →","Ver el pronóstico de mi playa →")}</span>
            <span className="sm">{captureMode
              ?_t(lang,"Juste ton email · sans carte","Just your email · no card","Solo tu email · sin tarjeta")
              :PAY_CUR==="usd"
              ?_t(lang,"Pass dès 8,99 $ · paiement unique, sans abonnement","Pass from $8.99 · one-time, no subscription","Pase desde 8,99 $ · pago único, sin suscripción")
              :_t(lang,"Pass dès 7,99 € · paiement unique, sans abonnement","Pass from €7.99 · one-time, no subscription","Pase desde 7,99 € · pago único, sin suscripción")}</span>
            <svg className="pwx-pow" viewBox="0 0 130 130" aria-hidden="true">
              <polygon points="65,4 76,40 112,30 86,58 122,72 84,74 96,112 65,86 34,112 46,74 8,72 44,58 18,30 54,40" fill="var(--yel)" stroke="#0d0b14" strokeWidth="3" strokeLinejoin="round"/>
              <g fill="#0d0b14"><circle cx="91" cy="65" r="2.4"/><circle cx="83.4" cy="83.4" r="2.4"/><circle cx="65" cy="91" r="2.4"/><circle cx="46.6" cy="83.4" r="2.4"/><circle cx="39" cy="65" r="2.4"/><circle cx="46.6" cy="46.6" r="2.4"/><circle cx="65" cy="39" r="2.4"/><circle cx="83.4" cy="46.6" r="2.4"/></g>
            </svg>
          </button>
          <div className="pwx-trust">
            <div className="pwx-tc"><span className="ic">{captureMode?"🎁":"🛡"}</span><b>{captureMode?_t(lang,"Offert","On us","Gratis"):(PAY_PROVIDER==="mollie"?"Mollie":"Stripe")}</b><em>{captureMode?_t(lang,"7 jours premium","7 days premium","7 días premium"):_t(lang,"Paiement sécurisé","Secure payment","Pago seguro")}</em></div>
            <div className="pwx-tc"><span className="ic">{captureMode?"✉️":"⏱"}</span><b>{captureMode?_t(lang,"Sans carte","No card","Sin tarjeta"):_t(lang,"Paiement unique","One-time","Pago único")}</b><em>{captureMode?_t(lang,"juste ton email","just your email","solo tu email"):_t(lang,"Sans abonnement","No subscription","Sin suscripción")}</em></div>
            <div className="pwx-tc"><span className="ic">✕</span><b>{captureMode?_t(lang,"Sans engagement","No strings","Sin compromiso"):_t(lang,"Accès immédiat","Instant access","Acceso inmediato")}</b><em>{captureMode?_t(lang,"stop quand tu veux","stop anytime","para cuando quieras"):_t(lang,"Dès le paiement","Right after payment","Nada más pagar")}</em></div>
          </div>
          {/* Comparatif Gratuit/Premium honnête (définition unique CompareTable). */}
          {compareTableOn&&<CompareTable lang={lang} ink/>}
          {/* Garantie « satisfait ou remboursé » RETIRÉE (décision 2026-06-29) : pass one-time,
              accès numérique immédiat → pas de garantie de remboursement volontaire. */}
          {/* A/B pw_season : alternative pass saison 24,99 € (paiement unique 6 mois,
              sans abo) — cash d'avance, zéro churn. Chemin pay_once
              on-site existant (onSeason → passCtxRef + payStep). Réversible ?pwseason=0. */}
          {onSeason&&<button type="button" onClick={onSeason} style={{display:"block",width:"100%",marginTop:12,padding:"11px 13px",borderRadius:12,cursor:"pointer",border:"1.5px dashed rgba(13,11,20,.34)",background:"rgba(13,11,20,.04)",fontFamily:"inherit",textAlign:"left"}}>
            <span style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
              <span style={{display:"flex",flexDirection:"column",gap:2,minWidth:0}}>
                <b style={{fontSize:13.5,color:"#0d0b14",fontWeight:800}}>🌅 {_t(lang,"Plutôt un pass saison ?","Prefer a season pass?","¿Mejor un pase de temporada?")}</b>
                <em style={{fontSize:12,color:"rgba(13,11,20,.62)",fontStyle:"normal"}}>{_t(lang,"24,99 € une fois · soit 0,12 €/jour · toute la saison · sans abonnement","€24.99 once · €0.12/day · all season · no subscription","24,99 € una vez · 0,12 €/día · toda la temporada · sin suscripción")}</em>
              </span>
              <span style={{fontSize:18,fontWeight:800,color:"#0d0b14",flexShrink:0}}>→</span>
            </span>
          </button>}
           <button type="button" className="pwx-foot" onClick={onAlready}>{_t(lang,"J'ai déjà un pass","I already have a pass","Ya tengo un pase")}</button>
           {onB2B&&<button type="button" className="pwx-foot" style={{marginTop:7,opacity:.78,fontSize:12}} onClick={onB2B}>🏨 {_t(lang,"Hôtel ou collectivité ? →","Hotel or town? →","¿Hotel o municipio? →")}</button>}
           <div className="pwx-secure">🔒 {captureMode
             ?_t(lang,"Accès offert le temps qu'on rouvre · sans carte","Free access while we reopen · no card","Acceso gratis mientras reabrimos · sin tarjeta")
             :_t(lang,"Paiement sécurisé "+PAY_LABEL+" · Sans engagement","Secure "+PAY_LABEL+" payment · No commitment","Pago seguro "+PAY_LABEL+" · Sin compromiso")}</div>
         </div>
       </div>
     </div>
   </>)
 }

function PremiumModalBody({onClose,lang,source,onActivated,sargData,island,beach,retryCtx}){
  // ── Bannière de relance après paiement NON abouti (2026-12-17) ────────────
  // CONTRAT RÉPARÉ. Avant ce correctif, trois défauts se combinaient et le
  // client qui revenait d'un paiement annulé / expiré / échoué / non confirmé
  // voyait un paywall MUET : (1) le message d'échec était collé sans clé à la
  // fin de l'URL dans Sargasses_PROD (`&status=canceledPaiement annulé`), donc
  // indécodable ; (2) il était produit par `_t()` avec une signature inversée →
  // texte EN dans une UI FR ; (3) personne ne lisait `sg_payment_retry` malgré
  // le commentaire qui l'affirmait.
  // Ici : Sargasses_PROD transmet le contexte (prop `retryCtx`) et pose le
  // marqueur durable `sg_payment_retry` dans sessionStorage. On le relit en
  // repli (ouverture directe après un retour d'échec). Le statut porte un CODE ;
  // le libellé est localisé avec la langue RÉELLE du paywall.
  // HONNÊTETÉ : dans les 4 cas, aucun débit n'a abouti — aucune promesse
  // inventée, aucune garantie commerciale ajoutée. Rollback : ?payretry=0.
  const retryCtxResolved=(retryCtx&&retryCtx.status)?retryCtx:(()=>{try{
    const c=JSON.parse(sessionStorage.getItem("sg_payment_retry")||"null")
    if(c&&c.status)return c
  }catch(_){}return null})()
  const RETRY_OFF=(()=>{try{return /[?&]payretry=0/.test(SG_QS())}catch(_){return true}})()
  const retryStatus=retryCtxResolved?(retryCtxResolved.status||"unconfirmed"):""
  const retryEmail=(retryCtxResolved&&retryCtxResolved.email)||""
  const showRetryBanner=!!retryCtxResolved&&!RETRY_OFF&&!PAY_CAPTURE_ONLY
  const retryTrackedRef=useRef(false)
  useEffect(()=>{
    if(!showRetryBanner||retryTrackedRef.current)return
    retryTrackedRef.current=true
    // L'email connu est réinjecté pour que le champ du paywall soit pré-rempli
    // (reçu d'accès + relance panier abandonné) — l'utilisateur ne le retape pas.
    if(retryEmail)try{localStorage.setItem("sg_email",retryEmail)}catch(_){}
    try{track("sg_payment_retry_view",{status:retryStatus,plan:retryCtxResolved?.plan||"",source:source||"unknown"})}catch(_){}
  },[showRetryBanner,retryStatus,retryEmail])
  const retryCopy=(()=>{
    if(retryStatus==="canceled")return{title:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),
      body:_t(lang,"Tu as quitté la page de paiement — rien n'a été débité.","You left the payment page — nothing was charged.","Saliste de la página de pago — no se cobró nada.")}
    if(retryStatus==="expired")return{title:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),
      body:_t(lang,"Le lien de paiement a expiré — rien n'a été débité.","The payment link expired — nothing was charged.","El enlace de pago expiró — no se cobró nada.")}
    if(retryStatus==="failed")return{title:_t(lang,"Paiement échoué","Payment failed","Pago fallido"),
      body:_t(lang,"Le paiement n'a pas abouti — rien n'a été débité. Réessaie, ou écris-nous si ça persiste.","The payment did not go through — nothing was charged. Try again, or contact us if it persists.","El pago no se concretó — no se cobró nada. Reintenta, o escríbenos si persiste.")}
    return{title:_t(lang,"Paiement non confirmé","Payment not confirmed","Pago no confirmado"),
      body:_t(lang,"Ta banque n'a pas encore répondu — rien n'a été débité. Réessaie : ton accès s'ouvrira dès la validation.","Your bank hasn't answered yet — nothing was charged. Try again: your access opens on confirmation.","Tu banco aún no respondió — no se cobró nada. Reintenta: tu acceso se abre al confirmarse.")}
  })()
  const v2Enabled=(()=>{try{return !/[?&]sguxv2=0(?:&|$)/.test(SG_QS())}catch(_){return true}})()
  const LL=T[lang]||T.fr
  // Capture B2B (hôtels/collectivités) — porte discrète vers le drip B2B existant.
  const [showB2B,setShowB2B]=useState(false)
  // ── Palmarès publié (« sell the track record, not the map ») ──────────────
  // Le moat = notre fiabilité auditable. On la fetch à l'OUVERTURE du paywall
  // (1 seul fetch, modal monté → pas de prop-threading dans le monolithe) et on
  // la surface au POINT DE DÉCISION (fuite #1 modal→CTA 2%) façon Airbnb : note
  // + volume + « public ». Honnêteté dure : on montre la fiabilité « mer propre »
  // PAR RÉGIME (le nombre fort qui ne s'auto-mutile jamais), JAMAIS le hit-rate
  // par plage (descend à 23% en saison calme = self-harm, cf reliability-badge).
  const[_trackRec,_setTrackRec]=useState(null)
  useEffect(()=>{let ok=true;fetch("/api/copernicus/track-record.json").then(r=>r.json()).then(d=>{if(ok)_setTrackRec(d)}).catch(()=>{});return()=>{ok=false}},[])
  // TASK-P1-001 (2026-12-02) : tirage abVariant("pw_proof") RETIRÉ — le test est
  // gelé sur "control" depuis la freeze map 2026-08-04, donc le tirage aléatoire
  // (et son coût : appel + poids) ne pouvait retourner QUE "control". Le drapeau
  // reste un override URL simple : ?pwproof=1 prévisualise le bras « record »
  // (QA), ?pwproof=0 est le rollback (défaut = control).
  const pwProof=(()=>{try{const q=SG_QS();if(/[?&]pwproof=1/.test(q))return true;if(/[?&]pwproof=0/.test(q))return false;return false}catch(_){return false}})()
  // A/B preuve sociale (PassOffer) : badge communauté HONNÊTE (__COMM = plancher leads email).
  // PROMU EN DÉFAUT — preuve sociale honnête toujours visible. Rollback ?pwsocial=0.
  const pwSocial=(()=>{try{if(/[?&]pwsocial=0/.test(SG_QS()))return false;if(/[?&]pwsocial=1/.test(SG_QS()))return true;return true}catch(_){return true}})()
  // A/B fraîcheur (PassOffer) : "Données mises à jour il y a Xh" — récence réelle du pipeline.
  // PROMU EN DÉFAUT — fraîcheur toujours visible. Rollback ?pwfresh=0.
  const pwFresh=(()=>{try{if(/[?&]pwfresh=0/.test(SG_QS()))return false;if(/[?&]pwfresh=1/.test(SG_QS()))return true;return true}catch(_){return true}})()
  const _passUpdatedAt=sargData?.updatedAt||sargData?.erddapTimestamp||null
  // Fraîcheur satellite à l'écran de paiement : MÊME seuil 12 h que la fiche et
  // le bandeau carte (satelliteAgeHours), MÊME copie honnête que ChasseHome
  // (lcOfferCtaCopy → pausedNote, BUG-2026-015). En pause on ne présente pas la
  // prévision 7 jours comme disponible maintenant ; le pass et ses autres
  // avantages restent réels et inchangés (aucun prix/checkout touché).
  const _payFcPaused=(()=>{try{const a=satelliteAgeHours(sargData);return a!=null&&a>=36}catch(_){return false}})()
  const _payPauseNote=(()=>{try{return _payFcPaused?lcOfferCtaCopy(sargData,lang,Date.now(),false).note:""}catch(_){return ""}})()
  // Preuve du moat au point de décision : lien /fiabilite/ à l'écran « Avant de
  // payer » (doctrine storytelling temps #5). Défaut ON, rollback ?pwrel=0.
  const pwRel=(()=>{try{return !/[?&]pwrel=0/.test(SG_QS())}catch(_){return true}})()
  // Régime au plus gros échantillon « mer propre » = nombre fort ET honnête.
  const _recordProof=(()=>{
    try{
      const r=_trackRec;if(!r||!r.byRegime)return null
      const best=Object.values(r.byRegime).filter(x=>x&&x.cleanSamples>0).sort((a,b)=>b.cleanSamples-a.cleanSamples)[0]
      if(!best||!best.cleanReliabilityPct)return null
      const pct=best.cleanReliabilityPct,nf=best.cleanSamples.toLocaleString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR")
      return _t(lang,
        `${pct}% justes · ${nf} prévisions « mer propre » vérifiées · registre public`,
        `${pct}% correct · ${nf} “clean water” forecasts satellite-checked · public record`,
        `${pct}% correctos · ${nf} pronósticos “agua limpia” verificados · registro público`)
    }catch(_){return null}
  })()
  // RETIRÉ 2026-12-08 (paiement unique) : hasAnnual/hasPro/isPro. L'abonnement
  // 4,99 €/49 € n'a jamais eu de checkout fonctionnel ; le Pro B2B vit sur
  // /pro/pricing/ (lien discret dans le storefront). Mémoire : les abos legacy
  // €4.99 existants gardent leur accès via sgVerifySub ; le Pro est strictement additif.
  // Real beach data from live sargassum.json — makes the "morning brief" preview genuine
  // levels is keyed by numeric index ("0","1",...); beach id is in b.id field
  const _lvls=Object.values(sargData?.levels||{})
  const _islandLvls=_lvls.filter(b=>island==="gp"?b.id?.startsWith("gp-"):!b.id?.startsWith("gp-"))
  // Même source que le header de liste (status==='clean') — l'ancien seuil
  // score>=70 contredisait le compte "{x}/{y} plages propres" affiché ailleurs.
  const _cleanCount=_islandLvls.filter(b=>b.status==="clean").length
  const _totalCount=_islandLvls.length
  // FIX modal→CTA (fuite #1, 2% sur 3416 modals) : en SAISON CALME (≥80% propres,
  // 64% du temps) l'argument « alerte AVANT que ça tourne » tombe à plat — rien ne
  // tourne. A/B pw_calm : pivot vers la valeur que le GRATUIT n'a PAS et qui convertit
  // SANS peur = la prévision (« sache où sera la mer DEMAIN »). ?pwcalm=1/0 en QA.
  const _allCalm=_totalCount>0&&(_cleanCount/_totalCount)>=0.8
  // PROMU EN DÉFAUT (cohérence élévation premium) : la value-prop POSITIVE en saison
  // calme (« Sache où sera la mer demain ») est le défaut 85%, 15% holdout mesurable.
  // TASK-P1-001 (2026-12-02) : tirage abVariant("pw_calm") RETIRÉ — test gelé sur
  // "calm" (promu 85 %) → le tirage ne pouvait retourner QUE "calm". Défaut = true
  // (valeur promue) ; ?pwcalm=0 reste le ROLLBACK documenté du pivot saison calme.
  const pwCalm=(()=>{try{const q=SG_QS();if(/[?&]pwcalm=1/.test(q))return true;if(/[?&]pwcalm=0/.test(q))return false;return true}catch(_){return true}})()
  const _topBeach=[..._islandLvls].sort((a,b)=>b.score-a.score)[0]
  // Nouvelles régions : ids opaques (pc001…) → nom réel depuis REGION.beaches.
  // MQ/GP : derivation slug historique inchangée.
  // Nom CANONIQUE — le slug-derive cassait les noms GP au point de décision
  // (« Pt Chateaux » au lieu de « Pointe des Châteaux ») → modal→CTA GP 0,9% (3× MQ).
  // Même source que _kidsOf (BEACHES_FALLBACK via SARG_TO_BEACH) + track-record en
  // filet (guardé), slug-derive en dernier recours (anti-null pendant le fetch). wupuzpuuh.
  const _nameOf=lv=>{
    if(!lv||!lv.id)return null
    if(IS_NEW_REGION)return REGION.beaches?.find(b=>b.id===lv.id)?.name||null
    const canon=BEACHES_FALLBACK.find(b=>b.id===SARG_TO_BEACH[lv.id])?.name
      ||(_trackRec&&_trackRec.byBeach&&_trackRec.byBeach[lv.id]&&_trackRec.byBeach[lv.id].name)
    return canon||lv.id.replace(/^gp-/,"").split("-").map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(" ")||null
  }
  const _topName=_nameOf(_topBeach)
  const _topScore=_topBeach?.score||null
  // Contexte plage : quand la modal s'ouvre DEPUIS une fiche, le copy cite la plage vue.
  const _bcSrcs=["forecast_lock","forecast_cta","forecast_scrub","forecast_beat","beach_dive_footer","post_gate","social_proof","whisper_veilleur","arrive","rel_hot_cta"]
  const _hasBeachCtx=!!(beach&&_bcSrcs.some(ss=>(source||"").includes(ss)||(source||"")==="post_gate"))
  const _ctxName=_hasBeachCtx?(beach&&beach.name)||null:null
  const _ctxScore=_hasBeachCtx?(beach&&beach.score)||null:null
  const _ctxStatus=_hasBeachCtx?(beach&&beach.status)||null:null
  // Paywall-constellation (A/B pw_constel) : tes plages = points lumineux sur la mer
  // golden-hour. PRNG seedé (stable entre renders = calme, jamais Math.random/render),
  // capé 14 (avoid d'abord puis top scores), couleur = statut. _topBeach = étoile-guide.
  const _aggStatus=_islandLvls.some(b=>b.status==="avoid")?"avoid":_islandLvls.some(b=>b.status==="moderate")?"moderate":"clean"
  const _constelMood=VEILLEUR_MOOD[moodFromStatus(_aggStatus)]||VEILLEUR_MOOD.serein
  const _constel=useMemo(()=>{
    const seed=n=>{const x=Math.sin(n*127.1+74.7)*43758.5453;return x-Math.floor(x)}
    return [..._islandLvls].sort((a,b)=>((b.status==="avoid")-(a.status==="avoid"))||((b.score||0)-(a.score||0))).slice(0,14)
      .map((b,i)=>{const row=i%3;const x=18+seed(i+1)*364;const y=111+row*10+seed(i+50.3)*5;const col=b.status==="clean"?"#3fd07f":b.status==="moderate"?"#FFD27A":"#F4845F";return{x:+x.toFixed(1),y:+y.toFixed(1),col,top:!!(_topBeach&&b.id===_topBeach.id)}})
  },[_islandLvls,_topBeach])
  // Value card 02 : destination = vraie plage propre du jour calculée du live —
  // plus aucun nom de plage inventé ni changement d'état fabriqué.
  const _cleanTop=_islandLvls.filter(b=>b.status==="clean").sort((a,b)=>(b.score||0)-(a.score||0))[0]
  const _exSwitch=_nameOf(_cleanTop)||_topName||null
  // Value card 03 : vraie meilleure plage du samedi depuis le forecast hebdo.
  // Suffixe enfants UNIQUEMENT si kids:true dans la donnée région.
  const _kidsOf=lv=>{
    if(!lv)return false
    if(IS_NEW_REGION)return !!REGION.beaches?.find(b=>b.id===lv.id)?.kids
    return !!BEACHES_FALLBACK.find(b=>b.id===SARG_TO_BEACH[lv.id])?.kids
  }
  const _wkend=(()=>{
    const wk=sargData?.weekly||{}
    const ref=_islandLvls.map(lv=>wk[lv.id]?.forecast).find(f=>Array.isArray(f)&&f.length)
    if(!ref)return null
    let satIdx=-1,sunIdx=-1
    ref.forEach((f,i)=>{
      if(!f?.date)return
      const dow=new Date(f.date+"T12:00:00Z").getUTCDay()
      if(satIdx<0&&dow===6)satIdx=i
      if(sunIdx<0&&dow===0&&i>0)sunIdx=i
    })
    if(satIdx<0)return null
    const cand=_islandLvls.map(lv=>{
      const fc=wk[lv.id]?.forecast
      if(!fc?.[satIdx]?.status)return null
      return{lv,sat:fc[satIdx].status,sun:fc[sunIdx]?.status||null}
    }).filter(Boolean)
    if(!cand.length)return null
    const cleanSat=cand.filter(c=>c.sat==="clean").sort((a,b)=>(b.lv.score||0)-(a.lv.score||0))
    const pick=cleanSat[0]||[...cand].sort((a,b)=>(b.lv.score||0)-(a.lv.score||0))[0]
    const name=_nameOf(pick.lv)
    if(!name)return null
    return{name,sat:pick.sat,kids:_kidsOf(pick.lv),allClean:pick.sat==="clean"&&pick.sun==="clean"}
  })()
  const modalOpenedAt=useRef(Date.now())
  const panelRef=useRef(null)
  const startYRef=useRef(0)
  // Swipe-down to dismiss
  const onTouchStartModal=e=>{startYRef.current=e.touches[0].clientY}
  const onTouchMoveModal=e=>{
    if(panelRef.current&&panelRef.current.scrollTop>5)return
    const dy=e.touches[0].clientY-startYRef.current
    if(dy>0&&panelRef.current)panelRef.current.style.transform=`translateY(${dy}px)`
  }
  const onTouchEndModal=e=>{
    if(panelRef.current&&panelRef.current.scrollTop>5){if(panelRef.current)panelRef.current.style.transform="";return}
    const dy=(e.changedTouches[0]?.clientY||0)-startYRef.current
    // 4e voie de sortie, TRACKÉE comme les 3 autres (✕ / Échap / backdrop) :
    // sans ça, le swipe-down — sortie la plus naturelle sur mobile, écran
    // principal du produit — était invisible dans les 98,9 % d'abandon mesurés.
    if(dy>60){const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);const maxScroll=panelRef.current?Math.round((panelRef.current.scrollTop/(panelRef.current.scrollHeight-panelRef.current.clientHeight||1))*100):0;try{track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,scroll_depth:maxScroll,via:"swipe"})}catch(_){};onClose()}
    else if(panelRef.current){panelRef.current.style.transition="transform .3s cubic-bezier(.32,.72,0,1)";panelRef.current.style.transform="";setTimeout(()=>{if(panelRef.current)panelRef.current.style.transition=""},300)}
  }
  // Escape key to close (close TRACKÉ → géré ici, pas dans useModalA11y : escClose=false)
  useEffect(()=>{
    const h=e=>{if(e.key==="Escape"){const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);const maxScroll=panelRef.current?Math.round((panelRef.current.scrollTop/(panelRef.current.scrollHeight-panelRef.current.clientHeight||1))*100):0;track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,scroll_depth:maxScroll,via:"escape"});onClose()}}
    document.addEventListener("keydown",h)
    return()=>document.removeEventListener("keydown",h)
  },[onClose,source])
  // a11y plancher : focus-trap (Tab piégé dans le panel) + restauration du focus au close.
  // Échap déjà géré juste au-dessus (tracké) → escClose=false pour ne pas doubler onClose.
  useModalA11y(panelRef,onClose,false)
  // RETIRÉ 2026-12-08 (paiement unique) : état `plan`/`effectivePlan`,
  // `stripeLinkFor`/`stripeUrlWith` (liens Stripe off-site morts) et la
  // présélection deep-link `sg_deep_plan`. Le paywall n'a plus qu'UNE offre :
  // les passes (PassStorefront). Les skins rollback (?pwpass=0) gardent leur
  // habillage, mais leur CTA ouvre le storefront (`showPass`) au lieu de
  // l'ancienne entrée abonnement `startCheckout` (supprimée).
  // L'armement de la relance panier abandonné (ex-effet de bord de
  // stripeUrlWith) vit désormais dans chaque entrée pass (onBuy/startTripPass/…).
  const[showPass,setShowPass]=useState(false)
  // ── Checkout ON-SITE (Stripe Payment Element, design maison) ──────────────
  // Formulaire de paiement DANS le modal, aux couleurs de l'app : Payment
  // Element (carte+Link) + Express Checkout (Apple/Google Pay), thème sombre.
  // AUCUN redirect, AUCUNE iframe Checkout (l'embedded mesuré 12-27s le
  // 2026-06-10 a été retiré sur feedback utilisateur). Le SetupIntent +
  // js.stripe.com sont préchauffés à l'ouverture du paywall (~1s) ; au clic,
  // les Elements montent en <1s. confirmSetup (3DS en iframe, jamais de
  // redirect: types card+link only) → action pay_once (pass, paiement unique)
  // → accès activé EN PLACE.
  const[payStep,_setPayStep]=useState(false)
  // ── Disponibilité des wallets express (Apple Pay / Google Pay) ─────────────
  // ⚠️ 2026-11-27 — DÉFAUT LIVE MESURÉ : `walletAvail()` (Sargasses_PROD.jsx)
  // renvoie `check()`, c-à-d une fonction `async`, donc une PROMISE. L'ancien
  // code faisait, DANS LE RENDU :
  //     const w = walletAvail()
  //     if (!w.apple && !w.google) return null          // ← w est une Promise
  // Une Promise n'a ni `.apple` ni `.google` → tout le bloc express était
  // SUPPRIMÉ au premier rendu de l'écran de paiement, et RIEN ne le
  // réaffichait : le seul autre appelant était la prop morte
  // `wallet={walletAvail()}` de <PassOffer> (que PassOffer ne déclare pas), et
  // taper dans le champ email ne provoque AUCUN re-render (onPayEmailInput ne
  // fait qu'un debounce). Le cache `sg_wallet_avail` (TTL 5 min) n'était donc
  // réchauffé qu'après coup : le 1-tap, le chemin de paiement le plus court,
  // n'était PAS GARANTI d'être offert, et son abandon était invisible en
  // métrique (`sg_pay_wallet_start` hors allowlist — cf. Sargasses_PROD.jsx).
  // Correctif : on RÉSOUT la détection en state, dans un effet, et on relance
  // à l'ouverture de l'écran de paiement. La vérité arrive toujours APRÈS le
  // premier rendu ; le rendu, lui, ne dépend plus jamais d'une Promise.
  // `null` = pas encore connu (on n'affiche rien) ; `{apple,google}` = connu.
  const [wallet,setWallet]=useState(null)
  useEffect(()=>{
    let alive=true
    const run=async()=>{
      let w=null
      try{ w = await Promise.resolve(walletAvail()) }catch(_){ w=null }
      if(!alive)return
      setWallet(w&&typeof w==="object"
        ?{apple:!!w.apple,google:!!w.google}
        :{apple:false,google:false})
    }
    run()
    return()=>{alive=false}
  },[payStep,PAY_PROVIDER,PAY_CAPTURE_ONLY])
  const payStepRef=useRef(false)
  // Paiement unique (2026-12-08) : passCtxRef porte TOUJOURS un pass
  // {pass,cents,days,cur} quand l'écran de paiement est ouvert (jamais null
  // hors capture) — l'ancienne entrée abonnement (null) est supprimée.
  const passCtxRef=useRef(null)
  // ── Présélection du pass depuis l'URL (?pass=p30|trip7|season) ───────────────
  // C'est l'étape « DURÉE » du tunnel : plage → verdict → intention → durée →
  // offre → checkout → confirmation → alertes. La page /offres/ (et toute page
  // de campagne) peut donc diriger vers UN pass précis.
  // La clé et les centimes viennent de src/lib/pricing.js (miroir du serveur) :
  //   • JAMAIS de centimes en dur ici (le serveur rejette un montant hors
  //     allowlist : 400 « Prix invalide ») ;
  //   • la clé serveur du pass saison est « season », PAS « saison » ;
  //   • sans pass explicite/valide, on retombe sur le recommandé trip7
  //     (jamais p30 surligné par défaut, jamais un prix non débitable affiché).
  // Le contexte de paiement (passCtxRef) n'est PAS-touché ici : il est posé par
  // le CTA de PassOffer (onBuy), qui transmet la clé et les centimes résolus.
  const _passFromUrl=(()=>{
    try{
      const q=new URLSearchParams(SG_QS())
      const p=q.get("pass")
      return p&&PASS_KEYS.includes(p)?resolvePass(p,PAY_CUR):"trip7"
    }catch(_){return "trip7"}
  })()
  // 2026-12-20 : sg_pay_onsite_open etait allowliste (SG_FUNNEL_EVENTS +
  // FUNNEL_KEYS) mais plus aucun track() ne l'emettait depuis le retrait de
  // l'abonnement → l'etape « ecran de paiement atteint » etait invisible en
  // metrique. Emission a l'ouverture reelle de l'ecran (transition false→true),
  // mesure pure, aucun effet sur le paiement.
  const setPayStep=useCallback(v=>{
    const was=payStepRef.current
    payStepRef.current=v;_setPayStep(v)
    if(v&&!was){try{track("sg_pay_onsite_open",{plan:passCtxRef.current?passCtxRef.current.pass:"capture",source:source||"unknown",provider:PAY_PROVIDER,ready:!!payReadyRef.current,ms:Math.max(0,Date.now()-modalOpenedAt.current)})}catch(_){}}
  },[source])
  // Entrée CAPTURE (région sans caisse) : email offert 7 j, sans paiement.
  // Ex-startCheckout(), branche capture — le reste de startCheckout (entrée
  // abonnement) est supprimé avec l'abonnement (2026-12-08).
  const startCapture=useCallback(()=>{
    try{track("sg_checkout_redirect",{plan:"capture",source:source||"unknown",destination:"capture",via:"skin",provider:PAY_PROVIDER,product:"capture"})}catch(_){}
    setPayStep(true)
  },[source])
  // CTA d'un skin rollback (?pwpass=0) : en capture → étape email offerte ;
  // sinon → révèle le storefront des passes (le skin reste l'habillage).
  const handleSkinStart=useCallback((skin)=>{
    if(PAY_CAPTURE_ONLY){startCapture();return}
    try{track("sg_premium_modal_cta",{source:source||"unknown",skin:skin||"skin",via:"show_pass"})}catch(_){}
    setShowPass(true)
  },[PAY_CAPTURE_ONLY,startCapture,source])
  // Swipe-down to go back depuis l'écran paiement on-site (overlay z1300, rendu
  // hors du panel → ne bénéficie pas du swipe du paywall). Même geste que le
  // paywall : ne déclenche que si l'overlay est scrollé tout en haut, glisse
  // le contenu, et revient au paywall (setPayStep(false), JAMAIS onClose →
  // l'user retombe sur le verdict gratuit, pas dans le vide).
  const payScrollRef=useRef(null)
  const payContentRef=useRef(null)
  const payStartYRef=useRef(0)
  const onTouchStartPay=e=>{payStartYRef.current=e.touches[0].clientY}
  const onTouchMovePay=e=>{
    if(payScrollRef.current&&payScrollRef.current.scrollTop>5)return
    const dy=e.touches[0].clientY-payStartYRef.current
    if(dy>0&&payContentRef.current)payContentRef.current.style.transform=`translateY(${dy}px)`
  }
  const onTouchEndPay=e=>{
    const reset=()=>{if(payContentRef.current){payContentRef.current.style.transition="transform .3s cubic-bezier(.32,.72,0,1)";payContentRef.current.style.transform="";setTimeout(()=>{if(payContentRef.current)payContentRef.current.style.transition=""},300)}}
    if(payScrollRef.current&&payScrollRef.current.scrollTop>5){reset();return}
    const dy=(e.changedTouches[0]?.clientY||0)-payStartYRef.current
    if(dy>60){if(payContentRef.current)payContentRef.current.style.transform="";track("sg_pay_onsite_back",{plan:passCtxRef.current?passCtxRef.current.pass:"capture",via:"swipe"});setPayStep(false)}
    else reset()
  }
  const[payReady,setPayReady]=useState(false)
  const[payBusy,setPayBusy]=useState(false)
  const[payError,setPayError]=useState("")
  const[payRedirecting,setPayRedirecting]=useState(false)
  const[paySuccess,setPaySuccess]=useState(false)
  // Copy variant A/B
  const copyVariant = (()=>{try{const q=SG_QS();if(/[?&]pwcopy=/.test(q))return q.match(/pwcopy=([^&]+)/)[1];return abVariant("pw_copy",["urgency","value","trust"],[.33,.34,.33])}catch(_){return "value"}})()
  // Error messages actionables
  const errorMsg = (code)=>({
    card_declined: _t(lang,"Votre banque a refusé le paiement. Essayez une autre carte ou contactez-la.","Your bank declined the payment. Try another card or contact them.","Tu banco rechazó el pago. Prueba otra tarjeta o contacta con ellos."),
    insufficient_funds: _t(lang,"Fonds insuffisants. Vérifiez votre solde ou changez de carte.","Insufficient funds. Check your balance or use another card.","Fondos insuficientes. Verifica tu saldo o usa otra tarjeta."),
    expired_card: _t(lang,"Cette carte a expiré. Utilisez une carte valide.","This card has expired. Use a valid card.","Esta tarjeta ha caducado. Usa una tarjeta válida."),
    generic: _t(lang,"Un souci technique. Réessayez dans 30s ou changez de moyen de paiement.","Technical issue. Retry in 30s or change payment method.","Un problema técnico. Reintenta en 30s o cambia de método de pago.")
  }[code] || _t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta."))
  // Consentement RGPD/rétractation (renonciation au droit de rétractation 14 j contre
  // fourniture immédiate, art. L221-28 13° C. conso). Case NON pré-cochée sur le chemin
  // Pass B2C. DORMANTE par défaut : #250 a retenu le consentement IMPLICITE (« en validant
  // l'achat, vous demandez l'exécution immédiate », CGV) sans case → on n'ajoute pas de
  // friction money-path. Opt-in explicite via ?consent=1 si on veut afficher la case.
  const consentFlag=(()=>{try{return /[?&]consent=1/.test(SG_QS())}catch(_){return false}})()
  const[consentOk,setConsentOk]=useState(false)
  const stripeRef=useRef(null)
  const elementsRef=useRef(null)
  const setupSecretRef=useRef(null)
  const payPrewarmPromiseRef=useRef(null)
  const payMountedRef=useRef(false)
  const payReadyRef=useRef(false)
  const payEmailRef=useRef(null)
  const paywallEmailRef=useRef(null) // champ email AVANT le CTA du paywall (capture lead sans achat)
  const paywallEmailDebounceRef=useRef(null)
  const payEmailCapturedRef=useRef("") // dernière valeur d'email déjà enrôlée au blur (pré-Stripe), évite les doublons
  const payEmailDebounceRef=useRef(null) // debounce timer pour capture email sur input (pas juste blur)
  const payDivRef=useRef(null)
  const expressDivRef=useRef(null)
  const mollieRef=useRef(null)        // pont Mollie : objet Mollie(profileId)
  const mollieCardRef=useRef(null)    // pont Mollie : composant carte (Components)
  // Composants Mollie INDIVIDUELS (au lieu du composant "card" combiné) : on contrôle
  // 100% du thème + on pose NOS propres libellés → carte en thème SOMBRE premium, plus
  // de feuille blanche bolt-on. createToken() agrège tous les composants montés → submit
  // inchangé (cf. doSubscribe). Réfs : titulaire / numéro / expiration / CVC.
  const molHolderRef=useRef(null)
  const molNumberRef=useRef(null)
  const molExpiryRef=useRef(null)
  const molCvcRef=useRef(null)
  // Préchauffage SCRIPT Mollie.js dès l'ouverture (avant affichage step paiement).
  // Le MONTAGE des Components (mount) se fait dans un effet séparé qui dépend de payStep,
  // car les refs (molNumberRef etc.) n'existent que quand le step paiement est rendu.
  useEffect(()=>{
    if(PAY_CAPTURE_ONLY){payReadyRef.current=true;setPayReady(true);return}
    if(PAY_PROVIDER==="mollie"){
      // Hosted Checkout : aucune carte n'est saisie dans notre UI.
      // Mollie héberge la page de paiement et gère carte/3DS/wallets.
      payReadyRef.current=true
      setPayReady(true)
      return
    }
    if(PAY_PROVIDER==="paypal"){payReadyRef.current=true;setPayReady(true);return}
  },[PAY_CAPTURE_ONLY,PAY_PROVIDER,lang])

  // MONTAGE des Components Mollie : ne s'exécute QUE quand payStep=true (refs disponibles)
  useEffect(()=>{
    if(!payStep||PAY_CAPTURE_ONLY||PAY_PROVIDER!=="mollie"||payMountedRef.current)return
    if(!mollieRef.current||!molNumberRef.current)return
    const _molBg="#0B2230"
    const styles={base:{color:"#eef2f7",backgroundColor:_molBg,fontSize:"16px",fontWeight:"500","::placeholder":{color:"rgba(255,255,255,.32)"}},valid:{color:"#7CE0B0",backgroundColor:_molBg},invalid:{color:"#FF8A66",backgroundColor:_molBg}}
    const M=mollieRef.current
    const holder=M.createComponent("cardHolder",{styles})
    const number=M.createComponent("cardNumber",{styles})
    const expiry=M.createComponent("expiryDate",{styles})
    const cvc=M.createComponent("verificationCode",{styles})
    holder.mount(molHolderRef.current)
    number.mount(molNumberRef.current)
    expiry.mount(molExpiryRef.current)
    cvc.mount(molCvcRef.current)
    mollieCardRef.current={holder,number,expiry,cvc}
    payMountedRef.current=true
  },[payStep,lang])

  // Stripe prewarm : charge SetupIntent + Elements + Payment Element DANS l'overlay caché
  // (toujours rendu). Budget 20s : prewarm→ready→user clique→pas d'attente.
  useEffect(()=>{
    if(PAY_CAPTURE_ONLY||PAY_PROVIDER!=="stripe")return
    const prewarm=async()=>{
      const[r]=await Promise.all([
        fetch("/api/create-checkout.php",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:"setup"})}),
        loadStripeJs(),
      ])
      if(!r.ok)throw new Error("http "+r.status)
      const{clientSecret}=await r.json()
      if(!clientSecret)throw new Error("no clientSecret")
      setupSecretRef.current=clientSecret
      stripeRef.current=window.Stripe(STRIPE_PK)
      elementsRef.current=stripeRef.current.elements({
        clientSecret,
        locale:lang,
        appearance:{theme:"night",variables:{
          colorPrimary:"#FFC72C",colorBackground:"#13261F",colorText:"#e6edf3",
          colorDanger:"#E8522A",borderRadius:"12px",fontSizeBase:"15px",
        }},
      })
      // Pré-mount dans l'overlay caché (toujours rendu) — ready pendant la lecture
      if(!payMountedRef.current&&payDivRef.current){
        const brandName=IS_NEW_REGION
          ?((lang==="es"?"Sargazo ":"Sargassum ")+String(REGION.name||""))
          :"Sargasses Martinique"
        const pe=elementsRef.current.create("payment",{layout:"tabs",
          business:{name:brandName},
          ...(IS_NEW_REGION?{defaultValues:{billingDetails:{address:{country:REGION.countryCode||"US"}}}}:{}),
        })
        pe.mount(payDivRef.current)
        pe.on("ready",()=>{payReadyRef.current=true;setPayReady(true)})
        try{
          const ece=elementsRef.current.create("expressCheckout")
          ece.mount(expressDivRef.current)
          ece.on("confirm",(ev)=>{
            try{const em=ev?.billingDetails?.email;if(em&&payEmailRef.current&&!payEmailRef.current.value)payEmailRef.current.value=em}catch(_){}
            doSubscribeRef.current()
          })
        }catch(_){/* wallets indisponibles : la carte suffit */}
        payMountedRef.current=true
      }
    }
    payPrewarmPromiseRef.current=prewarm()
    payPrewarmPromiseRef.current.catch(()=>{})
  },[])
  // Reduced motion media query
  const [reduceMotion, setReduceMotion] = useState(false)
  useEffect(()=>{
    if(typeof window==="undefined") return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReduceMotion(mq.matches)
    const handler = (e)=>setReduceMotion(e.matches)
    mq.addEventListener?.("change", handler)
    return ()=>mq.removeEventListener?.("change", handler)
  },[])
  // Email preview date (expires in 7 days for pass, or trial end)
  useEffect(()=>{
    const dateEl = document.getElementById("sg-email-preview-date")
    if(dateEl){
      const exp = passCtxRef.current ? Date.now() + (passCtxRef.current.days||7)*86400000 : Date.now() + 7*86400000
      dateEl.textContent = new Date(exp).toLocaleDateString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR",{day:"numeric",month:"long"})
    }
  },[lang, passCtxRef.current])
  // RETIRÉ 2026-12-08 (paiement unique) : le pont PayPal (bouton d'abonnement,
  // createSubscription PAYPAL_PLANS) — il ne servait que l'entrée abonnement.
  // Le serveur public/api/paypal.php est conservé pour les abonnés historiques.
  // Capture l'email DÈS qu'il quitte le champ (onBlur) sur l'écran de paiement —
  // càd au moment exact où l'user clique sur la carte/PayPal = « juste avant Stripe ».
  // Le partant qui tape son email puis hésite sur la carte est un lead chaud : enrôlé
  // dans le drip + panier abandonné armé, MÊME sans paiement (carte refusée, 3DS
  // abandonné, simple fermeture). Avant ce fix, submitLead ne partait qu'au clic final
  // « Payer » (doSubscribe) ou onApprove PayPal → tout ce trafic email était perdu.
  // Idempotent (garde sur la dernière valeur) ; purement additif, zéro logique paiement.
  const capturePayEmail=useCallback(()=>{
    try{
      const email=(payEmailRef.current?.value||"").trim()
      if(!email||!email.includes("@")||!email.includes("."))return
      if(payEmailCapturedRef.current===email)return
      payEmailCapturedRef.current=email
      try{localStorage.setItem("sg_email",email)}catch(_){}
      try{submitLead(email,"pay_intent")}catch(_){}
      // Arme la relance panier abandonné avec l'email désormais connu (sinon la
      // bannière/recover-abandoned-cart restaient muets faute d'email).
      try{localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email,ts:Date.now()}))}catch(_){}
      try{track("sg_pay_email_captured",{plan:passCtxRef.current?passCtxRef.current.pass:"capture",source:source||"unknown"})}catch(_){}
    }catch(_){}
  },[source])
  // Capture email sur chaque saisie (debounced 800ms) — pas juste au blur.
  // Le user qui tape son email puis hésite est un lead chaud : enrôlé tôt = récupérable.
  const onPayEmailInput=useCallback(()=>{
    clearTimeout(payEmailDebounceRef.current)
    payEmailDebounceRef.current=setTimeout(()=>{capturePayEmail()},800)
  },[capturePayEmail])
  // Capture email AVANT le CTA du paywall : l'user peut laisser son email sans
  // cliquer « payer » → lead enrôlé dans le drip + panier abandonné armé, même
  // sans achat. Même pipeline que capturePayEmail (localStorage + submitLead +
  // abandon + event) ; dédup partagé via payEmailCapturedRef. Purement additif.
  const capturePaywallEmail=useCallback(()=>{
    try{
      const email=(paywallEmailRef.current?.value||"").trim()
      if(!email||!email.includes("@")||!email.includes("."))return
      if(payEmailCapturedRef.current===email)return
      payEmailCapturedRef.current=email
      try{localStorage.setItem("sg_email",email)}catch(_){}
      try{submitLead(email,"paywall_lead")}catch(_){}
      try{localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email,ts:Date.now()}))}catch(_){}
      // Mesure via submitLead("paywall_lead") → sg_email_submit ; pas d'event sg_paywall_* (contrat funnel).
    }catch(_){}
  },[source])
  const onPaywallEmailInput=useCallback(()=>{
    clearTimeout(paywallEmailDebounceRef.current)
    paywallEmailDebounceRef.current=setTimeout(()=>{capturePaywallEmail()},800)
  },[capturePaywallEmail])
  const doSubscribe=useCallback(async()=>{
    const plan=passCtxRef.current?passCtxRef.current.pass:"capture"
    if(payBusy)return
    // Components pas encore prêts (SDK chargé ≠ composants montés chez Mollie) :
    // message clair au lieu de l'erreur SDK brute « Components are not yet loaded ».
    if(PAY_PROVIDER!=="paypal"&&PAY_PROVIDER!=="mollie"&&!PAY_CAPTURE_ONLY&&!payReadyRef.current){
      setPayError(_t(lang,"Le paiement sécurisé se charge… patiente un instant.","Secure checkout is loading… one moment.","El pago seguro está cargando… un momento."))
      return
    }
    const email=(payEmailRef.current?.value||"").trim()
    // Décision fondateur 2026-12-15 : sur Mollie, l'email n'est plus demandé
    // AVANT le paiement (la caisse carte ne le collecte pas) ; il est demandé
    // APRÈS, sur la page de retour. Il reste requis là où il EST l'accès
    // (mode capture) ou pour les providers legacy (Stripe/PayPal).
    const emailRequired=PAY_CAPTURE_ONLY||PAY_PROVIDER!=="mollie"
    if(emailRequired&&(!email||!email.includes("@")||!email.includes("."))){
      setPayError(_t(lang,"Entre ton email pour recevoir ton accès.","Enter your email to receive your access.","Introduce tu email para recibir tu acceso."))
      return
    }
    // Consentement requis sur le chemin Pass B2C payant (renonciation rétractation 14 j).
    // Pas de gate en capture (offre gratuite, pas de paiement),
    // ni si le flag ?consent=0 désactive la case.
    if(consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk){
      setPayError(_t(lang,"Coche la case pour activer ton accès immédiat.","Tick the box to activate your immediate access.","Marca la casilla para activar tu acceso inmediato."))
      return
    }
    // ── Mode CAPTURE : aucun paiement dispo → on enregistre l'email (waitlist) +
    // état succès. Relance à la réouverture (source 'mollie_waitlist'). ──────────
    if(PAY_CAPTURE_ONLY){
      // GAP FREEMIUM : paiements indispo → on OFFRE 7j de premium contre l'email
      // (liste chaude + accroche au produit). Relance à la réouverture (source
      // 'gap_freemium') : « garde ton accès avec un pass ». Accès time-boxé = pas de
      // fuite premium permanente + urgence de conversion.
      setPayBusy(true);setPayError("")
      try{submitLead(email,"gap_freemium")}catch(_){}
      try{localStorage.setItem("sg_email",email)
        localStorage.setItem("sg_premium_pass_end",String(Date.now()+7*86400000))
      }catch(_){}
      track("sg_gap_freemium_unlock",{plan:"capture",pass:passCtxRef.current?passCtxRef.current.pass:null,source:source||"unknown"})
      setPayBusy(false);onActivated&&onActivated();onClose&&onClose();return
    }
    // Paiement unique (2026-12-08) : l'écran de paiement ne s'ouvre plus que
    // pour un pass (passCtxRef posé par PassStorefront / startTripPass / …).
    // Sans pass, pas de paiement possible — erreur explicite, jamais de repli
    // vers un abonnement (l'ancien create_subscription est supprimé).
    if(!passCtxRef.current){
      setPayError(_t(lang,"Choisis d'abord un pass.","Choose a pass first.","Elige primero un pase."))
      return
    }
    // Lane « paiement indirect par mails » : enrôle l'email haute-intention dans le
    // drip AVANT de tenter le paiement → récupérable si carte refusée / 3DS abandonné /
    // fermeture. NON-capture uniquement (en capture, gap_freemium ci-dessus suffit —
    // évite le double submitLead qui gonflait les métriques de 2× par déblocage).
    if(email)try{submitLead(email,"onsite_checkout")}catch(_){}
    // P0.7 (2026-10-22) : début réel du checkout ON-SITE, tous providers. Avant ce
    // fix le funnel Apps Script ne comptait que sg_checkout_redirect (PayPal seul)
    // → métrique checkout=0 malgré les PAID réels. Mesure réparée.
    track("sg_checkout_started",{plan,source:source||"unknown",provider:PAY_PROVIDER})
    // ── Pont Mollie : hosted checkout ─────────────────────────────────────
    // Le Worker Cloudflare crée le paiement Mollie et renvoie l'URL de checkout.
    // Aucun token Mollie Components n'est nécessaire ici : le token était collecté
    // côté navigateur mais ignoré par le Worker, ce qui pouvait bloquer le paiement
    // avant même l'appel serveur. Mollie collecte désormais la carte sur son checkout
    // sécurisé et gère elle-même le 3DS/les wallets.
    if(PAY_PROVIDER==="mollie"){
      setPayBusy(true);setPayError("")
      // 2026-12-20 : diagnostic structure NON-PII des echecs (http_status +
      // reason courts) pour que payment-failure-watch distingue une reponse
      // serveur (400/500) d'une erreur reseau ou d'un refus de paiement.
      let _diagStage="create_payment",_diagHttp=null,_diagReason=null
      try{
        const _pc=passCtxRef.current
        // Parrainage (Mollie) : transmet le code parrain + le mien (attribution
        // enregistrée côté serveur ; la récompense est appliquée au go-live Mollie,
        // cf. MOLLIE_MIGRATION.md — Mollie n'a pas de coupon/balance comme Stripe).
        const _refBy=sgReferredBy(),_myRef=sgMyReferralCode()
        // Paiement unique : create_payment (pass) uniquement.
        const body={action:"create_payment",pass:_pc.pass,cents:_pc.cents,cur:_pc.cur,email,source:source||"unknown",lang,referredBy:_refBy,myReferralCode:_myRef,consent:{accepted:true,v:"2026-06-29",lang}}
         const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
         _diagHttp=r.status
         const d=await r.json().catch(()=>({}))
         // ── CONTRÔLE affichage = débit ────────────────────────────────────────
         // Le serveur renvoie le montant EFFECTIF qu'il va débiter (champ
         // `amount`, additif). Si le client a affiché autre chose (ex. bascule
         // de mois côté serveur vs navigateur autour du 1er juin / 1er déc.),
         // on MESURE l'écart au lieu de le laisser invisible.
         if(_pc&&d&&d.amount&&d.amount.value!=null){
           try{
             const _srvCents=Math.round(Number(d.amount.value)*100)
             const _shownCents=_pc.eff||_pc.cents
             if(Number.isFinite(_srvCents)&&_srvCents!==_shownCents){
               track("sg_price_mismatch",{pass:_pc.pass,cur:_pc.cur||d.amount.currency,shown_cents:_shownCents,server_cents:_srvCents,source:source||"unknown"})
             }
           }catch(_){}
         }
         // Une redirection de caisse (checkoutUrl) est une reponse VALIDE meme
         // sans paymentId : Mollie heberge le paiement et gere 3DS de son cote.
         if(!r.ok||d.error||(!d.paymentId&&!d.subscriptionId&&!d.checkoutUrl)){
           const errMsg=d.error||""
           let userMsg
           if(/Unauthorized|Invalid Authorization|api_key/i.test(errMsg)){
             userMsg=_t(lang,"Le paiement est temporairement indisponible. Réessaie dans quelques instants.","Payment is temporarily unavailable. Please try again shortly.","El pago no está disponible temporalmente. Intenta de nuevo en unos instantes.")
           }else if(/price tamper|Prix invalide/i.test(errMsg)){
             userMsg=_t(lang,"Le prix a été modifié. Réessaie depuis le début.","The price was modified. Please restart the checkout.","El precio fue modificado. Reinicia el pago.")
           }else if(/already in progress|déjà en cours/i.test(errMsg)){
             userMsg=_t(lang,"Un paiement est déjà en cours pour cette commande. Attends quelques secondes ou réessaie.","A payment is already in progress for this order. Wait a few seconds or retry.","Ya hay un pago en curso para este pedido. Espera unos segundos o reintenta.")
           }else{
              // Jamais d'impasse : sans détail serveur, copie localisée qui dit
              // quoi faire + qui joindre (aucun statut de débit inventé).
              userMsg=errMsg||paymentErrorCopy("",lang,SUPPORT_EMAIL)
           }
           _diagReason="create_payment:http_"+r.status+":"+String(d.code||d.error_code||d.status||(errMsg?"server_error":"empty_error")).replace(/[^A-Za-z0-9_.-]/g,"_").slice(0,30)
           throw new Error(userMsg)
         }
          if(d.checkoutUrl){ // redirection caisse : le navigateur ne confirme pas le paiement
            if(String(d.checkoutUrl).indexOf("buy.stripe.com")>=0){try{track("checkout_started",{livemode:true,correlation_id:d.orderId||"",provider:"stripe_link"})}catch(_){}}
            try{sessionStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}));localStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}))}catch(_){}
            setPayRedirecting(true)
            // Ensure redirect UI shows before navigation
            setTimeout(()=>window.location.href=d.checkoutUrl,50);return
          }
        // Pas de 3DS : confirme côté serveur (source de vérité) puis débloque.
        _diagStage="payment_status";_diagHttp=null
        const cr=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email})})
        _diagHttp=cr.status
        const cd=await cr.json().catch(()=>({}))
        if(cd.terminal&&cd.status){
          _diagReason="payment_status:terminal_"+String(cd.status).replace(/[^a-z_]/gi,"_").slice(0,16)
          const statusMsg={canceled:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),expired:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),failed:_t(lang,"Paiement échoué","Payment failed","Pago fallido")}
          throw new Error(statusMsg[cd.status]||_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
        }
        if(!cd.paid){_diagReason="payment_status:http_"+cr.status+":unpaid";throw new Error(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))}
        // `paid` seul ne prouve pas le DROIT : exiger le grant serveur.
        if(cd.granted!==true){_diagReason="payment_status:http_"+cr.status+":activation_pending";throw new Error(_t(lang,"Paiement reçu. Activation en cours : reviens dans un instant.","Payment received. Activation in progress: come back in a moment.","Pago recibido. Activación en curso: vuelve en un momento."))}
        localStorage.setItem("sg_email",email)
        if(cd.passEnd)localStorage.setItem("sg_premium_pass_end",String(cd.passEnd));track("sg_conversion",{session_id:d.paymentId,method:"mollie_pass",plan:_pc.pass,pass_days:_pc.days})
        setPayBusy(false)
        setPaySuccess(true)
        setTimeout(()=>{onActivated?.();onClose()},900);return
      }catch(e){
        setPayBusy(false)
        const msg=(e&&e.message)?String(e.message):""
        // Erreur SDK brute (« Components are not yet loaded ») → message clair,
        // jamais de jargon technique devant l'utilisateur.
        setPayError(paymentErrorCopy(msg,lang,SUPPORT_EMAIL))
        const _reason=_diagReason||(_diagStage+":network_or_client")
        track("sg_pay_onsite_error",{plan,provider:"mollie",message:msg.slice(0,90),http_status:_diagHttp,reason:_reason})
        track("sg_payment_failed",{plan,source:source||"unknown",provider:"mollie",http_status:_diagHttp,reason:_reason})
        return
      }
    }
    setPayBusy(true);setPayError("")
    try{
      const{error:subErr}=await elementsRef.current.submit()
      if(subErr)throw subErr
      const{error,setupIntent}=await stripeRef.current.confirmSetup({
        elements:elementsRef.current,clientSecret:setupSecretRef.current,
        redirect:"if_required",
        confirmParams:{return_url:window.location.origin+"/?setup_return=1",payment_method_data:{billing_details:{email}}},
      })
      if(error)throw error
      // PASS one-time (pw_pass_onsite) : MÊME carte collectée, on facture UNE fois (PaymentIntent), pas d'abo.
      const _pc=passCtxRef.current
      if(_pc){
        const pr=await fetch("/api/create-checkout.php",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:"pay_once",email,pass:_pc.pass,cents:_pc.cents,setupIntentId:setupIntent.id,lang,source:source||"unknown"})})
        const pd=await pr.json().catch(()=>({}))
        if(!pr.ok||pd.error||!pd.paymentIntentId)throw new Error(pd.error||"pay_once failed")
        if(pd.paymentFailed)throw new Error(_t(lang,"Carte refusée. Essaie une autre carte.","Card declined. Try another card.","Tarjeta rechazada. Prueba otra tarjeta."))
        if(pd.requiresAction&&pd.piClientSecret){
          const{error:payErr,paymentIntent}=await stripeRef.current.confirmCardPayment(pd.piClientSecret)
          if(payErr)throw payErr
          if(paymentIntent&&paymentIntent.status!=="succeeded"&&paymentIntent.status!=="processing")throw new Error(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
        }
        localStorage.setItem("sg_email",email)
        localStorage.setItem("sg_premium_pass_end",String(Date.now()+(_pc.days||7)*86400000))
        track("sg_conversion",{session_id:pd.paymentIntentId,method:"onsite_pass",plan:_pc.pass,pass_days:_pc.days})
        setPayBusy(false);onActivated?.();onClose();return
      }
      // RETIRÉ 2026-12-08 (paiement unique) : la branche `subscribe` (abonnement
      // Stripe on-site) — le pay_once ci-dessus est le seul chemin carte. Sans
      // pass, le garde en tête de doSubscribe a déjà refusé.
      throw new Error(_t(lang,"Choisis un pass pour payer.","Choose a pass to pay.","Elige un pase para pagar."))
    }catch(e){
      setPayBusy(false)
      const msg=(e&&e.message)?String(e.message):""
      setPayError(msg||_t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta."))
      track("sg_pay_onsite_error",{plan,message:msg.slice(0,90)})
      track("sg_payment_failed",{plan,source:source||"unknown",provider:PAY_PROVIDER,reason:msg.slice(0,50)})
    }
  },[lang,source,payBusy,onActivated,onClose,consentFlag,consentOk])
  const doSubscribeRef=useRef(doSubscribe)
  useEffect(()=>{doSubscribeRef.current=doSubscribe},[doSubscribe])
  // Keyboard: Escape ferme, Enter = payer (si payStep et pas busy).
  // Placé APRÈS la déclaration de doSubscribe (TDZ) — avant, le deps array
  // lisait doSubscribe pendant le render → ReferenceError au moindre montage.
  useEffect(()=>{
    const handleKey=(e)=>{
      if(e.key==="Escape") onClose()
      if(e.key==="Enter" && payStep && !payBusy && !payRedirecting) doSubscribe()
    }
    document.addEventListener("keydown", handleKey)
    return ()=>document.removeEventListener("keydown", handleKey)
  },[payStep, payBusy, payRedirecting, onClose, doSubscribe])
  // ── Apple Pay / Google Pay (Mollie) ─────────────────────────────────────────
  // On NE fait PAS l'intégration directe (qui imposerait d'héberger le fichier de
  // vérification de domaine Apple + un test device). On force `method` côté serveur
  // → Mollie renvoie son checkout hébergé où la feuille native du wallet s'affiche
  // (sur LEUR domaine, déjà vérifié chez Apple/Google). Retour ?mollie_return=1 →
  // même confirmation serveur que la 3DS carte. Card reste 100% on-site (Components).
  // Wallet via REDIRECT Mollie (checkout hébergé) — fallback universel : Google Pay, ou
  // Apple Pay quand l'intégration directe n'est pas dispo / domaine pas encore validé.
const walletRedirect=useCallback(async(method)=>{
      const _pc=passCtxRef.current
      const email=((payEmailRef.current&&payEmailRef.current.value)||"").trim()
      const plan=_pc?_pc.pass:"capture"
      setPayBusy(true);setPayError("")
      // Paiement unique (2026-12-08) : le wallet ne paie qu'un pass.
      if(!_pc){setPayBusy(false);setPayError(_t(lang,"Choisis d'abord un pass.","Choose a pass first.","Elige primero un pase."));return}
      if(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){try{submitLead(email,"onsite_wallet")}catch(_){}try{localStorage.setItem("sg_email",email)}catch(_){}}
      // 2026-12-20 : diagnostic structure NON-PII (http_status + reason court).
      let _wStage="create_payment",_wHttp=null,_wReason=null
      try{
        const _refBy=sgReferredBy(),_myRef=sgMyReferralCode()
       // Paiement unique : create_payment (pass) uniquement.
       const body={action:"create_payment",paymentMethod:method,pass:_pc.pass,cents:_pc.cents,cur:_pc.cur,email,source:source||"unknown",lang,referredBy:_refBy,myReferralCode:_myRef,consent:{accepted:true,v:"2026-06-29",lang}}
       const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
       _wHttp=r.status
       const d=await r.json().catch(()=>({}))
       if(!r.ok||d.error||(!d.paymentId&&!d.subscriptionId)){
         const errMsg=d.error||""
         let userMsg
         if(/Unauthorized|Invalid Authorization|api_key/i.test(errMsg)){
           userMsg=_t(lang,"Le paiement est temporairement indisponible. Réessaie dans quelques instants.","Payment is temporarily unavailable. Please try again shortly.","El pago no está disponible temporalmente. Intenta de nuevo en unos instantes.")
         }else if(/price tamper|Prix invalide/i.test(errMsg)){
           userMsg=_t(lang,"Le prix a été modifié. Réessaie depuis le début.","The price was modified. Please restart the checkout.","El precio fue modificado. Reinicia el pago.")
         }else if(/already in progress|déjà en cours/i.test(errMsg)){
           userMsg=_t(lang,"Un paiement est déjà en cours pour cette commande. Attends quelques secondes ou réessaie.","A payment is already in progress for this order. Wait a few seconds or retry.","Ya hay un pago en curso para este pedido. Espera unos segundos o reintenta.")
         }else{
           userMsg=d.error||_t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta.")
         }
         _wReason="create_payment:http_"+r.status+":"+String(d.code||d.error_code||d.status||(errMsg?"server_error":"empty_error")).replace(/[^A-Za-z0-9_.-]/g,"_").slice(0,30)
         throw new Error(userMsg)
       }
        track("sg_pay_wallet_start",{plan,provider:d.provider||"mollie",method,pass:_pc?_pc.pass:null})
        if(d.checkoutUrl){
          if(String(d.checkoutUrl).indexOf("buy.stripe.com")>=0){try{track("checkout_started",{livemode:true,correlation_id:d.orderId||"",provider:"stripe_link"})}catch(_){}}
          try{sessionStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}));localStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}))}catch(_){}
          // État "Redirection…" visible avant de quitter la page
          setPayRedirecting(true)
          window.location.href=d.checkoutUrl;return
        }
        // Pas de 3DS : confirme côté serveur (source de vérité) puis débloque.
        // `email` est transmis pour que le serveur applique le CONTRÔLE
        // PROPRIÉTAIRE (payment_owner_mismatch) : l'email de la commande est
        // exactement celui stocké dans metadata.email par create_payment.
        _wStage="payment_status";_wHttp=null
        const cr=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email})})
        _wHttp=cr.status
        const cd=await cr.json().catch(()=>({}))
        if(cd.terminal&&cd.status){
          _wReason="payment_status:terminal_"+String(cd.status).replace(/[^a-z_]/gi,"_").slice(0,16)
          const statusMsg={canceled:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),expired:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),failed:_t(lang,"Paiement échoué","Payment failed","Pago fallido")}
          throw new Error(statusMsg[cd.status]||_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
        }
        if(!cd.paid){_wReason="payment_status:http_"+cr.status+":unpaid";throw new Error(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))}
        // `paid` seul ne prouve pas le DROIT : exiger le grant serveur.
        if(cd.granted!==true){_wReason="payment_status:http_"+cr.status+":activation_pending";throw new Error(_t(lang,"Paiement reçu. Activation en cours : reviens dans un instant.","Payment received. Activation in progress: come back in a moment.","Pago recibido. Activación en curso: vuelve en un momento."))}
        if(cd.passEnd)localStorage.setItem("sg_premium_pass_end",String(cd.passEnd))
        setPayBusy(false)
        setPaySuccess(true)
        setTimeout(()=>{onActivated?.();onClose()},900)
     }catch(e){
       setPayBusy(false)
       const msg=(e&&e.message)?String(e.message):""
       setPayError(msg||_t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta."))
       try{setPayStep(true)}catch(_){}
       const _reason=_wReason||(_wStage+":network_or_client")
       track("sg_pay_onsite_error",{plan,provider:"mollie",method,message:msg.slice(0,90),http_status:_wHttp,reason:_reason})
       track("sg_payment_failed",{plan,source:source||"unknown",provider:"mollie",method,http_status:_wHttp,reason:_reason})
     }
   },[lang,source,onActivated,onClose])
  // Apple Pay ON-SITE direct + fallback redirect. Pas async : new ApplePaySession()+begin()
  // DOIVENT être synchrones dans le geste utilisateur (sinon Safari refuse la feuille).
  const payWithWallet=useCallback((method)=>{
    if(PAY_PROVIDER!=="mollie"||PAY_CAPTURE_ONLY)return
    const _pc=passCtxRef.current
    if(consentFlag&&_pc&&!consentOk){
      setPayError(_t(lang,"Coche la case pour activer ton accès immédiat.","Tick the box to activate your immediate access.","Marca la casilla para activar tu acceso inmediato."))
      return
    }
    // Paiement unique (2026-12-08) : le wallet ne paie qu'un pass — erreur
    // explicite sans pass (l'ancien repli `?? 799` servait l'entrée abonnement).
    if(!_pc){
      setPayError(_t(lang,"Choisis d'abord un pass.","Choose a pass first.","Elige primero un pase."))
      return
    }
    const email=((payEmailRef.current&&payEmailRef.current.value)||"").trim()
    // ── Apple Pay ON-SITE (direct) : feuille NATIVE sur notre page, zéro redirect ──
    // Nécessite domaine validé chez Apple + Mollie. Si pas validé → fallback hosted.
    const applePayDomainReady = typeof window !== "undefined" && window.__SG_APPLEPAY_DOMAIN_READY === true
    if(method==="applepay"&&typeof window!=="undefined"&&window.ApplePaySession){
      let canAP=false;try{canAP=window.ApplePaySession.canMakePayments()}catch(_){}
      if(canAP && applePayDomainReady){
        try{
          const cents=_pc.cents
          const ses=new window.ApplePaySession(3,{countryCode:"FR",currencyCode:(PAY_CUR==="usd"?"USD":"EUR"),merchantCapabilities:["supports3DS"],
            supportedNetworks:["visa","masterCard","amex","cartesBancaires","maestro"],
            total:{label:_t(lang,"Pass Sargasses","Sargasses Pass","Pase Sargazo"),amount:(cents/100).toFixed(2)},
            requiredBillingContactFields:["email"]})
          setPayBusy(true);setPayError("")
          track("sg_pay_wallet_start",{plan:_pc.pass,provider:"mollie",method:"applepay_native",pass:_pc.pass})
          ses.onvalidatemerchant=async(ev)=>{
            try{
              const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"applepay_session",validationUrl:ev.validationURL})})
              const sess=await r.json().catch(()=>null)
              if(!r.ok||!sess||sess.error)throw new Error("validation")
              ses.completeMerchantValidation(sess)
            }catch(_){try{ses.abort()}catch(__){}; walletRedirect("applepay")}
          }
          ses.onpaymentauthorized=async(ev)=>{
            try{
              const token=JSON.stringify(ev.payment.token)
              const apEmail=(ev.payment.billingContact&&ev.payment.billingContact.emailAddress)||email||""
              // Paiement unique : create_payment (pass) uniquement.
              const body={action:"create_payment",applePayPaymentToken:token,pass:_pc.pass,cents:_pc.cents,cur:_pc.cur,email:apEmail,source:source||"unknown",lang,referredBy:sgReferredBy(),myReferralCode:sgMyReferralCode(),consent:{accepted:true,v:"2026-06-29",lang}}
const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
              const d=await r.json().catch(()=>({}))
              if(!r.ok||d.error||(!d.paymentId&&!d.subscriptionId)){ses.completePayment(window.ApplePaySession.STATUS_FAILURE);throw new Error(d.error||"payment failed")}
              const cr=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email:apEmail})})
              const cd=await cr.json().catch(()=>({}))
              if(cd.terminal&&cd.status){
                const statusMsg={canceled:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),expired:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),failed:_t(lang,"Paiement échoué","Payment failed","Pago fallido")}
                throw new Error(statusMsg[cd.status]||_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
              }
              let paid=cd.paid===true
              let granted=cd.granted===true
              let passEnd=Number(cd.passEnd)||0
              if(!paid){for(let a=0;a<3;a++){await new Promise(r=>setTimeout(r,2000));try{const r2=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email:apEmail})});const d2=await r2.json().catch(()=>({}));if(d2.paid===true||d2.status==="paid"){paid=true;granted=d2.granted===true;passEnd=Number(d2.passEnd)||0;break}}catch(_){}}if(!paid){ses.completePayment(window.ApplePaySession.STATUS_FAILURE);throw new Error("not paid")}}
              // `paid` seul ne prouve pas le DROIT : sans grant serveur confirmé,
              // aucun déblocage (état « activation en cours » côté erreur).
              if(!granted){ses.completePayment(window.ApplePaySession.STATUS_FAILURE);throw new Error("activation_pending")}
              ses.completePayment(window.ApplePaySession.STATUS_SUCCESS)
              if(apEmail){try{localStorage.setItem("sg_email",apEmail)}catch(_){}}
              if(passEnd)localStorage.setItem("sg_premium_pass_end",String(passEnd));track("sg_conversion",{session_id:d.paymentId,method:"applepay",plan:_pc.pass,pass_days:_pc.days})
              setPayBusy(false)
              setPaySuccess(true)
              setTimeout(()=>{onActivated?.();onClose()},900)
            }catch(e){setPayBusy(false);setPayError(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."));try{setPayStep(true)}catch(_){};track("sg_pay_onsite_error",{provider:"mollie",method:"applepay_native",message:String((e&&e.message)||"").slice(0,90)});track("sg_payment_failed",{plan:_pc.pass,source:source||"unknown",provider:"mollie",reason:String((e&&e.message)||"unknown").slice(0,50)})}
          }
          ses.oncancel=()=>{setPayBusy(false)}
          ses.begin()
          return
        }catch(_){ /* échec init ApplePaySession → fallback redirect ci-dessous */ }
      }
    }
    // ── Fallback / Google Pay : redirect Mollie hébergé (marche sans domaine validé) ──
    walletRedirect(method)
  },[lang,source,onActivated,onClose,walletRedirect,consentFlag,consentOk])
  // RETIRÉ 2026-12-08 (paiement unique) : `startCheckout` (entrée abonnement,
  // passCtxRef.current=null). Les seules entrées vers payStep sont désormais
  // les passes (PassStorefront.onBuy, startTripPass/startTripPassEur,
  // startHotIntentCheckout, onSeason) + la capture (startCapture).
  // NOTE MERGE #1634 : cette fonction contenait sa branche Stripe redirect
  // TEST-only (+19 lignes) — elle devra se rebaser sur ce retrait, son
  // checkout mode=subscription n'ayant de sens que pour un abonnement.
  // A/B test pw_cta_order KILLED 2026-06-09 (scheduled ab-evaluate run):
  // sg_sample_start fired 0 times across 10,738 sessions over ~7 weeks. The
  // sample_first JSX branches + ctaOrder/sampleAvailable consts were removed
  // 2026-06-10 (dead-code cleanup) — paid-first (control) is the only layout.
  // RETIRÉ 2026-12-08 (paiement unique) : Stripe Prelude (preludeVariant,
  // showPrelude, _preludeDates) — l'interstitiel ne servait que l'abonnement.
  // A/B pw_scene : le paywall comme CONTINUATION du monde (en-tête golden-hour + Veilleur +
  // promesse) au lieu d'un mur sombre plat — cible la fuite modal→CTA 2%. N'habille QUE le
  // shell, AUCUN changement à la logique de paiement. Mesurable (modal_open/cta identiques).
  const scenePay=(()=>{try{const s=SG_QS();if(/[?&]pwscene=1/.test(s))return true;if(/[?&]pwscene=0/.test(s))return false;return abVariant("pw_scene",["control","scene"],[.5,.5])==="scene"}catch(_){return false}})()
  // pw_constel : le paywall-constellation golden-hour (niveau home) remplace le hero
  // scenePay. PROMU EN DÉFAUT (verdict design fondateur : la premium DOIT être au niveau
  // home, pas un mur sombre A/B-gaté à une minorité) → 85% voient la scène golden-hour,
  // 15% holdout (mur sombre) = filet sécurité-revenu mesurable. ?pwconstel=0 force le holdout.
  const pwConstel=(()=>{try{const q=SG_QS();if(/[?&]pwconstel=1/.test(q))return true;if(/[?&]pwconstel=0/.test(q))return false;return abVariant("pw_constel",["control","constel"],[.15,.85])==="constel"}catch(_){return false}})()
  // A/B pw_comic — REFONTE PAYWALL « COMIC-BOOK / BD » (PRODUCT.md §6, pivot 19/06).
  // Tue « le paywall blanc générique » (cards translucides sur vert sombre) : remplace
  // TOUT le pitch + l'action par une scène golden-hour comic + cases BD paper/ink (mêmes
  // tokens .lc- que ChasseDetail). Asset validé = design/proto-paywall-comic.html. NE TOUCHE
  // PAS la logique de paiement : le CTA ouvre le storefront des passes (showPass),
  // l'overlay payStep on-site (rendu hors panel) reste monté.
  // PROMU EN DÉFAUT 2026-06-19 (rendu WebKit mobile vérifié OK, 0 erreur JS, smoke) : tous
  // les visiteurs ont le paywall comic — un seul monde, fin de la roulette. Override debug
  // ?pwcomic=0 = revient au PremiumModal legacy (rollback revenu instantané si besoin).
  const pwComic=(()=>{try{return !/[?&]pwcomic=0/.test(SG_QS())}catch(_){return true}})()
  // A/B pw_world — skin « CONTINUITÉ DU MONDE SVG » (gagnant jury). Quand actif, REMPLACE
  // ComicPaywall par WorldPaywall (mêmes props, ZÉRO logique de paiement touchée : le CTA
  // appelle le storefront des passes (showPass). PUBLIÉ 100% (GO fondateur 22/06
  // « passe direct à 100% ») : WorldPaywall = LE paywall par défaut, remplace ComicPaywall pour
  // tous. ROLLBACK INSTANTANÉ = ?pwworld=0 (force le contrôle ComicPaywall) ; surveiller le MRR
  // Stripe (daily-metrics). Asset : design/wow-candidates/paywall-world-continuity.html.
  const pwWorld=(()=>{try{if(/[?&]pwworld=0/.test(SG_QS()))return false}catch(_){}; return true})()
  // Vérif d'abo existant (PWA installée après paiement) — extraite en callback pour
  // que les deux skins (comic + classique) la partagent sans dupliquer la logique.
  const verifyExistingSub=useCallback(()=>{
    track("sg_premium_already_click",{source:source||"unknown"})
    const em=prompt(_t(lang,"Entre l'email utilisé pour ton pass :","Enter the email used for your pass:","Introduce el email usado para tu pase:"))
    if(!em||!em.includes("@"))return
    sgVerifySub(em).then(d=>{
      if(d.active){
        // Pass one-time : accès TIME-BOXÉ (passEnd en ms) — on pose sg_premium_pass_end,
        // PAS le flag permanent sg_premium (un pass n'est pas un abo à vie). Abo = inchangé.
        if(d.passEnd&&d.kind==="pass"){localStorage.setItem("sg_premium_pass_end",String(d.passEnd));localStorage.setItem("sg_premium_email",em);localStorage.setItem("sg_email",em)}
        else{localStorage.setItem("sg_premium","1");localStorage.setItem("sg_premium_email",em);if(d.trialEnd)localStorage.setItem("sg_premium_trial_end",String(d.trialEnd))}
        track("sg_premium_already_success",{source:source||"unknown"});onActivated?.();onClose()}
      else{track("sg_premium_already_failed",{reason:d.reason||d.error||"inactive"})
        sgToast({tone:"error",title:_t(lang,"Aucun pass trouvé","No pass found","No se encontró ningún pase"),msg:_t(lang,"Vérifie l'adresse, ou écris-moi à "+SUPPORT_EMAIL+".","Check the address, or write to me at "+SUPPORT_EMAIL+".","Verifica la dirección, o escríbeme a "+SUPPORT_EMAIL+".")})}
    }).catch(e=>{track("sg_premium_already_failed",{reason:e?.message||"network"})
      sgToast({tone:"error",title:_t(lang,"Connexion impossible","Connection issue","Sin conexión"),msg:_t(lang,"Réessaie dans un instant.","Try again in a moment.","Inténtalo de nuevo en un momento.")})})
  },[lang,source,onActivated,onClose])
  // A/B pw_pass : storefront « paie à l'usage » (passes one-time) en tête du paywall. ?pwpass=1/0.
  // PASS-ONLY + MOLLIE PARTOUT (2026-06-26) : le modèle abo est abandonné (jamais vendu à 49€,
  // mismatch touriste/saisonnier, + wallets on-site = one-time only). PassOffer est désormais
  // MULTI-DEVISE (catalogue eur/usd, prix $ pour les régions touristes) et 100% on-site Mollie
  // (zéro lien buy.stripe.com) → il rend correctement sur TOUTES les régions, EUR comme USD.
  // pwPass défaut = ON (100% pass). ?pwpass=0 = échappe vers l'ancien paywall abo (secours).
  // DÉCIDÉ 2026-06-26 : 100% pass → abVariant retiré, hardcodé true. Rollback : ?pwpass=0
  const pwPass=(()=>{try{const q=SG_QS();if(/[?&]pwpass=0/.test(q))return false;return true}catch(_){return true}})()
  // Paiement on-site one-time des passes — FORCÉ ON (2026-06-24) : Stripe est mort → les liens off-site buy.stripe.com
  // de PassOffer redirigeaient vers un checkout cassé en sautant la capture.
  // DÉCIDÉ 2026-06-24 : 100% on-site → abVariant retiré, hardcodé true. Rollback : ?passonsite=0
  const passOnsite=(()=>{try{const q=SG_QS();if(/[?&]passonsite=0/.test(q))return false;return true}catch(_){return true}})()
  // Mode PASS-ONLY effectif : on n'affiche QUE PassOffer (sombre) et on masque tout l'UI
  // abo (WorldPaywall/ComicPaywall + bloc plans). En capture (PAY_CAPTURE_ONLY) on garde
  // l'ancien flux email-offert (passOnly=false → l'UI abo/capture s'affiche normalement).
  const passOnly=pwPass&&!PAY_CAPTURE_ONLY
  // Storefront des passes : défaut (passOnly) OU révélé par le CTA d'un skin
  // rollback (?pwpass=0). Jamais en capture (région sans caisse : étape email).
  const showPassStorefront=(passOnly||showPass)&&!PAY_CAPTURE_ONLY
  // ── RETIRÉ 2026-11-27 : A/B `pw_pass_seq` + écran preuve séquentiel ──
  // DÉFAUT DORMANT, AUCUN IMPACT LIVE. `PassOffer` (src/PassOffer.jsx) n'accepte
  // QUE {lang,currency,community,freshTs,onBuy,passKey,ctaSource} : les props
  // `seq`/`proof`/`onProofOpen`/`onProofBack` passées ci-dessous étaient ignorées par
  // React → `passSeq` (abVariant 50/50) et le précalcul `_seqProof` tournaient pour
  // RIEN (bras « seq » invisible, `sg_pass_proof_open` / `sg_pass_seq_back` jamais
  // émis). Ni prix, ni paiement, ni copie visible concernés → retrait sans effet
  // observable. Verrouillé par tests/unit/dormant-paywall-defects.test.cjs.
  // Verdict d'origine conservé (panel adverse 2026-07-02, « offre-first ») : le B2C
  // = ask 1-tap WALLET (impulsif), pas un formulaire B2B → séquencer en amont de la
  // grille est friction-négatif, l'offre RESTE l'écran d'atterrissage (0 tap ajouté).
  // Le bras « seq » ne changeait que le lien « voir nos erreurs » (écran preuve
  // in-modal opt-in au lieu d'un onglet /fiabilite/ externe = leak). Ne PAS
  // réintroduire avant d'avoir câblé PassOffer (props + écran + mesure des 2 events).
  // A/B pw_season : surface le SKU « pass saison » dormant (24,99 € paiement UNIQUE,
  // 6 mois d'accès, sans abo) comme alternative dans ComicPaywall. EUR uniquement
  // (allowlist serveur pay_once = [799, 1499, 2499]¢ ; 2499 OK). Cash d'avance + zéro churn.
  // Réversible ?pwseason=0 ; ?pwseason=1 force. Chemin pay_once on-site déjà éprouvé (p30).
  const pwSeason=!IS_NEW_REGION&&(()=>{try{const q=SG_QS();if(/[?&]pwseason=1/.test(q))return true;if(/[?&]pwseason=0/.test(q))return false;return abVariant("pw_season",["control","season"],[.5,.5])==="season"}catch(_){return false}})()
  // A/B pw_trippass (USD only) : propose un accès UNIQUE 7 jours (one-time,
  // aligné séjour, sans abonnement) EN PLUS de l'abo — répond au mismatch
  // abo-mensuel/touriste-5-jours (verdict chantier USA). Inerte si pas de
  // LINK_TRIP. Override URL ?pwtrip=1/0 pour QA. Le CTA Trip Pass a son PROPRE
  // chemin (startTripPass) : ZÉRO contact avec l'ancien état plan (supprimé 2026-12-08).
  // 2026-06-17 — Trip Pass RÉACTIVÉ mais 100% ON-SITE : PaymentIntent one-time
  // (create-checkout.php action:pay_once, devise USD par région), JAMAIS de
  // redirect buy.stripe.com. Gaté aux régions USD avec un prix trip parsable :
  // récupère l'abandon ~$327/30j de la page hébergée + capture email → relance
  // possible (recover-abandoned-cart.cjs). Override QA ?pwtrip=1/0. MQ/GP (EUR)
  // n'affichent jamais ce bloc (PRICE_TRIP null → tripAB false).
  const tripAB=(()=>{try{
    if(!(IS_NEW_REGION&&REGION.currency==="USD"&&TRIP_CENTS>0))return false
    const q=SG_QS()
    if(/[?&]pwtrip=1/.test(q))return true
    if(/[?&]pwtrip=0/.test(q))return false
    return true
  }catch(_){return false}})()
  // Trip Pass ON-SITE : même collecte de carte (SetupIntent → Payment Element)
  // que l'abo, puis facturation UNE fois via action:pay_once (branche _pc de
  // doSubscribe). passCtxRef porte cents/devise/jours pour l'écran de paiement.
  const startTripPass=useCallback(()=>{
    if(TRIP_CENTS<=0)return
    passCtxRef.current={pass:"trip7",cents:passBaseCents("trip7","usd"),eff:passBaseCents("trip7","usd"),days:PASS_DAYS.trip7,cur:"usd"}
    try{track("sg_pass_cta",{pass:"trip7",cents:TRIP_CENTS,source:source||"unknown",onsite:1,kind:"trip"})}catch(_){}
    // Arme la relance panier abandonné (la bannière lit sg_checkout_abandoned).
    try{const _em=localStorage.getItem("sg_email")||"";localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email:_em,ts:Date.now()}))}catch(_){}
    setPayStep(true)
  },[source,setPayStep])
  // ── Trip Pass EUR (MQ/GP) — MIROIR du Trip Pass USD ci-dessus ────────────────
  // Accès UNIQUE 7 jours, 7,99 € one-time (EUR_TRIP_CENTS=799), sans abonnement.
  // EUR uniquement (!IS_NEW_REGION) : les régions USD utilisent tripAB/startTripPass.
  // A/B pw_trippass_eur (override ?pwtripeur=1/0). Chemin de checkout SÉPARÉ de
  // l'abo (passCtxRef + action:pay_once, devise EUR) — ZÉRO contact avec
  // 799¢ DOIT être dans l'allowlist serveur pay_once
  // EUR. Le pass off-site historique (PassOffer/pwPass, p30 1499¢+) reste intact.
  // A/B pw_trippass_eur_ab (override ?pwtripeur=1/0). 50/50 control vs trip.
  // Rollback QA : ?pwtripeur=0 force control, ?pwtripeur=1 force trip.
  const tripEurAB=!IS_NEW_REGION&&(()=>{try{
    const q=SG_QS()
    if(/[?&]pwtripeur=1/.test(q))return true
    if(/[?&]pwtripeur=0/.test(q))return false
    return abVariant("pw_trippass_eur_ab",["control","trip"],[.5,.5])==="trip"
  }catch(_){return false}})()
  const startTripPassEur=useCallback(()=>{
    passCtxRef.current={pass:"trip7",cents:passBaseCents("trip7","eur"),eff:passBaseCents("trip7","eur"),days:PASS_DAYS.trip7,cur:"eur"}
    try{track("sg_pass_cta",{pass:"trip7",cents:EUR_TRIP_CENTS,source:source||"unknown",onsite:1,kind:"trip"})}catch(_){}
    try{const _em=localStorage.getItem("sg_email")||"";localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email:_em,ts:Date.now()}))}catch(_){}
    setPayStep(true)
  },[source,setPayStep])
  // ── pw_hot_intent : CTA = ce que la copie PROMET (BUG-2026-020 b') ─────────
  // Le CTA du panneau chaud annonce « Pass dès 7,99 € · paiement unique, sans
  // abonnement » (l.2925) ; il appelait pourtant startCheckout("monthly") =
  // abonnement récurrent (passCtxRef.current=null → create_subscription). Une
  // promesse et une action contradictoires dans le MÊME bouton. La copie disait
  // la vérité du produit (doctrine PASS-ONLY, 2026-06-26) : c'est l'action qui
  // était fausse. On pose donc le pass ANNRONCÉ (trip7, prix tiré de pricing.js,
  // jamais codé en dur) + relance panier abandonné, puis on révèle l'étape de
  // paiement — exactement le chemin de startTripPass/startTripPassEur. Aucun
  // payPlanRef.current : aucun abonnement ne peut plus être déclenché ici.
  const startHotIntentCheckout=useCallback(()=>{
    const _cur=PAY_CUR==="usd"?"usd":"eur"
    passCtxRef.current={pass:"trip7",cents:passBaseCents("trip7",_cur),eff:passBaseCents("trip7",_cur),days:PASS_DAYS.trip7,cur:_cur}
    try{track("sg_pass_cta",{pass:"trip7",cents:(_cur==="usd"?899:799),source:source||"unknown",onsite:1,kind:"trip",via:"hot_intent"})}catch(_){}
    try{const _em=localStorage.getItem("sg_email")||"";localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email:_em,ts:Date.now()}))}catch(_){}
    setPayStep(true)
  },[source,setPayStep])
  // Seasonal urgency — sargassum season is April-September (peak June-August)
  const now=new Date()
  const m=now.getMonth()
  const inHigh=m>=5&&m<=7 // June-August = peak
  const inSeason=m>=3&&m<=8 // April-September
  const seasonMsg=inHigh
    ?_t(lang,"Pic sargasses en cours · chaque jour sans prévision est un risque","Peak sargassum · every day without forecast is a risk","Pico de sargazo · cada día sin pronóstico es un riesgo")
    :inSeason
    ?_t(lang,"La saison des sargasses est là","Sargassum season is here","La temporada de sargazo ya está aquí")
    :_t(lang,"La prochaine saison approche","Next season is approaching","La próxima temporada se acerca")

  // ── pw_hot_intent : paywall in-scene ancré plage (hot intent + beach ctx) ──
  // A/B 50/50 vs cold modal. Override ?pwhot=1/0. Actif SEULEMENT si source
  // est hot-intent ET que beach est disponible dans le contexte courant.
  // BUG-2026-020 (b', 2026-12-02) : le CTA de ce panneau appelait
  // startCheckout("monthly","hot_intent") — abonnement récurrent — alors que sa
  // copie vend un PASS 7,99 € one-time. Le clic est désormais recâblé sur le
  // pass annoncé (startHotIntentCheckout / startTripPass pour l'USD). Le panneau
  // reste DORMANT : les 8 sources hot n'ont aucun site d'émission vivant
  // (cf. .ai/bugs.md, recensement). Corriger l'action, pas la copie : la copie
  // disait déjà la vérité.
  const HOT_INTENT_SRCS=["forecast_lock","forecast_cta","forecast_scrub","forecast_beat","urgency_banner","list_forecast_lock","rel_hot_cta","beach_dive_footer"]
  const _isHot=!!(beach&&HOT_INTENT_SRCS.includes(source||""))
  const pwHot=_isHot&&(()=>{try{const q=SG_QS();if(/[?&]pwhot=1/.test(q))return true;if(/[?&]pwhot=0/.test(q))return false;return abVariant("pw_hot_intent",["control","hot"],[.5,.5])==="hot"}catch(_){return false}})()
  if(pwHot&&beach){
    const _st=beach.status||"clean"
    const _stCol=_st==="clean"?"#22C55E":_st==="moderate"?"#E8A800":"#E8522A"
    const _stLbl=_st==="clean"?_t(lang,"propre aujourd'hui","clean today","limpia hoy"):_st==="moderate"?_t(lang,"modéré","moderate","moderada"):_t(lang,"à éviter","avoid","evitar")
    const _sargId=BEACH_TO_SARG?.[beach.id]
    const _fc=_sargId?sargData?.weekly?.[_sargId]?.forecast:null
    let _nextDeg=null
    if(_fc&&_fc.length>=2){const RANK={clean:0,moderate:1,avoid:2};const _t0=RANK[_fc[0]?.status]??0;for(let i=1;i<=5&&i<_fc.length;i++){const r=RANK[_fc[i]?.status];if(r!=null&&r>_t0){try{const dow=new Date((_fc[i].date||"")+"T12:00:00Z").toLocaleDateString(lang==="es"?"es-MX":lang==="en"?"en-US":"fr-FR",{weekday:"long"});_nextDeg={when:dow,status:_fc[i].status}}catch(_){}break}}}
    return(
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={_t(lang,"Alerte sargasses","Sargassum alert","Alerta de sargazo")} style={{position:"fixed",inset:0,zIndex:1100,overflow:"hidden"}}>
        <svg style={{position:"absolute",inset:0,width:"100%",height:"100%",display:"block"}} viewBox="0 0 390 720" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="hiSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B2230"/><stop offset=".46" stopColor="#155A5A"/><stop offset=".74" stopColor="#155A5A"/><stop offset="1" stopColor="#ff9b3d"/></linearGradient>
            <linearGradient id="hiSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1A5852"/><stop offset="1" stopColor="#08251F"/></linearGradient>
            <radialGradient id="hiSun" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#FFE6A8" stopOpacity=".95"/><stop offset=".4" stopColor="#FFD884" stopOpacity=".55"/><stop offset="1" stopColor="#FFD884" stopOpacity="0"/></radialGradient>
            <linearGradient id="hiLand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1C3138"/><stop offset="1" stopColor="#16242A"/></linearGradient>
            <radialGradient id="hiGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#FFE6A8" stopOpacity=".5"/><stop offset="1" stopColor="#FFE6A8" stopOpacity="0"/></radialGradient>
          </defs>
          <rect width="390" height="430" fill="url(#hiSky)"/>
          <circle cx="262" cy="300" r="120" fill="url(#hiSun)"/>
          <circle cx="262" cy="300" r="30" fill="#FFE6A8" opacity=".9"/>
          <path d="M0 300 Q40 286 86 296 L120 300 Z" fill="#0E1F25" opacity=".8"/>
          <path d="M286 282 q14 -40 30 -2 q8 22 4 22 l-44 0 q-2 -10 10 -18 Z" fill="#12262B" opacity=".92"/>
          <rect x="0" y="300" width="390" height="240" fill="url(#hiSea)"/>
          <path d="M232 304 L292 304 L320 540 L204 540 Z" fill="#FFD884" opacity=".10"/>
          <ellipse cx="262" cy="324" rx="40" ry="4" fill="#FFD884" opacity=".30"/>
          <ellipse cx="262" cy="356" rx="58" ry="4.5" fill="#FFD884" opacity=".16"/>
          <path d="M0 470 Q150 446 390 486 L390 720 L0 720 Z" fill="url(#hiLand)"/>
          <path d="M0 470 Q150 446 390 486" fill="none" stroke="#FFD884" strokeWidth="1.4" opacity=".26"/>
          <circle cx="116" cy="372" r="52" fill="url(#hiGlow)"/>
          <circle cx="116" cy="372" r="7.5" fill={_stCol} stroke="#06121A" strokeWidth="1.4"/>
          <circle cx="116" cy="372" r="13" fill="none" stroke="#FFE6A8" strokeWidth="1.2" opacity=".6"/>
        </svg>
        <div style={{position:"absolute",inset:0,background:"linear-gradient(180deg,rgba(4,12,16,0) 0%,rgba(4,12,16,.22) 34%,rgba(4,12,16,.70) 64%,rgba(4,12,16,.93) 100%)"}}/>
        <button onClick={()=>{track("sg_premium_modal_close",{source:source||"unknown",via:"hot_close"});onClose()}}
          style={{position:"absolute",top:"calc(14px + env(safe-area-inset-top))",right:14,width:34,height:34,borderRadius:"50%",
            background:"rgba(10,23,20,.55)",backdropFilter:"blur(8px)",border:"1px solid rgba(255,255,255,.18)",
            color:"#fff",fontSize:18,cursor:"pointer",zIndex:10,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
        <div style={{position:"absolute",left:0,right:0,bottom:0,padding:"22px 22px calc(26px + env(safe-area-inset-bottom))",color:"#EAF7F4"}}>
          <div style={{display:"inline-flex",alignItems:"center",gap:8,background:"rgba(255,216,132,.12)",border:"1px solid rgba(255,216,132,.30)",borderRadius:999,padding:"6px 12px 6px 9px",marginBottom:16}}>
            <div style={{width:9,height:9,borderRadius:"50%",background:_stCol,boxShadow:`0 0 0 3px ${_stCol}38`}}/>
            <span style={{font:"800 12.5px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".01em"}}>{beach.name}</span>
            <span style={{fontSize:11,opacity:.7,fontWeight:600}}>· {_stLbl}</span>
          </div>
          <div className="anton" style={{fontSize:28,lineHeight:1.06,margin:"0 0 16px",textShadow:"0 2px 18px rgba(0,0,0,.45)"}}>
            {_t(lang,<>Le Veilleur surveille <span style={{color:"#FFC72C"}}>{beach.name}</span> et te prévient.</>,<>The Watcher monitors <span style={{color:"#FFC72C"}}>{beach.name}</span> and alerts you.</>,<>El Vigía vigila <span style={{color:"#FFC72C"}}>{beach.name}</span> y te avisa.</>)}
          </div>
          {_nextDeg&&(
            <div style={{display:"flex",gap:13,alignItems:"flex-start",background:"rgba(232,82,42,.13)",border:"1px solid rgba(232,82,42,.34)",borderRadius:15,padding:"14px 15px",marginBottom:18}}>
              <span style={{fontSize:19,lineHeight:1,flexShrink:0,marginTop:1}}>⚠️</span>
              <div style={{flex:1,minWidth:0}}>
                <div style={{font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#FFB59E",marginBottom:3}}>
                  {_t(lang,`Dégradation prévue : ${_nextDeg.when}`,`Forecast degradation: ${_nextDeg.when}`,`Desmejora prevista: ${_nextDeg.when}`)}
                </div>
                <div style={{font:"600 12.5px/1.45 system-ui,sans-serif",color:"rgba(234,247,244,.92)"}}>
                  {_t(lang,"Le satellite voit les sargasses arriver. Tu seras prévenu avant que ça tourne.","Satellite detects incoming sargassum. You'll be alerted before conditions change.","El satélite detecta sargazo llegando. Recibirás alerta antes del cambio.")}
                </div>
                <span style={{display:"block",marginTop:6,font:"600 10.5px/1 system-ui,sans-serif",color:"rgba(234,247,244,.55)",letterSpacing:".02em"}}>
                  {/* Chiffre RÉEL injecté au build (__REL, même source que /fiabilite/ + badge rel_hot_cta).
                      JAMAIS de "80%" hardcodé : on publie le clean-rate par régime (cf regimeReliability.note). */}
                  {(()=>{
                    if(__REL&&typeof __REL.cleanPct==="number"){const reg=__REL.regime==="high"?_t(lang,"saison haute","high season","temporada alta"):_t(lang,"saison calme","calm season","temporada tranquila");return _t(lang,`Donnée Copernicus · ${__REL.cleanPct}% « mer propre » vérifiées · ${reg}`,`Copernicus data · ${__REL.cleanPct}% “clean water” verified · ${reg}`,`Datos Copernicus · ${__REL.cleanPct}% “agua limpia” verificados · ${reg}`)}
                    if(__REL&&typeof __REL.global==="number")return _t(lang,`Donnée Copernicus · ${__REL.global}% justes / 30 j`,`Copernicus data · ${__REL.global}% accurate / 30d`,`Datos Copernicus · ${__REL.global}% exactos / 30d`)
                    return _t(lang,"Donnée Copernicus · backtest quotidien","Copernicus data · daily backtest","Datos Copernicus · backtest diario")
                  })()}
                </span>
              </div>
            </div>
          )}
          <button onClick={()=>{try{track("sg_premium_modal_cta",{source:source||"unknown",via:"hot_intent_pass"})}catch(_){}(IS_NEW_REGION?startTripPass:startHotIntentCheckout)()}}
            style={{display:"block",width:"100%",border:"none",cursor:"pointer",fontFamily:"inherit",textAlign:"center",borderRadius:15,padding:"16px 18px",
              background:"linear-gradient(135deg,#FFC72C,#E8A800)",color:"#1A2B26",boxShadow:"0 10px 30px rgba(232,168,0,.30)"}}>
            <div style={{font:"800 16.5px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".005em"}}>
              {_t(lang,`Activer l'alerte sur ${beach.name}`,`Activate alert on ${beach.name}`,`Activar alerta en ${beach.name}`)}
            </div>
            <div style={{font:"600 12px/1 system-ui,sans-serif",opacity:.78,marginTop:3}}>
              {PAY_CAPTURE_ONLY?_t(lang,"7 jours premium offerts · juste ton email","7 days premium on us · just your email","7 días premium gratis · solo tu email"):_t(lang,"Pass dès 7,99 € · paiement unique, sans abonnement","Pass from €7.99 · one-time, no subscription","Pase desde 7,99 € · pago único, sin suscripción")}
            </div>
          </button>
          <div style={{textAlign:"center",marginTop:13,font:"600 10.5px/1 system-ui,sans-serif",color:"rgba(234,247,244,.5)",letterSpacing:".015em"}}>
            {PAY_CAPTURE_ONLY?_t(lang,"Sans carte · juste ton email","No card · just your email","Sin tarjeta · solo tu email"):_t(lang,"Sans engagement · Paiement sécurisé "+PAY_LABEL,"No commitment · Secure "+PAY_LABEL+" payment","Sin compromiso · Pago seguro "+PAY_LABEL)}
          </div>
        </div>
      </div>
    )
  }

  return(
    <>
      <div className="backdrop" style={passOnly?{background:"rgba(6,3,14,.80)"}:undefined} onClick={(e)=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);const maxScroll=panelRef.current?Math.round((panelRef.current.scrollTop/(panelRef.current.scrollHeight-panelRef.current.clientHeight||1))*100):0;track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,scroll_depth:maxScroll,via:"backdrop"});const x=e.clientX,y=e.clientY;onClose();/* pass-through : si le clic tombe pile sur un pin de la carte (sous le backdrop), ouvrir cette plage au lieu de juste fermer — sinon le clic paraît "mort" */requestAnimationFrame(()=>{try{const el=document.elementFromPoint(x,y);const pin=el&&el.closest&&el.closest(".leaflet-marker-icon");if(pin)pin.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true,view:window,clientX:x,clientY:y}))}catch(_){}})}}/>
      <div ref={panelRef} className={"sg-modal-panel"+(v2Enabled?(payStep?" sg-v2-checkout-panel":" sg-v2-paywall-panel"):"")} role="dialog" aria-modal="true" aria-label={_t(lang,"Prévisions premium","Premium forecast","Pronóstico premium")} onTouchStart={onTouchStartModal} onTouchMove={onTouchMoveModal} onTouchEnd={onTouchEndModal} style={{
        position:"fixed",bottom:0,left:0,right:0,zIndex:1100,
        // Refonte CONTINUATION DE SCÈNE (arm constellation = défaut) : le golden-hour
        // descend à travers tout le modal (ciel → mer profonde → nuit) → la premium
        // est UNE scène continue, pas une feuille sombre. Holdout garde le sombre.
        /* halftone Ben-Day comic (réf Spider-Verse) par-dessus le dégradé — texte intact */
        background:passOnly
          ? "linear-gradient(145deg,#0B2230,#08251F)"
          : pwComic
          ? "radial-gradient(rgba(13,11,20,.12) 1.4px,transparent 1.5px) 0 0/9px 9px,radial-gradient(rgba(13,11,20,.12) 1.4px,transparent 1.5px) 4.5px 4.5px/9px 9px,linear-gradient(170deg,#ff9b6b,#ff6f9d 30%,#ffb36b 68%,#ff8a3d)"
          : "radial-gradient(rgba(255,255,255,.05) 1.2px,transparent 1.3px) 0 0/8px 8px,radial-gradient(rgba(255,210,90,.06) 1.2px,transparent 1.3px) 4px 4px/8px 8px,"+(pwConstel?"linear-gradient(180deg,#0B2230 0%,#123A34 20%,#08251F 52%,#061813 100%)":"linear-gradient(145deg,#08251F,#061813)"),
        borderRadius:"24px 24px 0 0",padding:"20px 20px 18px",
        color:(pwComic&&!passOnly)?"#0d0b14":"#e6edf3",maxHeight:"92dvh",overflowX:"hidden",overflowY:"auto",boxSizing:"border-box",
      }}>
        {/* Fine poignée 48×5 posée EN LIGNE (plus via la classe globale) :
            .sheet-handle (app-runtime.css:95) gonfle la boîte à 48×44
            (min-height + padding, et background-clip:border-box peint tout le
            padding) et .theme-comic la force en noir (Themes.css:89) — bug
            préexistant documenté dans .ai/bugs.md, corrigé ici uniquement
            pour ne pas rouvrir le gate de release Pages (allowlist de chemins). */}
        <div aria-hidden="true" style={{ width: 48, height: 5, borderRadius: 3, margin: "0 auto 8px", background: (pwComic && !passOnly) ? "rgba(13,11,20,.85)" : "rgba(255,255,255,.28)" }} />
        {/* Close X top-right — resolves Design feedback "no close affordance
            visible, users dismiss by backdrop tap". Sticky so always reachable
            even when modal is scrolled. */}
        <button
          aria-label={_t(lang,"Fermer","Close","Cerrar")}
          onClick={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"close_x"});onClose()}}
          style={{position:"fixed",top:"calc(14px + env(safe-area-inset-top))",right:14,width:44,height:44,
            borderRadius:"50%",background:(pwComic&&!passOnly)?"#ffd23f":"rgba(255,255,255,.08)",border:(pwComic&&!passOnly)?"2.5px solid #0d0b14":"none",
            color:(pwComic&&!passOnly)?"#0d0b14":"rgba(255,255,255,.7)",fontSize:18,cursor:"pointer",lineHeight:1,fontWeight:(pwComic&&!passOnly)?800:400,
            boxShadow:(pwComic&&!passOnly)?"2px 2px 0 #0d0b14":"none",forcedColorAdjust:"none",
            zIndex:1150,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
        {/* BANNIÈRE DE RELANCE (retour paiement non abouti) — contrat réparé
            2026-12-17. Visible UNIQUEMENT si un échec réel précède l'ouverture
            (retryCtx), jamais en mode capture (sans caisse), désactivable
            ?payretry=0. Ton carte autonome : lisible sur le panneau sombre
            (constellation, par défaut) COMME sur le golden-hour (skin BD). */}
        {showRetryBanner&&<div className="pww-retry" role="status" aria-live="polite" style={{
          margin:"-2px 0 14px",padding:"12px 14px",borderRadius:14,textAlign:"left",
          background:"rgba(8,24,20,.94)",border:"1px solid rgba(255,210,90,.45)",
          color:"#eaf2ee"}}>
          <div style={{display:"flex",alignItems:"center",gap:7,fontFamily:"'Bricolage Grotesque',system-ui,sans-serif",fontSize:13.5,fontWeight:800,letterSpacing:".2px",color:"#ffd23f"}}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>
            {retryCopy.title}
          </div>
          <div style={{marginTop:5,fontSize:12,lineHeight:1.45,color:"rgba(234,242,238,.88)",fontFamily:"inherit",fontWeight:600}}>
            {retryCopy.body}
          </div>
          <div style={{marginTop:6,fontSize:12,lineHeight:1.4,color:"rgba(255,210,90,.92)",fontFamily:"inherit",fontWeight:700}}>
            {_t(lang,"Ton accès premium s'active dès la validation du paiement.","Your premium access activates as soon as the payment is confirmed.","Tu acceso premium se activa en cuanto se confirma el pago.")}
          </div>
        </div>}
        {/* ── PASS-ONLY : seul storefront affiché (sombre, design A). onBuy → Mollie on-site :
            wallet (Apple/Google Pay) = paiement direct ; carte = écran de paiement (email+carte). ── */}
        {showPassStorefront&&<PassStorefront lang={lang} currency={PAY_CUR} source={source||"unknown"} setPayStep={setPayStep} passCtxRef={passCtxRef} highlightedKey={_passFromUrl} sargData={sargData} onAlready={verifyExistingSub}/>}
        {!showPassStorefront&&pwComic&&pwWorld&&<WorldPaywall lang={lang} beach={beach} source={source}
          topName={_topName} topScore={_topScore} exSwitch={_exSwitch} wkend={_wkend}
          ctxName={_ctxName} ctxStatus={_ctxStatus} cleanCount={_cleanCount} totalCount={_totalCount}
          recordProof={_recordProof} allCalm={_allCalm} pwCalm={pwCalm}
          seasonMsg={seasonMsg}
          captureMode={PAY_CAPTURE_ONLY}
          onStart={()=>handleSkinStart("world")}
          onAlready={verifyExistingSub}
          onB2B={()=>{try{track("sg_b2b_open",{source:source||"unknown"})}catch(_){}; setShowB2B(true)}}
          onSeason={(!PAY_CAPTURE_ONLY&&pwSeason)?(()=>{try{track("sg_pass_cta",{pass:"season",cents:passBaseCents("season","eur"),source:source||"unknown",onsite:1})}catch(_){}
            passCtxRef.current={pass:"season",cents:passBaseCents("season","eur"),eff:passBaseCents("season","eur"),days:PASS_DAYS.season,cur:"eur"};setPayStep(true)}):undefined}
          onClose={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"world_close"});onClose()}}/>}
        {!showPassStorefront&&pwComic&&!pwWorld&&<ComicPaywall lang={lang} beach={beach} source={source}
          topName={_topName} topScore={_topScore} exSwitch={_exSwitch} wkend={_wkend}
          ctxName={_ctxName} ctxStatus={_ctxStatus} cleanCount={_cleanCount} totalCount={_totalCount}
          recordProof={_recordProof} allCalm={_allCalm} pwCalm={pwCalm}
          seasonMsg={seasonMsg}
          captureMode={PAY_CAPTURE_ONLY}
          headerVariant={(typeof window!=="undefined"&&/[?&]pwheader=constel/.test(SG_QS()))?"constel":(typeof window!=="undefined"&&/[?&]pwheader=beat/.test(SG_QS()))?"beat":"scene"}
          onStart={()=>handleSkinStart("comic")}
          onAlready={verifyExistingSub}
          onB2B={()=>{try{track("sg_b2b_open",{source:source||"unknown"})}catch(_){}; setShowB2B(true)}}
          onSeason={(!PAY_CAPTURE_ONLY&&pwSeason)?(()=>{try{track("sg_pass_cta",{pass:"season",cents:passBaseCents("season","eur"),source:source||"unknown",onsite:1})}catch(_){}
            passCtxRef.current={pass:"season",cents:passBaseCents("season","eur"),eff:passBaseCents("season","eur"),days:PASS_DAYS.season,cur:"eur"};setPayStep(true)}):undefined}
          onClose={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"comic_close"});onClose()}}/>}
        {showB2B&&<B2BModal lang={lang} sargData={sargData} island={island} beach={beach||null} source={source||"paywall"} onClose={()=>setShowB2B(false)}/>}
        {!showPassStorefront&&!pwComic&&(<>
        {!scenePay&&<div style={{borderTop:`3px solid ${C.gold}`,borderRadius:"3px 3px 0 0",
          margin:"-8px -24px 20px",padding:0}}/>}
        {/* A/B pw_scene : le paywall = CONTINUATION du monde golden-hour (Veilleur + promesse),
            pas un mur sombre plat. Calme (statique). Logique de paiement INCHANGÉE en dessous. */}
        {scenePay&&!pwConstel&&(<>
          <div style={{margin:"-12px -24px 0",position:"relative",overflow:"hidden"}}>
            <svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMid slice" style={{width:"100%",height:108,display:"block"}} aria-hidden="true">
              <defs><linearGradient id="pwSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B2230"/><stop offset=".48" stopColor="#155A5A"/><stop offset=".82" stopColor="#C97E3A"/><stop offset="1" stopColor="#F2B05E"/></linearGradient></defs>
              <rect width="400" height="120" fill="url(#pwSky)"/>
              {[-40,-20,0,20,40].map((a,i)=>(<path key={i} d="M200 116 L192 28 L208 28 Z" fill="#FFD884" opacity=".08" transform={"rotate("+a+" 200 116)"}/>))}
              <circle cx="200" cy="116" r="56" fill="#FFD884" opacity=".22"/><circle cx="200" cy="116" r="30" fill="#FFD884" opacity=".42"/>
              {miVeil(200,52,"#2A6B66","#3fd07f")}
            </svg>
            <div aria-hidden style={{position:"absolute",left:0,right:0,bottom:0,height:46,background:"linear-gradient(180deg,transparent,#0B2230)"}}/>
          </div>
          <div style={{textAlign:"center",margin:"6px 0 16px"}}>
            <div style={{fontSize:16,fontWeight:800,color:"#fff",lineHeight:1.3}}>{_t(lang,"Le Veilleur garde ta côte à l'œil.","The Watchman keeps an eye on your coast.","El Vigía vigila tu costa.")}</div>
            <div style={{fontSize:13,color:"rgba(255,255,255,.62)",marginTop:4}}>{_t(lang,"Chaque matin, tu sais — avant de charger la voiture.","Every morning you know — before you load the car.","Cada mañana lo sabes — antes de cargar el coche.")}</div>
          </div>
        </>)}

        {/* pw_constel — PAYWALL-CONSTELLATION golden-hour (niveau home). La scène
            d'accueil réincarnée : tes plages = points lumineux sur la mer, le Veilleur
            (humeur data-driven) veille, le compte propre LIVE gravé dans l'écume, une
            promesse calme-positive + une preuve du jour. Reveal one-shot à l'ouverture,
            zéro idle, reduced-motion = tout visible. Paiement INTOUCHÉ (CTA en aval). */}
        {pwConstel&&(()=>{
          const m=_constelMood,propres=_t(lang,"propres","clean","limpias")
          const fc=(()=>{try{return sargData?.weekly?.[_topBeach?.id]?.forecast}catch(_){return null}})()
          const spark=(Array.isArray(fc)&&fc.length>=2)?fc.slice(0,4).map((d,i)=>({x:148+i*38,y:101-(d.status==="clean"?0:d.status==="moderate"?5:9)})):null
          const sparkPath=spark?("M"+spark.map(p=>p.x.toFixed(0)+" "+p.y.toFixed(0)).join(" L")):null
          const guide=_constel.find(p=>p.top)
          const G={background:"linear-gradient(135deg,#FFE47A,#FFC72C 55%,#E89400)",WebkitBackgroundClip:"text",backgroundClip:"text",WebkitTextFillColor:"transparent",color:"transparent"}
          const promiseEl=_ctxName
            ?(lang==="es"?(<><span style={G}>{_ctxName}</span>. ¿Y mañana? Ya lo he visto.</>):lang==="en"?(<><span style={G}>{_ctxName}</span>. And tomorrow? I've already seen it.</>):(<><span style={G}>{_ctxName}</span>. Et demain ? Je l'ai déjà vu.</>))
            :_allCalm
              ?(lang==="es"?(<>Todo en calma. ¿Y <span style={G}>mañana</span>? Ya lo he visto.</>):lang==="en"?(<>All calm. And <span style={G}>tomorrow</span>? I've already seen it.</>):(<>Tout est calme. Et <span style={G}>demain</span> ? Je l'ai déjà vu.</>))
              :(lang==="es"?(<>Sabe dónde estará el mar <span style={G}>mañana</span>, no solo hoy</>):lang==="en"?(<>Know where the sea will be <span style={G}>tomorrow</span>, not just today</>):(<>Sache où sera la mer <span style={G}>demain</span>, pas juste aujourd'hui</>))
          const _pName=_ctxName||_topName, _pScore=_ctxScore||_topScore
          const _baseProof=(_pName&&_pScore)
            ?_t(lang,`${_pName} · ${_pScore}/100 · vérifié satellite`,`${_pName} · ${_pScore}/100 · satellite-verified`,`${_pName} · ${_pScore}/100 · verificado por satélite`)
            :_t(lang,"Toute ta côte · dernière observation satellite","Your whole coast · latest satellite observation","Toda tu costa · última observación satelital")
          // A/B pw_proof : au point de décision, remplace le snapshot du jour par
          // le PALMARÈS auditable (preuve « Airbnb » = note + volume + public).
          const proof=(pwProof&&_recordProof)||_baseProof
          return(<>
            <style>{`@keyframes pcDot{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}.pc-dot{animation:pcDot .42s ease-out both}@keyframes pcStar{0%{transform:scale(1)}45%{transform:scale(1.18)}100%{transform:scale(1)}}.pc-star{animation:pcStar .7s ease-out 1 both;transform-origin:center;transform-box:fill-box}@media(prefers-reduced-motion:reduce){.pc-dot,.pc-star{animation:none}}`}</style>
            <div style={{margin:"-12px -24px 0",position:"relative",overflow:"hidden"}}>
              <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" style={{width:"100%",height:142,display:"block"}} aria-hidden="true">
                <defs>
                  <linearGradient id="pcSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B2230"/><stop offset=".48" stopColor="#155A5A"/><stop offset=".82" stopColor="#C97E3A"/><stop offset="1" stopColor="#F2B05E"/></linearGradient>
                  <linearGradient id="pcSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1A5852"/><stop offset="1" stopColor="#08251F"/></linearGradient>
                </defs>
                <rect width="400" height="150" fill="url(#pcSky)"/>
                <circle cx="200" cy="106" r="58" fill="#FFD884" opacity=".2"/><circle cx="200" cy="106" r="32" fill="#FFD884" opacity=".4"/>
                <rect y="106" width="400" height="44" fill="url(#pcSea)"/>
                <line x1="0" y1="106" x2="400" y2="106" stroke="#FFD884" strokeWidth="1" opacity=".5"/>
                <line x1="200" y1="106" x2="186" y2="150" stroke="#FFD884" strokeWidth="3" strokeDasharray="2 7" opacity=".28"/>
                <line x1="200" y1="106" x2="214" y2="150" stroke="#FFD884" strokeWidth="3" strokeDasharray="2 7" opacity=".28"/>
                {sparkPath&&<path d={sparkPath} fill="none" stroke="#FFE08A" strokeWidth="1.6" opacity=".55" strokeLinecap="round"/>}
                {guide&&<circle className="pc-star" cx={guide.x} cy={guide.y} r="9" fill={m.lens} opacity=".22"/>}
                {_constel.map((p,i)=>(<circle key={i} className="pc-dot" style={{animationDelay:(i*38)+"ms"}} cx={p.x} cy={p.y} r={p.top?4:2.4} fill={p.col}/>))}
                <g>{miVeil(200,48,m.wing,m.lens)}</g>
                <g><rect x="128" y="120" width="144" height="18" rx="9" fill="#0D0D0D" opacity=".4"/><text x="200" y="133" fontFamily="ui-monospace,monospace" fontSize="11" fill="#9ADCD4" opacity=".92" textAnchor="middle">{_cleanCount}/{_totalCount} {propres}</text></g>
              </svg>
              <div aria-hidden style={{position:"absolute",left:0,right:0,bottom:0,height:42,background:"linear-gradient(180deg,transparent,#0B2230)"}}/>
            </div>
            <div style={{textAlign:"center",margin:"8px 0 16px"}}>
              <div style={{fontSize:15.5,fontWeight:800,color:"#fff",lineHeight:1.32}}>{promiseEl}</div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.55)",marginTop:5}}>{proof}</div>
            </div>
          </>)})()}

        {/* Seasonal eyebrow — Design v1 spec: gold dot + white text UPPERCASE tracking,
            replaces the old orange-on-dark badge which was unreadable (Design feedback #2).
            Pulsing dot = signal, text = fact. No box border competing with the card stack. */}
        <div style={{marginBottom:14,fontFamily:"'Anton',sans-serif",
          fontSize:10.5,color:"#FFC72C",letterSpacing:".14em",textTransform:"uppercase",
          display:"flex",alignItems:"center",gap:8}}>
          <span style={{display:"inline-block",width:6,height:6,borderRadius:"50%",
            background:"#FFC72C",boxShadow:"0 0 8px rgba(255,199,44,.8)",
            animation:"pwDot 1.6s ease-in-out 1 both"}}/>
          <span>{seasonMsg}</span>
        </div>
        <style>{`@keyframes pwDot{0%,100%{opacity:1}50%{opacity:.4}}`}</style>

        {/* Repositionnement (audit funnel) : le titre vendait "ta reco du matin"
            = exactement ce que le GRATUIT donne déjà (HeroReco) → cannibalisation,
            modal→CTA à 1,1%. On vend ce que le free n'a PAS : l'alerte AVANT que
            la plage tourne. La reco du matin reste listée dans les value-cards. */}
        <h2 className="anton" style={{fontSize:"clamp(22px,6vw,28px)",color:"#fff",marginBottom:18,lineHeight:1.1,letterSpacing:"-.015em"}}>
          {(()=>{const G={background:"linear-gradient(135deg,#FFE47A,#FFC72C 55%,#E89400)",WebkitBackgroundClip:"text",backgroundClip:"text",WebkitTextFillColor:"transparent",color:"transparent"};
            if(pwCalm&&_allCalm)
              return lang==="es"?(<>Sabe dónde estará el mar <span style={G}>mañana</span>, no solo hoy</>)
                :lang==="en"?(<>Know where the sea will be <span style={G}>tomorrow</span>, not just today</>)
                :(<>Sache où sera la mer <span style={G}>demain</span>, pas juste aujourd'hui</>)
            return lang==="es"?(<><span style={G}>Entérate</span> antes de que tu playa cambie</>)
              :lang==="en"?(<><span style={G}>Know</span> before your beach turns</>)
              :(<>Sois <span style={G}>prévenu</span> avant que ta plage tourne</>)})()}
        </h2>

        {/* Value cards stack — wrapped in a relative container so we can lay
            a soft gold halo behind all 3 cards. Why: the dark modal needs one
            warm focal area to anchor the eye on the promise. (sample_first
            dead branches removed 2026-06-10 — A/B pw_cta_order killed.) */}
        <div style={{position:"relative",marginBottom:16}}>
          <div aria-hidden style={{
            position:"absolute",inset:"-8px -20px",borderRadius:24,
            background:"radial-gradient(60% 70% at 50% 0%, rgba(255,199,44,.09) 0%, transparent 70%)",
            pointerEvents:"none",
          }}/>

          {/* Card 01 — morning brief (gold accent, the hero promise) */}
          <div style={{position:"relative",
            background:"linear-gradient(180deg,rgba(255,199,44,.09),rgba(255,199,44,.04))",
            border:"1px solid rgba(255,199,44,.28)",
            borderRadius:18,padding:"14px 16px 14px 18px",marginBottom:10,
            boxShadow:"0 8px 24px -14px rgba(255,199,44,.3), inset 0 1px 0 rgba(255,255,255,.06)",
            display:"flex",alignItems:"center",gap:14}}>
            <div style={{
              fontFamily:"'Anton',sans-serif",fontSize:30,lineHeight:1,
              color:"transparent",
              background:"linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E89400)",
              WebkitBackgroundClip:"text",backgroundClip:"text",
              letterSpacing:"-.02em",flexShrink:0,width:30,textAlign:"center",
            }}>01</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:9.5,color:"rgba(255,199,44,.75)",marginBottom:4,fontWeight:800,letterSpacing:".08em"}}>
                {_t(lang,"CHAQUE MATIN · 7H","EVERY MORNING · 7AM","CADA MAÑANA · 7AM")}
              </div>
              <div style={{fontSize:14.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
                {_topName
                  ?_t(lang,`Ta meilleure plage : ${_topName}`,`Your best beach today: ${_topName}`,`Tu mejor playa hoy: ${_topName}`)
                  :IS_NEW_REGION
                  ?_t(lang,`Ta meilleure plage : ${REGION.beaches?.[0]?.name||REGION.name}`,`Your best beach today: ${REGION.beaches?.[0]?.name||REGION.name}`,`Tu mejor playa hoy: ${REGION.beaches?.[0]?.name||REGION.name}`)
                  :_t(lang,"Ta meilleure plage : Anse Dufour","Your best beach today: Anse Dufour","Tu mejor playa hoy: Anse Dufour")}
              </div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginTop:3}}>
                {_topScore
                  ?_t(lang,`Score ${_topScore}/100 · satellite`,`Score ${_topScore}/100 · satellite-verified`,`Score ${_topScore}/100 · verificado por satélite`)
                  :_t(lang,"Propre · 12 min · mer calme","Clean · 12 min drive · calm sea","Limpia · a 12 min · mar tranquilo")}
              </div>
            </div>
          </div>

          {/* Card 02 — instant alert */}
          <div style={{position:"relative",
            background:"linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.02))",
            border:"1px solid rgba(255,255,255,.1)",
            borderRadius:18,padding:"14px 16px 14px 18px",marginBottom:10,
            boxShadow:"inset 0 1px 0 rgba(255,255,255,.05)",
            display:"flex",alignItems:"center",gap:14}}>
            <div style={{
              fontFamily:"'Anton',sans-serif",fontSize:30,lineHeight:1,
              color:"rgba(255,255,255,.22)",
              letterSpacing:"-.02em",flexShrink:0,width:30,textAlign:"center",
            }}>02</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:9.5,color:"rgba(255,255,255,.42)",marginBottom:4,fontWeight:800,letterSpacing:".08em"}}>
                {_t(lang,"ALERTE INSTANTANÉE","INSTANT ALERT","ALERTA INSTANTÁNEA")}
              </div>
              {/* Titre générique (plus de changement d'état fabriqué sur une
                  plage nommée) ; destination = vraie plage propre du jour. */}
              <div style={{fontSize:14.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
                {_t(lang,"Ta plage favorite a changé","Your saved beach just changed","Tu playa favorita cambió")}
              </div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginTop:3}}>
                {_exSwitch
                  ?_t(lang,`Propre → Modéré — va à ${_exSwitch}`,`Clean → Moderate — switch to ${_exSwitch}`,`Limpia → Moderada — mejor ve a ${_exSwitch}`)
                  :_t(lang,"Propre → Modéré","Clean → Moderate","Limpia → Moderada")}
              </div>
            </div>
          </div>

          {/* Card 03 — weekend daily pick */}
          <div style={{position:"relative",
            background:"linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.02))",
            border:"1px solid rgba(255,255,255,.1)",
            borderRadius:18,padding:"14px 16px 14px 18px",
            boxShadow:"inset 0 1px 0 rgba(255,255,255,.05)",
            display:"flex",alignItems:"center",gap:14}}>
            <div style={{
              fontFamily:"'Anton',sans-serif",fontSize:30,lineHeight:1,
              color:"rgba(255,255,255,.22)",
              letterSpacing:"-.02em",flexShrink:0,width:30,textAlign:"center",
            }}>03</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:9.5,color:"rgba(255,255,255,.42)",marginBottom:4,fontWeight:800,letterSpacing:".08em"}}>
                {_t(lang,"LE WEEKEND","WEEKEND FORECAST","EL FIN DE SEMANA")}
              </div>
              {/* Vraie meilleure plage du samedi (forecast hebdo). "Propre tout
                  le weekend" seulement si sam+dim réellement clean ; suffixe
                  enfants seulement si kids:true dans la donnée région. */}
              <div style={{fontSize:14.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
                {_wkend
                  ?_t(lang,`Samedi : ${_wkend.name}`,`Best for Saturday: ${_wkend.name}`,`El sábado: ${_wkend.name}`)
                  :_t(lang,"Samedi : ta meilleure plage","Best for Saturday: your top beach","El sábado: tu mejor playa")}
              </div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginTop:3}}>
                {_wkend
                  ?(_wkend.allClean
                    ?_t(lang,`Propre tout le weekend${_wkend.kids?" · idéal enfants":""}`,`Clean all weekend${_wkend.kids?" · great for kids":""}`,`Limpia todo el fin de semana${_wkend.kids?" · ideal con niños":""}`)
                    :_t(lang,`${LL[_wkend.sat]||_wkend.sat} samedi`,`${LL[_wkend.sat]||_wkend.sat} on Saturday`,`${LL[_wkend.sat]||_wkend.sat} el sábado`))
                  :_t(lang,"Calculée depuis la prévision 7 jours","From the 7-day forecast","Según el pronóstico de 7 días")}
              </div>
            </div>
          </div>
        </div>

        {/* Ligne de preuve — chiffres réels uniquement : compte clean live ou,
            à défaut, le nombre réel de plages suivies dans le JSON région
            (le "135 plages surveillées" inventé est sorti). Data absente → rien. */}
        {_totalCount>0&&(
        <div style={{textAlign:"center",fontSize:12,color:"rgba(255,255,255,.4)",marginBottom:16}}>
          {_cleanCount>0
            ?_t(lang,`${_cleanCount}/${_totalCount} plages propres en ce moment · satellite 24/7`,`${_cleanCount}/${_totalCount} beaches clean right now · satellite 24/7`,`${_cleanCount}/${_totalCount} playas limpias ahora mismo · satélite 24/7`)
            :_t(lang,`Observation AFAI datée, cadence quotidienne · ${_totalCount} plages suivies · prévisions 7 jours`,`Dated AFAI observation, daily cadence · ${_totalCount} beaches tracked · 7-day forecast`,`Observación AFAI fechada, cadencia diaria · ${_totalCount} playas monitoreadas · pronóstico de 7 días`)}
        </div>
        )}

        {/* CTA section — sticky so it's always visible even if user hasn't scrolled.
            Solid #0B2230 bg + fade-in shadow ABOVE so card 03 doesn't bleed through
            (was: transparent→ink gradient that made WEEKEND card visible under the
            plan toggle per screenshot 05-paywall-control.png). */}
        <div style={{position:"sticky",bottom:0,background:"#0B2230",
          paddingTop:12,paddingBottom:12,marginLeft:-24,marginRight:-24,paddingLeft:24,paddingRight:24,
          boxShadow:"0 -12px 16px -8px rgba(10,23,20,.85)"}}>

        {/* Capture email AVANT le CTA payant (mission revenu A1) : l'user peut
            laisser son email sans cliquer « payer » → lead enrôlé + panier
            abandonné armé, même sans achat. Même style que le champ de l'écran
            paiement ; pré-rempli depuis sg_email. */}
        <div style={{marginBottom:12}}>
          <input ref={paywallEmailRef} type="email" inputMode="email" autoComplete="email"
            onBlur={capturePaywallEmail} onChange={onPaywallEmailInput}
            defaultValue={typeof localStorage!=="undefined"?(localStorage.getItem("sg_email")||""):""}
            placeholder={_t(lang,"ton@email.com","you@email.com","tu@email.com")}
            aria-label={_t(lang,"Ton email — on te prévient si ça change","Your email — we'll ping you if it changes","Tu email — te avisamos si cambia")}
            style={{width:"100%",boxSizing:"border-box",padding:"13px 14px",borderRadius:12,
              fontSize:16,fontFamily:"inherit",outline:"none",
              border:"1px solid rgba(255,255,255,.16)",background:"#13261F",color:"#e6edf3"}}/>
          <div style={{fontSize:12,color:"rgba(255,255,255,.4)",marginTop:6}}>
            {_t(lang,"Laisse ton email — on te prévient si tes plages changent, même sans payer.","Leave your email — we'll ping you when your beaches change, even without paying.","Deja tu email — te avisamos si cambian tus playas, aunque no pagues.")}
          </div>
        </div>

        {/* CTA — paiement unique (2026-12-08) : en capture, l'étape email
            offerte ; sinon, le CTA révèle le storefront des passes (le skin
            classique n'est plus qu'un habillage rollback ?pwpass=0&pwcomic=0). */}
        {PAY_CAPTURE_ONLY
          ?<button key="paid" onClick={()=>{track("sg_premium_modal_cta",{source:source||"unknown",via:"capture_classic"});startCapture()}}
            className="gbtn" style={{width:"100%",textAlign:"center",fontSize:17,
              padding:"16px 24px",display:"block",cursor:"pointer",fontFamily:"inherit",lineHeight:1.2,
              background:"linear-gradient(180deg,#FFE07A,#FFC72C)",color:"#0d0b14",
              border:"2.5px solid #0d0b14",borderRadius:14,
              boxShadow:"0 4px 0 #0d0b14,0 9px 18px rgba(13,11,20,.32)",transform:"rotate(-.8deg)"}}>
              <div>{_t(lang,"Débloquer 7 jours — offert →","Unlock 7 days — on us →","Desbloquear 7 días — gratis →")}</div>
              <div style={{fontSize:12,opacity:.8,fontWeight:400,marginTop:4}}>
                {_t(lang,"Juste ton email · sans carte","Just your email · no card","Solo tu email · sin tarjeta")}
              </div>
            </button>
          :<button key="paid" onClick={()=>{track("sg_premium_modal_cta",{source:source||"unknown",via:"show_pass_classic"});setShowPass(true)}}
            className="gbtn" style={{width:"100%",textAlign:"center",fontSize:17,
              padding:"16px 24px",display:"block",cursor:"pointer",fontFamily:"inherit",lineHeight:1.2,
              background:"linear-gradient(180deg,#FFE07A,#FFC72C)",color:"#0d0b14",
              border:"2.5px solid #0d0b14",borderRadius:14,
              boxShadow:"0 4px 0 #0d0b14,0 9px 18px rgba(13,11,20,.32)",transform:"rotate(-.8deg)"}}>
              <div>{_t(lang,"Voir les passes →","See the passes →","Ver los pases →")}</div>
              <div style={{fontSize:12,opacity:.8,fontWeight:400,marginTop:4}}>
                {PAY_CUR==="usd"
                  ?_t(lang,"Dès 8,99 $ · paiement unique, sans abonnement","From $8.99 · one-time, no subscription","Desde 8,99 $ · pago único, sin suscripción")
                  :_t(lang,"Dès 7,99 € · paiement unique, sans abonnement","From €7.99 · one-time, no subscription","Desde 7,99 € · pago único, sin suscripción")}
              </div>
            </button>}

        {/* Trip Pass (A/B pw_trippass, USD) : alternative one-time sous le CTA
            abo. Chemin de checkout SÉPARÉ (startTripPass). Calme : zéro anim. */}
        {tripAB&&(
          <div style={{marginTop:14,padding:"14px 16px",borderRadius:14,
            border:`1px solid ${C.gold}`,background:"rgba(245,158,11,.07)"}}>
            <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:10,marginBottom:2}}>
              <span style={{fontSize:12.5,fontWeight:700,color:C.gold,letterSpacing:".01em"}}>
                {_t(lang,"Juste pour ton séjour ?","Just here for your trip?","¿Solo por tu viaje?")}
              </span>
              <span style={{fontSize:11,color:"rgba(255,255,255,.55)"}}>
                {_t(lang,"sans abonnement","no subscription","sin suscripción")}
              </span>
            </div>
            <div style={{fontSize:13,color:"rgba(255,255,255,.82)",lineHeight:1.35,marginBottom:10}}>
              {_t(lang,
                `Pass 7 jours — ${PRICE_TRIP} une seule fois. Accès complet pendant ton voyage, rien à annuler.`,
                `7-Day Trip Pass — ${PRICE_TRIP} once. Full access for your trip, nothing to cancel.`,
                `Pase de 7 días — ${PRICE_TRIP} una sola vez. Acceso completo durante tu viaje, nada que cancelar.`)}
            </div>
            <button onClick={startTripPass} style={{width:"100%",textAlign:"center",
              fontSize:14.5,fontWeight:700,padding:"12px 18px",borderRadius:11,cursor:"pointer",
              fontFamily:"inherit",border:`1px solid ${C.gold}`,background:"transparent",color:C.gold}}>
              {_t(lang,`Prendre le pass 7 jours · ${PRICE_TRIP}`,`Get the 7-day pass · ${PRICE_TRIP}`,`Obtener el pase de 7 días · ${PRICE_TRIP}`)}
            </button>
          </div>
        )}

        {/* Trip Pass EUR (A/B pw_trippass_eur_ab, MQ/GP) — MIROIR EXACT du bloc USD
            ci-dessus, devise EUR, chemin de checkout SÉPARÉ (startTripPassEur →
            passCtxRef + action:pay_once). N'apparaît PAS si le storefront pass
            off-site (pwPass/PassOffer) est déjà affiché (évite deux surfaces
            "pass" concurrentes). Calme : zéro anim. */}
        {!PAY_CAPTURE_ONLY&&tripEurAB&&!pwPass&&(
          <div style={{marginTop:14,padding:"14px 16px",borderRadius:14,
            border:`1px solid ${C.gold}`,background:"rgba(245,158,11,.07)"}}>
            <div style={{fontSize:12.5,fontWeight:700,color:C.gold,letterSpacing:".01em",marginBottom:8}}>
              {_t(lang,"7,99 € · 7 jours","€7.99 · 7 days","7,99 € · 7 días")}
            </div>
            <div style={{fontSize:13,color:"rgba(255,255,255,.82)",lineHeight:1.35,marginBottom:10}}>
              {_t(lang,
                `Pass 7 jours — ${PRICE_TRIP_EUR} une seule fois. Accès complet pendant ton séjour, rien à annuler.`,
                `7-Day Trip Pass — ${PRICE_TRIP_EUR} once. Full access for your trip, nothing to cancel.`,
                `Pase de 7 días — ${PRICE_TRIP_EUR} una sola vez. Acceso completo durante tu viaje, nada que cancelar.`)}
            </div>
            <button onClick={startTripPassEur} style={{width:"100%",textAlign:"center",
              fontSize:14.5,fontWeight:700,padding:"12px 18px",borderRadius:11,cursor:"pointer",
              fontFamily:"inherit",border:`1px solid ${C.gold}`,background:"transparent",color:C.gold}}>
              {_t(lang,`Prendre le pass 7 jours · ${PRICE_TRIP_EUR}`,`Get the 7-day pass · ${PRICE_TRIP_EUR}`,`Obtener el pase de 7 días · ${PRICE_TRIP_EUR}`)}
            </button>
          </div>
        )}

        {/* Micro-réassurance — répond à LA peur n°1 documentée ("je vais
            oublier d'annuler"). "2 clics" = le portail Stripe réel ("1 clic"
            était invérifiable). Une seule occurrence de l'idée d'annulation
            sous le CTA (remplace l'ancien trust foot dupliqué). */}
        <div style={{textAlign:"center",marginTop:12,fontSize:12,
          color:"rgba(255,255,255,.48)",letterSpacing:".01em"}}>
          {_t(lang,"Paiement unique · Sans abonnement · Paiement sécurisé "+PAY_LABEL,"One-time payment · No subscription · Secure "+PAY_LABEL+" payment","Pago único · Sin suscripción · Pago seguro "+PAY_LABEL)}
        </div>
        {/* 2026-06-29 — Garantie « satisfait ou remboursé » RETIRÉE (pass one-time, accès
            numérique immédiat). Réassurance = paiement unique / sans abonnement / accès direct,
            ton calme. (Renversement de risque assuré par le verdict gratuit + le prix bas.) */}
        <div style={{display:"flex",alignItems:"center",gap:10,marginTop:12,
          padding:"11px 13px",borderRadius:13,background:"#0e3a28",forcedColorAdjust:"none",
          border:"2.5px solid #0d0b14",boxShadow:"2px 2px 0 #0d0b14"}}>
          <span style={{fontSize:18,lineHeight:1,flexShrink:0}}>⚡</span>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
              {_t(lang,"Paiement unique, sans abonnement","One-time payment, no subscription","Pago único, sin suscripción")}
            </div>
            <div style={{fontSize:11,color:"rgba(255,255,255,.6)",marginTop:2,lineHeight:1.3}}>
              {_t(lang,"Tu paies une fois, tu accèdes tout de suite. Rien à résilier.","Pay once, access right away. Nothing to cancel.","Pagas una vez, accedes enseguida. Nada que cancelar.")}
            </div>
          </div>
        </div>
        {/* RETIRÉ 2026-11-27 : bandeau « Tarif haute saison · +15 % » (USD).
            OBSOLÈTE — la surcharge USD de haute saison n'existe PLUS côté serveur
            depuis 2026-11-09 (src/lib/pricing.js : base = montant réellement débité ;
            cf. aussi src/PassOffer.jsx). Annoncer un « +15 % » jamais facturé aurait
            menti sur le prix → retrait.
            DÉFAUT DORMANT : ce bloc vivait dans la branche legacy `!passOnly && !pwComic`
            (jamais rendue en mode pass-only) → AUCUN impact live aujourd'hui. */}
        <div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:6,marginTop:8}}>
          <span style={{display:"inline-flex",alignItems:"center",gap:4,
            fontSize:12,color:"rgba(255,255,255,.6)",fontWeight:500}}>
            <span>🔒</span>{_t(lang,"Paiement sécurisé "+PAY_LABEL,"Secure "+PAY_LABEL+" payment","Pago seguro "+PAY_LABEL)}
          </span>
        </div>
        {/* Lien "À propos" retiré du paywall (demande user 2026-06-11 — épuré).
            La page /a-propos/ reste accessible via le chat (branche fiabilité). */}

        {/* Already subscribed — for users who installed the PWA after paying.
            iOS PWA and Safari have separate localStorage, so the ?premium_email=
            link from the welcome email opens in Safari and never reaches the PWA.
            This button lets them re-validate their sub from INSIDE the PWA. */}
        <button onClick={()=>{
          track("sg_premium_already_click",{source:source||"unknown"})
          const em=prompt(_t(lang,"Entre l'email utilisé pour ton pass :","Enter the email used for your pass:","Introduce el email usado para tu pase:"))
          if(!em||!em.includes("@"))return
          sgVerifySub(em).then(d=>{
            if(d.active){
              // Pass one-time : accès TIME-BOXÉ (passEnd en ms) → sg_premium_pass_end,
              // pas le flag permanent sg_premium. Abo (sg_premium=1) = comportement inchangé.
              if(d.passEnd&&d.kind==="pass"){
                localStorage.setItem("sg_premium_pass_end",String(d.passEnd))
                localStorage.setItem("sg_premium_email",em)
                localStorage.setItem("sg_email",em)
              }else{
                localStorage.setItem("sg_premium","1")
                localStorage.setItem("sg_premium_email",em)
                if(d.trialEnd)localStorage.setItem("sg_premium_trial_end",String(d.trialEnd))
              }
              track("sg_premium_already_success",{source:source||"unknown"})
              onActivated?.()
              onClose()
            }else{
              track("sg_premium_already_failed",{reason:d.reason||d.error||"inactive"})
              sgToast({tone:"error",
                title:_t(lang,"Aucun pass trouvé","No pass found","No se encontró ningún pase"),
                msg:_t(lang,
                  "Vérifie l'adresse, ou écris-moi à "+SUPPORT_EMAIL+".",
                  "Check the address, or write to me at "+SUPPORT_EMAIL+".",
                  "Verifica la dirección, o escríbeme a "+SUPPORT_EMAIL+".")})
            }
          }).catch(e=>{
            track("sg_premium_already_failed",{reason:e?.message||"network"})
            sgToast({tone:"error",title:_t(lang,"Connexion impossible","Connection issue","Sin conexión"),msg:_t(lang,"Réessaie dans un instant.","Try again in a moment.","Inténtalo de nuevo en un momento.")})
          })
        }} style={{
          width:"100%",padding:"10px",marginTop:10,background:"none",
          border:"1px dashed rgba(255,255,255,.2)",borderRadius:14,
          color:"rgba(255,255,255,.55)",fontSize:12,cursor:"pointer",fontFamily:"inherit",
        }}>{_t(lang,"J'ai déjà un pass","I already have a pass","Ya tengo un pase")}</button>

        <button onClick={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"footer_close"});onClose()}} style={{
          width:"100%",padding:"12px",marginTop:8,background:"none",
          border:"1px solid rgba(255,255,255,.15)",borderRadius:16,
          color:"#8b949e",fontSize:13,cursor:"pointer",fontFamily:"inherit",
        }}>{LL.close}</button>
        </div>{/* end sticky CTA section */}
        </>)}{/* end !pwComic classic skin */}
      </div>
      {/* Étape paiement ON-SITE — overlay sombre au-dessus du modal (z 1300),
          design maison : email + Apple/Google Pay + Payment Element (carte).
          TOUJOURS rendu (caché) pour que les Elements montés persistent. */}
      <div ref={payScrollRef} onTouchStart={onTouchStartPay} onTouchMove={onTouchMovePay} onTouchEnd={onTouchEndPay}
        style={{position:"fixed",inset:0,zIndex:1300,background:PAY_CAPTURE_ONLY?"linear-gradient(168deg,#0B2230 0%,#0D1E1C 58%,#0A1714 100%)":"linear-gradient(145deg,#0B2230,#08251F)",
        display:"flex",flexDirection:"column",overflowX:"hidden",overflowY:"auto",
        // hors-écran (PAS visibility:hidden : les iframes Stripe ne bootent pas
        // dans un conteneur hidden — le pré-mount resterait gelé)
        transform:payStep?"none":"translateX(-200vw)",
        pointerEvents:payStep?"auto":"none"}}>
        {/* padding-top safe-area : sinon en PWA standalone iOS le bouton « Retour »
            est coincé sous la barre d'état système (taps interceptés) → injoignable. */}
        <div ref={payContentRef} className="sg-pay-sticky-wrap" style={{maxWidth:480,width:"100%",boxSizing:"border-box",margin:"0 auto",padding:"calc(16px + env(safe-area-inset-top)) 20px calc(28px + env(safe-area-inset-bottom))",flex:1,display:"flex",flexDirection:"column"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
            <button onClick={()=>{track("sg_pay_onsite_back",{plan:passCtxRef.current?passCtxRef.current.pass:"capture"});setPayStep(false)}}
              className="sg-payplain"
              style={{background:"none",border:"none",color:"rgba(255,255,255,.65)",fontSize:14,cursor:"pointer",
                fontFamily:"inherit",display:"flex",alignItems:"center",gap:6,padding:"8px 0"}}>
              ← {_t(lang,"Retour","Back","Atrás")}
            </button>
            <span style={{fontSize:14,color:"rgba(255,255,255,.45)",display:"flex",alignItems:"center",gap:8}}>
              {/* Marque sur l'écran paiement (audit : full-screen sans aucun nom de site) */}
              {IS_NEW_REGION&&<span style={{fontFamily:"'Anton',sans-serif",fontSize:14,letterSpacing:".12em",color:"rgba(255,255,255,.8)"}}>
                {((lang==="es"?"SARGAZO ":"SARGASSUM ")+String(REGION.name||"")).toUpperCase()}
              </span>}
              🔒 {PAY_CAPTURE_ONLY?_t(lang,"Sans carte","No card","Sin tarjeta"):PAY_PROVIDER==="mollie"?"Mollie":PAY_PROVIDER==="paypal"?"PayPal":"Stripe"}
            </span>
          </div>
          <h3 className="anton" style={{fontSize:22,color:"#fff",margin:"0 0 4px",letterSpacing:"-.01em"}}>
            {PAY_CAPTURE_ONLY
              ?_t(lang,"Débloque ta semaine — c'est offert","Unlock your week — on us","Desbloquea tu semana — gratis")
              :passCtxRef.current
              ?_t(lang,`Active ton pass ${passCtxRef.current.days} jours`,`Activate your ${passCtxRef.current.days}-day pass`,`Activa tu pase ${passCtxRef.current.days} días`)
              :_t(lang,"Active ton pass","Activate your pass","Activa tu pase")}
          </h3>
          <div style={{fontSize:14,color:"rgba(255,255,255,.6)",marginBottom:18}}>
            {PAY_CAPTURE_ONLY
              ?_t(lang,"Paiements en maintenance quelques jours. En attendant, ton accès premium 7 jours est OFFERT — ton email et tu profites tout de suite.","Payments down for a few days. Meanwhile your 7-day premium access is ON US — your email and you're in.","Pagos en mantenimiento unos días. Mientras, tu acceso premium 7 días es GRATIS — tu email y listo.")
              :passCtxRef.current
              ?_t(lang,`${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"fr")} · ${passCtxRef.current.days} jours d'accès complet · paiement unique`,`${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"en")} · ${passCtxRef.current.days} days full access · one-time`,`${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"es")} · ${passCtxRef.current.days} días · pago único`)
              :_t(lang,"Paiement unique · sans abonnement","One-time payment · no subscription","Pago único · sin suscripción")}
          </div>
          {/* Preuve sociale retiree 2026-12-28 : leads email du 2026-12-11 != suiveurs actifs. */}
          {/* Comparatif honnête sur l'étape CAPTURE (Tulum) : en capture, le
              storefront PassStorefront n'est PAS rendu → sans ce rendu,
              l'utilisateur Tulum ne verrait JAMAIS le comparatif honnête.
              Même table, mêmes 4 lignes (définition unique CompareTable) ; le
              pass 7 j offert débloque exactement la colonne Premium.
              Rollback : ?premiumcompare=0. */}
          {PAY_CAPTURE_ONLY&&compareTableOn&&<CompareTable lang={lang}/>}
          {/* Décision fondateur 2026-12-15 : AUCUN email AVANT le paiement sur
              Mollie. La caisse carte ne collecte pas l'email ; il est demandé
              APRÈS paiement, sur la page de retour (/api/mollie-return), où le
              grant est créé après confirmation serveur. Le champ reste rendu
              pour les providers legacy / le mode capture (branche plus bas). */}
          {/* Wallets express (Apple Pay / Google Pay) — Mollie, hors capture. Tap →
              feuille native via le checkout hébergé Mollie (payWithWallet). Affichés
              uniquement si le device les supporte (state `wallet`, résolu par
              effet — JAMAIS `walletAvail()` dans le rendu : c'est une Promise).
              Carte = repli on-site. */}
          {!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"&&(()=>{
            const w=wallet||{apple:false,google:false}
            if(!w.apple&&!w.google)return null
            // SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : le device peut
            // supporter le wallet, Mollie doit aussi l'accepter. Tant que le profil
            // Mollie LIVE n'active pas Apple/Google Pay (GET /v2/methods), on ne
            // propose pas un bouton qui échouerait. Rollback ?pwhonest=0.
            if(PAY_PROMISE_HONEST&&!MOLLIE_WALLETS_ENABLED)return null
            // Paiement unique (2026-12-08) : le wallet ne paie qu'un pass —
            // sans pass, pas de boutons express (l'ancien repli ?? 799 servait
            // l'entrée abonnement, supprimée).
            if(!passCtxRef.current)return null
            const cents = passCtxRef.current.cents
            const amountStr = (cents/100).toFixed(2) + (PAY_CUR==="usd"?" $":" €")
            // Ordre : device natif en premier
            const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
            const isAndroid = /Android/.test(navigator.userAgent)
            const order = isIOS ? ["apple","google"] : isAndroid ? ["google","apple"] : ["apple","google"]
            return(
              <div style={{marginBottom:14}}>
                {order.includes("apple") && w.apple && (
                  <button type="button" aria-label="Apple Pay" disabled={payBusy} onClick={()=>payWithWallet("applepay")}
                    className="sg-wbtn sg-wbtn-dark"
                    style={{width:"100%",padding:"14px",borderRadius:12,border:"none",background:"#000",color:"#fff",
                      fontFamily:"inherit",fontWeight:600,fontSize:17,cursor:payBusy?"wait":"pointer",opacity:payBusy?.6:1,
                      display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginBottom:w.google?8:0}}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M17.564 13.13c-.03-2.79 2.28-4.13 2.38-4.2-1.3-1.9-3.32-2.16-4.04-2.19-1.72-.17-3.36 1.01-4.23 1.01-.87 0-2.21-.99-3.64-.96-1.87.03-3.6 1.09-4.56 2.77-1.95 3.38-.5 8.38 1.39 11.13.93 1.34 2.03 2.85 3.47 2.8 1.39-.06 1.92-.9 3.6-.9 1.67 0 2.15.9 3.62.87 1.5-.03 2.45-1.37 3.36-2.72 1.06-1.56 1.5-3.07 1.52-3.15-.03-.01-2.92-1.12-2.95-4.44zM14.78 4.62c.77-.93 1.29-2.22 1.15-3.51-1.11.04-2.45.74-3.24 1.67-.71.82-1.33 2.14-1.16 3.4 1.24.1 2.51-.63 3.25-1.56z"/></svg>
                    <span>{_t(lang,`Payer ${amountStr} — Face ID / Touch ID`,`Pay ${amountStr} — Face ID / Touch ID`,`Pagar ${amountStr} — Face ID / Touch ID`)}</span>
                  </button>
                )}
                {order.includes("google") && w.google && (
                  <button type="button" aria-label="Google Pay" disabled={payBusy} onClick={()=>payWithWallet("googlepay")}
                    className="sg-wbtn sg-wbtn-light"
                    style={{width:"100%",padding:"13px",borderRadius:12,border:"none",background:"#fff",color:"#3c4043",
                      fontFamily:"inherit",fontWeight:600,fontSize:15.5,cursor:payBusy?"wait":"pointer",opacity:payBusy?.6:1,
                      display:"flex",alignItems:"center",justifyContent:"center",gap:7}}>
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
                    <span>{_t(lang,`Payer ${amountStr} — empreinte / code`,`Pay ${amountStr} — fingerprint / PIN`,`Pagar ${amountStr} — huella / PIN`)}</span>
                  </button>
                )}
                <div style={{display:"flex",alignItems:"center",gap:10,marginTop:14}}>
                  <div style={{flex:1,height:1,background:"rgba(255,255,255,.14)"}}/>
                  <span style={{fontSize:14,color:"rgba(255,255,255,.45)"}}>{_t(lang,"ou par carte","or by card","o con tarjeta")}</span>
                  <div style={{flex:1,height:1,background:"rgba(255,255,255,.14)"}}/>
                </div>
                <div style={{fontSize:14,color:"rgba(255,255,255,.35)",marginTop:10,textAlign:"center"}}>{_t(lang,"Après le paiement, tu indiques ton email pour recevoir ton accès.","After payment, enter your email to receive your access.","Después del pago, indica tu email para recibir tu acceso.")}</div>
                <div style={{fontSize:14,color:"rgba(255,199,44,.6)",marginTop:6,textAlign:"center"}}>
                  🔒 {_t(lang,"Paiement sécurisé par Mollie (PCI-DSS Level 1) · ","Payment secured by Mollie (PCI-DSS Level 1) · ","Pago seguro por Mollie (PCI-DSS Level 1) · ")}
                  <a href="/fiabilite/" target="_blank" rel="noopener" style={{color:"#ffc72c",textDecoration:"underline"}}>{_t(lang,"Pourquoi on est transparents","Why we're transparent","Por qué somos transparentes")}</a>
                </div>
                {/* Compare table Gratuit vs Premium — AUDIT HONNÊTETÉ 2026-12-01 (SG-CRO-AHA-002 / TASK-P1-014).
                    AUDIT ADVERSARIAL 2026-12-01 : preuves recâblées sur le code VIVANT
                    (détail des fichiers/lignes dans le Commentaire de définition
                    CompareTable, en tête de fichier) :
                    · « Verdict jour » gratuit = vrai (verdict rendu à tous, aucun gate).
                    · « Prévision 7 jours » gratuit ✗ : J+0 net, J1..J6 floutés
                      (BeachSheetComic Sargasses_PROD.jsx:4757 — PAS BeachSheet.jsx, fichier mort).
                    · « Alerte si ta plage bascule » gratuit ✗ : réservée Premium par le code
                      (send-notifications.cjs:595-597) et AUCUN cron ne la déclenche
                      (retour anticipé l.1025 avant detectChanges l.1031) ⇒ BUG-2026-019 (P0).
                    · « Détail complet de la plage » gratuit ✓ : bouton « Fiche complète → »
                      sans condition premium (ChasseHome.jsx:873-875) — l'ancien ✗ sous-estimait.
                    SUPPRIMÉ car non honnête : « Prévision 3j » (tiers inexistant : le gratuit
                    n'a pas de palier 3j, il a J+0 + jours floutés), « Historique 30j »
                    (aucune vue, export ou API d'historique dans src/ — fonctionnalité
                    inexistante), « Sans pub » (aucune publicité n'est servie dans l'app).
                    Rollback : ?premiumcompare=0 (compareTableOn, module level). */}
                {compareTableOn && <CompareTable lang={lang}/>}
                {/* Email preview accordion */}
                <details style={{marginTop:12,fontSize:14,color:"rgba(255,255,255,.55)"}}>
                  <summary style={{cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
                    <span style={{fontWeight:600}}>{_t(lang,"📧 À quoi ressemble l'email de confirmation ?","📧 What the confirmation email looks like?","📧 ¿Cómo es el email de confirmación?")}</span>
                  </summary>
                  <div style={{marginTop:10,padding:12,borderRadius:8,background:"rgba(0,0,0,.3)",border:"1px solid rgba(255,199,44,.15)",fontFamily:"monospace",fontSize:14,color:"#eef2f7",lineHeight:1.6}}>
                    <div style={{color:"#ffc72c",marginBottom:6}}>Objet: ✅ {_t(lang,"Votre accès Premium Sargasses est activé","Your Sargasses Premium access is activated","Tu acceso Premium Sargasses está activado")}</div>
                    <div>{_t(lang,"Votre pass expire le","Your pass expires on","Tu pase expira el")} <strong id="sg-email-preview-date"></strong></div>
                    <div style={{marginTop:10}}><a href="#" style={{color:"#ffc72c"}}>{_t(lang,"Ouvrir l'app →","Open app →","Abrir app →")}</a></div>
                  </div>
                </details>
                {/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : la garantie
                    « Remboursé sous 48h » contredit /remboursement et le modèle pass
                    (garantie retirée le 2026-06-29). Masquée quand la promesse est
                    honnête. Rollback ?pwhonest=0 = affichage précédent exact. */}
                {!PAY_PROMISE_HONEST&&(
                <div style={{marginTop:12,display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"10px 12px",borderRadius:10,background:"rgba(22,101,52,.15)",border:"1px solid rgba(34,197,94,.2)"}}>
                  <span style={{fontSize:16}}>🔁</span>
                  <span style={{fontSize:14,fontWeight:600,color:"#86efac"}}>{_t(lang,"Pas satisfait ? Remboursé sous 48h — sans justification.","Not happy? Refund within 48h — no questions.","¿No convencido? Reembolso en 48h — sin preguntas.")}</span>
                </div>
                )}
              </div>
            )
          })()}
          {/* Mollie Hosted Checkout : email + résumé, puis redirection vers Mollie.
              Ne jamais afficher de champs carte locaux : le checkout Mollie est la
              surface de paiement sécurisée et gère lui-même 3DS / wallets. */}
          {!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"?(
            <div style={{background:"linear-gradient(180deg,rgba(255,199,44,.07),rgba(255,255,255,.025))",
              borderRadius:16,border:"1px solid rgba(255,199,44,.18)",padding:"14px",
              boxShadow:"0 8px 30px rgba(0,0,0,.22)"}}>
              {/* SARG-PAYWALL-ONE-EMAIL-20261209 : l'email est déjà demandé UNE fois
                  au-dessus (même ref payEmailRef) ; ce second champ était un doublon. */}
              <div style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:12}}>
                <div style={{width:30,height:30,borderRadius:10,display:"grid",placeItems:"center",
                  flexShrink:0,background:"rgba(124,224,176,.10)",color:"#7CE0B0",fontSize:16}}>🔒</div>
                <div style={{fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.68)"}}>
                  <strong style={{color:"#fff"}}>{_t(lang,"Paiement sécurisé par Mollie","Secure payment by Mollie","Pago seguro con Mollie")}</strong>
                  <div style={{marginTop:2}}>{_t(lang,
                    "Après « Payer », tu seras redirigé vers la page Mollie pour choisir ta carte ou ton moyen de paiement. 3DS est géré automatiquement.",
                    "After “Pay”, you'll be redirected to Mollie to choose your card or payment method. 3DS is handled automatically.",
                    "Después de « Pagar », serás redirigido a Mollie para elegir tu tarjeta o medio de pago. 3DS se gestiona automáticamente.")}</div>
                  <div data-testid="pay-email-access-steps" style={{marginTop:8,fontWeight:700,color:"rgba(255,255,255,.82)"}}>{_t(lang,
                    "Ensuite, retour ici : on te demandera ton email, ton accès s'ouvrira tout de suite et tu recevras aussi ton accès par email. Aucun mot de passe à créer.",
                    "Then you return here: we ask for your email, your access opens right away and you also receive it by email. No password to create.",
                    "Después vuelves aquí: te pediremos tu email, tu acceso se abrirá al instante y también lo recibirás por email. Sin contraseña que crear.")}</div>
                </div>
              </div>
              <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:12}}>
                {/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : moyens RÉELS
                    (profil Mollie LIVE = creditcard : VISA/Mastercard/CB), pas des
                    wallets non activés. Rollback ?pwhonest=0 = anciens badges. */}
                {(PAY_PROMISE_HONEST?["VISA","Mastercard","CB"]:["VISA","Mastercard","Apple Pay","Google Pay"]).map(x=><span key={x} style={{fontSize:14,fontWeight:700,
                  padding:"5px 8px",borderRadius:7,background:"rgba(255,255,255,.14)",
                  border:"1px solid rgba(255,255,255,.28)",color:"#fff"}}>{x}</span>)}
              </div>
            </div>
          ):(
            <>
              <input ref={payEmailRef} type="email" inputMode="email" autoComplete="email"
                onBlur={capturePayEmail} onChange={onPayEmailInput}
                defaultValue={typeof localStorage!=="undefined"?(localStorage.getItem("sg_email")||""):""}
                placeholder={_t(lang,"ton@email.com","you@email.com","tu@email.com")}
                aria-label={_t(lang,"E-mail pour le reçu d'accès","Email for access receipt","Email para el recibo de acceso")}
                style={{width:"100%",boxSizing:"border-box",padding:"13px 14px",borderRadius:12,marginBottom:12,
                  fontSize:16,fontFamily:"inherit",outline:"none",
                  border:"1px solid rgba(255,255,255,.18)",background:"#13261F",color:"#e6edf3"}}/>
              {!PAY_CAPTURE_ONLY&&PAY_PROVIDER!=="paypal"&&<div ref={expressDivRef} style={{marginBottom:10}}/>}
              {!PAY_CAPTURE_ONLY&&PAY_PROVIDER!=="paypal"&&<div ref={payDivRef} style={{minHeight:120}}/>}
            </>
          )}
          {!payReady&&payStep&&(
            <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:10,padding:"26px 0"}}>
              <div style={{width:22,height:22,borderRadius:"50%",border:"2.5px solid rgba(255,255,255,.15)",
                borderTopColor:"#FFC72C",animation:"sgSpin .8s linear infinite"}}/>
              <span style={{fontSize:14,color:"rgba(255,255,255,.55)"}}>
                {PAY_CAPTURE_ONLY?_t(lang,"On t'ouvre l'accès…","Opening your access…","Abriendo tu acceso…"):_t(lang,"Paiement sécurisé…","Secure checkout…","Pago seguro…")}
              </span>
              <style>{`@keyframes sgSpin{to{transform:rotate(360deg)}}`}</style>
            </div>
          )}
          {payRedirecting&&(
            <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:10,padding:"20px 0"}}>
              <div style={{width:32,height:32,borderRadius:"50%",border:"3px solid rgba(255,199,44,.3)",
                borderTopColor:"#FFC72C",animation:"sgSpin .8s linear infinite"}}/>
              <span style={{fontSize:14,color:"rgba(255,255,255,.6)",textAlign:"center"}}>
                {_t(lang,"Tu es redirigé vers Mollie…","You are being redirected to Mollie…","Se te redirige a Mollie…")}
              </span>
              <span style={{fontSize:14,color:"rgba(255,255,255,.35)",textAlign:"center"}}>
                {_t(lang,"Ne ferme pas cette page","Do not close this page","No cierres esta página")}
              </span>
              <style>{`@keyframes sgSpin{to{transform:rotate(360deg)}}`}</style>
            </div>
          )}
          {payError&&(
            <div role="alert" style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:12,padding:"11px 13px",
              borderRadius:12,background:"rgba(232,82,42,.12)",borderLeft:"4px solid #E8522A"}}>
              <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" style={{flexShrink:0,marginTop:1,color:"#F4845F"}}>
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
              </svg>
              <div style={{color:"#FFD9CC",fontSize:15,lineHeight:1.4,fontWeight:600}}>{payError}</div>
            </div>
          )}
          {/* Consentement rétractation 14 j — chemin Pass B2C payant uniquement.
              Case NON pré-cochée ; tant qu'elle n'est pas cochée, le bouton payer est
              désactivé. Flag ?consent=0 → case retirée (comportement d'avant). */}
          {consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&(
            <label style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:16,padding:"11px 13px",
              borderRadius:12,background:"#13261F",border:"1px solid rgba(255,255,255,.14)",cursor:"pointer"}}>
              <input type="checkbox" checked={consentOk} onChange={e=>{setConsentOk(e.target.checked);if(e.target.checked)setPayError("")}}
                style={{flexShrink:0,marginTop:2,width:18,height:18,accentColor:"#FFC72C",cursor:"pointer"}}/>
              <span style={{fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.72)"}}>
                {_t(lang,
                  "J'accepte que ma prévision 7 jours et mes alertes me soient fournies immédiatement, dès mon paiement, et je reconnais qu'en demandant cet accès immédiat je perds mon droit de rétractation de 14 jours une fois l'accès ouvert (art. L221-28 13° du Code de la consommation). En cas de problème, contactez-nous.",
                  "I agree that my 7-day forecast and alerts are provided immediately upon payment, and I acknowledge that by requesting this immediate access I lose my 14-day right of withdrawal once access is opened (art. L221-28 13° French Consumer Code / Directive 2011/83/EU). If anything goes wrong, just email us.",
                  "Acepto que mi previsión de 7 días y mis alertas se me faciliten de inmediato, en cuanto pague, y reconozco que al solicitar este acceso inmediato pierdo mi derecho de desistimiento de 14 días una vez abierto el acceso (art. L221-28 13° del Código de Consumo francés).")}
              </span>
            </label>
          )}
          {/* SARG-PE2027-D5 (2026-12-16) : si l'observation satellite a ≥ 12 h,
              la prévision 7 jours est en pause (même règle que la fiche). On le
              dit AVANT le récap de ce que le pass débloque, avec la copie
              honnête déjà auditée (lcOfferCtaCopy → pausedNote) : l'offre reste
              ouverte, aucune date de retour inventée, aucun prix affiché ici.
              Toujours affichée quand elle s'applique (découplée du récap
              redondant masqué par défaut depuis 2026-12-21). */}
          {!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"&&_payPauseNote&&(
            <div data-testid="pay-forecast-paused" role="status" style={{marginTop:16,padding:"11px 13px",borderRadius:12,background:"rgba(255,199,44,.08)",border:"1px solid rgba(255,199,44,.25)",fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.80)"}}>
              <span style={{fontWeight:800,color:"#FFD27A"}}>⏳ </span>{_payPauseNote}
            </div>
          )}
          {/* SARG-CONV-CHECKOUT-20261215-01 : au moment de payer, le contenu du
              paywall est derrière l'overlay ; ce rappel ne réintroduit que des
              promesses AUDITÉES (TASK-P1-014, CompareTable) et la durée RÉELLE du
              pass (passCtxRef) — jamais un prix en dur, un moyen de paiement ou un
              champ. Affichage seul. Masqué par défaut (redondant, 2026-12-21) ;
              ?payrecap=1 le réaffiche. */}
          {PAY_VALUE_RECAP&&!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"&&passCtxRef.current&&(
            <div data-testid="pay-unlock-recap" style={{marginTop:16,padding:"11px 13px",borderRadius:12,background:"rgba(124,224,176,.08)",border:"1px solid rgba(124,224,176,.22)"}}>
              <div style={{fontSize:14,fontWeight:800,color:"#7CE0B0",marginBottom:6}}>
                {_t(lang,"Ce que ton pass débloque","What your pass unlocks","Lo que abre tu pase")}
              </div>
              <ul style={{margin:0,padding:0,listStyle:"none",display:"flex",flexDirection:"column",gap:4,fontSize:14,lineHeight:1.4,color:"rgba(255,255,255,.78)"}}>
                <li>{"✓ "}{_t(lang,"Prévision 7 jours, plage par plage","7-day forecast, beach by beach","Pronóstico de 7 días, playa por playa")}</li>
                <li>{"✓ "}{_t(lang,"Alerte si ta plage bascule","Alert if your beach flips","Alerta si tu playa cambia")}</li>
                <li>{"✓ "}{_t(lang,`Toutes les plages pendant ${passCtxRef.current.days} jours`,`All beaches for ${passCtxRef.current.days} days`,`Todas las playas durante ${passCtxRef.current.days} días`)}</li>
              </ul>
            </div>
          )}
          {/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : récap honnête juste
              avant Payer — jours et prix RÉELS lus depuis passCtxRef (fmtPassPrice),
              paiement unique, sans abonnement. Aucun prix en dur. */}
          {PAY_PROMISE_HONEST&&passCtxRef.current&&(
            <div style={{textAlign:"center",marginTop:16,fontSize:14,fontWeight:600,lineHeight:1.45,color:"rgba(255,255,255,.72)"}}>
              {_t(lang,
                `${passCtxRef.current.days} jours · ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"fr")} · paiement unique · sans abonnement`,
                `${passCtxRef.current.days} days · ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"en")} · one-time payment · no subscription`,
                `${passCtxRef.current.days} días · ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"es")} · pago único · sin suscripción`)}
            </div>
          )}
          <div className="sg-pay-sticky" style={{background:"inherit",paddingTop:8,paddingBottom:"calc(12px + env(safe-area-inset-bottom))"}}>
            <button onClick={()=>doSubscribe()} disabled={payBusy||(consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk)} className="gbtn sg-paygold"
            style={{width:"100%",padding:15,borderRadius:14,border:"none",marginTop:16,
              cursor:payBusy?"wait":((consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk)?"not-allowed":"pointer"),fontFamily:"inherit",fontWeight:800,fontSize:15.5,
              opacity:(payBusy||(consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk))?.7:1,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
            {payBusy
              ?_t(lang,"Activation…","Activating…","Activando…")
              :PAY_CAPTURE_ONLY
              ?_t(lang,"Débloquer gratuitement →","Unlock free →","Desbloquear gratis →")
              :passCtxRef.current
              ?_t(lang,`Payer ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"fr")}`,`Pay ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"en")}`,`Pagar ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"es")}`)
              :_t(lang,"Payer","Pay","Pagar")}
          </button>
          </div>
          <div style={{textAlign:"center",marginTop:12,fontSize:14,color:"rgba(255,255,255,.4)"}}>
            {PAY_CAPTURE_ONLY
              ?_t(lang,"Offert le temps qu'on rouvre · sans carte · juste ton email","On us while we reopen · no card · just your email","Gratis mientras reabrimos · sin tarjeta · solo tu email")
              :_t(lang,"Paiement unique · Sans abonnement · "+PAY_LABEL+" sécurisé","One-time payment · No subscription · Secured by "+PAY_LABEL,"Pago único · Sin suscripción · "+PAY_LABEL+" seguro")}
          </div>
          {/* Consentement contenu numérique (verdict panel 2026-06-29 : disclosure légère
              cadrée « gain », JAMAIS une case bloquante « je renonce »). Porte les 2 volets
              légaux (accès immédiat demandé + rétractation 14 j caduque) ; le consentement
              est porté par l'acte de paiement, tracé en metadata Mollie (create_payment).
              Masquée si ?consent=1 (case explicite dormante affichée) → pas de doublon. */}
          {!consentFlag&&!PAY_CAPTURE_ONLY&&<div style={{textAlign:"center",marginTop:8,fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.34)"}}>
            {_t(lang,"Accès immédiat : en payant, vous demandez la livraison tout de suite — le droit de rétractation de 14 j ne s'applique plus une fois l'accès ouvert. En cas de problème, écrivez-nous.","Immediate access: by paying, you request delivery right away — the 14-day right of withdrawal no longer applies once access is open. If anything goes wrong, just email us.","Acceso inmediato: al pagar, solicitas la entrega de inmediato — el derecho de desistimiento de 14 días deja de aplicarse una vez abierto el acceso. Si hay algún problema, escríbenos.")}{" "}
            <a href={_legalHref("terms",lang)||undefined} target="_blank" rel="noopener" style={{display:"inline-flex",alignItems:"center",minHeight:44,padding:"0 8px",margin:"-13px 0",verticalAlign:"middle",color:"rgba(255,255,255,.5)",textDecoration:"underline"}}>{_t(lang,"CGV","Terms","Términos")}</a>
          </div>}
          {/* 2026-06-17 — bouton off-site « continuer sur Stripe » RETIRÉ (checkout
              100% on-site). En cas d'échec de montage : bouton Réessayer (recharge
              propre), jamais de redirect off-site. */}
          {payError&&(
          <button onClick={()=>{location.reload()}} style={{background:"none",border:"1px solid rgba(255,255,255,.25)",
            borderRadius:12,color:"rgba(255,255,255,.8)",fontSize:14,fontWeight:600,padding:"11px 14px",minHeight:44,width:"100%",
            cursor:"pointer",fontFamily:"inherit",marginTop:14}}>
            {_t(lang,"↻ Réessayer le paiement sécurisé","↻ Retry secure checkout","↻ Reintentar el pago seguro")}
          </button>
          )}
        </div>
      </div>
    </>
  )
}
class PremiumRenderGuard extends Component {
  constructor(p){super(p);this.state={err:null,retries:0}}
  static getDerivedStateFromError(_err){return{err:true}}
  componentDidCatch(_err,_info){}
  retry(){this.setState((s)=>({err:null,retries:s.retries+1}))}
  render(){
    const{lang,source,maxRetries=1}=this.props
    if(this.state.err){
      return(<PremiumRenderError lang={lang} source={source} retries={this.state.retries} maxRetries={maxRetries} onRetry={()=>this.retry()}/>)
    }
    return this.props.children
  }
}
function PremiumRenderError({lang,source,retries,maxRetries,onRetry}){
  const id="sg-premium-render-err"
  const canRetry=retries<maxRetries
  return(
    <div role="alert" aria-labelledby={id+"-t"} aria-describedby={id+"-d"}
      style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:12,padding:"11px 13px",
        borderRadius:12,background:"rgba(232,82,42,.12)",borderLeft:"4px solid #E8522A"}}>
      <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" style={{flexShrink:0,marginTop:1,color:"#F4845F"}}>
        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
      </svg>
      <div>
        <div id={id+"-t"} style={{color:"#FFD9CC",fontSize:15,lineHeight:1.4,fontWeight:600}}>
          {_t(lang,"Une erreur est survenue dans le paywall premium.","An error occurred in the premium paywall.","Ha ocurrido un error en el muro de pago premium.")}
        </div>
        <div id={id+"-d"} style={{color:"rgba(255,255,255,.7)",fontSize:12.5,lineHeight:1.4,marginTop:3}}>
          {_t(lang,"L'affichage du paywall a échoué. Vous pouvez réessayer une fois, ou rafraîchir la page.","The paywall failed to display. You can retry once, or refresh the page.","La visualización del muro de pago ha fallado. Puedes reintentar una vez, o refrescar la página.")}
        </div>
        {canRetry?(
          <button onClick={onRetry} style={{marginTop:9,background:"none",border:"1px solid rgba(255,255,255,.25)",borderRadius:10,color:"rgba(255,255,255,.8)",fontSize:12.5,fontWeight:600,padding:"9px 13px",minHeight:44,cursor:"pointer",fontFamily:"inherit"}}>
            {_t(lang,"Réessayer","Retry","Reintentar")}
          </button>
        ):null}
        <button onClick={()=>{location.reload()}} style={{marginTop:canRetry?7:0,background:"none",border:"1px solid rgba(255,255,255,.2)",borderRadius:10,color:"rgba(255,255,255,.5)",fontSize:12,fontWeight:500,padding:"7px 11px",minHeight:44,cursor:"pointer",fontFamily:"inherit"}}>
          {_t(lang,"Rafraîchir la page","Refresh page","Actualizar página")}
        </button>
      </div>
    </div>
  )
}
function PremiumModal({onClose,lang,source,onActivated,sargData,island,beach,retryCtx}){
  return(
    <PremiumRenderGuard lang={lang} source={source} maxRetries={1}>
      <PremiumModalBody onClose={onClose} lang={lang} source={source} onActivated={onActivated} sargData={sargData} island={island} beach={beach} retryCtx={retryCtx}/>
    </PremiumRenderGuard>
  )
}
export default PremiumModal
export {B2BModal}
