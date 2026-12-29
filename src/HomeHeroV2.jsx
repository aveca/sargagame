/**
 * HomeHeroV2 — Hero section above the map (gradual rollout).
 *
 * Gated by abVariant("home_hero_v2", ["control","hero"], [0,1]) in Sargasses_PROD.
 * 100% of visitors see this hero.
 * Tracks: sg_home_hero_view, sg_home_hero_cta_click, sg_home_hero_dismiss.
 *
 * Rollback: ?homeherov2=0 (force control) or restore the abVariant gate.
 *
 * VISUEL — design system comic (design/BRAND-BIBLE.md) :
 *   papier #FDFCF7, encre #0D0D0D, teal #1EC8B0, or #FFC72C RÉSERVÉ à l'accent
 *   premium (le CTA). Statuts trio exclusifs : PROPRE #22C55E · MODÉRÉ #B87A00 ·
 *   À ÉVITER #E8522A — jamais d'or sur un statut. Anton pour les titres (≤4 mots,
 *   1 par écran), Bricolage Grotesque pour 95% des pixels, JetBrains Mono pour les
 *   chiffres seuls. Contours encrés 2,5 px, ombre dure bas-droite, halftone
 *   golden-hour. Zéro emoji OS (pictos SVG), zéro image/vidéo IA, zéro donnée
 *   inventée (la fraîcheur vient de lcLastObservationLabel, fail-closed).
 *
 * EMPILEMENT — BANDEAU, PAS ÉCRAN PLEIN (arbitrage fondateur 2026-12-02,
 * BUG-2026-021 « voie 2 »). Le hôte rend ce hero DANS le conteneur
 * `.sg-screen-1-hero` (flex column, height:100%, overflow:hidden) qui contient
 * AUSSI la carte (`LazyWorldMapView` via showArchipel, `position:absolute`,
 * inset:0), le wrapper `.sg-map-chrome` en z-index:700 (barre îles MQ/GP,
 * langues, champ recherche — ancré en BAS de l'écran), les FAB cartes en
 * 960/1030 et une pastille d'onboarding en z=1400 ("Tape une plage").
 * Le hero est donc un BANDEAU ancré en HAUT (`position:absolute;top:0;
 * z-index:1425;max-height:min(58svh,560px);overflow-y:auto`) : la carte est
 * montée, VISIBLE et TAPPABLE autour de lui (atterrissage CARTE-FIRST
 * conservé — cf. Sargasses_PROD.jsx « on atterrit sur la CARTE »).
 * `z-index:1425` reste SOUS la bannière cookies (1600, obligation légale,
 * doit rester cliquable) et sous la Fab thème (99998) — ne PAS dépasser 1599.
 *
 * MOTION : chaque animation a un plancher `prefers-reduced-motion` (bas de HH_CSS).
 *
 * SCÈNES — PAS DE PHOTO SCENE-ATLAS (correctif #1602, 2026-12-03) :
 *   Les 4 vignettes du hero chargeaient des PNG de `public/scene-atlas/`
 *   (photo hero + vignette de chaque carte plage). CAUSE RACINE : ces médias
 *   sont `.gitignore`és (.gitignore L121-123, doctrine « on COMMIT le manifest
 *   + la galerie, PAS les médias ») et le build Cloudflare (`npm run build`
 *   par région + prepare-ftp) part d'un checkout git → AUCUN déploiement ne les
 *   contient jamais. Le workflow `scene-clips.yml` les fabrique mais ne fait
 *   qu'un `upload-artifact`, jamais un déploiement. Résultat MESURÉ en
 *   production (six domaines, sonde HTTP) : `/scene-atlas/*.png` → 404 sur
 *   `sargasses-martinique.com`, `sargasses-guadeloupe.com` et `sargazotulum.com`
 *   — donc une icône d'image cassée dans le hero ET dans les 3 rails de plages,
 *   sur toutes les régions. Le préfixe était de surcroît faux (`/public/…` en
 *   URL alors que Vite copie `public/` à la racine de `dist/` : seuls
 *   `/scene-atlas/…` et `/manifest.json` existent, eux aussi sans les médias).
 *   CORRECTIF : on retire les références cassées. Le hero et les rails gardent
 *   leur cadre encré teal + halftone (déjà dessinés en CSS) — c'est l'état
 *   VOULU par le design system, pas une dégradation : l'image n'a jamais été
 *   visible en production. Depuis 2026-12-08, le cadre du hero n'est plus un
 *   rectangle vide : il porte l'identité de la destination (nom + pays +
 *   nombre de plages suivies, données réelles — voir « PANNEAU DESTINATION »
 *   dans HH_CSS). Aucune vignette inventée, aucun faux visuel (moat =
 *   honnêteté). Les rails gagnent au passage en a11y : l'`alt` de l'image
 *   dupliquait le nom de la plage déjà écrit juste en dessous.
 *   Verrou : `tests/unit/scene-atlas-deployed-assets.test.cjs` — plus AUCUNE
 *   référence depuis `src/` vers un média gitignoré, et plus AUCUNE URL
 *   `/public/…` émise dans le DOM (404 garanti en prod).
 */
import React, { useEffect, useMemo, useState } from "react"
import { formatFreshnessAge, lcLastObservationLabel, satelliteAgeHours } from "./lib/format-freshness.mjs"
import { rankBeachesForHero } from "./lib/hero-ranked-beaches.mjs"
import { heroBestBeach } from "./lib/hero-best-beach.mjs"
import { worldMapFreshness } from "./lib/world-map-freshness.mjs"
import { vivantScene } from "./lib/veilleur-vivant.mjs"
import beachImageMap from "../public/data/beaches-images.json"
import { resolveBeachPhotoSet } from "./lib/beach-photo.js"

const INK = "#0D0D0D"
const PAPER = "#FDFCF7"
/* Statuts trio sacrés — jamais d'or ici. */
const STATUS = { clean: "#22C55E", moderate: "#B87A00", avoid: "#E8522A" }

/* Photo hero : AUCUNE image scene-atlas — voir l'en-tête (#1602). Le cadre
   `.hh-hero-frame` (teal + halftone) porte seul le visuel. */

/* Données plage réelles : la liste `allBeaches` DÉJÀ mappée du parent (prop
   `beaches`, cf. hero-ranked-beaches.mjs) — jamais une re-jointure locale des
   levels erddap par id (ids slugs ≠ ids beaches-list : rangées vides à 100 %). */

/* Statut lisible pour une puce, DANS LA LANGUE DU SITE (jamais « Propre »
   FR sur Miami/Tulum). Accord féminin ES aligné avec la légende ci-dessous. */
const STATUS_CHIP = {
  fr: { clean: "Propre", moderate: "Modéré", avoid: "À éviter" },
  en: { clean: "Clean", moderate: "Moderate", avoid: "Avoid" },
  es: { clean: "Limpia", moderate: "Moderada", avoid: "Evitar" },
}
const statusChip = (status, lang = "fr") =>
  (STATUS_CHIP[lang] || STATUS_CHIP.fr)[status] || (STATUS_CHIP[lang] || STATUS_CHIP.fr).avoid

/* Styles en classes (PRODUCT.md §5 : pas de styles inline éparpillés). Le bloc est
   auto-contenu et préfixé `hh-` : zéro fuite dans le reste de l'app. */
const HH_CSS = `
/* z-index:1425 CALIBRÉ (sonde navigateur 2026-11-28) — pile mesurée DANS
   .sg-screen-1-hero : chrome carte (sg-map-chrome 700, ancrée en BAS) · FAB
   sg-fab (960/1030, en bas) · pastille onboarding "Tape une plage" (1400,
   pointer-events:none) · bannière cookies (1600) · Fab thème (99998).
   Depuis l'arbitrage BUG-2026-021 « voie 2 » (2026-12-02), le hero n'est PLUS
   un écran plein : c'est un BANDEAU ancré en HAUT (position:absolute;top:0)
   qui ne couvre que la partie haute de l'écran. La chrome carte (bas), les FAB
   et la pastille restent donc visibles et cliquables ; la carte est montée
   derrière. 1425 reste SOUS la bannière cookies (obligation légale, doit
   rester cliquable) et sous la Fab thème. Ne PAS dépasser 1599. */
.hh-root{position:absolute;top:0;left:0;right:0;z-index:1425;box-sizing:border-box;width:100%;max-height:min(58svh,560px);overflow-y:auto;overscroll-behavior:contain;background:${PAPER};color:${INK};padding:12px 16px 16px;font-family:"Bricolage Grotesque",system-ui,sans-serif;-webkit-font-smoothing:antialiased;border-bottom:3px solid ${INK};border-radius:0 0 20px 20px;box-shadow:0 5px 0 rgba(13,13,13,.18)}
.hh-root *{box-sizing:border-box}
.hh-bg{position:absolute;inset:0;z-index:0;pointer-events:none;background:radial-gradient(115% 75% at 90% -12%,rgba(255,213,116,.40) 0%,rgba(255,213,116,0) 58%),radial-gradient(95% 55% at 4% 104%,rgba(30,200,176,.15) 0%,rgba(30,200,176,0) 62%),radial-gradient(circle at 1px 1px,rgba(13,13,13,.06) 1px,transparent 1.7px);background-size:auto,auto,8px 8px}
.hh-inner{position:relative;z-index:1;display:flex;flex-direction:column;flex:1 1 auto;min-height:0;max-width:680px;width:100%;margin:0 auto}
.hh-top{position:sticky;top:0;z-index:3;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 -16px 12px;padding:12px 16px 8px;background:${PAPER};border-bottom:1.5px solid rgba(13,13,13,.10)}
.hh-brand{font-family:Anton,sans-serif;font-weight:400;font-size:19px;line-height:1;letter-spacing:.02em;text-transform:uppercase;color:${INK}}
.hh-brand-sub{margin-top:4px;font-size:12px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:rgba(13,13,13,.74)}
.hh-top-right{display:flex;align-items:center;gap:10px}
.hh-close{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;flex:0 0 auto;padding:0;background:#fff;border:2.5px solid ${INK};border-radius:10px;color:${INK};cursor:pointer;box-shadow:3px 3px 0 ${INK}}
.hh-close:active{transform:translate(1px,1px);box-shadow:2px 2px 0 ${INK}}
/* Taille EXPLICITE (le titre était un <h1> qui héritait de .sg-screen-1-hero h1
   dans sg-ctr-responsive.css ; il est désormais un <h2> — voir BUG-2026-021 :
   la home ne doit rendre qu'UN SEUL <h1>, le sr-only SEO de Sargasses_PROD). */
.hh-title{font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;margin:0 0 10px;font-size:clamp(24px,6.6vw,32px);line-height:1.04}
.hh-root .hh-sub{font-size:13.5px!important;line-height:1.42!important;color:rgba(13,13,13,.80);max-width:38ch;margin:0 0 12px!important}
/* Desktop : le bandeau devient une CARTE centrée (720 px) au lieu d'une bande
   pleine largeur : la colonne de FAB à droite reste visible et cliquable
   (mesuré : 1 748–2 116 px² de recouvrement avant), et la carte respire autour.
   Rollback : ?homeherov2=0. */
/* Revue interface 2026-12-22 (front 4) : le bandeau ne couvre plus la
   navigation carte. Desktop : il descend sous la rangée fraîcheur+recherche
   (top 12 + 44 = 56, +8 d'air) — recherche, segment MQ/GP et cluster
   alertes/accès/thème/langue restent visibles ET cliquables hero ouvert.
   Mobile : même principe sous les DEUX rangées (barre 12-56, cluster 62-106,
   +8 d'air = 114) dans le bloc max-width:640px plus bas. Avant : recherche
   recouverte desktop+mobile, toute la nav invisible sous le hero mobile
   (mesuré Playwright 390×844 + 1365×900, elementFromPoint + rects). */
@media (min-width:641px){.hh-root{left:50%;right:auto;max-width:720px;margin:0 auto;transform:translateX(-50%);top:calc(64px + env(safe-area-inset-top));border:3px solid ${INK};border-radius:20px}}
@media (min-width:641px){.hh-title{font-size:clamp(30px,3.4vw,38px)}}
/* Desktop : primaire + secondaire alignés, bénéfice en pleine largeur dessous.
   Avant : empilés, le secondaire tombait sous le pli du bandeau 58svh (1280x800). */
/* row-gap 6->4 et marge de la synthese 9->7 (mesure 2026-12-23) : le
   sous-texte CTA en une ligne touchait encore le bord du bandeau 58svh
   a 1440x900 ; ces 4 px lui rendent une marge nette sans changer la hauteur. */
@media (min-width:641px){.hh-root .hh-acts{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:10px;row-gap:4px;margin-bottom:10px;align-items:stretch}.hh-root .hh-go.gbtn{grid-column:1;grid-row:1;max-width:none!important;height:100%}.hh-root .hh-ghost{grid-column:2;grid-row:1;width:auto;max-width:none;margin:0;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center}.hh-root .hh-hint{grid-column:1/-1;grid-row:2}.hh-root .hh-hero-frame{margin-bottom:8px}.hh-root .hh-title{margin-bottom:7px}.hh-root .hh-sub{margin-bottom:9px!important}.hh-root .hh-now{margin-bottom:7px;padding-top:5px;padding-bottom:5px}}
@media (min-width:1025px){.hh-title{font-size:38px}}
.hh-acts{display:flex;flex-direction:column;gap:9px;margin:0 0 14px}
.hh-root .hh-go.gbtn{width:100%!important;max-width:360px!important;margin:0 auto!important;padding:15px 22px!important;font-family:Anton,"Bricolage Grotesque",sans-serif!important;font-size:15px!important;font-weight:400!important;letter-spacing:.05em!important;text-transform:uppercase!important;color:${INK}!important;background:linear-gradient(180deg,#FFE47A 0%,#FFC72C 55%,#E8A800 100%)!important;border:2.5px solid ${INK}!important;border-radius:14px!important;box-shadow:4px 4px 0 ${INK}!important}
.hh-root .hh-go.gbtn:active{transform:translate(2px,2px);box-shadow:2px 2px 0 ${INK}!important}
/* Une seule ligne : en deux lignes le sous-texte tombait a moitie sous la limite
   de hauteur du bandeau (mesure 2026-12-23 : 19/32 px visibles a 1440x900,
   4/23 px a 390x844). Ellipsis si une locale deborde, jamais de coupure en plein mot. */
.hh-hint{text-align:center;font-size:12.5px;font-weight:700;line-height:1.35;color:rgba(13,13,13,.80);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* La regle generique .sg-screen-1-hero p (sg-ctr-responsive.css) forcait le
   hint a 21,6 px en !important (mesure 2026-12-23) : une ligne de 32 px,
   coupee par le bandeau 58svh. Plus specifique, taille du composant rendue. */
.hh-root .hh-hint{font-size:12.5px!important}
/* État périmé : le CTA porte déjà bénéfice+prix, la ligne bénéfice ferait doublon. */
.hh-root.hh-stale-on .hh-hint{display:none}
/* Focus clavier visible + hover (front impeccable 2026-12-22). */
.hh-root .hh-go:focus-visible,.hh-root .hh-ghost:focus-visible,.hh-root .hh-close:focus-visible,.hh-root .hh-offres:focus-visible{outline:3px solid #00786C;outline-offset:2px}
@media (hover:hover){.hh-root .hh-ghost:hover,.hh-root .hh-close:hover{background:#FFEFC2!important}.hh-root .hh-go.gbtn:hover{filter:brightness(1.04)}}
/* S2 (2026-12-20) — offre périmée VISIBLE dans le hero : le bandeau hero
   (z 1425) recouvre la carte stale de WorldMapView sur mobile ; le bénéfice
   + le prix vivent donc ici, au-dessus du CTA, en état périmé seulement. */
.hh-stale{background:#fff7ed;border:2.5px solid ${INK};border-radius:12px;box-shadow:3px 3px 0 ${INK};padding:10px 12px;margin:0 0 11px;text-align:left}
.hh-stale-t{font-size:14px;font-weight:800;line-height:1.3;color:${INK}}
.hh-stale-s{font-size:13px;font-weight:600;line-height:1.35;color:rgba(13,13,13,.72);margin-top:3px}
@media (min-width:641px){
  /* QA 2026-12-21 (Miami desktop 1280×800) : en état daté, le bloc bénéfice
     pousse le CTA à moitié sous le pli du bandeau 58svh — bouton coupé en
     deux par le bord du panneau. Même remède que mobile : le sous-titre
     générique cède la place au bloc daté, cadre destination compacté.
     Le bandeau reste borné 58svh (BUG-2026-021), la carte respire. */
  .hh-root.hh-stale-on .hh-sub{display:none}
  .hh-root.hh-stale-on .hh-hero-frame{padding:12px 18px 10px;margin-bottom:10px}
  .hh-root.hh-stale-on .hh-title{margin-bottom:6px}
  .hh-root.hh-stale-on .hh-now{margin-bottom:8px}
  .hh-root.hh-stale-on .hh-stale{padding:8px 12px;margin-bottom:9px}
}
@media (max-width:640px){
  /* État périmé : le sous-titre générique cède la place au bloc bénéfice
     (même information, datée) pour que le CTA reste visible et cliquable
     dans le bandeau 40svh sans scroll — mesuré : sinon CTA bottom 404 px
     pour un bandeau de 338 px, centre recouvert par la carte. */
  .hh-root.hh-stale-on .hh-sub{display:none}
  .hh-stale{padding:7px 10px;margin:0 0 8px}
  .hh-stale-t{font-size:13.5px}
  .hh-stale-s{font-size:12.5px}
  .hh-root.hh-stale-on .hh-now{margin-bottom:7px}
  /* Nom de plage jamais tronqué (audit 20 déc. : « Plage de la… » à 390 px) :
     le nom prend sa ligne, chip + âge passent dessous. */
  .hh-now{flex-wrap:wrap;row-gap:4px}
  .hh-now-name{flex:1 1 100%;order:-1}
}
.hh-ghost{display:block;width:100%;max-width:360px;margin:0 auto;background:${PAPER};color:${INK};border:2.5px solid ${INK};border-radius:12px;padding:12px 18px;font-family:inherit;font-size:13.5px;font-weight:600;cursor:pointer;box-shadow:3px 3px 0 ${INK};min-height:44px}
.hh-ghost:active{transform:translate(1px,1px);box-shadow:2px 2px 0 ${INK}}
.hh-share{display:none}
@media (max-width:640px){.hh-share{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border-radius:10px;border:2px solid rgba(13,13,13,.35);background:#fff;color:#0D0D0D;cursor:pointer;flex-shrink:0}}
.hh-share:focus-visible{outline:3px solid #1EC8B0;outline-offset:2px}
.hh-fresh{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:rgba(13,13,13,.82);margin:0 0 18px;line-height:1.35}
/* ── SYNTHÈSE AHA (SARG-AHA-FOR-ALL-20261214-01) ─────────────────────────────
   Plage nommée + état + âge réel, AU-DESSUS du CTA : le premier écran du
   bandeau répond « où me baigner » sans scroll. L'âge est toujours affiché
   (état daté explicite, préfixé « mesuré » hors fenêtre 12 h) ; aucun verdict
   n'est présenté comme actuel au-delà de la fenêtre de décision. */
.hh-now{display:flex;flex-wrap:wrap;align-items:center;gap:8px;row-gap:3px;width:100%;text-align:left;background:#fff;color:${INK};border:2.5px solid ${INK};border-radius:12px;box-shadow:3px 3px 0 ${INK};padding:6px 9px;margin:0 0 11px;font-family:inherit;cursor:pointer}
.hh-now:active{transform:translate(1px,1px);box-shadow:2px 2px 0 ${INK}}
.hh-now:focus-visible{outline:3px solid #1EC8B0;outline-offset:2px}
/* Nom de plage : jamais tronqué. Deux lignes max (ellipsis retiré), la carte
   grandit de quelques px plutôt que de couper « Anse Charpentier ». */
.hh-now-eyebrow{flex:1 1 100%;order:-2;text-align:left;font-size:12px;font-weight:900;letter-spacing:.1em;text-transform:uppercase;color:#00786C}
.hh-now-name{flex:1 1 auto;min-width:0;overflow:hidden;overflow-wrap:anywhere;font-size:13px;font-weight:900;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
/* Texte ENCRE sur les statuts : blanc sur vert = 2,28:1 (échec AA mesuré) ;
   encre sur vert/ambre/rouge passe AA. Les couleurs de statut restent intactes. */
.hh-now-chip{flex:0 0 auto;font-size:12px;font-weight:900;letter-spacing:.04em;text-transform:uppercase;color:${INK};padding:3px 7px;border-radius:7px;box-shadow:2px 2px 0 rgba(0,0,0,.2)}
.hh-now-chip.clean{background:#22C55E}
.hh-now-chip.moderate{background:#B87A00}
.hh-now-chip.avoid{background:#E8522A}
/* Statut daté : neutre, plus jamais la couleur d'un verdict actuel. */
.hh-now-chip.aged{background:#E7E3D8!important;color:${INK};border:1.5px solid ${INK}}
.hh-now-age{flex:0 0 auto;font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12px;font-weight:700;letter-spacing:0;color:rgba(13,13,13,.76);white-space:nowrap}
/* Puce datée neutre : la pastille porte la couleur du statut MESURÉ (légende carte), le fond reste sable + « daté » — jamais un verdict actuel. */
.hh-now-dot{display:inline-block;width:9px;height:9px;border-radius:50%;border:1.5px solid #0D0D0D;margin-right:6px;vertical-align:-1px}
/* Neutralisation du skin global theme-comic (button !important) : mêmes props
   que .hh-close/.hh-ghost ci-dessous, spécificité supérieure. */
.hh-root .hh-now{font-family:inherit!important;border:2.5px solid ${INK}!important;border-radius:12px!important;box-shadow:3px 3px 0 ${INK}!important;color:${INK}!important;background:#fff!important;text-shadow:none!important}
.hh-root .hh-now:active{box-shadow:2px 2px 0 ${INK}!important;transform:translate(1px,1px)!important}
.hh-pulse{position:relative;width:7px;height:7px;flex:0 0 auto;border-radius:50%;background:#1EC8B0;box-shadow:0 0 0 2.5px rgba(30,200,176,.22)}
.hh-legend{margin:0 0 18px}
.hh-legend-t{font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:rgba(13,13,13,.74);margin:0 0 9px}
.hh-chip{display:flex;align-items:flex-start;gap:10px;background:#fff;border:2.5px solid ${INK};border-radius:12px;box-shadow:3px 3px 0 ${INK};padding:9px 11px;margin-bottom:9px}
.hh-dot{width:18px;height:18px;flex:0 0 auto;margin-top:1px;border-radius:50%;border:2.5px solid ${INK}}
.hh-chip-k{font-family:Anton,sans-serif;font-size:12px;font-weight:400;letter-spacing:.05em;text-transform:uppercase;color:${INK};margin-bottom:2px}
.hh-chip-d{font-size:12.5px;line-height:1.35;color:rgba(13,13,13,.78)}
.hh-cards{display:grid;gap:9px;margin:0 0 18px}
.hh-card{display:flex;align-items:flex-start;gap:11px;background:${PAPER};border:2.5px solid ${INK};border-radius:12px;box-shadow:3px 3px 0 ${INK};padding:11px 12px}
.hh-card-ic{flex:0 0 auto;margin-top:1px}
.hh-card-t{font-family:Anton,sans-serif;font-size:12.5px;font-weight:400;letter-spacing:.03em;text-transform:uppercase;color:${INK};margin-bottom:2px}
.hh-card-d{font-size:12.5px;line-height:1.35;color:rgba(13,13,13,.78)}
.hh-prices{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12.5px;letter-spacing:.01em;text-align:center;color:rgba(13,13,13,.82);margin:0 0 14px}
.hh-foot{display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;color:rgba(13,13,13,.72);border-top:1.5px solid rgba(13,13,13,.15);padding-top:14px}
/* SARG-8H-O3 hit-slop WCAG 2.5.8 : liens mesurés 14px < plancher AA 24px →
   +5px haut/bas compensés par marges négatives (boîte touchée 24px, layout
   inchangé). Rollback : retirer padding-block/margin-block. */
.hh-foot a{color:rgba(13,13,13,.70);text-decoration:none;border-bottom:1.5px solid rgba(13,13,13,.22);padding-block:5px;margin-block:-5px}
.hh-in{animation:none!important}
/* @keyframes hh-in conservé (référencé par prefers-reduced-motion ci-dessous) : plus utilisé en entrée, le héros doit être lisible au premier paint sans attendre .42s + cascade. */
@keyframes hh-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.hh-pulse::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:1.5px solid rgba(30,200,176,.5);animation:hh-ring 2.6s ease-out infinite}
@keyframes hh-ring{0%{transform:scale(.6);opacity:.85}70%{transform:scale(1.45);opacity:0}100%{transform:scale(1.45);opacity:0}}
/* ---- Neutralisation des règles GLOBALES de body.theme-comic (Themes.css) ----
   Pièges recensés et désamorcés :
   1. .theme-comic button{border:3px;border-radius:11px;box-shadow:3px;color;background}
      → forcé ci-dessus sur .hh-close/.hh-ghost en 2,5 px (contour encré BIBLE).
   2. .theme-comic h1 & .theme-comic [class*="-title"]{Anton + letter-spacing .4px
      + text-shadow 2px encre} → text-shadow SUPPRIMÉ (BIBLE : pas d'ombre portée
      sur le titre) et letter-spacing ramené à .01em.
   3. .theme-comic [class*="cta"]{dégradé OR} → nos classes sont RENOMMÉES SANS la
      sous-chaîne "cta" (.hh-go/.hh-acts/.hh-hint) : le catch-all or ne nous atteint
      plus. L'or reste sur le SEUL CTA premium (.hh-go.gbtn), comme la BIBLE veut. */
.hh-root h2.hh-title{font-family:Anton,sans-serif!important;letter-spacing:.01em!important;text-shadow:none!important}
.hh-root .hh-close{font-family:inherit!important;border:2.5px solid ${INK}!important;border-radius:10px!important;box-shadow:3px 3px 0 ${INK}!important;color:${INK}!important;background:#fff!important;text-shadow:none!important}
.hh-root .hh-ghost{font-family:inherit!important;border:2.5px solid ${INK}!important;border-radius:12px!important;box-shadow:3px 3px 0 ${INK}!important;color:${INK}!important;background:${PAPER}!important;text-shadow:none!important}
/* Plancher reduced-motion : aucune animation, aucun décalage — tout est posé d'office. */
@media (prefers-reduced-motion:reduce){
  .hh-in{animation:none!important}
  .hh-pulse::after{animation:none!important;opacity:0}
  .hh-root .hh-go.gbtn:active,.hh-ghost:active,.hh-close:active{transform:none!important}
}

/* ══════════════════════════════════════════════════════════════════════════════════
   PANNEAU DESTINATION — le cadre teal encré porte désormais l'identité de la
   destination (nom + pays + nombre de plages suivies), au lieu d'un rectangle
   vide. Toujours AUCUNE image (cf. #1602 ci-dessus : les médias scene-atlas
   ne sont pas déployés) : le visuel est le cadre lui-même (teal + halftone),
   rempli par du contenu RÉEL — nom de la région (REGION_LABELS,
   verrouillé contre regions/*.json par tests/unit/home-hero-v2-identity.test.cjs),
   pays (idem), nombre de plages (prop beachCount du parent = allBeaches de
   l'île, jamais inventé ; masqué tant que les données ne sont pas chargées).
   Le cadre reste compact (contenu seul, pas de ratio 16/9) pour que le CTA
   Premium soit entièrement visible dans le bandeau 58svh — avant correctif,
   le cadre 16/9 (320 px desktop) poussait le CTA à moitié sous le pli
   (mesuré : 46/57 px visibles à 1920×1000, six domaines).
   ═════════════════════════════════════════════════════════════════════════════════ */
.hh-hero-frame{
  position:relative;
  border:3px solid ${INK};
  background:#1EC8B0;
  box-shadow:6px 6px 0 ${INK};
  overflow:hidden;
  max-width:100%;
  margin:0 auto 14px;
  /* Front B 2026-12-23 : plus de badge île (le nom de région était répété
     3 fois avant le bénéfice) — padding haut resserré, nom une seule fois. */
  padding:16px 18px;
}
/* Texte destination sur panneau papier opaque : jamais noir directement sur
   photo (illisible selon le cadrage MQ/GP), jamais coupé (wrap explicite). */
.hh-dest{position:relative;z-index:1;display:inline-block;box-sizing:border-box;max-width:100%;background:rgba(253,252,247,.95);border:2.5px solid ${INK};border-radius:12px;box-shadow:4px 4px 0 ${INK};padding:10px 12px}
.hh-dest-name{font-family:Anton,sans-serif;font-weight:400;font-size:clamp(26px,7vw,38px);line-height:1.02;letter-spacing:.01em;text-transform:uppercase;color:${INK};overflow-wrap:anywhere}
.hh-dest-sub{margin-top:7px;font-size:12px;font-weight:800;line-height:1.35;letter-spacing:.03em;color:${INK};overflow-wrap:anywhere}
.hh-hero-halftone{
  position:absolute;inset:0;
  background-image:radial-gradient(circle, rgba(13,13,13,.05) 1px, transparent 1px);
  background-size:10px 10px;pointer-events:none;
}
.hh-hero-photo{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden}
.hh-hero-photo-img{width:100%;height:100%;object-fit:cover;display:block}
.hh-rail-title{
  font-family:Anton,sans-serif;
  font-size:19px;font-weight:800;letter-spacing:.06em;color:${INK};
  display:flex;align-items:center;gap:10px;margin:22px 0 10px;
}
/* N°1 : l'or sur papier = 1,52:1 (échec AA mesuré) → l'or devient un FOND de
   badge, l'encre porte le texte (contraste élevé, accent premium conservé). */
.hh-rail-title .n1{color:${INK};background:#FFC72C;border:1.5px solid ${INK};border-radius:5px;padding:1px 6px;font-size:15px}
.hh-dated{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12px;font-weight:700;letter-spacing:.02em;text-transform:none;color:rgba(13,13,13,.82);margin-left:auto}
.hh-rails{
  display:flex;gap:12px;overflow-x:auto;padding-bottom:16px;
  margin-bottom:10px;scrollbar-width:none;
}
.hh-rails::-webkit-scrollbar{display:none}
.hh-rail-card{
  position:relative;width:148px;min-height:196px;flex:0 0 auto;
  background:${PAPER};border:3px solid ${INK};border-radius:14px;
  box-shadow:7px 7px 0 ${INK};
  transition:transform .1s,box-shadow .1s;
  cursor:pointer;
}
.hh-rail-card:hover{transform:translate(-3px,-3px);box-shadow:10px 10px 0 ${INK}}
.hh-rail-card:active{transform:translate(2px,2px);box-shadow:4px 4px 0 ${INK}}
.hh-rail-card:focus-visible{outline:3px solid #1EC8B0;outline-offset:3px}
.hh-rail-card .frame{
  width:100%;height:100px;border-bottom:3px solid ${INK};
  /* Cadre turquoise JAMAIS vide (surveillance 2026-12-22 : rectangles vides
     lus comme image manquante). Aucune image scene-atlas déployée (#1602) :
     le cadre porte la donnée réelle — indice de la plage + statut mesuré. */
  background:radial-gradient(circle at 1px 1px,rgba(13,13,13,.10) 1px,transparent 1.6px) 0 0/9px 9px,#1EC8B0;
  overflow:hidden;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding-bottom:14px;
}
.hh-rail-card .frame-score{font-family:Anton,sans-serif;font-size:42px;line-height:1;color:${INK}}
.hh-rail-card .frame-score small{font-size:15px;opacity:.72}
.hh-rail-card .frame-cap{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:900;letter-spacing:.14em;text-transform:uppercase;color:rgba(13,13,13,.80)}
.hh-rail-card .frame-dot{width:9px;height:9px;border-radius:50%;border:1.5px solid ${INK};flex:0 0 auto}
.hh-rail-card .frame-wave{position:absolute;left:0;right:0;bottom:-2px;width:100%;height:16px;pointer-events:none}
.hh-rail-card .badge-n1{
  position:absolute;top:8px;left:8px;z-index:3;
  background:#FFC72C;color:${INK};border:3px solid ${INK};border-radius:999px;
  padding:3px 9px;font-size:12px;font-weight:900;letter-spacing:.06em;text-transform:uppercase;
  box-shadow:3px 3px 0 ${INK};
}
.hh-rail-card .info{padding:8px 8px 6px}
.hh-rail-card .name{font-size:13px;font-weight:900;color:${INK};line-height:1.3;margin-bottom:2px}
.hh-rail-card .commune{font-size:12px;color:#444;margin-bottom:6px}
.hh-rail-card .chip{
  display:inline-flex;align-items:center;gap:5px;
  font-size:12px;font-weight:900;padding:3px 7px;border-radius:8px;
  letter-spacing:.04em;text-transform:uppercase;box-shadow:2px 2px 0 rgba(0,0,0,.2)
}
/* Contraste AA (mesuré Chromium 390x844, 2026-12-14) : blanc sur ces trois
   fonds tombait à 2.28 (vert) / 3.61 (ocre) / 3.70 (orange) ; l'encre garde les
   couleurs de statut intactes et passe 8.53 / 5.39 / 5.25. Le teal clair
   #1EC8B0 en texte plafonnait à 2.11 sur blanc → teal encre #00786C (5.45). */
.hh-rail-card .chip.clean{background:#22C55E;color:${INK}}
.hh-rail-card .chip.moderate{background:#B87A00;color:${INK}}
.hh-rail-card .chip.avoid{background:#E8522A;color:${INK}}
.hh-rail-card .chip.aged{background:#E7E3D8!important;color:${INK};border:1.5px solid ${INK}}
.hh-rail-card .meta{font-size:12px;color:${INK};display:flex;gap:8px;margin-top:6px}
.hh-rail-card .meta b{color:#00786C}

/* Desktop : rangées en grille (le panneau destination reste compact, piloté par son contenu). */
@media (min-width: 768px){
  .hh-rails{gap:16px;padding-bottom:20px}
  .hh-rail-card{width:180px;min-height:230px}
  .hh-rail-card .frame{height:118px}
  .hh-rail-card .name{font-size:15px}
  .hh-rail-card .commune{font-size:12px}
  .hh-rail-card .chip{font-size:12px;padding:4px 8px}
  .hh-rail-card .meta{font-size:12px}
  .hh-rail-card .badge-n1{font-size:12px;padding:4px 10px}
}

/* ════════════════════════════════════════════════════════════════════════════════════
   MOBILE FIRST — SARG-MOBILE-HERO-20261204-58SVH
   Keep the map as the product: the intro is a short top banner, never a half-screen
   takeover. Secondary editorial content remains available on desktop, not in the
   first mobile viewport. No changes to data, freshness, CTA behavior or checkout.
   ═══════════════════════════════════════════════════════════════════════════════════ */
@media (max-width: 640px){
  .hh-root{
    /* The banner is visually over the map, not an interaction shield. Let map
       controls beneath its transparent area receive taps; keep its own CTAs live.
       Revue 2026-12-22 : carte flottante SOUS la navigation carte (deux
       rangées : fraîcheur+recherche 12-56, MQ/GP+cluster 62-106) — la nav
       n'est plus invisible sous le hero, plus besoin de fermer un ✕ sans
       libellé pour chercher une plage ou changer d'île. */
    pointer-events:none;
    top:calc(114px + env(safe-area-inset-top));
    left:8px;right:8px;width:auto;
    border:3px solid ${INK};border-radius:20px;
    max-height:min(40svh,338px);
    padding:6px 12px 9px;
    overflow-y:auto;
  }
  .hh-root button,.hh-root a{pointer-events:auto}
  .hh-top{
    margin:0 -12px 7px;
    padding:6px 12px 5px;
    align-items:center;
    gap:8px;
  }
  .hh-brand{font-size:18px}
  /* Micro-libellé décoratif : inutile au premier écran, retiré plutôt que minuscule. */
  .hh-brand-sub{display:none}
  .hh-top-right{gap:8px}
  .hh-close{width:44px;height:44px}
  .hh-hero-frame,
  .hh-fresh,
  .hh-rail-title,
  .hh-rails,
  .hh-legend,
  .hh-cards,
  .hh-prices,
  .hh-foot{display:none!important}
  .hh-title{
    font-size:clamp(22px,6vw,26px)!important;
    line-height:1.04!important;
    margin:0 0 6px!important;
  }
  .hh-root .hh-sub{
    font-size:14px!important;
    line-height:1.32!important;
    max-width:38ch;
    margin:0 0 9px!important;
  }
  /* Synthèse AHA : tout le texte lisible du premier écran >= 14 px. */
  .hh-now{
    gap:7px;
    padding:7px 9px;
    margin:0 0 10px;
  }
  .hh-now-name{font-size:15px}
  /* Chip + âge sur UNE ligne (avant : 3 lignes, âge seul en bas) : la place
     gagnée rend le bénéfice+prix visible sans pousser le secondaire hors pli. */
  .hh-now-chip{font-size:12px;padding:4px 7px}
  .hh-now-age{font-size:12px}
  .hh-hint{font-size:12.5px}
  .hh-acts{
    gap:2px;
    margin:0;
  }
  /* Compactage mesure 2026-12-23 : le hint (bénéfice+prix, garde
     home-hero-benefit-visible) etait coupe a 4/23 px dans le bandeau 40svh.
     Ces 4 economies le rendent ENTIER sans rien retirer. */
  .hh-root .hh-now{padding-top:3px;padding-bottom:3px;margin-bottom:6px}
  .hh-top{margin:0 -12px 4px}
  .hh-root .hh-go.gbtn{
    width:100%!important;
    max-width:none!important;
    min-height:46px;
    padding:9px 14px!important;
    font-size:15px!important;
    border-radius:12px!important;
    box-shadow:3px 3px 0 ${INK}!important;
  }
  /* Secondaire = doublon de la croix (même sortie carte, handleMap) : retiré
     du premier écran mobile pour que verdict daté + CTA + bénéfice+prix
     tiennent ENTIERS dans le bandeau 40svh (avant : secondaire coupé à
     bottom 374 pour un bandeau de 338, mesuré 390x844). Desktop le garde. */
  .hh-ghost{display:none!important}
}
@media (max-width: 640px) and (max-height: 650px){
  .hh-root{max-height:min(42svh,260px)}
  /* 360x640 mesure 2026-12-23 : le CTA etait entierement sous la limite (0 px
     visible). Le récit du Veilleur est le seul bloc retirable sans perdre le
     verdict, le CTA ni le bénéfice+prix. */
  .hh-root .hh-vivant{display:none}
  /* Le hint duplique le prix deja porte par le CTA : sur 640x360 de haut, le
     garder coupe en deux serait pire que le retirer (mesure : 8/23 px). */
  .hh-root .hh-hint{display:none}
  /* Très petit écran : le CTA Premium et la plage nommée restent ; le doublon
     de sortie (ghost) disparaît, la croix 44 px fait la même chose. */
  .hh-acts{gap:5px}
  .hh-root .hh-go.gbtn{min-height:44px;padding:7px 12px!important}
  .hh-ghost{display:none!important}
}
/* Écran court (ex. 360x640) : le panneau destination cède la place à la
   synthèse AHA (l'identité de la région reste dans le panneau, sous le bénéfice) pour
   que la plage nommée ET le CTA tiennent au premier écran sans scroll.
   Actif seulement quand la synthèse est rendue (.hh-aha) : ?aha=0 restaure
   exactement l'ancien bandeau. */
@media (max-width:640px) and (max-height:700px){
  .hh-aha .hh-hero-frame{display:none}
}
/* Desktop court (1280x720 mesure 2026-12-23) : le CTA et son sous-texte
   tombaient sous la limite 58svh (hint invisible, bouton coupe). Le panneau
   destination cede la place a la synthese AHA ; la region reste dans le
   panneau sous l'hero. ?aha=0 restaure l'ancien rendu. */
@media (min-width:641px) and (max-height:760px){
  .hh-aha .hh-hero-frame{display:none}
  .hh-root .hh-acts{row-gap:4px}
  /* Desktop court 1365x647 mesure 2026-12-23 19:28 -04 : les deux boutons
     coupes par le bord du bandeau 58svh (375 px). Meme soustraction que
     mobile : le recit remplace le sous-titre generique, recit et titre
     compactes. Verdict date, CTA prix et benefice entiers sans scroll. */
  .hh-vivant-on .hh-sub{display:none}
  .hh-root .hh-vivant{padding:4px 12px 6px;margin-bottom:6px}
  .hh-root .hh-vivant-eye{width:40px;height:auto}
  .hh-root .hh-title{font-size:30px;margin-bottom:4px}
  .hh-root .hh-top{margin-bottom:6px}
  .hh-root .hh-now{margin-bottom:6px}
}

/* ── LE VEILLEUR VIVANT (2026-12-23) ─────────────────────────────────────
   Récit animé journalier + saisonnier (demande fondateur : « pas animés,
   pas amusant »). État = âge réel de l'observation (lib veilleur-vivant,
   contrat daté 36 h), moment = horloge visiteur, chapitre = calendrier.
   Lisibilité d'abord (principes marketingmania transposés) : fond plein
   #FFF3D6, encre #0D0D0D (contraste > 12:1), phrase 14,5 px, sous-texte
   12,5 px en encre 0,82, une seule action (toucher = phrase suivante),
   aucun prix, aucun second CTA. Animations transform/opacity uniquement,
   zéro dépendance, zéro timer. Rollback : ?vivant=0. */
.hh-vivant{position:relative;display:flex;gap:11px;align-items:center;width:100%;text-align:left;background:#FFF3D6;color:${INK};border:2.5px solid ${INK};border-radius:14px;box-shadow:3px 3px 0 ${INK};padding:9px 12px 13px;margin:0 0 11px;font-family:inherit;cursor:pointer;overflow:hidden}
.hh-root .hh-vivant{font-family:inherit!important;border:2.5px solid ${INK}!important;border-radius:14px!important;box-shadow:3px 3px 0 ${INK}!important;color:${INK}!important;background:#FFF3D6!important;text-shadow:none!important}
.hh-vivant:active{transform:translate(1px,1px);box-shadow:2px 2px 0 ${INK}!important}
.hh-vivant:focus-visible{outline:3px solid #00786C;outline-offset:2px}
.hh-vivant-eye{flex:0 0 auto;animation:hh-bob 4.6s ease-in-out infinite}
@keyframes hh-bob{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-3px) rotate(1.5deg)}}
.hh-vivant-iris{transform-origin:26px 27px;animation:hh-blink 4.8s ease-in-out infinite}
@keyframes hh-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.08)}}
.hh-vivant-txt{flex:1 1 auto;min-width:0}
.hh-vivant-t{display:block;font-size:14.5px;font-weight:900;line-height:1.28;color:${INK}}
.hh-vivant-s{display:block;margin-top:2px;font-size:12.5px;font-weight:700;line-height:1.35;color:rgba(13,13,13,.82)}
.hh-vivant-wave{position:absolute;left:0;bottom:-3px;width:200%;height:12px;pointer-events:none;animation:hh-wave 7s linear infinite}
@keyframes hh-wave{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.hh-vivant-orb{position:absolute;top:7px;right:10px;width:15px;height:15px;border-radius:50%;border:2px solid ${INK};pointer-events:none}
.hh-vivant-orb.matin{background:#FFD23F;animation:hh-rise 5s ease-in-out infinite alternate}
.hh-vivant-orb.jour{background:#FFC72C;animation:hh-spin 14s linear infinite}
.hh-vivant-orb.soir{background:#FF8A4D;animation:hh-rise 6s ease-in-out infinite alternate-reverse}
.hh-vivant-orb.nuit{background:#155A5A;box-shadow:inset -4px 2px 0 #FDFCF7}
@keyframes hh-rise{from{transform:translateY(3px)}to{transform:translateY(-2px)}}
@keyframes hh-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
/* Entrée en cascade du bandeau (storytelling : les actes arrivaient en ordre).
   Supprimé : le héros doit être lisible au premier paint sans attendre .42s +
   animation-delay en cascade (LCP mobile/desktop). Les délais étaient :
   .05s/.11s/.17s/.23s/.29s sur les 6 premiers .hh-in. Rollback : restaurer
   animation:hh-in .42s + ces délais via ?heroanim=1 (non implémenté, git revert
   de ce commit suffit). */
/* Micro-interactions : flèche du CTA, vague des cartes. */
.hh-root .hh-go svg{animation:hh-nudge 2.4s ease-in-out infinite}
@keyframes hh-nudge{0%,100%{transform:translateX(0)}50%{transform:translateX(3px)}}
.hh-rail-card .frame-wave{animation:hh-drift 5.5s ease-in-out infinite alternate}
@keyframes hh-drift{from{transform:translateX(-7px)}to{transform:translateX(0)}}
/* Panneau destination : reflet qui traverse, comme le soleil sur l'eau. */
.hh-hero-frame::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;background:linear-gradient(105deg,transparent 42%,rgba(253,252,247,.38) 50%,transparent 58%);transform:translateX(-110%);animation:hh-sheen 6.5s ease-in-out infinite}
@keyframes hh-sheen{0%,55%{transform:translateX(-110%)}85%,100%{transform:translateX(110%)}}
@media (min-width:641px){
  /* Desktop état périmé : récit compacté (sous-texte masqué), CTA dans le bandeau. */
  .hh-root.hh-stale-on .hh-vivant-s{display:none}
}
@media (max-width:640px){
  /* Mobile 390 px : le récit REMPLACE le sous-titre générique (même hauteur
     de bandeau, CTA toujours au premier écran) — soustraction, pas empilement.
     En état périmé mobile, le bloc bénéfice+CTA prime : récit masqué. */
  .hh-vivant-on .hh-sub{display:none}
  .hh-root.hh-stale-on .hh-vivant{display:none}
  /* Compactage mesure 2026-12-23 : le hint (benefice+prix, garde
     home-hero-benefit-visible) etait coupe dans le bandeau 40svh. Ces
     economies le rendent ENTIER sans rien retirer. Regles ici (apres les
     bases) pour ne pas etre ecrasees par l'ordre de source. */
  .hh-vivant{padding:4px 10px 6px;margin-bottom:6px;gap:9px}
  .hh-vivant-t{font-size:14.5px}
  .hh-vivant-eye{width:44px;height:auto}
  .hh-vivant-orb,.hh-vivant-tap{display:none}
  .hh-vivant-on .hh-title{margin-bottom:2px!important}
  .hh-vivant-on .hh-now{margin-bottom:6px}
}
@media (prefers-reduced-motion:reduce){
  .hh-vivant-eye,.hh-vivant-iris,.hh-vivant-wave,.hh-vivant-orb,.hh-root .hh-go svg,.hh-rail-card .frame-wave,.hh-hero-frame::before{animation:none!important}
  .hh-inner>.hh-in{animation-delay:0s!important}
  .hh-vivant:active{transform:none!important}
}
`

const T = {
  fr: {
    /* Titre Anton : 4 mots maximum, un seul par écran. */
    title: "Sache où te baigner",
    sub: "Le Veilleur lit la mer avant toi : satellite + prévision 7 jours, plage par plage, toujours datés.",
    cta: "Voir mes 7 jours · 7,99 €",
    staleTitle: "Observation en retard — être alerté dès la prochaine mesure",
    datedTitle: age => `Dernière mesure satellite ${age} — verdict daté, pas en retard`,
    staleSub: "Le pass ne crée pas de verdict actuel : prévision 7 jours + alerte dès la prochaine mesure publiée.",
    staleCta: "Être alerté dès la prochaine mesure — dès 7,99 € (7 j)",
    ctaSub: "Alerte la veille · Prévision 7 j · dès 7,99 € (7 j)",
    prices: "7,99 € (7 j) · 14,99 € (30 j) · 24,99 € (saison)",
    mapCta: "Voir l'état des plages →",
    measured: "mesuré",
    aged: "daté",
    estimated: "estimé",
    datedScore: "score daté",
    scoreWord: "indice",
    railCleanestToday: "Les plus propres aujourd'hui",
    railCleanestLast: "Les plus propres à la dernière mesure",
    railAvoidToday: "À éviter aujourd'hui",
    railAvoidLast: "À éviter à la dernière mesure",
    seeBeach: "Voir la fiche",
    bestToday: "La mieux notée aujourd’hui",
    bestLast: "La mieux notée à la dernière mesure",
    ageUnknown: "âge inconnu",
    legendTitle: "Comment lire la carte",
    legend: [
      { k: "clean", key: "Propre", desc: "L'eau est dégagée : tu peux y aller." },
      { k: "moderate", key: "Modéré", desc: "Présence possible : on te dit ce que dit la mesure." },
      { k: "avoid", key: "À éviter", desc: "Trop d'algues : reste au sable ou change de plage." },
    ],
    values: [
      { icon: "satellite", title: "Observation satellite réelle", desc: "Pas de prédiction au doigt mouillé. On mesure, on te dit la vérité." },
      { icon: "cal7", title: "Prévision 7 jours", desc: "Sache si ta plage sera propre demain, après-demain, et toute la semaine." },
      { icon: "bell", title: "Alerte avant que ça bascule", desc: "On te prévient le matin même si le statut change. Tu ne rates rien." },
    ],
    close: "Fermer",
    links: ["Notre méthode", "Comment ça marche"],
    followed: "plages suivies par satellite",
    cleanCount: (c, n, dc, dn, estimated) => estimated > 0 && dn > 0 ? `${dc}/${dn} lectures directes propres · ${c}/${n} estimées propres` : estimated > 0 ? `${c}/${n} estimées propres` : `${c}/${n} plages propres`,
    cleanCountDated: (c, n, dc, dn, estimated) => estimated > 0 && dn > 0 ? `${dc}/${dn} lectures directes propres à la dernière mesure · ${c}/${n} estimées propres` : estimated > 0 ? `${c}/${n} estimées propres à la dernière mesure` : `${c}/${n} plages propres à la dernière mesure`,
    algae: a => a == null ? "algues satellite : —" : a < 0.15 ? "algues satellite : faible" : a < 0.40 ? "algues satellite : modérée" : "algues satellite : forte",
    swimScore: "score baignade",
    allCleanPain: "Tout est propre à la dernière mesure — mais un banc peut arriver demain. Prévision 7 j + alerte la veille si ça bascule.",
    offres: "Offres",
    share: "Partager",
    shareCopied: "Lien copié",
    brand: "Le Veilleur",
    brandSub: "Sargasses",
    vivantTap: "touche le Veilleur",
    vivantAria: "Le Veilleur raconte : toucher pour la suite",
  },
  en: {
    title: "Know where to swim",
    sub: "The Watcher reads the sea before you: satellite + 7-day forecast, beach by beach, always dated.",
    cta: "See my 7 days · $8.99",
    staleTitle: "Observation delayed — get alerted at the next reading",
    datedTitle: age => `Last satellite reading ${age} — dated verdict, not delayed`,
    staleSub: "A pass doesn't create a current verdict: 7-day forecast + alert as soon as the next reading is published.",
    staleCta: "Get alerted at the next reading — from $8.99 (7 d)",
    ctaSub: "Alert the day before · 7-day forecast · from $8.99 (7 d)",
    prices: "$8.99 (7 d) · $16.99 (30 d) · $27.99 (season)",
    mapCta: "See beach status →",
    measured: "measured",
    aged: "dated",
    estimated: "estimated",
    datedScore: "dated score",
    scoreWord: "index",
    railCleanestToday: "Cleanest today",
    railCleanestLast: "Cleanest at last measurement",
    railAvoidToday: "Avoid today",
    railAvoidLast: "Avoid at last measurement",
    seeBeach: "See beach",
    bestToday: "Top-rated today",
    bestLast: "Top-rated at last measurement",
    ageUnknown: "age unknown",
    legendTitle: "How to read the map",
    legend: [
      { k: "clean", key: "Clean", desc: "The water is clear: you can go." },
      { k: "moderate", key: "Moderate", desc: "Possible presence: we tell you what the measurement says." },
      { k: "avoid", key: "Avoid", desc: "Too much seaweed: stay on the sand or switch beaches." },
    ],
    values: [
      { icon: "satellite", title: "Real satellite observation", desc: "No finger-in-the-wind predictions. We measure, we tell you the truth." },
      { icon: "cal7", title: "7-day forecast", desc: "Know if your beach will be clean tomorrow, the day after, and all week." },
      { icon: "bell", title: "Alert before it turns", desc: "We warn you the same morning if the status changes. You miss nothing." },
    ],
    close: "Close",
    links: ["Our method", "How it works"],
    followed: "beaches monitored by satellite",
    cleanCount: (c, n, dc, dn, estimated) => estimated > 0 && dn > 0 ? `${dc}/${dn} direct readings clean · ${c}/${n} estimated clean` : estimated > 0 ? `${c}/${n} estimated clean` : `${c}/${n} clean beaches`,
    cleanCountDated: (c, n, dc, dn, estimated) => estimated > 0 && dn > 0 ? `${dc}/${dn} direct readings clean at the last reading · ${c}/${n} estimated clean` : estimated > 0 ? `${c}/${n} estimated clean at the last reading` : `${c}/${n} clean beaches at the last reading`,
    algae: a => a == null ? "satellite algae: —" : a < 0.15 ? "satellite algae: low" : a < 0.40 ? "satellite algae: moderate" : "satellite algae: high",
    swimScore: "swim score",
    allCleanPain: "Everything is clean at the last reading — but a raft can arrive tomorrow. 7-day forecast + day-before alert if it turns.",
    offres: "Offers",
    share: "Share",
    shareCopied: "Link copied",
    brand: "The Watcher",
    brandSub: "Sargassum",
    vivantTap: "tap the Watcher",
    vivantAria: "The Watcher tells a story: tap for more",
  },
  es: {
    title: "Sabe dónde bañarte",
    sub: "El Vigía lee el mar antes que tú: satélite + pronóstico de 7 días, playa por playa, siempre con fecha.",
    cta: "Ver mis 7 días · $8.99",
    staleTitle: "Observación atrasada — recibe la alerta en la próxima medición",
    datedTitle: age => `Última medición satelital ${age} — veredicto fechado, sin retraso`,
    staleSub: "El pase no crea un veredicto actual: pronóstico de 7 días + alerta en cuanto se publique la próxima medición.",
    staleCta: "Recibir la alerta en la próxima medición — desde $8.99 (7 d)",
    ctaSub: "Alerta la víspera · Pronóstico 7 d · desde $8.99 (7 d)",
    prices: "$8.99 (7 d) · $16.99 (30 d) · $27.99 (temporada)",
    mapCta: "Ver estado de las playas →",
    measured: "medido",
    aged: "fechado",
    estimated: "estimado",
    datedScore: "puntaje fechado",
    scoreWord: "índice",
    railCleanestToday: "Las más limpias hoy",
    railCleanestLast: "Las más limpias en la última medición",
    railAvoidToday: "Evitar hoy",
    railAvoidLast: "Evitar en la última medición",
    seeBeach: "Ver ficha",
    bestToday: "La mejor valorada hoy",
    bestLast: "La mejor valorada en la última medición",
    ageUnknown: "antigüedad desconocida",
    legendTitle: "Cómo leer el mapa",
    legend: [
      { k: "clean", key: "Limpia", desc: "El agua está despejada: puedes ir." },
      { k: "moderate", key: "Moderada", desc: "Presencia posible: te decimos lo que dice la medición." },
      { k: "avoid", key: "Evitar", desc: "Demasiada alga: quédate en la arena o cambia de playa." },
    ],
    values: [
      { icon: "satellite", title: "Observación satelital real", desc: "Sin predicciones al dedo. Medimos, te decimos la verdad." },
      { icon: "cal7", title: "Pronóstico 7 días", desc: "Sabe si tu playa estará limpia mañana, pasado y toda la semana." },
      { icon: "bell", title: "Alerta antes de que cambie", desc: "Te avisamos la misma mañana si el estado cambia. No te pierdes nada." },
    ],
    close: "Cerrar",
    links: ["Nuestro método", "Cómo funciona"],
    followed: "playas monitoreadas por satélite",
    cleanCount: (c, n, dc, dn, estimated) => estimated > 0 && dn > 0 ? `${dc}/${dn} lecturas directas limpias · ${c}/${n} estimadas limpias` : estimated > 0 ? `${c}/${n} estimadas limpias` : `${c}/${n} playas limpias`,
    cleanCountDated: (c, n, dc, dn, estimated) => estimated > 0 && dn > 0 ? `${dc}/${dn} lecturas directas limpias en la última medición · ${c}/${n} estimadas limpias` : estimated > 0 ? `${c}/${n} estimadas limpias en la última medición` : `${c}/${n} playas limpias en la última medición`,
    algae: a => a == null ? "algas satélite: —" : a < 0.15 ? "algas satélite: baja" : a < 0.40 ? "algas satélite: moderada" : "algas satélite: alta",
    swimScore: "puntaje de baño",
    allCleanPain: "Todo limpio en la última medición — pero un banco puede llegar mañana. Pronóstico 7 días + alerta la víspera si cambia.",
    offres: "Ofertas",
    share: "Compartir",
    shareCopied: "Enlace copiado",
    brand: "El Vigía",
    brandSub: "Sargazo",
    vivantTap: "toca al Vigía",
    vivantAria: "El Vigía cuenta: toca para seguir",
  },
}

/* Identité de destination — source de vérité : regions/*.json (même `name` et
   `country`). NE PAS écrire « Martinique » en repli : l'ancien ternaire
   `island === "gp" ? "Guadeloupe" : "Martinique"` affichait MARTINIQUE sur
   Miami, Punta Cana, Cancún et Tulum (audit navigateur 2026-12-07). Toute
   île inconnue retombe sur son identifiant brut (jamais sur une autre
   destination). Verrou : tests/unit/home-hero-v2-identity.test.cjs compare
   cette table aux regions/*.json à chaque run. */
const REGION_LABELS = {
  mq: { name: "Martinique", country: "France (DROM)" },
  gp: { name: "Guadeloupe", country: "France (DROM)" },
  florida: { name: "Florida", country: "United States" },
  puntacana: { name: "Punta Cana", country: "Dominican Republic" },
  rivieramaya: { name: "Riviera Maya", country: "Mexico" },
  tulum: { name: "Tulum", country: "Mexico" },
}

/* Lien « Comment ça marche / How it works / Cómo funciona » du pied de hero :
   /previsions/ n'existe que sur MQ/GP (404 prouvé live 2026-12-22 sur Miami,
   Punta Cana, Cancún, Tulum). Chaque région pointe vers sa page prévisions
   réelle (200 vérifié sur les 6 domaines le même jour, même table que
   REGIONAL_FORECAST_PATHS dans Sargasses_PROD.jsx). Verrou :
   tests/unit/previsions-hero-regional-paths.test.cjs. */
const FORECAST_PATHS = {
  mq: "/previsions/",
  gp: "/previsions/",
  florida: "/sargassum-forecast/",
  puntacana: "/sargassum-forecast/",
  rivieramaya: "/pronostico-sargazo/",
  tulum: "/pronostico-sargazo-tulum/",
}

/* Pictos SVG maison : mono-trait, contour encre 2,5 px. Jamais d'emoji OS. */
const GLYPH = {
  satellite: `<path d="M9 9h6v6H9z"/><path d="M7.4 9.6 5 7.2M16.6 14.4l2.4 2.4"/><rect x="1.8" y="2.4" width="5" height="3.4" rx=".8" transform="rotate(45 4.3 4.1)"/><rect x="17.2" y="17.2" width="5" height="3.4" rx=".8" transform="rotate(45 19.7 18.9)"/><path d="M14.4 7.6c1.5-1.5 4.3-1.3 5.6 0" stroke="#FFC72C"/><path d="M15.8 5.6c2.2-2 5.6-1.8 7.1 0" stroke="#FFC72C" opacity=".55" transform="translate(-2.4 .8)"/>`,
  cal7: `<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.6h17M8 3.2v3.4M16 3.2v3.4"/><path d="M10.6 7h7.8l-5.4 10" stroke="#FFC72C"/>`,
  bell: `<path d="M6 16.4v-4.9a6 6 0 0 1 12 0v4.9l1.6 2.2H4.4z"/><path d="M10 21a2.2 2.2 0 0 0 4 0" stroke="#FFC72C"/>`,
  arrow: `<path d="M5 12h13M12.5 6.5 19 12l-6.5 5.5"/>`,
  close: `<path d="M5 5l14 14M19 5 5 19"/>`,
  share: `<circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="5.5" r="2.6"/><circle cx="17.5" cy="18.5" r="2.6"/><path d="M8.3 10.8l6.9-4M8.3 13.2l6.9 4"/>`,
}

function Glyph({ name, size = 20, color = INK, className, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} style={style}
      dangerouslySetInnerHTML={{ __html: GLYPH[name] || "" }} />
  )
}

/* Carte plage du hero. La CSS promettait déjà hover/active (la carte « bouge »
   au doigt) mais l'<article> n'avait AUCUN handler ni rôle : tap mort.
   Maintenant : cible tactile réelle (role=button + clavier) qui ouvre la fiche
   de la plage, exactement comme un pin de la carte. */
function HeroBeachCard({ beach: b, regionName, badge, onOpen, dated = false, lang = "fr", t = T.fr }) {
  // Interpolation IDW entre sentinelles ≠ lecture directe du rivage : le chip
  // le dit (« estimé ») et l'aria-label aussi — jamais un verdict muet.
  const estimated = b._src === "interpolated"
  const open = () => { onOpen && onOpen(b) }
  return (
    <article className="hh-rail-card" role="button" tabIndex={0}
      aria-label={`${b.name} · ${statusChip(b.status, lang)}${estimated ? ` · ${t.estimated}` : ""}${b.score != null ? ` · ${Math.round(b.score)}/100` : ""}`}
      onClick={open}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open() } }}>
      {badge && <div className="badge-n1">{badge}</div>}
      <div className="frame" aria-hidden="true">
        <span className="frame-score">{b.score != null ? Math.round(b.score) : "—"}<small>/100</small></span>
        <span className="frame-cap"><span className="frame-dot" style={{ background: STATUS[b.status] || STATUS.avoid }} />{dated ? t.datedScore : t.scoreWord}</span>
        <svg className="frame-wave" viewBox="0 0 180 16" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 Q 22 2 45 10 T 90 10 T 135 10 T 180 10 V16 H0 Z" fill="rgba(13,13,13,.16)" /></svg>
      </div>
      <div className="info">
        <div className="name">{b.name}</div>
        <div className="commune">{b.commune} · {regionName}</div>
        <div className={`chip ${b.status}${dated ? " aged" : ""}`}>{statusChip(b.status, lang)}{estimated ? ` · ${t.estimated}` : ""}{dated ? ` · ${t.aged}` : ""}</div>
        <div className="meta"><b>{t.algae(typeof b.afai === "number" ? b.afai : null)}</b> · <b>{dated ? `${t.datedScore} ` : `${t.swimScore} `}{Math.round(b.score)}/100</b></div>
      </div>
    </article>
  )
}

export default function HomeHeroV2({ lang, sargData, island, beachCount, beaches, onPremium, onShowMap, onOpenBeach, track, isPremium = false }) {
  const t = T[lang] || T.fr
  const l = lang === "en" ? "en" : lang === "es" ? "es" : "fr"
  // Nom + pays de la destination RÉELLE (prop `island`), jamais un repli Martinique.
  const regionLabel = REGION_LABELS[island] || { name: String(island || "").toUpperCase(), country: "" }
  const regionName = regionLabel.name
  const regionCountry = regionLabel.country
  // Nombre de plages suivies (prop parent = allBeaches de l'île) ; 0 = données
  // pas encore chargées → on masque le compteur plutôt que d'afficher « 0 ».
  const nBeaches = Number.isFinite(beachCount) && beachCount > 0 ? beachCount : 0

  // Track impression (once per mount)
  useEffect(() => {
    try { track && track("sg_home_hero_view", { variant: "hero" }) } catch (_) {}
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  // ACCESSIBILITÉ — depuis l'arbitrage BUG-2026-021 « voie 2 » (2026-12-02), le
  // hero n'est plus un écran plein : c'est un BANDEAU en haut de l'écran et la
  // carte reste montée, visible ET interactive autour de lui. « Neutraliser
  // tout ce qui est sous le hero » (ancienne règle au z-index) rendrait donc
  // des zones VISIBILES inutilisables au clavier (WCAG 2.4.7 — focus obscurci)
  // et mentirait à l'utilisateur voyant la carte sans pouvoir la toucher.
  // Nouvelle règle, géométrique et vérifiable : on neutralise (inert +
  // aria-hidden) UNIQUEMENT les enfants de .sg-screen-1-hero ENTIÈREMENT
  // couverts par le bandeau (les 4 bords dans son rect, tolérance 8 px).
  // Sont volontairement ÉPARGNÉS : la bannière cookies (1600, obligation
  // légale, doit rester cliquable) et la Fab thème (99998), jamais couvertes.
  // Restauration STRICTE au démontage (on ne retire que ce qu'on a posé).
  useEffect(() => {
    const touched = []
    try {
      const host = document.querySelector(".sg-screen-1-hero")
      const me = document.querySelector(".hh-root")
      if (host && me) {
        const band = me.getBoundingClientRect()
        for (const child of host.children) {
          if (child === me || me.contains(child)) continue
          const r = child.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          const covered = r.top >= band.top - 8 && r.bottom <= band.bottom + 8
            && r.left >= band.left - 8 && r.right <= band.right + 8
          if (!covered) continue // hors bandeau : il reste utilisable
          touched.push({
            el: child,
            hadInert: child.hasAttribute("inert"),
            hadHidden: child.getAttribute("aria-hidden"),
          })
          try { child.setAttribute("inert", "") } catch (_) {}
          child.setAttribute("aria-hidden", "true")
        }
      }
    } catch (_) {}
    return () => {
      for (const rec of touched) {
        try { if (!rec.hadInert) rec.el.removeAttribute("inert") } catch (_) {}
        try {
          if (rec.hadHidden === null) rec.el.removeAttribute("aria-hidden")
          else rec.el.setAttribute("aria-hidden", rec.hadHidden)
        } catch (_) {}
      }
    }
  }, [])

  // Fraîcheur HONNÊTE : lib existante, fail-closed (jamais de date inventée).
  const freshLabel = lcLastObservationLabel(sargData, l)

  // Plages de l'île triées par score (N°1 en tête) — liste `allBeaches` déjà
  // mappée du parent (prop `beaches`), jamais une re-jointure locale d'ids.
  const ranked = useMemo(() => rankBeachesForHero(beaches), [beaches])
  // Fraîcheur du verdict : MÊME prédicat que la carte (source unique). En état
  // daté (12–36 h ou plus), les rangées restent visibles mais qualifiées d'un
  // âge réel : jamais un statut périmé présenté comme actuel.
  const [decisionAvailable, , wmSatLbl, wmSatAge] = worldMapFreshness(sargData?.source, sargData?.erddapTimestamp, l)
  const avoidList = useMemo(() => ranked.filter(b => b.status === "avoid").slice(0, 2), [ranked])
  // Compteur premier écran « va ici maintenant » : plages propres / total RÉEL
  // (statuts de la même liste que les cartes, jamais un total inventé).
  // Hors fenêtre de décision, le libellé dit « à la dernière mesure ».
  const cleanTotal = ranked.length
  const cleanCount = useMemo(() => ranked.filter(b => b.status === "clean").length, [ranked])
  // Cohérence accueil ↔ /plages/ : le hub statique ne publie que les lectures
  // satellite DIRECTES (sentinelles), l'app interpole les autres plages.
  // Le compteur hero distingue donc direct vs estimé au lieu d'affirmer
  // « 53/53 propres » sans provenance pendant que /plages/ dit « à vérifier ».
  const directTotal = useMemo(() => ranked.filter(b => b._src === "live").length, [ranked])
  const directClean = useMemo(() => ranked.filter(b => b._src === "live" && b.status === "clean").length, [ranked])
  const estimatedTotal = useMemo(() => ranked.filter(b => b._src === "interpolated").length, [ranked])

  // SYNTHÈSE AHA (SARG-AHA-FOR-ALL-20261214-01) : la plage la mieux notée de
  // l'île, son état et l'âge RÉEL de l'observation, visibles au premier écran
  // SANS scroll (au-dessus du CTA). Rollback ?aha=0 : la synthèse disparaît et
  // le bandeau destination revient (les règles de hauteur sont sous .hh-aha).
  const ahaOn = useMemo(() => {
    try { return typeof window === "undefined" || new URLSearchParams(window.location.search).get("aha") !== "0" } catch (_) { return true }
  }, [])
  // Âge : libellé partagé (erddapTimestamp), jamais dataAgeMinutes. "···" =
  // source non live => libellé honnête de la lib ("âge inconnu", fail-closed).
  const bestAge = wmSatAge && wmSatAge !== "···" ? wmSatAge : formatFreshnessAge(sargData?.erddapTimestamp, l)
  const best = useMemo(() => heroBestBeach(ranked[0], decisionAvailable, bestAge), [ranked, decisionAvailable, bestAge])
  const beachPhoto = best ? resolveBeachPhotoSet(best.id, beachImageMap) : null

  const handleCta = () => {
    try { track && track("sg_home_hero_cta_click", { section: "hero" }) } catch (_) {}
    onPremium && onPremium("home_hero_v2")
  }
  // S2 — offre périmée dans le hero (baseline 2026-12-19 : map_stale_offer =
  // 75 % des ouvertures paywall, modal→CTA 0,45 % ; la carte stale de la
  // carte monde est recouverte par ce bandeau sur mobile). Même source
  // `map_stale_offer` que la carte WorldMapView pour garder le taux
  // comparable à J+7 ; `surface:"hero"` distingue l'entrée. Rollback
  // ?herostale=0 : bloc + libellé CTA historiques restaurés.
  const heroStaleOff = useMemo(() => {
    try { return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("herostale") === "0" } catch (_) { return false }
  }, [])
  const satAgeH0 = satelliteAgeHours(sargData, Date.now())
  const showStaleOffer = !decisionAvailable && !(satAgeH0 != null && satAgeH0 >= 12 && satAgeH0 < 36) && !isPremium && !heroStaleOff
  // QA 2026-12-21 : 12-36 h = fenêtre DATÉE neutre du contrat fraîcheur
  // (format-freshness) ; « en retard » seulement >=36 h ou âge inconnu.
  // La cadence satellite quotidienne met l'observation à 12-13 h chaque
  // soir : l'ancien libellé affichait « périmé » en fonctionnement normal.
  const satAgeH = satelliteAgeHours(sargData, Date.now())
  const datedWindow = satAgeH != null && satAgeH >= 12 && satAgeH < 36
  const handleStaleCta = () => {
    try { track && track("sg_map_stale_offer_cta", { island, surface: "hero" }) } catch (_) {}
    onPremium && onPremium("map_stale_offer")
  }
  const handleMap = () => {
    try { track && track("sg_home_hero_map_click", {}) } catch (_) {}
    onShowMap && onShowMap()
  }
  // Partage daté accueil mobile (revue 2026-12-22 : aucun bouton partage
  // trouvé sur l'accueil mobile MQ/Miami/Tulum). Texte = région réelle +
  // libellé d'observation réel (freshLabel, fail-closed : jamais une date
  // inventée, jamais « en direct »). UTM share pour la lecture KPI J+7.
  const [shareCopied, setShareCopied] = useState(false)
  const handleShare = async () => {
    const url = `${window.location.origin}/?utm_source=share&utm_medium=home_hero&utm_campaign=dated_verdict`
    const text = `${regionName} — ${freshLabel}`
    try {
      if (navigator.share) {
        try { track && track("sg_share", { source: "home_hero", method: "native" }) } catch (_) {}
        await navigator.share({ title: text, text, url })
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(`${text} ${url}`)
        try { track && track("sg_share", { source: "home_hero", method: "clipboard" }) } catch (_) {}
        setShareCopied(true)
        setTimeout(() => setShareCopied(false), 2500)
      }
    } catch (_) {}
  }
  // LE VEILLEUR VIVANT : récit animé journalier/saisonnier, état = âge réel
  // de l'observation (satAgeH, même source que le bloc daté). Rollback ?vivant=0.
  const vivantOn = useMemo(() => {
    try { return typeof window === "undefined" || new URLSearchParams(window.location.search).get("vivant") !== "0" } catch (_) { return true }
  }, [])
  const scene = useMemo(() => vivantScene({ ageH: satAgeH, now: new Date(), lang: l }), [satAgeH, l])
  const [phraseIdx, setPhraseIdx] = useState(0)
  const handleVivant = () => {
    try { track && track("sg_vivant_tap", { state: scene.state, moment: scene.moment, chapter: scene.chapter }) } catch (_) {}
    setPhraseIdx(i => i + 1)
  }
  // Fermer le hero = revenir à la carte (même sortie que le CTA secondaire).
  const handleDismiss = handleMap

  return (
    <div className={"hh-root" + (ahaOn ? " hh-aha" : "") + (showStaleOffer ? " hh-stale-on" : "") + (vivantOn ? " hh-vivant-on" : "")}>
      <style>{HH_CSS}</style>
      <div className="hh-bg" aria-hidden="true" />

      <div className="hh-inner">
        <header className="hh-top hh-in">
          <div>
            <div className="hh-brand">{t.brand}</div>
            <div className="hh-brand-sub">{t.brandSub}</div>
          </div>
          <div className="hh-top-right">
            {/* Partage daté mobile : en-tête, visible au premier écran.
                Dans .hh-acts il tombait sous le pli du bandeau 338 px
                (mesuré live y=467 pour un bandeau fini à ~465). Front B
                2026-12-23 : le tampon région a disparu (nom répété 3 fois
                avant le bénéfice) ; la région vit une fois, dans le panneau
                destination sous le bénéfice. */}
            <button className="hh-share" onClick={handleShare} aria-label={shareCopied ? t.shareCopied : t.share} title={shareCopied ? t.shareCopied : t.share}>
              <Glyph name="share" size={18} />
            </button>
            <a href="/offres/" className="hh-offres" style={{color:INK, textDecoration:"none", borderBottom:"1.5px solid rgba(13,13,13,.45)", display:"inline-flex", alignItems:"center", minHeight:"44px", padding:"0 6px", fontWeight:600}}>{t.offres}</a>
            <button className="hh-close" onClick={handleDismiss} aria-label={t.close}>
              <Glyph name="close" size={16} />
            </button>
          </div>
        </header>

        {/* Bénéfice d'abord (front B 2026-12-23) : avant, « MARTINIQUE »
            s'affichait 3 fois (tampon, badge, panneau) avant « Sache où te
            baigner ». Le titre + bénéfice ouvrent, la destination suit une
            seule fois. <h2> et NON <h1> : la home ne rend qu'UN SEUL <h1>
            (le sr-only SEO de Sargasses_PROD). */}
        <h2 className="hh-title hh-in">{t.title}</h2>
        <p className="hh-sub hh-in" data-testid={cleanTotal > 0 && cleanCount === cleanTotal ? "hh-all-clean-pain" : undefined}>{cleanTotal > 0 && cleanCount === cleanTotal ? t.allCleanPain : t.sub}</p>

        {/* Panneau destination (cadre teal + halftone, pas d'image : les
            médias scene-atlas ne sont pas déployés — cf. en-tête #1602).
            Contenu RÉEL, une seule fois : nom de la destination, pays,
            nombre de plages suivies. Cadre compact pour que le CTA reste
            entièrement visible dans le bandeau. */}
        <div className="hh-hero-frame hh-in">
          {beachPhoto && (
            <div className="hh-hero-photo">
              <picture>
                <source srcSet={beachPhoto.srcSet} type="image/webp" />
                <img className="hh-hero-photo-img" src={beachPhoto.src} alt={best.name} loading="lazy" decoding="async" />
              </picture>
            </div>
          )}
          <div className="hh-hero-halftone" aria-hidden="true" />
          <div className="hh-dest">
            <div className="hh-dest-name">{regionName}</div>
            <div className="hh-dest-sub" data-testid="hh-clean-count">{cleanTotal > 0 ? `${decisionAvailable ? t.cleanCount(cleanCount, cleanTotal, directClean, directTotal, estimatedTotal) : t.cleanCountDated(cleanCount, cleanTotal, directClean, directTotal, estimatedTotal)}` : nBeaches > 0 ? `${regionCountry} · ${nBeaches} ${t.followed}` : regionCountry}</div>
          </div>
        </div>

        {/* LE VEILLEUR VIVANT — récit du jour : œil qui cligne et flotte,
            vague qui dérive, orbe selon l'heure du visiteur. La phrase dit
            l'état RÉEL de la mesure (frais / daté / attente, contrat 36 h),
            le sous-texte le chapitre de saison. Toucher = phrase suivante.
            Aucun prix, aucun verdict inventé. Rollback ?vivant=0. */}
        {vivantOn && (
          <button className="hh-vivant hh-in" onClick={handleVivant} aria-label={t.vivantAria}>
            <svg className="hh-vivant-eye" width="52" height="48" viewBox="0 0 52 48" aria-hidden="true">
              <path d="M26 10 q2 -7 -2 -10" stroke="#0D0D0D" strokeWidth="3" fill="none" strokeLinecap="round" />
              <circle cx="23" cy="5" r="4" fill={scene.state === "frais" ? "#1EC8B0" : scene.state === "date" ? "#FFC72C" : "#E7E3D8"} stroke="#0D0D0D" strokeWidth="2" />
              <ellipse cx="26" cy="27" rx="21" ry="17" fill="#155A5A" stroke="#0D0D0D" strokeWidth="3" />
              <g className="hh-vivant-iris">
                <circle cx={26 + scene.pupil.x} cy={27 + scene.pupil.y} r="10.5" fill="#0D0D0D" />
                <circle cx={26 + scene.pupil.x} cy={27 + scene.pupil.y} r="6" fill="#34E0B0" />
                <circle cx={29 + scene.pupil.x} cy={23 + scene.pupil.y} r="2.2" fill="#FDFCF7" />
              </g>
            </svg>
            <span className="hh-vivant-txt">
              <span className="hh-vivant-t" aria-live="polite">{scene.phrases[phraseIdx % scene.phrases.length]}</span>
              <span className="hh-vivant-s">{scene.chapterLabel} · {scene.momentLabel}<span className="hh-vivant-tap"> · {t.vivantTap} ↻</span></span>
            </span>
            <span className={`hh-vivant-orb ${scene.moment}`} aria-hidden="true" />
            <svg className="hh-vivant-wave" viewBox="0 0 720 12" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 7 Q 45 1 90 7 T 180 7 T 270 7 T 360 7 T 450 7 T 540 7 T 630 7 T 720 7 V12 H0 Z" fill="rgba(21,90,90,.28)" />
            </svg>
          </button>
        )}

        {/* Synthèse AHA : une plage NOMMÉE, son état, l'âge réel de la mesure.
            Tap = même sortie que les cartes (fiche de la plage). Hors fenêtre
            12 h, l'âge est préfixé « mesuré » : jamais un verdict muet. */}
        {ahaOn && best && (
          <button className="hh-now hh-in" onClick={() => onOpenBeach && onOpenBeach(ranked[0])}
            aria-label={`${t.seeBeach} : ${best.name} · ${statusChip(best.status, l)}${best.estimated ? ` · ${t.estimated}` : ""} · ${best.current ? "" : t.measured + " "}${best.age || t.ageUnknown}`}>
            <span className="hh-now-eyebrow">{best.current ? t.bestToday : t.bestLast}</span>
            <span className="hh-now-name">{best.name}</span>
            {/* Hors fenêtre 12 h, le statut reste la dernière MESURE mais n'est
                plus un verdict actuel : puce neutre « daté », jamais le vert
                « propre » d'aujourd'hui (la carte, elle, ne publie aucun
                verdict actuel dans cet état). */}
            <span className={`hh-now-chip ${best.status}${best.current ? "" : " aged"}`}>
              {!best.current && <span className="hh-now-dot" style={{ background: STATUS[best.status] || STATUS.avoid }} aria-hidden="true" />}
              {statusChip(best.status, l)}{best.estimated ? ` · ${t.estimated}` : ""}{best.current ? "" : ` · ${t.aged}`}
            </span>
            <span className="hh-now-age">{best.current ? "" : t.measured + " "}{best.age || t.ageUnknown}</span>
          </button>
        )}

        {showStaleOffer && (
          <div className="hh-stale hh-in" data-testid="hh-stale-offer" role="status">
            <div className="hh-stale-t" data-testid="hh-stale-offer-title">{datedWindow ? t.datedTitle(bestAge) : t.staleTitle}</div>
            <div className="hh-stale-s" data-testid="hh-stale-offer-sub">{t.staleSub}</div>
          </div>
        )}

        <div className="hh-acts hh-in">
          <button className="gbtn hh-go" data-testid={showStaleOffer ? "hh-stale-offer-cta" : undefined} onClick={showStaleOffer ? handleStaleCta : handleCta}>
            {showStaleOffer ? t.staleCta : t.cta}
            <Glyph name="arrow" size={17} color={INK} style={{ marginLeft: 2 }} />
          </button>
          <p className="hh-hint">{t.ctaSub}</p>
          <button className="hh-ghost" onClick={handleMap}>{t.mapCta}</button>
        </div>

        <div className="hh-fresh hh-in">
          <span className="hh-pulse" aria-hidden="true" />
          <span>{freshLabel}</span>
        </div>

        {/* Acte 2 — Rangées horizontales de plages réelles (scroll mobile / grille desktop).
            Chaque carte est un bouton : tap → fiche de la plage (même sortie que la carte).
            En état daté, le titre porte l'âge réel (source carte) au lieu d'un verdict muet.
            Front B 2026-12-23 : le rail « Vos plages suivies » a disparu — il
            rendait EXACTEMENT les mêmes 4 cartes (ranked.slice(0,4)) que
            « N°1 Les plus propres », sous un libellé qui promettait un suivi
            personnel inexistant. Un seul classement, honnête. */}
        {ranked.length > 0 && (
          <>
            <section className="hh-rail-title hh-in">
              {decisionAvailable
                ? <><span className="n1">N°1</span> {t.railCleanestToday}</>
                : <><span className="n1">N°1</span> {t.railCleanestLast} <span className="hh-dated">{wmSatLbl} · {wmSatAge}</span></>}
            </section>
            <div className="hh-rails hh-in">
              {ranked.slice(0, 4).map((b, i) => (
                <HeroBeachCard key={`top-${b.id}`} beach={b} regionName={regionName}
                  badge={i === 0 ? "N°1" : null} onOpen={onOpenBeach} dated={!decisionAvailable} lang={l} t={t} />
              ))}
            </div>

            {avoidList.length > 0 && (
              <>
                <section className="hh-rail-title hh-in">
                  {decisionAvailable ? t.railAvoidToday : <>{t.railAvoidLast} <span className="hh-dated">{wmSatLbl} · {wmSatAge}</span></>}
                </section>
                <div className="hh-rails hh-in">
                  {avoidList.map((b) => (
                    <HeroBeachCard key={`avoid-${b.id}`} beach={b} regionName={regionName} onOpen={onOpenBeach} dated={!decisionAvailable} lang={l} t={t} />
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {/* A-HA : le code de lecture de la carte, AVANT la carte.
            Statuts trio sacrés (jamais d'or sur un statut). */}
        <section className="hh-legend hh-in">
          <p className="hh-legend-t">{t.legendTitle}</p>
          {t.legend.map((r) => (
            <div className="hh-chip" key={r.k}>
              <span className="hh-dot" style={{ background: STATUS[r.k] }} aria-hidden="true" />
              <div>
                <div className="hh-chip-k">{r.key}</div>
                <div className="hh-chip-d">{r.desc}</div>
              </div>
            </div>
          ))}
        </section>

        <section className="hh-cards hh-in">
          {t.values.map((v) => (
            <div className="hh-card" key={v.icon}>
              <Glyph name={v.icon} size={20} className="hh-card-ic" />
              <div>
                <div className="hh-card-t">{v.title}</div>
                <div className="hh-card-d">{v.desc}</div>
              </div>
            </div>
          ))}
        </section>

        <p className="hh-prices hh-in">{t.prices}</p>

        <div className="hh-foot hh-in">
          <a href="/offres/">{t.offres}</a>
          <span aria-hidden="true">·</span>
          <a href="/fiabilite/">{t.links[0]}</a>
          <span aria-hidden="true">·</span>
          <a href={FORECAST_PATHS[island] || "/previsions/"}>{t.links[1]}</a>
        </div>
      </div>
    </div>
  )
}