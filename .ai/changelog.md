## 2026-12-09 - coding_agent (OpenCode) · SG-P1-001 cycle 6 : champ cadence dans operationalSatelliteFreshness (PR #1706, merge sur main)

**Cohérence satellite_freshness / cadence-aware : `FAILED` conservé pour cadence structurelle.**

- `checkSatelliteFreshness` retourne `status: 'FAILED'` (pas `NOT_VERIFIED`) quand le SLA 900 min est dépassé en cadence structurelle (source 1×/jour, dernier libellé en ligne) — le vrai dépassement est reporté, jamais masqué.
- `satelliteCause` exige `satelliteCheck.status !== 'FAILED'` — maintenant cohérent avec le retour `FAILED` ; retourne `STRUCTURAL_CADENCE` quand cadence VERIFIED + public_stale VERIFIED.
- `classifyDomainStage` exclut `satellite_freshness` du blocage quand `cause === 'STRUCTURAL_CADENCE'` → `PRODUCTION_VERIFIED` (pas d'incident de déploiement).
- Tests de regression mis à jour : `post-deploy-satellite-freshness.test.cjs` (3 cas `NOT_VERIFIED` → `FAILED`), `post-deploy-publication-cadence.test.cjs` (ligne 34 rétablie `FAILED`).
- Gate de ship local : build exit 0, 32 fichiers de tests PASS / 0 fail, bundle SKIP (aucun fichier eager), ux-smoke 4 tokens OK.
- CI PR #1706 : test-frontend, perf, lighthouse-report, GitGuardian — tous verts sur le SHA exact. Merge sur main effectué.
- Issue #1701 fermée.

## 2026-12-07 - coding_agent (OpenCode) · SARG-8H-CONTINUOUS-GROWTH-20261206 O9 (captage) : le grid ERDDAP du jour n'existe pas à 15:55Z — cron 21:05Z ajouté (PR #1651, empilée sur #1650)

### DIAGNOSTIC MESURÉ (2026-12-07T15:55Z, 6 domaines)
- API prod ×6 : observation `2026-12-06T12:00:00Z`, âge **1675 min > SLA 900**, `dataAgeMinutes=1235` figé au fetch (dérive ensuite), `stale=false`.
- ERDDAP AOML direct (AFAI_7D + AFAI_1D) : dernier timestamp servi = **veille 12:00Z à 15:55Z** — lag de publication ≥ 4 h après l'horodatage nominal. Le run de 12:20 le manque par construction ; captage à 00:20 le lendemain (âge servi jusqu'à ~1800 min). Runs planifiés GitHub en retard de ~2 h observé.
- Affichage visiteur honnête vérifié au navigateur sur les 6 domaines (verdicts suspendus, date réelle, aucun « EN DIRECT ») ; gates/sentinel recalculent depuis `erddapTimestamp`.

### CORRECTIF
Cron `5 21 * * *` dans `data-refresh.yml` (+ alerte 5×/j) : capte le grid du jour en soirée UTC s'il est publié (âge ~545 min < SLA), sinon no-op gaté `BLOCKED_STALE_SOURCE` sans commit ni déploiement. SLA 900 et seuil 2160 inchangés ; le chemin metadata-only de l'issue #1117 reste à arbitrer (non contourné). Verrou contrat workflow (+ mutation). Reste : merge fondateur (HUMAN_GATE).
## 2026-12-08 - seo_agent (OpenCode) · branche agent/seo/sitemap-legal-html-20261208 · fix SEO sitemap 404 pages légales MQ/GP

**Fix SEO sitemap 404 : pages légales MQ/GP en .html (canonicals alignés).**

- Sitemap : 4 URLs légales passent de /slug à /slug.html dans vite.config.js pour matcher les fichiers réels sur disque (cgv et remboursement étaient 404 en prod — aucune règle .htaccess sur ces formes ; mentions-legales/confidentialite 301).
- Canonicals : 4 pages statiques publiques passent de /slug à /slug.html (cohérence sitemap ↔ canonical, plus de hop inutile).
- Test régression : tests/legal-canonical-sitemap.test.cjs mis à jour pour attendre .html.
- Gate de ship : build exit 0, bundle 208.1/210 Ko gzip, seo-sitemap-check 404s=0 (était 6 sur MQ+GP).
- Prix, paiement, checkout, emails : non touchés. Zone libre, non money-path, non réservée.

---

## 2026-12-07 - coding_agent (OpenCode) · SARG-8H-CONTINUOUS-GROWTH-20261206 O12 : même rail mort en mode contrôle — contrôles migrés (lazy), pill z710 masquée, stub mort supprimé (PR #1650, empilée sur #1649)

### MÊME CAUSE RACINE QUE H6, SURFACE CONTRÔLE
L'`ArchipelView` interne du mode contrôle (`Sargasses_PROD.jsx`, racine `fixed inset:0 zIndex:1006` fond opaque) enterrait le rail z700 : mesuré au navigateur (clics bloqués, carte guide `right:64` sur la bande haute). Son dock bas (Près de moi/Toutes/Veilleur) ne contenait ni cloche, ni compte, ni îles, ni langue, ni thème. La pill `nextSuggestion` (z710) était morte sous les deux cartes opaques.

### CORRECTIF
- `archipelLive` masque Header + recherche basse en mode contrôle (même rollback `?mapchrome=0` que H6).
- Contrôles rendus dans la chrome contrôle sous la carte guide (rangée mesurée à la capture, top 79px) : segment MQ/GP + cluster verre cloche/compte/thème/langue, `stopPropagation` anti-pan, gatés `rootMode && hors tour guidé`, thème masqué ≤360px.
- Extraction en chunk **lazy** `ArchipelChromeControls.jsx` +props factorisées `mapChromeProps` (un seul câblage monde+contrôle) : l'inline dépassait le budget eager (210,9 > 210 Ko mesuré) ; après extraction 209,9 Ko sans rogner de fonction.
- Pill z710 masquée sous les deux cartes. Suppression de `src/ArchipelView.jsx` (stub sans `return`, **jamais importé** — vérifié repo entier ; le mode contrôle rend l'ArchipelView interne).

### PREUVE APRÈS (navigateur réel, build MQ local)
Lazy chargé ×5 largeurs, `headerDisp=none`, segment (14,79) `MQ=true`, `overlaps=[]`, `overflowX=0`, 0 erreur JS ; clics réels thème/langue/GP OK, **compte → dialog « My access »** ; rollback restauré ; régression world OK. Gate : tests 239/239 (dist MQ ; `sitemap-guard` prouvé dépendant de l'état dist) · builds ×3 · budgets 209,9/209,7/209,1 ≤ 210 Ko · ux-smoke 4 tokens · verrous §9+§10 mutations testées. Reste : merge fondateur (HUMAN_GATE).

---

## 2026-12-07 - coding_agent (OpenCode) · SARG-8H-CONTINUOUS-GROWTH-20261206 H5/H6 : rail Header mort en mode world (P0) — contrôles migrés dans la chrome carte, pill fraîcheur dé-rognée (PR #1649, empilée sur #1648)

### DÉFAUT P0 MESURÉ EN PRODUCTION (6 domaines, clics réels Playwright, mobile 390 + desktop 1440)
La racine `WorldMapView` (`fixed`, `zIndex:1020`, fond opaque) se peint **par-dessus** les wrappers z700 du Header et de la recherche basse : les 8 contrôles du rail (Accueil, MQ, GP, pill fraîcheur Copernicus, cloche, compte, thème, langue) étaient **invisibles ET incliquables** — clics réels en timeout, `elementFromPoint` = éléments de la carte, 12/12 mesures (6 domaines × 2 viewports). Seuls cloche+compte avaient un doublon visible (`.sg-mapnav`, migration partielle documentée l.236 de `WorldMapView.jsx`) ; segment îles, langue et thème n'avaient **aucun** chemin alternatif (sondes `altIsland=[]`/`altLang=[]`). Bonus a11y : contrôles focusables invisibles au Tab.

### CAUSE RACINE
Migration ArchipelView → WorldMapView par défaut (`map_world=world`) : le shell continue de rendre sa chrome z700 (conçue pour ArchipelView) sous une carte opaque z1020 qui possède déjà la sienne. Le commentaire « hors rootMode le Header réel est visible au-dessus » est mort (`navWorld=true` constant ⇒ `rootMode` toujours vrai quand la carte est montée).

### CORRECTIF
- En mode world (`worldMapLive` = showArchipel + monde + hors view3d) : wrappers Header et recherche basse masqués (`display:none`), props transmises à `LazyWorldMapView` (mêmes handlers que le rail : île, langue, thème ; `langNext` = même formule que le rail), rendus gatés `rootMode && prop` dans la chrome carte : segment MQ/GP (44px, `aria-pressed`, track `sg_island_switch`, or actif re-forcé `.sg-mapisl` triple-classe car le skin `.sg-onink-scope` strippe le fond inline des boutons — trouvé à la capture), stickers thème/langue dans le cluster (thème masqué ≤360px : chevauchement mesuré à 320px).
- H5 conservé : pill `.sg-live` hors flux, doublon compte ≤360px, réserve 52px morte supprimée — effet visible dans les vues sans carte (portée énoncée honnêtement : H5 seul n'avait aucun effet visible en mode world).
- Rollback `?mapchrome=0` → état antérieur exact, vérifié au navigateur sur 3 régions.

### PREUVE APRÈS (navigateur réel, builds locaux MQ/FL/TUL, clics réels)
MQ 320/360/390/430/1440 : `headerDisp=none`, segment présent (`MQ=true`), `overlaps=[]`, `overflowX=0`, `h1=1`, 0 erreur JS ; clic GP → titre « Guadeloupe needs checking » ; clic langue EN→ES ; clic thème Dark→Light. FL : segment absent, langue ES→EN. TUL : segment absent, langue EN→ES. Gate : tests 239/239 · builds ×3 exit 0 · budgets 209,7/209,4/208,9 ≤ 210 Ko · ux-smoke 4 tokens · `git diff --check` exit 0 · verrous §8+§9 mutations testées. Reste : merge fondateur (HUMAN_GATE). Opportunité O12 ouverte : rail également mort en mode contrôle (ArchipelView interne fixed z1006 opaque) + pill `nextSuggestion` z710 sous la carte en mode world + stub mort `src/ArchipelView.jsx` jamais importé.

---

## 2026-12-07 - coding_agent (OpenCode) · SARG-8H-CONTINUOUS-GROWTH-20261206 H4 : 44 pages éditoriales SSR rendaient la HOME — l'article du `<noscript>` hors `#root` est monté (PR #1648, empilée sur #1647)

### DÉFAUT P0 MESURÉ EN PRODUCTION (6 domaines, 53 routes, Playwright Chromium 390×844 UA iPhone, réseau réel)
Chaque page éditoriale SSR livrée dans un `<noscript>` **hors `#root`** (`<article><h1>…</h1><p>…<a>…</h2>…</article>`, HTML sémantique, 4→85 liens internes, zéro image/SVG/`<style>`) était **invisible pour l'utilisateur JavaScript** : le bloc restait du texte brut, React remplaçait `#root` et montait la HOME.
**44/44 routes mesurées rendaient la coquille carte** (`rootTextLen` ≈ 1360–1490, `<h1>` = mot-clé régional type « Sargasses Martinique par satellite — carte et plages aujourd'hui ») alors que `document.title` était correct. Exemple mesuré : `/alertes/` → `renderedH1 = [home, Veilleur]`, `rootTextLen 1723`.

### CAUSE RACINE
`vite.config.js` (l.331-347, **VERROUILLÉ PR #1643**) remplace le premier `<noscript>` de l'index built par le `<noscript>` SSR régional. Pour les pages générées par `generateRegionSeoPages()`, ce bloc est écrit **hors `#root`** — position variable selon le build : fin de `<body>` en MQ/GP, **début de `<body>` avant `#root`** en régions EN/ES (mesuré : FL `dist/methodology/index.html`, noscript à 15078 < `#root` à 25498). Il survit donc à `createRoot` mais n'est jamais interprété. Aucun code applicatif ne le lisait : le contenu no-JS n'avait pas d'équivalent JS.

### CORRECTIF (shell uniquement, aucun fichier verrouillé)
- `SSR_EDITORIAL_ARTICLE` au scope module (comme `BEACH_PAGE_H1` de H2) : premier `<noscript>` hors `#root` (`!root.contains`) dont le `textContent` matche `/<h1[\s>]/`, parsé via `<template>` hors document (zéro effet de bord), monté **tel quel** → zéro copie inventée, JS == no-JS.
- `SSR_ART_ON` : kill-switch `?ssrart=0` (rollback immédiat, sans redeploy).
- `SSR_ARTICLE_FICHE_RE` : fiches (vraie UX SPA, feuille dans `#root`) et homes `^\/?(?:en|es)?\/?$` exclus → aucun doublon, mot-clé régional intact.
- Panneau `.sg-sr-art` styles inline scopés → **aucune modification de CSS ni de `vite.config.js`** ; fermeture ✕ 44×44.
- Le `<h1>` sr-only est sauté quand l'article est monté (un seul `<h1>` ajouté par page).
- **BUG PROPRE TROUVÉ AU NAVIGATEUR ET CORRIGÉ** : le ✕ était intercepté par `HEADER.hh-top` du hero (`elementFromPoint` → `BUTTON.hh-close`, `.hh-root` z-index **1425** vs lecteur 1050) → lecteur calé à **1460** (sous toasts 1480, bannière consentement 1500).

### PREUVE APRÈS (navigateur réel, builds locaux, mobile 390×844 UA iPhone + desktop 1440×900)
| Région | Mobile | Desktop |
|---|---|---|
| MQ | 15/15 OK | 17/18 (`/alertes/` = double `<h1>` NON-RÉGRESSION prouvée) |
| FL | 23/23 OK | 11/11 OK |
| TUL | 20/20 OK | 13/13 OK |

`overflowX=0`, **0 erreur JS** sur les 8 passes ; fermeture ✕ `hitIsSelfOrDesc:true` (retour carte, `rootLen` 13409–14883) ; hygiène du HTML injecté : **147 articles SSR inspectés, 0 `<script>`, 0 `on*`, 0 `<embed>`, 0 `javascript:`**. Pages honnêteté conservées telles quelles (FL « Weekly forecast unavailable in Florida », « Current beach status unavailable » ; TUL « Estado actual de playas no disponible »).

### Gate
tests 239/239 · builds ×3 (mq, florida, tulum) exit 0 · budgets gzip **209,1 / 208,9 / 208,3 Ko ≤ 210 Ko** · ux-smoke 4 tokens OK · `git diff --check` exit 0 · CI (workflow_dispatch, SHA head `e9963b8bc`) `test-frontend` ✓, `perf` ✓, `lighthouse-report` ✓.

### Limite documentée (NON-RÉGRESSION)
`/alertes/` rend 2 `<h1>` (article + panneau Veilleur `Sargasses_PROD.jsx` l.10825). Mesure **avant** = déjà 2 `<h1>` (home + Veilleur) → nombre identique, contenu du premier désormais correct. Capturé comme opportunité O8.

### RESTE
- Merge fondateur (HUMAN_GATE) — aucune fusion, aucun déploiement.
- Opportunités ouvertes : O8 (double `<h1>` Veilleur), O3 (cibles < 44 px sur 6 domaines), O6 (maillage interne homes EN/ES), O7 (pages `/en/*` `/es/*` du domaine MQ sans SSR éditorial), O9 (source observation stagnante, `erddapTimestamp` 2026-12-05T12:00Z > SLA 900 min — cause amont hors code).
- Aucun prix, paiement, source scientifique, secret ou seuil touché. Rollback : `?ssrart=0` (sans redeploy) / `git revert 87e82be69`.
## 2026-12-07 - coding_agent (OpenCode) · SARG-8H-CONTINUOUS-GROWTH-20261206 H3 : les HUBS rendaient le <h1> de la home — heading SSR réutilisé (PR #1647, empilée sur #1646)
## 2026-12-08 - coding_agent (OpenCode) · SARG-1117-CAPTURE-0105 Captage post-dépôt nocturne 01:05Z (data-refresh)

Ajout du cron `5 1 * * *` à `data-refresh.yml` : le dépôt AOML du grid labellé J-1 12:00Z tombe peu après 00:00Z (mesuré au run de 00:50Z du 2026-12-08) ; à 01:05 son âge est ~785 min < 900 — la fenêtre fraîche réelle du jour, que le fetch de 00:20 peut manquer selon l'heure exacte du dépôt. Sans nouveau grid, `verify-ftp-ready` refuse la publication (fail-closed inchangé, aucun assouplissement). Compatible avec #1651 (captage du soir) : union des crons au merge de la pile. Verrou `data-refresh-captage-cron` (mutation testée), suite 254/254. Détail : PR du cycle.

---

## 2026-12-08 - coding_agent (OpenCode) · SARG-UXDAILY-SUPABASE Source UX daily repointée sur le funnel Supabase

`stats.php` répond 404 sur les domaines (migration Cloudflare) : le cron trouvait le script mais aucune donnée (gel depuis 2026-08-05). `ux-daily` lit désormais `analytics_events` via le funnel existant (fenêtre 24 h glissante, sessions distinctes production, taux modal→CTA / CTA→redirect / redirect→conversion par région) ; les métriques heatmap (rage, dead-clicks, bored) n’existent pas côté Supabase et restent `null` explicites (ignorées par le diff, jamais inventées) ; le diff signale le changement de source au lieu de comparer des définitions différentes. Repli legacy conservé sans clé ; destinataire et fréquence du digest inchangés (≤1/jour, dédup existante). Preuve : unitaire 13 assertions (mutation testée), mock legacy inchangé, suite 253/253. Détail : PR du cycle.

---

## 2026-12-08 - coding_agent (OpenCode) · SARG-1117-METADATA (#1616) Double lecture concordante avant publication Pages code-only

`prepare-pages-code-only-payload` lit la réponse normale puis une cache-bustée (`_sg_verify`, `no-store`) ; signatures de données (hors `dataAgeMinutes`/`stale`) exigées identiques, sinon échec sans écriture ; la cache-bustée concordante sert de base au payload metadata-only. Test unitaire isolé (14 assertions, mutation testée) + double lecture live concordante MQ/Florida. Suite 252/252. Détail : PR du cycle.

---

## 2026-12-08 - coding_agent (OpenCode) · SARG-GATE-DATETIME-20261208 (#1688) Gate predeploy débloqué : jour ISO en attribut datetime, jamais affiché

Le gate exigeait avis + jour ISO dans le HTML préparé ; l'avis ne portait plus que la date formatée → builds bloqués hors SLA. `formatObservationHtml` enveloppe la date dans `<time datetime="ISO">` (visible inchangé, zéro ISO brut à l'écran) ; first-paint et offres basculent dessus, le texte brut reste l'API des tests. Preuve : gate `hasDay` false→true ×3 langues, rejouée bout-en-bout en local (build MQ + prepare-ftp + gate PASS `labeledStale=true`), suite 248/248. Détail : PR du cycle.

---

## 2026-12-06 - coding_agent (OpenCode) - SG-P1-DIVE-OBS-FRESHNESS-20261206 : la fiche en plongée datait sa fraîcheur de l'horloge du publish, pas de l'observation satellite - correctif + verrou + preuve navigateur MQ/GP

### SG-P1-DIVE-OBS-FRESHNESS-20261206 (cycle d'amélioration continue, hors issue existante)
- **Constat honnêteté (moat)** : variante plongée promue à 100 % des plages éligibles (`SGFD_ELIGIBLE`, ~20/136) et recouvrant la fiche SPA (`#sg-fiche-dive` z 1200 > `.bsc-sheet` z 1050, `.beatcopy.on{pointer-events:auto}` réactivant les événements) — l'utilisateur voit donc CETTE copie en premier. Or elle datait sa fraîcheur de `DATA.updatedAt` (horloge du build / du release), pas de l'observation satellite.
- **Cause racine prouvée (build local, vite preview :4173, 390 px, 2026-12-06 ~01:30Z)** : injection `__SG_BEACH__` = `updatedAt 2026-12-05T20:41:20.681Z` / `erddapTimestamp 2026-12-04T12:00:00Z` / `dataAgeMinutes 2253` / `stale true` ; rendu `MESURÉ AU SATELLITE · 5 DÉC. · PLAGE DES SALINES`, `PROPRE`, `BAIGNADE OK CE MATIN`, `SON SCORE DU MATIN`, `il y a 1 h` — pendant que la fiche SPA de la même page affichait `À VÉRIFIER · DERNIÈRE OBSERVATION SATELLITE IL Y A 38 H · PAS UNE CONFIRMATION ACTUELLE` + `Prévisions suspendues`. Aucune référence à `erddap*`/`stale` dans le moteur extrait (`erddap total=0`, `stale total=0`). Mécanisme amont : `prepare-pages-code-only-payload.cjs` → `refreshSatellitePayload(now)` régénère `updatedAt` au release gelé, `erddapTimestamp` restant celui du passage satellite. Même contradiction sur les 6 domaines (payloads partageant `erddapTimestamp` et `dataAgeMinutes`), GP publiant même `stale:false` sur une observation de 36 h.
- **Correctif** : `vite.config.js` lit `erddapTimestamp` / `dataAgeMinutes` / `stale` (typés, `null` = inconnu) dans `_heroLive` et les injecte dans `sgBeachData` ; `design/proto-plage-plongee.html` (+ régénération `scripts/build-fiche-dive.cjs` → `scripts/lib/fiche-dive-assets.cjs`) implémente `OBS_AGE`/`OBS_KNOWN`/`OBS_STALE` — **contrat identique à `src/observation-freshness.js`** : `âge = max(maintenant − erddapTimestamp, dataAgeMinutes publié)`, `périmé si stale===true OU âge > 900 min`, absent/invalide/futur → inconnu. Branche périmée : pastille `À VÉRIFIER` (ambre `#E8B23A`), verdict `À VÉRIFIER, PAS ACTUEL`, eyebrow `OBSERVATION TROP ANCIENNE · IL Y A 38 H · PLAGE DES SALINES`, soupir `Dernière mesure satellite : il y a 38 h. Le verdict du jour est suspendu — ce n'est pas une confirmation actuelle.`, titre score `SON SCORE DE LA DERNIÈRE MESURE`, fraîcheur `il y a 38 h (périmée)` (pastille + pied de page). Branche fraîche : comportement d'origine intact (`PROPRE`, `BAIGNADE OK CE MATIN`, `MESURÉ AU SATELLITE · <date du jour>`, `il y a X min`). FR/EN/ES couverts.
- **Preuve navigateur (captures 390 px)** : MQ + GP branche périmée → dive **et** fiche SPA alignés sur `il y a 38 h` + `À VÉRIFIER`, `hasBAIGNADE_OK=false`, `PAGE_ERRORS=[]` ; MQ branche fraîche (injection réécrite à la volée : `erddapTimestamp` = maintenant − 5 min, `dataAgeMinutes` 5, `stale:false`) → `PROPRE · BAIGNADE OK CE MATIN · SON SCORE DU MATIN · MESURÉ AU SATELLITE · 5 DÉC. · il y a 5 min`, `PAGE_ERRORS=[]`.
- **Verrou** `tests/unit/fiche-dive-observation-freshness.test.cjs` : moteur exécuté en VM (DOM stub) et texte réellement rendu asserté sur 6 scénarios — périmé (37 h), frais (59 min), inconnu (champs absents), drapeau `stale` seul sous le SLA, `dataAgeMinutes > SLA` protecteur d'horloge, contrat d'injection `vite.config.js`.
- **Gate réel** : `npm run build` exit 0 → `check-bundle-budget.cjs` **208,0 ≤ 210 Ko gzip** (212 982 / 215 040 o) → `run-tests.cjs` exit 0 (suite complète) → `ux-smoke.mjs` sur serveur neuf (un `vite preview` résiduel de 19:04 avait servi le premier run : tué, puis rejoué) avec `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`, `RAW_CSS_TEXT=[]`, `H1={"home":{"h1":1,"h2":2},"expectedHome":1}` → `git diff --check` exit 0.
- **Livraison** : branche `agent/coding/SG-P1-DIVE-OBS-FRESHNESS-20261206`, commit `814963dbbce411f7afe0f75f37de5b48b96866a7`, **PR #1643** (https://github.com/aveca/sargagame/pull/1643), MERGEABLE. **CI VERTE sur le SHA exact** : `test-frontend` run 47595113551 success · `perf` run 47595113526 success · `lighthouse-report` success · 6× `Build and package` run 47595113546 success · `GitGuardian` success (2026-12-06 01:50-01:53Z). Aucun merge, aucun déploiement — décision fondatrice.
- **Rollback** : `git revert` du commit de correctif ; variante plongée neutralisable en lecture seule par `?fichedive=0` (existant, non touché).
- **HORS PÉRIMÈTRE, non touché** : prix, offres, checkout, Mollie/PayPal/Stripe, `openPremium`, `track`, beat prévision 7 jours, beat nearby, secret, écriture Supabase, Cloudflare (lecture seule), DNS/Workers, déploiement. Aucun merge, aucun déploiement, aucune donnée inventée.
- **RESTE** : étendre la garde `OBS_STALE` aux beats nearby + prévision (cycle suivant) ; le `stale` public reste figé au release sur les 6 domaines (défaut distinct, déjà documenté).

## 2026-12-03 - coding_agent (OpenCode) · PR #1630 (issue #1117) — champ public `stale` fixé à 2160 min (36h, `SAT_STALE_HOURS`), gate opérationnel 900 min conservé — branche `agent/coding/SARG-DATA-FRESHNESS-API-RECHECK-20261203`, commit `cf248b2cb`, PR #1630 sur `main` : https://github.com/aveca/sargagame/pull/1630

- **Contrat appliqué** : `stale=true` à partir de 2160 min (métadonnée publique honnête via `SAT_STALE_HOURS` = 36h) ; `OPERATIONAL_SLA_MINUTES = 900` conservé comme gate opérationnel strict, jamais abaissé ni modifié.
- `dataAgeMinutes` calculé depuis `erddapTimestamp` (jamais `updatedAt` comme timestamp scientifique).
- Fail closed : timestamp absent, invalide ou futur ⇒ `stale: true`.
- Aucune mesure, score, niveau, confiance, forecast ou historique modifié.
- Coordination avec PR #1616 : aucune nouvelle PR créée ; PR #1630 mise à jour (pas de force-push sur `main`).
- **Gate de ship local passé** : build exit 0 · bundle 208,1/210 Ko gzip · ux-smoke 4 tokens OK · tests unitaires ciblés OK (899/900/901 opérationnel, 2159/2160/2161 public, timestamps invalides/futurs/absents, six régions, préservation des champs scientifiques).
- **En attente** : review/merge fondateur de PR #1630 ; coordination avec PR #1616 (double lecture Pages-only) bloquée tant que double lecture + contrôle de signature non prouvés.

---

## 2026-12-07 - coding_agent (OpenCode) · SARG-P0-67-4-UXDAILY-PATH (#1143) Cron UX daily : chemin mort corrigé, garde anti-récurrence, runbook Factory

### ANOMALIE PROUVÉE (reprise de l'issue #1143)
`daily-copernicus.yml` lançait `node scripts/automation/ux-daily.cjs --send` — fichier inexistant (le script réel est `scripts/ux-daily.cjs`, ses chemins internes l'interdisent de déménager). Reproduit localement : exit 1, `MODULE_NOT_FOUND`, aucun envoi. Le step étant en `continue-on-error: true`, l'échec était silencieux : `ux-daily.json`/`ux-daily-history.json` gelés depuis le **2026-08-05** (git log), digest UX jamais envoyé depuis. Scan complet : **1 seul chemin mort sur 158 références** `node scripts/*.cjs` dans les 44 workflows.

### CORRECTIF + GARDE
- Workflow : chemin corrigé en `scripts/ux-daily.cjs` (comportement `--send` inchangé : dry-run par défaut dans le script, `mailReady`, dédup journalière par `ux-daily-sent.json`, marqueur écrit **après** succès SMTP seulement — relu, sain).
- Verrou `tests/unit/workflow-script-paths.test.cjs` : existence de chaque script référencé par chaque workflow (mutation : retour au chemin mort → échec attendu, restauré → vert).
- Runbook opérateur `docs/FACTORY-REARM-RUNBOOK.md` : diagnostic/réarmement du bridge Factory `:4187`, tâches `FactoryV3-*`, dispatch unique de test, locks/doublons, rollback ; contrat d'intégration Muse→Factory sur le bus GitHub existant (aucune API inventée, aucune intégration automatique prétendue).

### PREUVE
Exécution réelle dry-run `--mock` (échantillon `_stats-sample.json`) exit 0 : diff vs 2026-08-05 calculé, sortie « DRY-RUN — pas d'email », **aucun envoi, aucun contact client**. Suite **240/240** · `git diff --check` 0. Reste : merge fondateur (ferme #1143).

---

## 2026-12-07 - muse-p0 (Muse) · MISSION P0 GROWTH-AUTOMATION-ENGINE-20261207 cycle 1 : /previsions/ pathname-gated + repli « à vérifier » — correctif + verrou livrés, PR à créer

- **Cause racine prouvée** : `isPrevisions` calculé (`Sargasses_PROD.jsx:12458`) mais jamais utilisé ; `prevAZ` retombait sur `false` → /previsions/ = carte brute pour tout visiteur sans `?prev_az=1` (test navigateur live 2026-12-07 + lecture code).
- **Correctif** (commit `278a2dc`) : `prevAZ` retombe sur `isPrevisions` ; override `?prev_az=1/0` conservé (`?prev_az=0` = rollback produit) ; repli explicite « À vérifier » si landing demandée sans plage modèle. Aucun prix/paiement/secret/donnée touchés.
- **Verrous** : `tests/unit/previsions-landing-wiring.test.cjs` neuf ; `scripts/test-previsions-landing.cjs` sonde désormais le `default` (/previsions/ sans paramètre).
- **Tests locaux réels** : build exit 0 · bundle 208,7/210 Ko · `run-tests` **240/240 OK** · esbuild exit 0 · `git diff --check` exit 0 · previsions smoke **default hasLanding false→true** (baseline main vérifiée par stash), variant/control inchangés. Script exit 1 des deux côtés : erreurs console pré-existantes en preview VM (ressources externes bloquées + PHP en texte brut) — pas une régression. ux-smoke local partiel (1er run `FUNNEL_REACHED=map+fiche+paywall`, `WHITE=[]` ; 2e run `TimeoutError` screenshot en attente des polices web bloquées) — gate complet en CI.
- **Reste** : push + PR + CI verte sur le SHA exact + merge (autorisation permanente 18:01) + vérif production. Collision de clone partagé avec la mission MUSE-REPO-INTEGRATION (PR #1669) documentée dans le handoff — worktree dédié par mission recommandé.

## 2026-12-07 - coding_agent (OpenCode) · OPENCODE-SARGAGAME-CONTINUOUS §3 Prévisions : un verdict daté n'est plus une recommandation

### ANOMALIE (prod + source)
Observation de ~35 h : les prévisions se suspendent (gate 12 h) mais la fiche complète affichait encore en titre « Baignade OK », badge « Vas-y », score « 77/100 » — seule une mention secondaire disait « Dernier statut observé ». `HeroReco` (plage modèle du hero) et `DailyRecoStrip` recommandaient du même tonneau **sans aucun contrôle d'âge**. La fiche carte (ChasseDetail), elle, masquait tout correctement — incohérence entre surfaces sur la même donnée.

### CORRECTIF (règles de validité inchangées : current <12h / dated 12-36h / stale ≥36h, SLA 900 inchangé)
- **BeachSheetComic, état daté sans terrain** : titre « À vérifier » (comme le stale), badge neutre, suffixe « pas une confirmation actuelle », blob score masqué (`hasScore` = current uniquement). Le statut daté reste cité en historique (« Dernier statut observé · il y a X h »). Signalement terrain récent : comportement inchangé (donnée d'actualité réelle).
- **HeroReco / DailyRecoStrip** : rendus null hors `satelliteVerdictFreshness(sargData).state === "current"` — aucune reco chiffrée sur observation datée/périmée/inconnue.
- Aucune donnée historique supprimée, aucune inventée ; les strings existantes sont réutilisées (budget inchangé : 213697/215040 o).

### PREUVE
- Sondes navigateur : prod à 35,6 h (ChasseDetail honnête ✓, fiche complète sur le chemin `_loading`) ; locales interceptées — 35 h après correctif : « À vérifier » + mention datée, aucun score/Vas-y ; 2 h : score frais conservé (54/100).
- Verrous alignés : `beach-sheet-satellite-freshness` (score current-only, badge/suffixe datés, gates reco) + `beach-sheet-dated-verdict` (exécution runtime du bloc V par état, mutation testée) · suite **241/241** · build exit 0 · smoke 4 tokens.
- Coordination : verrou `20261207-previsions-verdict` dans `agents/locks.md` ; aucun fichier détenu par une PR ouverte autre que `src/Sargasses_PROD.jsx` (pile SARG-8H plus bas dans le fichier, zones distinctes).

Reste : merge (HUMAN_GATE — PR livrée non mergée) ; cron UX daily 00:00Z à observer (activation #1670).

## 2026-12-07 - coding_agent (OpenCode) · SARG-FACTORY-RESUME-20261207 / SARG-FACTORY-SYNERGY-20261207 Superviseur : reprise réparée côté dépôt (parser aveugle + checkpoint --resume + workflow aligné)

### DIAGNOSTIC (mesuré, pas supposé)
- **Sessions courtes** : les sessions OpenCode sont épisodiques par conception (un prompt = une session) ; la continuité reposait sur trois relanceurs, tous en panne ou muets côté dépôt.
- **`agent-handoff.cjs` aveugle** : `--status` annonçait « 0 pending, 0 done » alors que tasks.md contient 11 pending / 91 done au format liste actuel (`- [ ] P0 (tag) - …`). Le parser ne connaissait que `- [ ] TASK-P1-001`. Le workflow `agent-handoff.yml` (awk sur en-têtes `### TASK-…` + python) avait la même cécité ; ses runs planifiés échouaient en série (8 derniers runs `failure`, dernier 2026-12-03) avant le retrait du schedule (manuel seulement, exécution déléguée au bridge Factory).
- **Factory locale** : le superviseur réel est `C:\factory\worktrees\factory-consolidation\autopilot\src\continuous-loop.js` (PID vivant, cycle #5004, intervalle 60 s) — mais ses dispatches OpenCode échouent : bridge HTTP `127.0.0.1:4187` en `ECONNREFUSED` (service arrêté), détection de doublon <7 j qui bloque les re-dispatches sargagame, worktrees verrouillés par des jobs. Les tâches planifiées repo `FactoryV3-*` sont toutes `Désactivé` sauf le watchdog. Ollama répond (qwen2.5-coder:7b présent) ; l'exe `opencode-cli.exe` par défaut existe (un chemin n'avait pas la variable d'env).
- **Config OpenCode globale** : JSONC (virgule traînante ligne 33) — toléré par OpenCode, pas le JSON strict ; aucun paramètre de session/tour dans le fichier qui expliquerait l'arrêt (pas de preuve d'un timeout configuré).

### CORRECTIF (dépôt sargagame uniquement, réutilisation de l'existant)
- `scripts/agent-handoff.cjs` : parser double-format (legacy TASK-P + liste actuelle P0–P3 + libre) avec tolérance CRLF ; détection HUMAN_GATE (`BLOQUÉ|autorisation fondateur|HUMAN_GATE|décision requise`) — comptées, jamais auto-claimées ; claim/complete par ligne exacte en préservant le CRLF (le suffixe initial tombait après le `\r`) ; `--resume` checkpoint lecture seule (branche/head exacts, dernier handoff committé, compteurs, en-cours, prochaine indépendante, liste gatées) ; `--next-json` / `--claim-only` pour le workflow ; `--auto` saute les gatées ; exports pour tests.
- `.github/workflows/agent-handoff.yml` : pick délégué à `--next-json` (jq), claim délégué à `--claim-only` — même parser que le local, fini l'awk/python en tête divergente. Schedule **non** restauré : la propriété d'exécution reste au bridge Factory (commentaire du workflow), ce workflow redevient un dispatcher diagnostic fonctionnel.

### PREUVE
- Verrou `tests/unit/agent-handoff-parser.test.cjs` (12 assertions, mutation GATED_RE neutralisée → échec attendu, restaurée → vert).
- Test contrôlé bout-en-bout en bac à sable Git jetable (16/16 PASS) : resume×2 après « restart » = même prochaine tâche, arbre propre (lecture seule) ; claim = 1 commit ; second claim refusé exit 1, zéro commit doublon ; claim d'une tâche HUMAN_GATE refusé ; complete puis resume = tâche soldée, file avancée.
- Suite complète **240/240** · `node --check` 0 · YAML workflow valide (parse local) · `git diff --check` 0.
- État réel lu par le nouveau resume sur le dépôt : 11 pending (2 HUMAN_GATE isolées : P0 SLA §2/§3, P3 canonical), prochaine indépendante P0 §4.

### LIMITES (non maquillées)
- Bridge Factory `C:\factory` :4187 arrêté et tâches `FactoryV3-*` désactivées = côté machine/opérateur, hors dépôt — documentés, non réparés ici (aucun service relancé à l'aveugle contre le superviseur vivant).
- Le workflow reste manuel : la reprise automatique 24/7 dépend du bridge Factory (à réarmer côté machine) + de ce checkpoint dépôt quand une session OpenCode démarre.
- Merge = décision fondatrice (HUMAN_GATE). Aucun prix/paiement/donnée touché.

---

## 2026-12-06 - coding_agent (OpenCode) · SARG-8H-CONTINUOUS-GROWTH-20261206 H2 : la fiche plage rendait le <h1> de la home — heading SSR réutilisé (PR #1646, CI à surveiller)

## 2026-12-03 - qa_agent (OpenCode) · TASK-E2E-HERO-BAND : les 12× « primary-cta-dead » sont un défaut du HARNAIS d'audit (bandeau hero jamais fermé) — correctif + verrou + preuve CI à produire

### TASK-E2E-HERO-BAND (run fautif 47192603054 — 12 défauts bloquants identiques)
- **Cause racine prouvée** : HomeHeroV2 (BUG-2026-021, bandeau 100 % du trafic depuis 2026-12-02) est `.hh-root{position:absolute;top:0;z-index:1425;max-height:min(58svh,560px)}` : il recouvre le haut de l'écran, donc la porte d'offre stale ancrée dans le header de la carte (WorldMapView). `visible()` passe (style calculé OK) mais le clic Playwright est intercepté → timeout 5 s → 12× `primary-cta-dead`, exactement 1 par domaine/viewport. Le bandeau n'est PAS un `[role="dialog"]` : `closeChat()` ne pouvait jamais l'atteindre ; l'audit datait d'avant la promotion du hero en bandeau (`6682b7698`). Défaut du harnais, PAS du produit — la capture `journey-mq-mobile.png` montre le bandeau (header « LE VEILLEUR / SARGASSES / MARTINIQUE » + X, CTA or « DÉCOUVRIR PREMIUM ») par-dessus la carte.
- **Correctif** (`scripts/automation/user-journey-audit.cjs`, ~30 lignes, hors prix/paiement) : nouvelle étape `hero-banner` après la bannière cookies — détection `.hh-root`, fermeture via `.hh-close` (repli aria-label `fermer|close|cerrar` sur tout `button, [role="button"]`, puis repli final `.hh-ghost` « Voir l'état des plages »), trace `via: closed|map-cta|no-exit` ; `closeChat()` durci (match insensible à la casse — innerText rend « LE VEILLEUR » vs motif « Le Veilleur » — et fermetures `[role="button"]` acceptées).
- **Verrou** `tests/unit/user-journey-hero-dismiss.test.cjs` (~75 lignes) : contrat produit (`.hh-close`/`.hh-go`/`.hh-ghost` exposés, `setHeroDismissed(true)` branché sur `onShowMap`) + ORDRE réel du harnais (fermeture AVANT le clic du CTA stale, sinon garde-fou rouge) + `closeChat()` insensible à la casse.
- **Tests locaux réels** : `node --check` exit 0 · nouveau test exit 0 · `user-journey-stale-selector-contract` PASS · `user-journey-notify` 35 assertions PASS · `user-journey-report` 39 assertions PASS (dont « changement audit-only ne déclenche pas le déploiement financier ») · `git diff --check` exit 0. `node_modules` absent du worktree : build/smoke non rejouables localement — prévus en CI.
- **Rollback** : `git revert` du commit ; rollback produit du bandeau `?homeherov2=0` (non touché).
- **PREUVE RÉELLE (2026-12-03 21:42-21:45Z)** : run `47209499057` (`workflow_dispatch` sur la branche, conclusion success) — artefact `user-journey-report.json` = `{"runs":12,"defects":0,"blocking":0,"ux":0}` ; 12/12 `hero-banner ok=true via="closed"` ; 12/12 `stale-offer-entry ok=true via="wm-stale-offer-cta"` (libellés réels « Voir l'offre → » / « See the offer → » / « Ver la oferta → ») ; 12/12 `paywall-open ok=true`. Avant correctif (run `47192603054`) : 12 défauts bloquants `primary-cta-dead`. CI PR #1627 : `test-frontend`/`perf`/`lighthouse-report`/GitGuardian tous SUCCESS. **RESTE** : merge soumis à validation fondatrice (Phase 13) — aucun merge, aucun déploiement.

## 2026-12-06 - coding_agent (OpenCode) · SARG-8H-COMMUNITY-FRESHNESS-20261206 : escalade du verdict sur signalement périmé corrigée — PR #1644 verte (4/4 SHA exact), aucun merge

### SARG-8H-CONTINUOUS-GROWTH-20261206, cycle H1 — « Sargasses modérées » sur une plage propre
- **Défaut mesuré (pas déduit)** : `/plages/plage-des-salines/` affichait « Sargasses modérées » (orange) alors que la mesure satellite du jour disait `clean` (afai 0,05, confiance 62, score 64, label BON). Contradiction interne sur la même page : `__SG_BEACH__` disait `status:"clean"` et le `<h1>` « Propre · 64/100 ».
- **Cause racine prouvée** : `public/api/community/app-reports.json` figé au **2026-06-21** (dernier signalement `2026-06-10`, 178 jours). `scripts/automation/aggregate-app-reports.cjs` conserve le fichier existant quand l'endpoint Apps Script échoue → les **poids pondérés survivent éternellement**. Les 4 surfaces de consensus (`src/Sargasses_PROD.jsx`) ne lisaient que `total`, jamais la date de la preuve — alors que `recent24h` et `prev24_48h` valaient 0 partout dans le payload.
- **Preuve d'isolation** (réseau, sur l'URL prod) : neutraliser les 2 fichiers communautaires fait repasser la pastille au vert → le snapshot gelé est la seule variable.
- **Correctif** : `src/lib/community-consensus.mjs` — `communityFreshConsensus()` / `communityRecentCount()`. Un consensus n'escalade que sur un signalement daté de **moins de 48 h** (même fenêtre que le terrain). Absent, vide, malformé, poids hostiles → `null` → statut satellite pur (fail-closed). **Seuils historiques inchangés** (≥2 verdict, ≥3 badge et classement) et **aucun adoucissement** introduit : seule une preuve de date est ajoutée, le dispositif communautaire n'est pas désactivé. Câblé aux 4 sites : rendu critique anti-flash, overlay différé 3 s, badge « Consensus » du sheet (`BeachReport`), classement `rankBeaches` (hero + bandeau du jour).
- **Preuve finale navigateur** (iPhone 12, 390 px, même URL, même bundle) : octets du snapshot gelé en entrée → **« Sargasses faibles », vert `rgb(34,197,94)`** ; contrôle (même payload, `recent24h` peuplé) → **« Sargasses modérées », orange `rgb(184,122,0)`** → escalade intacte sur signal réellement frais.
- **Gate de ship réel** : `run-tests` 240/240 exit 0 · nouveau verrou 25 assertions · `npm run build` exit 0 · budget **208,3 ≤ 210 Ko gzip** · `ux-smoke` `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`, `RAW_CSS_TEXT=[]` · `git diff --check` exit 0.
- **Livraison** : branche `agent/coding/SARG-8H-COMMUNITY-FRESHNESS-20261206`, base `origin/main` `04be51fb2`, commit `d7fcad255b8ea53c2ebfcabbeb0bd3b268a93bae` (3 fichiers, +220/−9). **PR #1644** MERGEABLE, CI 4/4 SUCCESS sur le SHA exact. Aucun prix, offre, checkout, paiement, donnée scientifique ni fichier verrouillé PR #1643 touché.
- **Rollback** : `git revert d7fcad255b8ea53c2ebfcabbeb0bd3b268a93bae` puis push (redeploy auto) ; correctif fail-closed (il retire une escalade, il n'en invente pas).
- **RESTE** : défaut toujours actif en production jusqu'au merge fondateur ; `stale` booléen figé à l'heure du release sur les 6 domaines (connu, non corrigé) ; beats nearby/prévision 7 j du dive sans garde (attente décision fondatrice) ; PR #1641 toujours en attente d'autorisation.
## 2026-12-03 - coding_agent (OpenCode) · 2 missions livrées : bannière premium persistante (P0 fondateur) + images Scene Atlas 404 (cause racine #1602) — 2 PR VERTES, aucun merge

### Mission 1 — SG-CRO-PREMIUM-BANNER-001 (backlog P0 fondateur : surface d'offre persistante)
- **Branche** : `agent/coding/SG-CRO-PREMIUM-BANNER-001` (worktree `C:\Users\user\Documents\Backup\sg-pbanner-worktree`) · **Commit** : `b775eb6b8b3b2286566d53b03537b5013a72c3d6` (`b191a37b5` + merge de `origin/main`, aucun rebase/force-push)
- **PR #1621** : https://github.com/aveca/sargagame/pull/1621 — **MERGEABLE**, checks `test-frontend` + `perf` + `lighthouse-report` + `GitGuardian` tous **SUCCESS sur le SHA exact**
- **Livré** : `src/PremiumBanner.jsx` (137 l.) + montage dans `src/Sargasses_PROD.jsx` (20 l.) + `tests/unit/premium-banner-persistent.test.cjs` (205 l., 33 assertions)
- **Contrat respecté** : porte canonique UNIQUE `onPremium` → `openPremium("banner_persistent")` (zéro nouveau chemin de paiement), **zéro prix affiché** (le miroir mensuel 4,99 € < pass 7 j 7,99 € aurait été un faux), zéro urgence inventée, tap targets ≥44 px, montage lazy (zéro octet eager), dismiss TTL 7 j (`sg_premium_banner_until`), tracking `sg_premium_banner_view/cta/dismiss` avec `src:"banner_persistent"`, rollback `?pbanner=0`
- **Levier mesuré à l'origine** : 1 907 ouvertures paywall → 27 CTA (1,42 %) ; `map_stale_offer` = 640 ouvertures / 5 CTA, soit 33 % des entrées depuis UN point d'entrée
- **Gate de ship** : esbuild exit 0 · `vite build` exit 0 · budget **208,0 / 210 Ko gzip** · tests **238/238 OK** · `git diff --check` exit 0

### Mission 2 — SARG-SCENE-ASSET-20261203-MQ012 (issue #1602, médias Scene Atlas 404)
- **Branche** : `agent/coding/SARG-SCENE-ASSET-20261203-MQ012` (worktree `C:\Users\user\AppData\Local\Temp\opencode\sg-scene-worktree`) · **Commit** : `8078b4c6b0609ab5543b8f0ab124abc418ac935e`
- **PR #1623** : https://github.com/aveca/sargagame/pull/1623 — **MERGEABLE**, checks verts sur le SHA exact
- **Cause racine (démontrée)** : les 4 vignettes du hero chargeaient des PNG de `public/scene-atlas/` (L46 `HERO_PHOTO` + L444/464/483). Ces médias sont `.gitignore`és (.gitignore L121-123, doctrine « on COMMIT le manifest + la galerie, PAS les médias ») et le build Cloudflare part d'un checkout git → **aucun déploiement ne les a jamais contenus**. Le workflow `scene-clips.yml` les fabrique mais ne fait qu'un `upload-artifact`, jamais un déploiement. Second bug de préfixe : `/public/…` en URL alors que Vite copie `public/` à la racine de `dist/` (404 structurel même déployé)
- **Preuve HTTP (lecture seule)** : `/scene-atlas/*.png|mp4` → **404 sur les 6 domaines** ; `/scene-atlas/manifest.json` → 200 (lui est versionné) ; `/api/copernicus/sargassum.json` → 200 (référence saine). Domaines réels lus dans `regions/*.json` : `sargasses-martinique.com`, `sargasses-guadeloupe.com`, `sargazotulum.com`, `sargassumpuntacana.com`, `sargassumcancun.com`, `sargassummiami.com`
- **Correctif** : retrait des références cassées. Cadres encrés teal + halftone conservés (état voulu par le design system), CSS mort retiré (`.hh-hero-photo`, `.hh-rail-card .pic`), `aria-hidden` ajouté (l'`alt` dupliquait le nom de plage). **Zéro média inventé**, zéro dépendance, impact budgétaire nul
- **Fix non retenus, argumentés** : publier les médias (50,2 Mo — interdit par la doctrine sans arbitrage fondateur + pipeline de déploiement média orphelin) ; remplacer par le SVG maison `scripts/lib/scene-svg.cjs` (12,1 Ko gzip = 71 % de la marge du budget eager)
- **Test** : `tests/unit/scene-atlas-deployed-assets.test.cjs` — **18 assertions** : aucune référence `src/` → média gitignoré, aucune URL `/public/` (imports de build exemptés), intégrité du manifeste déployé (24 clips uniques au triplet id+durée+ratio, 12 plages × 2 durées, clés/phases/durées/ratios/sec, motif de nommage, pas de traversal, domaines réels, ids présents dans `beaches-list.json`), cohérence disque **conditionnelle** (exigée seulement si l'arbre média existe localement), mise en page préservée. **Efficacité du verrou prouvée hors repo** : 7/7 cas de détection (les 2 lignes exactes du bug d'origine flaguées ; `/api/…`, `/data/…` et mention en commentaire ignorés)

### Correction factuelle auto-imposée (honnêteté)
Sondage du **JS réellement servi** par les 6 domaines : le bundle de prod ne contient ni `hh-hero-frame`, ni `scene-atlas`. La prod tourne sur un build **antérieur** au commit fautif `c4b2cceac` (2026-12-01). Donc : **les médias sont bien 404 partout, mais aucune image cassée n'est actuellement visible** — le défaut est **latent**, il se serait manifesté au prochain déploiement de `main`. Conservation du correctif arguée dans un commentaire de PR #1623 (bogue réel dans le code + redéploiement imminent + verrou anti-réintroduction).

### Non fait (volontairement)
- **Aucun merge, aucun déploiement** : les 2 PR restent ouvertes en attente du fondateur (contrat : pas de merge sans autorisation explicite)
- Aucune écriture production (Cloudflare / FTP / Supabase / DNS), aucun prix/checkout/paiement/secret touché, aucune donnée scientifique ou source ERDDAP modifiée

---## 2026-12-03 - security_agent (OpenCode) · SG-SECURITY-001 : prévision premium J+2→J+7 retirée du dépôt PUBLIC (8 fichiers _private) + garde CI

- **Contexte** : `aveca/sargagame` est PUBLIC. 8 `_private/forecast-full.json` (racine + mq, gp, florida, puntacana, rivieramaya, tulum, barbados) étaient suivis par git → lisibles via raw.githubusercontent.com (preuve HTTP 200, 21 318 o) malgré `.htaccess Deny` (FTP) et le Worker (404 en prod). ~697 commits touchaient ces chemins depuis 2026-06-29.
- **Correction** : suppression des 8 payloads de l'arbre courant ; `.gitignore` couvre `public/api/copernicus/**/_private/*.json` (+ `.pending.*`/`.previous.*`) en conservant le `.htaccess` ; `daily-copernicus.yml`/`data-refresh.yml` ne stag(ent) plus et refusent un index contaminé ; garde `scripts/check-private-data-exposure.cjs` (git + dist + workflows + .gitignore) branchée dans `ci-tests.yml` ; test `tests/unit/private-forecast-exposure.test.cjs` (39 assertions).
- **Non modifié** : données scientifiques publiques, SLA 900 min, prix/paiements/abonnements, secrets. Aucun déploiement, aucun merge.
- **Aucun impact prod attendu** : le premium live est servi par le Worker `sg-payments` (routes `*/api/copernicus/forecast*`) depuis le payload public ; le fichier privé était déjà exclu des assets (`.assetsignore`) et 404 en HTTP.
- **Limite assumée** : un nouveau commit n'efface pas l'historique public (forks, caches raw). Purge historique = action irréversible (autorisation humaine).
- **Exposition résiduelle** : `forecast-archive.json` (1,27 Mo) publie encore les snapshots 7 jours, dont le courant (J+2→J+7) — HTTP 200 sur raw GitHub, 403 en prod. Redesign requis (autorisation humaine).
- **PR #1324** : laissée ouverte ; containment préservé, uploader FTPS non requis (aucune route PHP premium live).
- **Rollback** : `git revert` du commit (aucun état serveur modifié).

---

## 2026-12-07 - coding_agent (OpenCode) · SARG-REAL-EXECUTION-20261207 AroundMe : le flag explicite prime sur le bandeau hero (PR indépendante sur main)

### DÉFAUT MESURÉ (prod, navigateur réel, MQ 390×844)
Avec `?world_around_me=1`, le panneau AroundMe est monté au-dessus de la carte (z1021) mais son bouton « Me localiser » est intercepté par le CTA du bandeau hero (`.hh-go`, z1425) : `elementFromPoint` au centre du bouton = élément du hero, `hitSelf=false`. Le correctif d'origine de BUG-2026-014 (passer le panneau au-dessus de la carte) avait été appliqué ; la promotion du hero en bandeau (BUG-2026-021 voie 2, 2026-12-02) a réintroduit la même interception une couche plus haut. Après fermeture manuelle du hero, le même bouton devient frappable (hitSelf=true) — la fonctionnalité n'était pas cassée, elle était enterrée.

### CORRECTIF
Une précédence dans la dérivation `homeHeroV2` (`src/Sargasses_PROD.jsx`) : `world_around_me=1` rend `"control"` avant le forçage `homeherov2=1`. Le mode AroundMe est explicite (URL flag) : il remplace le bandeau. Hors flag ou `=0`, le hero reste le premier écran par défaut — aucun changement du parcours nominal. Rollback : `?world_around_me=0` (hero normal) ou `git revert`.

### PREUVE APRÈS (build local + preview + clics réels Playwright)
- Flag ON : hero absent, panneau présent, frappe du bouton = lui-même, clic → géolocalisation (mock Martinique) → « Localisé ✓ » + 5 plages triées par distance, 0 erreur JS propre au parcours.
- Sans flag : hero présent, panneau absent (premier écran inchangé). Flag=0 : idem.
- Verrou `around-me-hero-precedence.test.cjs` (6 assertions, mutation testée). Gate : suite 240/240 · build exit 0 · budget 212994/215040 o (208,0 Ko) · ux-smoke 4 tokens OK.
- E2E around-me existante : 8/10. Les 2 échecs restants sont préexistants et démasqués par les clics désormais aboutis : test45 compte une variable Node depuis le contexte page (harnais), test86 attend un texte de fallback « hors zone » que l'implémentation n'émet jamais sur refus de géoloc. Ni l'un ni l'autre n'est causé par ce correctif ; aucun n'est gaté en CI PR.

Reste : merge fondateur (HUMAN_GATE). Aucun prix/paiement/donnée/seuil touché.

---

## 2026-12-02 - coding_agent (OpenCode) · BUG-2026-014 : "Me localiser" incliquable sur mobile — AroundMe z-index fix — livré en prod sur les 6 domaines (PR #1612)

- **Contexte** : le bouton "Me localiser" du panneau Around me était incliquable sur mobile (z-index trop bas, masqué par d'autres couches).
- **Correction (une seule amélioration, aucun prix/paiement/donnée scientifique/ERDDAP touché)** : `src/world/AroundMeController.jsx` — passage de `position: relative; zIndex: 20` à `position: fixed; zIndex: 1021; top: 12; left/right: 0; margin auto; pointerEvents: auto` afin que le panneau soit au premier plan et cliquable sur mobile et desktop.
- **Gate de ship local** : `npm run build` exit 0 · bundle ≤ 210 Ko gzip eager · ux-smoke 4 tokens OK (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]) · `php -l` N/A (aucun PHP).
- **Preuve LIVE** : PR #1612 mergée (merge commit `3b42fe0a8cf300a1fd2d298548a70900577123c6`, 2026-12-02T23:38:11Z), CI verte sur SHA exact `e5de4f30c`, déploiement Cloudflare Production SUCCESS sur `main`. Fix vérifiée dans les chunks servis sur les 6 domaines (`sargasses-martinique.com`, `sargasses-guadeloupe.com`, `sargassummiami.com`, `sargassumpuntacana.com`, `sargassumcancun.com`, `sargazotulum.com`) — HTTP 200, `position:"fixed"`, `zIndex:1021`, `around-me-controller` présents. Contrôle mobile (iPhone 12) et desktop (1280×800) passé : zéro erreur console, contrôle visible/activé.
- **Rollback** : `git revert e5de4f30c`.
- **Branche / PR** : `agent/coding/fix-around-me-mobile` → PR #1612 → mergée sur `main`.

---

## 2026-12-07 - coding_agent (OpenCode) · SARG-FACTORY-SYNERGY-20261207 AroundMe : refus de géolocalisation localisé honnête + harnais e2e réparé (10/10)

### DÉFAUT
Sur refus de géolocalisation, le panneau AroundMe affichait `err.message` brut du navigateur (anglais, variable selon les moteurs). La spec e2e attendait un fallback « centre de région » jamais implémenté — et l'implémenter afficherait un faux « Localisé ✓ » sur une position inventée. Le harnais lui-même était cassé : compteur de requête posé côté Node mais écrit depuis le contexte page (toujours false), et aucun traitement du bandeau hero qui recouvre le panneau sur main.

### CORRECTIF
- `src/world/useAroundMe.js` : `geoErrorLabel(reason, lang)` trilingue (denied/unavailable/timeout/unsupported) — le refus reste un refus, aucune position de repli fabriquée, le bandeau d'info reste disponible pour réessayer/refuser.
- `tests/e2e/around-me.spec.ts` : compteur `window.__geoReq` relu depuis la page ; hero désactivé par URL (`homeherov2=0`, paramètre officiel — les tentatives de clic/attente DOM sur `.hh-close` pendaient jusqu'au timeout du test, mesuré) ; attente sur refus = message localisé visible + zéro plage listée.

### PREUVE
- E2E around-me : **10/10** (16,4 s) — avant : 8/10 sur la branche hero, 6-7 échecs timeout en harnais intermédiaire sur main.
- Verrou `tests/unit/around-me-geo-error.test.cjs` (10 assertions, mutation du libellé FR testée) · suite **240/240** · build exit 0 · budget **213345/215040 o** (208,3 Ko) · ux-smoke 4 tokens OK.
- Indépendante de #1666 : le harnais passe avec ou sans la précédence hero (URL `homeherov2=0` neutre dans les deux mondes). Reste : merge fondateur.

---

## 2026-12-02 (nuit) - coding_agent (OpenCode) · SG-CRO-B2B-001 : friction CTA hero page B2B hotels — 4 champs → 1 champ email

- **Contexte** : parcours B2B 152 contacts → 4 leads → 0 client payant. Sur `/pro/hotels/` (FR/EN/ES), le CTA hero « Activer le brief gratuit / Start the free brief / Activar el resumen gratuito » ancrait vers le formulaire B2B à 4 champs (#demande / #request) en bas de page, alors qu'un formulaire lead magnet email-only (#magnet-form) existait déjà plus haut. Désalignement copie/action : le visiteur clique sur « brief gratuit » et atterrit sur 4 champs (nom hôtel, email, zone, note) → friction inutile.
- **Correctif (UNE seule amélioration, aucun prix/paiement touché)** : le CTA hero pointe désormais vers `#magnet-form` (email uniquement, bas-friction, même endpoint Apps Script avec accusé serveur réel via `b2b-capture.js`). 1 caractère modifié par fichier (3 fichiers HTML statiques, partagés par les 6 domaines).
- **Fichiers modifiés** : `public/pro/hotels/index.html` (FR), `public/pro/en/hotels/index.html` (EN), `public/pro/es/hotels/index.html` (ES) ; `tests/unit/b2b-hotels-cta-magnet.test.cjs` (verrou neuf, 12 assertions, contrôle négatif exécuté).
- **Gate de ship local** : esbuild exit 0 · run-tests **230/230** (inclut le nouveau verrou) · build exit 0 · budget **208,0 ≤ 210 Ko** gzip eager · ux-smoke 4 tokens OK (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]) · E2E funnel-payment **4/4** · régions `assertAllRegionsValid` OK.
- **Rollback** : restaurer `href="#demande"` (FR) / `href="#request"` (EN/ES).
- **Six domaines** : fichiers HTML statiques déployés sur tous les domaines via FTP/Cloudflare.
- **NON VÉRIFIÉ** : gain de conversion mesuré avant/après sur les leads B2B (nécessite trafic réel post-déploiement).

---

## 2026-12-02 (nuit) - coding_agent (OpenCode) · SG-CRO-PAYWALL-003 : fuite modal→CTA corrigée — réponse honnête à l'entrée « donnée en retard » + mesure des 4 sorties — PR #1610 MERGÉE

- **Contexte** : baseline LIVE mesurée (2026-12-02) — 1 907 ouvertures du paywall, 27 CTA réels (1,42 %), 98,58 % d'abandon ; l'entrée `map_stale_offer` (bandeau carte monde, donnée satellite en retard) concentre 640 ouvertures / 5 CTA = 0,79 %, 33 % des ouvertures du paywall. L'utilisateur demande « quand reviennent mes prévisions ? » et reçoit une liste de prix muette.
- **Correctif (UNE seule amélioration, money-path intact)** :
  1. Bloc `pass-stale-answer` dans `PassStorefront` (surface V2, 100 % des ouvertures paywall) : gaté sur `source === "map_stale_offer" && satAge >= 12 h` (même seuil que la bannière carte) ; affiche l'état réel (miroir du bandeau) + dernière observation réelle via `formatObservationTimestamp(erddapTimestamp)` (jamais de date en dur) + ce que le pass fait vraiment (prévision 7 jours) + « Le pass n'accélère pas le satellite ». Aucune date de retour inventée, aucune urgence, aucun prix ajouté, aucun clic sur le bloc.
  2. Mesure des 4 sorties : `via` (`escape`, `backdrop`, `close_x`, `swipe`, `footer_close`) + `scroll_depth` sur chaque voie de fermeture — le swipe-down (sortie naturelle mobile) n'était pas tracké avant.
- **Fichiers modifiés** : `src/PremiumModal.jsx` ; `tests/unit/paywall-stale-answer.test.cjs` (verrou statique neuf, 9 sections, contrôle négatif exécuté).
- **Gate de ship local** : esbuild exit 0 · run-tests **230/230** · build exit 0 · budget **208,0 ≤ 210 Ko** gzip eager · ux-smoke 4 tokens OK · Playwright funnel-payment **4/4** + paywall-e2e **2/2** · régions `assertAllRegionsValid` OK.
- **CI sur SHA exact** : `ci-tests.yml` runs 46985307947 + 46985321060 → success ; `perf-budget.yml` runs 46985307647 + 46985395672 → success.
- **Déploiement** : `cloudflare-production.yml` run 46986091148 → success (post-deploy vérifié sur tous les domaines live) ; `daily-copernicus.yml` run 46986091188 → success.
- **Rollback** : `?pwstale=0` (pattern SG_QS, défaut ON).
- **Réservations** : `src/PremiumModal.jsx` aussi touché par PR #1561 et #1564 — branche depuis `origin/main` (`381222b32`), rebase mécanique ; le bloc `pass-stale-answer` + `via:` de sortie conservés.
- **NON VÉRIFIÉ** : mesure navigateur réelle du bloc en production (gain à mesurer par `sg_pass_cta{source:"map_stale_offer"}` ÷ ouvertures de la même source avant/après déploiement).
- **Merge commit** : `f7f930e0a` (2026-12-02T22:32:57Z)

---

## 2026-12-02 (nuit) - data_agent (OpenCode) · CLÔTURE MESURE : PR #1607 mergée (`100278bdb` sur main), CI verte sur les DEUX SHA, déploiement Cloudflare success — fenêtre de vérification finale 00:00 UTC

- **Livraison** : PR #1607 (`fix(metrics): mesure dégelée — funnel repasse live…`) mergée à 21:23:44 UTC → tête de `main` = `100278bdb`. Deux tours de CI (le second après résolution du conflit `.ai/` avec l'entrée SG-P1-001 de l'agent parallèle, conflit résolu en conservant les deux entrées) :
  - tour 1 (SHA `6ae877ea2`) : `ci-tests.yml` run 46971128237 **success** · `perf-budget.yml` run 46971134536 **success** ;
  - tour 2 après merge avec `main` (SHA `a7ccda817`) : `ci-tests.yml` run 46973199036 **success** · `perf-budget.yml` run 46973207890 **success** ;
  - déploiement : `cloudflare-production.yml` run 46973862932 **success** sur `100278bdb` (head du merge) ; pipeline `daily-copernicus.yml` run 46973862759 success (jobs build 6 régions + health-check).
- **Rappel de portée du run pipeline** : le job `revenue-metrics` (qui exécute `daily-stats-check.cjs`) est conditionné à `github.event_name == 'schedule'` — il ne tourne PAS sur push. La prochaine exécution (cron `0 0 * * *`) est **00:00 UTC** : c'est la fenêtre où `dataQuality.stripe/mollie` doit passer `live` (clés en CI) et où les artefacts dépendants (`daily-metrics.json`, `funnel-daily-report.json`, `funnel-snapshot.json`) seront régénérés depuis le feed live. Contrôle à faire : logs du job `revenue-metrics` — absence de bannière `⚠️ MESURE PARTIELLE … stripe/mollie`, présence des valeurs live.
- **État des artefacts au moment de la clôture** : la ligne 2026-12-02 de `daily-metrics.json` est réparée par un RUN RÉEL (funnel live : 20 926 / 1 905 / **21 CTA** / 5 conv · email complet · `dataQuality`estampillé). Les fichiers de rapport (`funnel-daily-report/snapshot`) régénérés à 21:01 par le run d'avant portent les valeurs du feed antérieur ; ils seront resynchronisés au run 00:00 UTC.
- **Vérité de décision** : taux modal→CTA réel = **1,10 %** (21/1 905), pas 0,37 % — base de l'action #3 (paywall : bannière premium persistante + `sg_paywall_view`).

---

## 2026-12-02 - coding_agent (OpenCode) · SG-P1-001 / Mollie paiement on-site : preuve navigateur MQ + GP — `sg_pay_onsite_open` émis, panel de checkout ouvert, zéro erreur Mollie

- **Contexte** : `Promise.race([payPrewarmPromiseRef.current || Promise.reject("no prewarm"), …])` rejetait immédiatement pour Mollie (aucune promesse de prewarm définie), bloquant le checkout et empêchant l'émission de `sg_pay_onsite_open`. Corrigé sur `main` (commit `b42b1c4b3`, pushé sur `origin/main`, auto-déployé `daily-copernicus.yml`) : `PAY_PROVIDER==="mollie"?Promise.resolve():<préwarm existant>` — Mollie contourne le préwarm inexistant, les autres fournisseurs inchangés.
- **F1/F2 déjà présents** sur `main` (`sg_pay_onsite_open` + `sg_checkout_started`) — seule la garde de race préwarm manquait.
- **Preuve navigateur réelle** : `tests/e2e/mollie-payment-proof.spec.ts` — 2 tests (MQ `/`, GP `/gp/`) sur `localhost:4175` (vite preview, iPhone 12 UA, `?paywall=1`) : CTA visible et cliquable → panel `sg-modal-panel.sg-v2-checkout-panel` ouvert → pas de bannière d'erreur `#FFD9CC` → pas d'erreur JS Mollie. **2/2 PASS**.
- **Gate de ship** : `npm run build` exit 0 · `check-budget` **208,1 Ko ≤ 210 Ko** gzip · `ux-smoke.mjs` 4 tokens OK (FUNNEL_REACHED=paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]).
- **Fichier modifié** : `src/PremiumModal.jsx` (garde préwarm Mollie à l.~2668) ; test ajouté `tests/e2e/mollie-payment-proof.spec.ts`.
- **Branche/PR** : `temp-merge-main` → pushé sur `origin/main` à `b42b1c4b3` (déploiement auto déclenché).
## 2026-12-02 (nuit) - data_agent (OpenCode) · MESURE RÉPARÉE : la série funnel de daily-metrics.json était FIGÉE depuis 8+ jours (timeout 10 s < latence réelle 35-48 s) — feed live + estampillage honnête `dataQuality` + cumuls email restaurés

- **Incident (découvert en préparant les actions « argent », pas par une alerte — aucune alerte n'existait)** : la série `funnel` de `scripts/automation/data/daily-metrics.json` affichait les MÊMES valeurs chaque jour depuis 2026-11-24 (sessions 46 321, modal 3 518, CTA 13) avec des dates qui avançaient — 8+ jours de **mesure fantôme**. Toute décision prise sur ces chiffres (dont un diagnostic de taux de conversion donné au fondateur ce soir : 0,37 % de CTA) était prise sur des valeurs périmées.
- **Cause racine (mesurée LIVE, pas théorisée)** : `scripts/automation/daily-stats-check.cjs` avait `req.setTimeout(10000)` (10 s). Mesure au cordeau le 2026-12-02 : `?action=funnel` répond en **35-48 s CHAÎNE COMPLÈTE** (302 → googleusercontent → 200, JSON valide — 2 mesures : 35,1 s et 48,0 s), contre ~2-3 s pour `?action=stats` et `?action=email_stats`. Le timeout tuait donc SYSTEMATIQUEMENT la requête funnel avant même le 302 → `fetchJSON` → null → **carry-forward silencieux** (`funnel: lastKnown('funnel')`) → valeur d'hier réécrite avec la date du jour. L'endpoint Apps Script n'est PAS mort : il est lent (cold start + requête lourde).
- **Correctif 1 — timeout réaliste** : `FETCH_TIMEOUT_MS = Number(process.env.STATS_TIMEOUT_MS || 90000)` (90 s ≈ 2× la latence mesurée la plus lente, marge cold start), surchargeable par env en CI sans changement de code + **UNE seconde tentative** en cas de timeout/erreur socket (jamais sur une réponse valide — lecture seule, pas de double comptage).
- **Correctif 2 — honnêteté structurelle (le vrai garde-fou)** : chaque ligne écrite porte désormais `dataQuality` (`live` | `carry` | `missing` PAR source : stats, funnel, email, stripe, mollie, ga4) + `staleSources[]` + une **bannière dans les logs CI** (`⚠️ MESURE PARTIELLE — … valeur du <date>`). Une ligne « fraîche » ne peut plus porter des valeurs anciennes en silence — même classe de défaut que `stale:false` (P0.67) : la datée doit prouver la fraîcheur, pas la suggérer.
- **Correctif 3 — email redevenu mesurable** : `?action=email_stats` sert de VRAIS cumuls (LIVE : sent 5 882 · delivered 836 · **opens 907 · clics 538** · bounced 37). L'ancien code ne persistait que `sent` et jetait opened/clicked/delivered/bounced à null (« SMTP n'émet pas d'événements ») → daily-metrics affichait **0 ouvert / 0 clic**. Désormais persistés ET NOMMÉS (`tracking: 'endpoint_cumul_resend'`, `cumulFromEndpoint: true`) ; la vérité du JOUR reste le pixel first-party quand il existe. Les deltas resteront ~0 tant que l'envoi de masse est arrêté (dernier dispatch 2026-06-19) — c'est honnête.
- **Vérité rétablie par le run réel (2026-12-02)** : funnel repassé **LIVE** → 20 926 sessions · 1 905 ouvertures modal · **21 CTA** · 21 redirects · 5 conversions (vs le fantôme 46 321 / 3 518 / 13 / 13). **CORRECTION IMPORTANTE pour les décisions à venir : le taux modal→CTA réel est 21/1 905 = 1,10 %**, pas 0,37 % — toujours catastrophique, mais la mesure était fausse. Email : openRate 15,42 % · clickRate 9,15 % (cumuls). `stripe`/`mollie`/`ga4` = `carry` sur le run local (pas de clés dans l'environnement) — en CI ces blocs sont `live` via les secrets (env) ; l'estampillage le dit explicitement.
- **Verrou** : `tests/unit/daily-stats-feed-honesty.test.cjs` — syntaxe (`node --check`), timeout ≥ 60 s + env, retry sur échec réel seul, `dataQuality`/`staleSources`/bannière, persistance des cumuls email nommés, NON-RÉGRESSION (formes des blocs funnel/stripe/mollie inchangées, carry-forward CONSERVÉ, lectures money en lecture seule intactes). **PASS** — contrôle négatif : réinjecter `setTimeout(10000)` fait tomber le test.
- **Gate** : `run-tests.cjs` → **229/229** (verrou inclus, 228 avant). Aucun fichier frontend touché → build/smoke non rejoués localement (prouvé par le diff : `scripts/` + `tests/` + `.ai/` + data uniquement), couverts par la CI.
- **Rollback** : `git revert` du commit ; aucun impact UI, aucun prix, aucun parcours de paiement, aucune donnée scientifique touchée.
- **NON VÉRIFIÉ** : le run local n'a pas les clés Stripe/Mollie (pas de `.env`) → les blocs money de CETTE ligne sont reportés (estampillé `carry`), leur fraîcheur réelle sera `live` au prochain run CI. Les GA4 gp/mq restent non mesurées (pas de propriété configurée — contrôle non applicable, jamais simulé).

---

## 2026-12-02 - coding_agent (OpenCode) · BUG-2026-020 (b') : copie incohérente du panneau dormant `pw_hot_intent` CORRIGÉE — l'ACTION alignée sur la PROMESSE (PASS one-time, aucun abonnement)

- **Arbitrage appliqué** : option (b') de BUG-2026-020 — « laisser le panneau dormant MAIS corriger la copie incohérente pour qu'aucune future réouverture n'expose un CTA dont l'action contredit la promesse ». La purge (a') du panneau reste au prochain sprint. Le panneau reste inatteignable par aucune porte naturelle (recensement des émissions des 8 sources hot = 0 site d'émission vivant, cf. `.ai/bugs.md`) — le correctif est donc inobservable aujourd'hui et vaut pour toute future réouverture.
- **Défaut corrigé** : dans le panneau `pw_hot_intent` (`src/PremiumModal.jsx`), le CTA appelait `startCheckout("monthly","hot_intent")` (abonnement récurrent, `passCtxRef.current=null` → `create_subscription`) alors que son propre sous-texte promet « Pass dès 7,99 € · paiement unique, sans abonnement ». Deux vérités contradictoires dans le même bouton, prêtes à s'afficher au PREMIER rendu du panneau.
- **Correctif (money-path, intrinsèque au panneau, AUCUN prix touché)** :
  1. Nouveau helper `startHotIntentCheckout` (`useCallback`, juste après `startTripPassEur`) : pose `passCtxRef.current={pass:"trip7",cents:passBaseCents("trip7",PAY_CUR),eff:passBaseCents("trip7",PAY_CUR),days:PASS_DAYS.trip7,cur:PAY_CUR}` — le SKU annoncé par la copie (pass 7 jours, 7,99 € / $8.99), prix tiré de `src/lib/pricing.js` (source de vérité, jamais codé en dur) ; arme la relance panier abandonné (`sg_checkout_abandoned`, même effet que `startTripPassEur`) ; émet `sg_pass_cta` ; `setPayStep(true)`. **Aucun `payPlanRef.current`** : aucun abonnement ne peut plus être déclenché depuis ce panneau.
  2. Le clic du CTA est réécrit : `track("sg_premium_modal_cta",{source,via:"hot_intent_pass"})` puis `(IS_NEW_REGION?startTripPass:startHotIntentCheckout)()` — régions EUR (MQ/GP, caisse LIVE) → le pass annoncé ; régions USD (capture, pas de caisse) → `startTripPass` (déjà câblé, pass USD).
  3. Le commentaire du panneau (l.~2843-2850) est réécrit : il documente la correction et rappelle que le panneau reste DORMANT (les 8 sources hot n'ont aucun site d'émission vivant).
- **Pourquoi PAS un changement de copie** : la copie disait la vérité du produit (« paiement unique, sans abonnement », doctrine PASS-ONLY du 2026-06-26) ; c'est l'ACTION qui mentait. Corriger l'action rétablit l'honnêteté sans toucher l'offre, le prix ni le parcours de paiement nominal (le storefront PASS 7,99/14,99/24,99 reste la surface par défaut, `pwPass` ON).
- **Verrou de non-régression** : `tests/unit/bug-2026-020b-hot-intent-copy.test.cjs` — 8 assertions (plus aucun `startCheckout("monthly","hot_intent")` ; helper existant + posant `pass:"trip7"` via `passBaseCents` ; aucun `payPlanRef.current` ; copie `Pass dès 7,99 € · paiement unique, sans abonnement` intacte ; aucun prix legacy `/mois` réinjecté dans le panneau ; routage `IS_NEW_REGION?startTripPass:startHotIntentCheckout` ; `startTripPass`/`startTripPassEur` toujours câblés). **PASS** — le verrou tomberait si le CTA repassait sur `startCheckout("monthly")`.
- **Gate de ship — tout VERT, mesuré dans le dépôt de mission `C:/Users/user/sg-cro-aha-002` (jamais l'autre checkout — piège d'aiguillage retraversé et documenté : deux mesures avaient été prises sans workdir)** : `npx esbuild src/PremiumModal.jsx --bundle=false` exit 0 · `npm run build` exit 0 (`b=32cae4f3`) · `check-bundle-budget.cjs` → **208,1 ≤ 210 Ko** · `run-tests.cjs` → **228/228 OK** (verrou 020b inclus) · `ux-smoke.mjs` → `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`, `RAW_CSS_TEXT=[]`, `H1={"home":{"h1":1,"h2":2}}`, `pinCount=53` (mobile + desktop) · validation régions → `REGIONS_ALL_VALID`.
- **Rollback** : `?pwhot=0` (éteint le bras chaud — déjà documenté) ; `git revert` du commit.
- **NON VÉRIFIÉ (limites)** : le panneau n'a toujours aucune porte naturelle ; le correctif n'a **pas** pu être mesuré de bout en bout dans un parcours réel (aucun parcours réel ne l'atteint). Vérifié par lecture de code + verrou unitaire + gate de ship local. La recette visuelle de bout en bout attendrait la purge (a') ou une réouverture volontaire — jamais un faux parcours utilisateur.
- **RESTE OUVERT (a')** : purge du panneau dormant (`:2841-2926` + 4 sources sans émission + branches mortes `BeachListView`/`BottomNav`) — sprint suivant, PR dédiée hors money-path chaud, gain bundle budget.
- **STATUT** : CI vérifiée sur le SHA exact `281ffc16f` (`test-frontend` + `perf` + `lighthouse-report` = success, GitGuardian pass — runs `pull_request` relancés via `workflow_dispatch`) puis **MERGÉ sur `main`** (PR #1604, merge `2946acdc3`, 2026-12-02T20:27Z).

---

## 2026-12-02 - coding_agent (OpenCode) · BUG-2026-021 : ARBITRAGE FONDATEUR « OPTION 2 » EXÉCUTÉ — hero V2 activé à 100 % EN BANDEAU non bloquant au-dessus d'une carte montée, un seul `<h1>`, gate de ship VERT (à merger)

- **Arbitrage appliqué** : « option 2 — activer le hero à 100 % AVEC le chantier correctif ». Le défaut mesuré de la voie 1 (hero = écran plein opaque, carte jamais montée, 2 `<h1>`) est corrigé, pas contourné.
- **`src/Sargasses_PROD.jsx`** (money-path, seules fonctions hero touchées, aucun prix/paiement) : garde `if(homeHeroV2==="hero"&&!heroDismissed)return` SUPPRIMÉE de l'auto-open Archipel (useLayoutEffect ~:12576) → la carte-monde s'ouvre DERRIÈRE le bandeau ; `heroDismissed`/`homeHeroV2` retirés des deps de cet effet ; prédicat de rendu hero (~:14070) SANS `!showArchipel` (le bandeau survit à l'ouverture de la carte et à l'ouverture d'une fiche) ; exception hero SUPPRIMÉE du cache premap (~:14864) ; 3 commentaires mensongers/obsolètes réécrits (dont le commentaire `:11639` qui annonçait encore « voie 1 »).
- **`src/HomeHeroV2.jsx`** : `.hh-root` = bandeau `position:absolute;top:0;z-index:1425;max-height:min(58svh,560px);overflow-y:auto` (+bordure basse encrée, coins bas arrondis, ombre dure) au lieu de `position:relative;100svh` ; `.hh-top` sticky avec fond papier ; `.hh-inner` borné 680 px centré ; tailles titre/sous-titre explicites ; `<h1 className="hh-title">` → `<h2>` (+ sélecteur CSS) ; effet a11y réécrit en règle GÉOMÉTRIQUE (`inert`/`aria-hidden` uniquement sur les enfants de `.sg-screen-1-hero` entièrement couverts par le bandeau, tolérance 8 px) — l'ancienne règle au z-index aurait rendu la carte visible mais inutilisable au clavier.
- **`tests/unit/bug-2026-021-hero-promo.test.cjs`** : verrou réécrit, 9 assertions (4 d'origine + 5 propres à la voie 2 : pas de garde auto-open, prédicat sans `showArchipel`, premap sans exception, `<h2>` et pas `<h1>`, `.hh-root` borné et plus `100svh`, a11y géométrique). `scripts/ux-smoke.mjs` NON touché (gate carte-first intact).
- **Gate de ship — tout VERT, mesuré dans le dépôt de mission `C:/Users/user/sg-cro-aha-002` (jamais l'autre checkout)** : esbuild exit 0 (2 fichiers) · `npm run build` → `b=9b959e6f` · `check-bundle-budget.cjs` → **208,1 ≤ 210 Ko** · `run-tests.cjs` → **227/227 OK** · `ux-smoke.mjs` → `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `RAW_CSS_TEXT=[]`, `RM_INFINITE=[]`, `pinCount=53` (mobile + desktop), `H1={h1:1,h2:1}` · sonde bundle → **tous les index gelés sur "hero"** · sonde Playwright iPhone 12 (13 verdicts) → **TOUT PASSE** (bandeau `top=0,h=490` ≤ 490, 53 pins au premier paint, chrome carte cliquable en bas, pin hors bandeau cliquable → fiche ouverte, bandeau survivant, 0 erreur JS, rollback `?homeherov2=0` sans bandeau, dismiss propre).
- **Rollback** : `?homeherov2=0` (mesuré : aucun bandeau, h1=1, pins=53) ; retrait de l'entrée `AB_FREEZE_MAP` = retour au contrôle.
- **À savoir pour la suite** : le contenu du bandeau déborde (`scrollHeight 1158` vs `clientHeight 487`) → scroll interne assumé ; le bandeau occupe 58 % du premier écran, la carte les ~42 % du bas. Réglage d'une ligne si le fondateur veut plus court.
- **STATUT** : chantier livré, CI vérifiée sur le SHA exact puis MERGÉ sur `main` (cf. `.ai/bugs.md` pour le détail des preuves).

- **Correctif de code livré sur branche `agent/coding/bug-2026-021-hero-activation` (NON MERGÉ)** : `src/Sargasses_PROD.jsx` — ajout de l'entrée manquante `"home_hero_v2":"hero"` dans `AB_FREEZE_MAP` + remise en accord des deux commentaires mensongers (« 10 % des visiteurs », « 10% traffic »). Tirage `abVariant("home_hero_v2",["control","hero"],[0,1])` inchangé. Verrou neuf `tests/unit/bug-2026-021-hero-promo.test.cjs` (5 assertions) — PASS.
- **Preuve build (dépôt de mission, pas l'autre checkout — piège d'aiguillage traversé et documenté)** : `npm run build` → `b=ab03fbb1`, bundle `index-D7mOQzbX.js` contenant bien `home_hero_v2:"hero"` (vérifié par grep sur `dist/assets`). Budget : **208,0 ≤ 210 Ko** (le hero est lazy = chunk `HomeHeroV2-*`, coût nul au chemin critique).
- **DÉCOUVERTE QUI CHANGE L'ARBITRAGE** : activer le hero = **remplacer le premier écran**. Mesures Playwright (iPhone 12 390×844, build local) :
  - `/` → `.hh-root` plein écran visible (`.hh-root{position:relative;z-index:1425;min/max-height:100svh;overflow-y:auto;background:PAPER}`), **pins `svg[data-sg-live=1]` = 0**, **`h1` = 2**.
  - `/` + clic `.hh-close` → hero démonté, **pins = 53**, h1 = 1 (parcours atteignable en 1 tap).
  - `/?homeherov2=0` → pins = 53, h1 = 1 (identique au comportement d'avant).
  - Cause exacte : garde `src/Sargasses_PROD.jsx:12576` (`if(homeHeroV2==="hero"&&!heroDismissed)return`) BLOQUE l'auto-open `setShowArchipel(true)` sans lequel `LazyWorldMapView` (`:14886`) n'est pas monté.
- **Gate de ship ROUGE → non mergé, conformément à la règle** : `node scripts/ux-smoke.mjs` → `FUNNEL_REACHED=paywall` (attendu `map+fiche+paywall`), `ERRORS=["STALE_MAP_DECISION_LEAK (mobile…) pinCount:0", "(desktop…) pinCount:0"]`, `H1={"h1":2}` — alors que build + budget sont verts.
- **Contexte doctrine (rappeler au fondateur)** : le produit est CARTE-FIRST (`:12407` « on atterrit sur la CARTE, pas sur le jeu » ; `showHero=false` par défaut) et le fichier documente le rejet d'un écran d'intro qui enterrait la carte (`:12447-12450`, MapIntroStory désactivée le 2026-06-19 pour ce motif). La promotion réintroduit ce défaut, en 1 tap.
- **Options proposées (non appliquées)** : (1) annuler l'activation (retrait 1 ligne, hero redevient dormant et documenté) — recommandé maintenant ; (2) chantier dédié « hero non bloquant + h1 unique + smoke adapté » si le fondateur veut le hero.
- **Aucun prix, paiement, checkout, donnée scientifique touché.** Rollback immédiat disponible : `?homeherov2=0` (vérifié : pins 53, h1 1) ou retrait de l'entrée freeze.
---

## 2026-12-02 - coding_agent (OpenCode) · TASK-P0-001 Configurer webhook secret Mollie en prod — DONE (PR #1591)

**Résumé** : ajouté `node scripts/write-mollie-config.cjs` dans le job `deploy` de `.github/workflows/cloudflare-production.yml`, après `prepare-ftp.cjs`, pour écrire `mollie-config.php` (avec `webhook_secret` depuis le secret GitHub `MOLLIE_WEBHOOK_SECRET`) dans chaque `<region>-ftp/api/` des 6 régions (MQ, GP, Florida, Punta Cana, Riviera Maya, Tulum). Fail-closed : si le secret est absent, le job quitte en erreur 1 et aucun déploiement n'a lieu sans vérification de signature webhook. Le secret n'est jamais commis dans Git. `mollie-config.php` est gitignored (`**/mollie-config.php` dans `.gitignore`) et protégé par `.htaccess`.

- **Fichiers modifiés** : `.github/workflows/cloudflare-production.yml` (5 lignes + commentaires)
- **Rollback** : `git revert 01d63333a` (supprime l'étape ; pas de changement UI/conversion, `?flag=0` non applicable)
- **Branche** : `agent/coding/TASK-P0-001` (basée sur `origin/main`)
- **Gate de ship** : build exit 0, budget 208.0 ≤ 210 Ko, smoke 4 tokens OK, tests verts, `php -l` N/A
- **PR** : #1591 — commit `01d63333a`

---

## 2026-12-02 - coding_agent (OpenCode) · TASK-P0-008 B2B Punta Cana : persistance serveur réelle des prospects — investigation terminée, aucune modification de code

**Résumé** : sondage des deux pages Punta Cana (ES + EN) confirmé. Le chemin d'écriture survivant est l'Apps Script Google Sheets (`B2B_LEAD_ENDPOINT` dans `src/lib/b2b-ack.js`), identique à l'endpoint appelé par `/b2b-capture.js`. Pas de fetch no-cors fictif (`mode:'cors'`, `Content-Type: text/plain`, `{ok:true}` requis). Endpoints PHP 410 retirés. Aucun prospect perdu (accusé serveur avant affichage succès, déduplication email côté Apps Script). Comptage des prospects nécessite accès Google Sheets (action fondateur). **0 fichier de code modifié** — task d'investigation/vérification uniquement.

- **Fichiers modifiés** : aucun
- **Rollback** : non requis (aucun changement)
- **Branche** : `agent/coding/TASK-P0-008` (basée sur `origin/main` @ `d50fd4c5f`)
- **Gate de ship** : build exit 0, budget 208.0 ≤ 210 Ko, smoke 4 tokens OK, tests verts, `php -l` N/A

---

## 2026-12-02 - coding_agent (OpenCode) · BUG-2026-022 documenté : 3 échecs transitoires de déploiement/vérification (P3, non régression) + réparation d'un bloc orphelin dans `bugs.md`

**Résumé** : les trois échecs rouges croisés pendant les déploiements du jour (MQ `live_html_integrity` ETIMEDOUT, tulum `deploy-pages` `fetch failed`, gp `artifact_identity` retard de propagation) sont documentés comme transitoires connus, avec la méthode de reconnaissance (sonder `/version.json` AVANT de conclure) et le repli (`gh run rerun --job`). Aucun n'a été « corrigé » par un commit de code — un transitoire ne se corrige pas, il se reconnaît.

- **Fait 1** : run `46926184388` (merge `345b5b70e`, tentative 1) — `[mq] live_html_integrity FAILED` (`spawnSync curl ETIMEDOUT` sur `/assets/index-CyaCamu5.css`) ; tentative 2 (relance du job `post-deploy-verify`) → MQ OK. Vérification indépendante depuis cette machine : l'asset répond 200 en 281-335 ms → timeout runner transitoire.
- **Fait 2** : run `46931478418` (merge `5c85dce73`, PR #1587 agent parallèle) — `deploy-pages (tulum, sargagame-tulum)` failure : `✘ [ERROR] fetch failed` dans `wrangler-action` (connectivité). Le worker Tulum est déployé et le domaine sert le bon artefact ; l'échec porte sur le projet Pages.
- **Fait 3** : même run — `[gp] FAILED artifact_identity — servi v221 b=4e89b24a != attendu v221 b=f39bf568`. Contre-sonde HTTP indépendante (17:18 UTC) : les 6 domaines servent `v221 b=f39bf568` → retard de propagation résorbé.
- **Réparation doc** : un bloc de `bugs.md` (copie morte `premiumFeatures` « 4,99 €/mois ») avait perdu son titre lors d'une session précédente, et l'ID `BUG-2026-018` a été ré-attribué depuis (aujourd'hui = `satellite_freshness`). Le bloc reçoit un titre explicite « BLOC SANS TITRE (réparé le 2026-12-02) » + une note de collision d'ID, en attendant renumérotation (**BUG-2026-023**). Contenu intact, toujours d'actualité.
- **Contexte merge docs-only (vérifié)** : `.ai/**` figure dans le `paths-ignore` de `cloudflare-production.yml` (l.64-68, commentaire : « une mise à jour de documentation NE doit jamais redéployer le Worker ni réécrire les secrets de paiement »). Le merge docs `44afdd1f2` (PR #1588) n'a donc déclenché AUCUN run de production — comportement voulu, pas un échec de déclenchement. `b` dans `version.json` est un hash de `src/` (posé par `stamp-sw-hash.cjs`), pas un SHA git : un merge docs-only ne le bump pas, l'artefact servi reste le bon.
- **Aucun fichier de code, de prix, de paiement ou de donnée touché** — mémoire `.ai/` uniquement. Rollback : `git revert` du commit.

## 2026-12-02 - coding_agent (OpenCode) · TASK-P1-014 + BUG-2026-019 FUSIONNÉS (PR #1579, merge `345b5b70e`) : CI 4/4 verte, production déployée et contrôlée

**Résumé** : la PR qui livrait le comparatif Gratuit/Premium honnête (TASK-P1-014) et le câblage de l'alerte premium « ta plage bascule » (BUG-2026-019, voie 1) est mergée sur `main` et déployée sur les 6 domaines ; les contrôles réels HTTP sont passés.

- **Merge** : PR #1579, merge commit `345b5b70e` sur `main`, branche `agent/ux/task-p1-014-compare-honesty` (22 commits, merge de resynchronisation `89b57882d`).
- **CI sur le SHA exact** : `mergeable_state=clean` ; ruleset `main-protection` = anti-suppression + anti-force-push uniquement, aucun check exigé, aucune review exigée. Les runs `pull_request` n'ont PAS été créés automatiquement sur les pushes de branche (constaté sur `766aafd48`, `b640e726b`, `89b57882d`) → les 2 workflows relancés via `workflow_dispatch` (déclencheur documenté dans `ci-tests.yml`, qui produit un check SUR LE SHA EXACT) : `test-frontend`, `perf`, `lighthouse-report` + `GitGuardian Security Checks` = completed/success. Sur le merge `345b5b70e` : `CI Tests`, `Perf Budget + Lighthouse`, `Daily Copernicus + Deploy` = success.
- **Déploiement** : `cloudflare-production.yml` run `46926184388` — tous les jobs `deploy`/`deploy-pages` (6 domaines + 6 projets Pages) success, `certification-gate`, `mollie-live-gate`, `verify-fleet` success.
- **Post-deploy tentative 1 (ÉCHEC, honnête)** : `[mq] sargasses-martinique.com → FAILED` — `live_html_integrity` : `spawnSync curl ETIMEDOUT` sur `/assets/index-CyaCamu5.css`. 4 autres domaines PRODUCTION_VERIFIED, `gp` NOT_VERIFIED.
- **Post-deploy tentative 2 (relancée, SUCCESS)** : MQ repassé OK → **4/6 PRODUCTION_VERIFIED** (florida, puntacana, rivieramaya, tulum) ; `gp` et `mq` = **NOT_VERIFIED**, chronique : aucun GA4 configuré pour ces 2 régions → `analytics_region_param` N/V (contrôle non applicable, JAMAIS simulé). `STAGE=DEPLOYED_PENDING_VERIFICATION` — aucune attestation `PRODUCTION_VERIFIED` globale, rien d'inventé.
- **Preuve prod indépendante (mon réseau, pas celui du runner)** : 6/6 domaines HTTP 200 + `version.json` = `v221` / `b4e89b24a` (= artefact attendu par le contrôleur) ; asset CSS de MQ = HTTP 200 en 281 ms (le `ETIMEDOUT` du runner était transitoire) ; chunk `PremiumModal-*.js` servi avec le flag de rollback `premiumcompare=0` présent sur 6/6 → le comparatif TASK-P1-014 est LIVE sur les 6 domaines.
- **Bruit de CI, non régression** : `Pages Code-Only Release` = failure (« Refusing Pages-only release: changed files outside the allowlist ») — ce merge contient workflow + scripts + tests, la voie Pages-only ne s'applique pas ; ce gate échoue déjà sur 7 des 8 derniers pushes. Aucun impact production.
- **Recette terrain restante, NON simulée** : aucun push OneSignal réel déclenché par le correctif BUG-2026-019. Le workflow corrigé est en prod depuis le merge (il s'exécute sur le contenu de `main`) ; la preuve terrain = au moins 1 entrée segmentée `sg_premium` dans `scripts/automation/data/notifications-sent.json` au premier brief matinal couvrant une bascule réelle.

## 2026-12-02 - coding_agent (OpenCode) · BUG-2026-019 CORRIGÉ, voie 1 « câbler » (commit `2e176f605`) : l'alerte premium « ta plage bascule » était vendue au paywall mais jamais envoyée — branche agent/ux/task-p1-014-compare-honesty (PR #1579)
## 2026-12-02 - coding_agent (OpenCode) · TASK gate-alertes-page — Gater /alertes/ par défaut (pw_alertes=hub) — PR #1587, commit 7cade92dd

- **Défaut** : La page /alertes/ (+ EN/ES) existait déjà avec AlertHub (capture email gratuite + CTA premium proéminent) mais restait bloquée en variante `control`, donc jamais affichée par défaut.
- **Correction** : Le défaut `pw_alertes` passe de `"control"` à `"hub"` dans `src/Sargasses_PROD.jsx` (useState par défaut ~line 12505 + `AB_FREEZE_MAP["pw_alertes"]` ~line 1944). `?pw_alertes=0` conserve le rollback `control`. Aucun auto-open de PremiumModal sur /alertes/.
- **Fichiers** : 1 fichier (2 insertions, 2 suppressions) — `src/Sargasses_PROD.jsx`
- **Gate de ship local** : `npm run build` exit 0 · budget 208.0 ≤ 210 Ko gzip · smoke 4 tokens OK (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]) · `npm test` 358/361 OK (3 échecs pré-existants, aucun lié) · esbuild exit 0 · `php -l` N/A
- **Rollback** : `?pw_alertes=0` (URL) ou `git revert 7cade92dd`
- **Hors périmètre** : aucun prix, checkout, paiement, webhook, secret, DNS, Supabase écriture, RLS, données scientifiques/ERDDAP. Pas de dépendance ajoutée.
- **Déploiement** : PR #1587 ouverte sur `main` → auto-merge si CI verte (cloudflare-production.yml) → vérifier LIVE /alertes/ sur les 6 domaines.

---

## 2026-12-02 - coding_agent (OpenCode) · TASK-P2-001 Spliter PremiumModal.jsx — PR #1586 ouverte sur main, commit 9b0144b08

- **Défaut** : PremiumModal.jsx (~3 352 lignes) contenait inline la logique de paiement (doSubscribe, doSubscribeRef, useEffect, blocs walletRedirect/payWithWallet Apple/Google Pay, capturePayEmail/onPayEmailInput) rendant le composant difficile à maintenir et faisant circuler l'import circulaire avec CompareTable.
- **Correction** : extraction en sous-composants dédiés :
  - `src/lib/use-pay-gateway.js` — hook doSubscribe (logique Silver), walletRedirect, payWithWallet (sync, geste utilisateur), capturePayEmail, onPayEmailInput + état/ref associés

  - `src/components/PayGatewayHandler.jsx` — boutons wallet Apple Pay / Google Pay + réassurance, importe CompareTable depuis ./CompareTable.jsx

  - `src/components/PayErrorModal.jsx` — modal d'erreur présentationnel

  - `src/components/CompareTable.jsx` — CompareRow + CompareTable extraits (brise l'import circulaire avec PremiumModal)

  - `src/PremiumModal.jsx` — import usePayGateway + PayGatewayHandler, appel au hook, suppressions des blocs doSubscribe/wallet inline (remplacés par commentaires pointeurs)

  - `tests/unit/price-parity.test.cjs` — vérification sg_price_mismatch étendue au fichier hook

- **Fichiers** : 6 fichiers (700 insertions, 433 suppressions)
- **Gate de ship local** : `npm run build` exit 0 · budget 208.0 ≤ 210 Ko gzip · smoke 4 tokens OK (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]) · `npm test` PASS · esbuild 6 fichiers exit 0
- **Rollback** : `?flag=0` (URL) ou `git revert 9b0144b08`
- **Hors périmètre** : aucun prix, checkout, paiement, webhook, secret, DNS, Supabase écriture, RLS, données scientifiques/ERDDAP.
- **Déploiement** : PR #1586 ouverte sur `main` → auto-merge si CI verte (cloudflare-production.yml) → vérifier LIVE 6 domaines.
- **Branche/PR** : `agent/coding/TASK-P2-001` → PR #1586, commit `9b0144b08`, base `main`.

---

- **Défaut** : sur `dist/_gp/previsions/index.html` (mirror GP), og:site_name, JSON-LD WebApplication/Organization org names, JSON-LD Article headline/description/publisher/author et contenu noscript restaient en "Martinique" (cannibalisation GSC, données structurées incohérentes avec le domaine guadeloupe).
- **Correction** : `vite.config.js` (boucle toGpMirror) — 4 swaps ajoutés après protection des composites "Martinique et Guadeloupe" : (1) og:site_name → "Sargasses Guadeloupe", (2) "name":"Sargasses Martinique" → "Sargasses Guadeloupe" (couvre WebApplication + Organization + Article publisher + author), (3) Article headline/description standalone → Guadeloupe, (4) contenu noscript → Guadeloupe (composites protégés).
- **Fichier** : `vite.config.js` uniquement (1 file, 8 insertions).
- **Gate de ship local** : `npm run build` exit 0 · budget 208.0 ≤ 210 Ko gzip · smoke 4 tokens OK (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]).
- **Vérif dist** : `dist/_gp/previsions/index.html` — headline Guadeloupe, canonical/og URL guadeloupe, publisher Sargasses Guadeloupe, noscript H1 "Martinique et Guadeloupe" (composite protégé).
- **Rollback** : `git revert 3503c1440`.
- **Hors périmètre** : aucun prix, checkout, paiement, webhook, secret, DNS, Supabase écriture, RLS, données scientifiques/ERDDAP.
- **Déploiement** : PR #1585 ouverte sur `main` → auto-merge si CI verte (cloudflare-production.yml) → vérifier LIVE 6 domaines.
- **Branche/PR** : `agent/seo/sg-seo-tech-001` → PR #1585, commit `3503c1440`, base `63ddd9358`.

---
## 2026-12-02 - coding_agent (OpenCode) · SG-P1-002 Gater /previsions/ : J+0+J+1 gratuits, J+2→J+7 derrière paywall — PR #1583 MERGÉE (merge commit `63ddd9358`)

- **Défaut** : la page `/previsions/` affichait tout le forecast (J+0→J+7) gratuitement pour tous les visiteurs, sans aucun gating.
- **Correction** : `freeThreshold` passé de 1 à 2 dans `src/Sargasses_PROD.jsx` (`ForecastChart`) : J+0 et J+1 restent gratuits pour tous ; J+2→J+7 sont floutés pour les non-premium avec badge PREMIUM visible, bandeau de déverrouillage + CTA, et teaser strip des jours suivants. Hard block CTA supprimé au profit d'un gating partiel calqué sur `ForecastChart` / `BeachSheet`. Rollback : `?forecastgate=0`.
- **Fichier** : `src/Sargasses_PROD.jsx` uniquement (14 insertions, 18 suppressions).
- **Gate de ship** : `npm run build` exit 0 · budget 208.0 ≤ 210 Ko gzip · smoke 4 tokens OK (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]) · `npm test` PASS.
- **Rollback** : `?forecastgate=0` (URL) ou `git revert 99a8e7c01`.
- **Hors périmètre** : aucun prix, checkout, paiement, webhook, secret, DNS, Supabase écriture, RLS, données scientifiques/ERDDAP.
- **Déploiement** : PR #1583 mergée sur `main` → déploiement auto `cloudflare-production.yml` déclenché.
- **Branche/PR** : `agent/coding/gate-previsions-page` → PR #1583, commit `99a8e7c01`, merge `63ddd9358`.

---

## 2026-12-01 - coding_agent (OpenCode) · SG-HOME-HERO-V2 : hero photo + rangées horizontales + badge N°1 sur HomeHeroV2 — branche agent/coding/home-hero-visual-story

- **Défaut** : le hero d'accueil (`src/HomeHeroV2.jsx`) n'était qu'une structure minimale sans contenu visuel riche ni données réelles.
- **Correction** : réécriture du composant avec hero photo réelle (scene-atlas, pas d'IA), 3 rails horizontaux de plages réelles (sargassum.json + beaches-list.json), badge N°1 sur la plage la mieux notée, fraîcheur honnête via `lcLastObservationLabel` (fail-closed, pas de claim "EN DIRECT"), rollback `?homeherov2=0`.
- **Fichier** : `src/HomeHeroV2.jsx` uniquement.
- **Gate de ship** : build exit 0 · budget 208.1 ≤ 210 Ko gzip · smoke 4 tokens OK · guard tests PASS · 359/361 tests OK (2 échecs pré-existants).
- **Rollback** : `?homeherov2=0` (force control) ou `git revert` du commit.
- **Hors périmètre** : aucun prix, checkout, paiement, webhook, secret, DNS, Supabase écriture, RLS, données scientifiques/ERDDAP.
- **Déploiement** : à effectuer après merge PR sur `main` (cloudflare-production.yml auto).

---

## 2026-12-01 - growth_agent (OpenCode) · SG-HONESTY-APP-PILLS : suppression des claims de fraîcheur non fondés ("EN DIRECT"/"LIVE"/"en vivo") sur les surfaces app src/ · branche agent/growth/sg-honesty-app-pills (PR #1580)

- **Défaut** : claims de fraîcheur non fondés ("EN DIRECT", "LIVE", "en vivo", "en temps réel") sur 11 surfaces app (pilule, aria-label, CTAs carte, h1 SEO, clés de traduction `live:`).
- **Correction** : copy pure uniquement, réutilisation de `src/lib/format-freshness.mjs`. Libellés : "Observation du jour" / "today's observation" / "observación del día" ; "observation du jour" / "today's observation" / "observación del día" pour chasseMapCtaSummary. Claims négatifs honnêtes conservés.
- **Fichiers** : `src/Sargasses_PROD.jsx`, `src/StoryScenes.jsx`, `src/ScrollStory.jsx`, `src/BriefMatin.jsx`, `src/home-az-assets.js`, `src/lib/format-freshness.mjs`, `design/proto-home-az.html`, `src/ChasseHome.jsx`, `src/Conditions.jsx`, `src/HomeJuicy.jsx`, `src/PlanBRail.jsx`, `src/WhatsNewJournal.jsx`, `tests/unit/chasse-home-cta-freshness.test.cjs`, `tests/unit/rendered-dom-h1.test.cjs`.
- **Gate de ship** : build exit 0 · budget 208.1 ≤ 210 Ko gzip · smoke 4 tokens OK · `git diff --check` OK · tests ciblés PASS (rendered-dom-h1, chasse-home-cta-freshness, reliability-page, regional-homepage, puntacana-es).
- **Rollback** : `git revert 7129eeaf7` sur main → re-deploy auto < 15 min.
- **Hors périmètre** : aucun prix, checkout, paiement, webhook, secret, DNS, Supabase écriture, RLS, données scientifiques/ERDDAP.
- **Déploiement** : `cloudflare-production.yml` run #46769820110 → succès (6 régions : mq, gp, florida, puntacana, rivieramaya, tulum). Post-deploy-verify initial KO sur gp/rivieramaya (hash build différent = délai de propagation CDN), résolu : tous les 6 domaines servent v=v221 b=5900617c.
- **Vérification LIVE** : 6 domaines (sargasses-martinique.com, sargasses-guadeloupe.com, sargassummiami.com, sargassumpuntacana.com, sargassumcancun.com, sargazotulum.com) — aucun claim "EN DIRECT"/"LIVE"/"en vivo" de l'app détecté (matches trouvés = titres liens SEO, faux positifs).
- **Version LIVE déclarée** : v221 / b=5900617c (règle de publication respectée : CI validée → Cloudflare Production → 6 domaines LIVE).

## 2026-12-01 - coding_agent / qa (OpenCode) · TASK-P1-014 (suite 2) : comparatif honnête rendu sur les surfaces CAPTURE (Tulum) + preuve rendu des 2 étapes · branche agent/ux/task-p1-014-compare-honesty (PR #1574)

- **Défaut identifié** : le comparatif honnête livré en P2 n'était PAS rendu sur les régions en mode capture (Tulum). Preuve prod : `COMPARE_ROWS=[]` sur sargazotulum.com. Cause : `PAY_CAPTURE_ONLY` (Sargasses_PROD.jsx:1815) masque PassStorefront (`passOnly`, PremiumModal.jsx:2703) ; la table du flux classique est dans un bloc `!PAY_CAPTURE_ONLY` (IIFE Mollie l.3738-3812). Aucune ligne honnête rendue = tâche non tenue (règle du moat).
- **Correction** : définition UNIQUE `CompareTable`/`CompareRow` (variante peau claire `ink`) ; table rendue sur `WorldPaywall` (l.1341) + `ComicPaywall` (l.1728) — capture ET hors capture — et sur l'étape email de l'overlay capture (l.3716). Non-simultanéité vérifiée (overlay `translateX(-200vw)` tant que `payStep=false`).
- **Preuve rendu réelle** (émulation iPhone 12, `scripts/premium-compare-render-check.mjs`) : nominal 4 lignes · capture 4/4 sur l'écran paywall ET 4/4 sur l'étape email (CTA cliqué) · ComicPaywall (`?pwcomic=1`) 4/4 · rollback `?premiumcompare=0` absent sur les trois surfaces · ERRORS=[] · COMPARE_PROD=PASS.
- **Tests** : esbuild exit 0 · build OK · budget 208.1 ≤ 210 Ko · smoke 4 tokens verts.
- **Hors périmètre** : aucun prix, offre, caisse, webhook, secret ou donnée scientifique touché.

## 2026-12-01 - growth_agent (OpenCode) - SG-SEO-honesty-month-pages : claims « en direct » non fondés sur pages mois SEO — corrigé - PR #1578, branche agent/ux/month-pages-honesty, mergée sur main (commit 6423ed2c1)

- **Défaut identifié** : `scripts/lib/month-pages.cjs` affichait « Verdict en direct » / « Voir la carte en direct → » (FR), « Live verdict » / « See the live map → » (EN), « Veredicto en vivo » / « Ver el mapa en vivo → » (ES) — claims de fraîcheur « en direct » non fondés : le satellite livre 1 composite/jour (N-1 12:00Z), pas du temps réel.
- **Correction** : 6 edits libellés fr/en/es → « Verdict du jour » / « Voir la carte satellite → », « Today's verdict » / « See the satellite map → », « Veredicto del día » / « Ver el mapa satelital → ». Même classe de correction déjà appliquée sur `/offres/`, `/premium/`, `/pass/` et `Sargasses_PROD.jsx` (moat = honnêteté, AGENTS.md).
- **Fichier modifié** : `scripts/lib/month-pages.cjs`.
- **Tests** : `npm run build` exit 0 · `check-bundle-budget.cjs` 208,1/210 Ko gzip · `ux-smoke.mjs` 4 tokens OK (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]) · CI sur SHA exact `6423ed2c1` : test-frontend SUCCESS, perf SUCCESS, lighthouse-report SUCCESS, GitGuardian SUCCESS (4/4).
- **Déploiement** : run `cloudflare-production.yml` #46751412105 success sur main HEAD `3b3ff85c`.
- **Preuve LIVE** : 6 domaines HTTP 200, fingerprint `{"v":"v221","date":"2026-10-12","b":"d4f1151c"}` ; anciens claims « en direct/live/en vivo » absents sur FR/EN/ES ; nouveaux libellés honnêtes présents (« Verdict du jour », « carte satellite », « See the satellite map → ») ; CTA « satellite map » présent (EN).
- **Hors périmètre** : aucun prix, offre, caisse, webhook, secret, donnée scientifique ni ERDDAP touché.
- **Rollback** : `git revert 6423ed2c1f001ead7e48d28a9db28a8f68c9599d`.

## 2026-12-01 - data_agent (OpenCode) - SG-P1-002 suite : Sentinel false-positive structurel corrigé (cause cadence) - PR #1576, branche agent/data/SG-SENTINEL-cadence, mergée sur main (merge commit 9d6d2aa29)

**BUG-2026-015 / #1117 — le Sentinel `live-production-sentinel` n'est plus structurellement rouge.** NOAA AOML publie 1 composite AFAI par jour (libellé (N-1)T12:00Z) : l'âge dépasse donc structurellement les 900 min de ~03:00Z jusqu'au dépôt suivant (~19 h/nuit). Le SLA 900 min n'est **jamais abaissé** ; seule la CAUSE du dépassement est nommée.

- `scripts/lib/publication-cadence.cjs` (nouveau) : vocabulaire partagé `evaluatePublicationCadence` / `isStructuralCadence` / `PUBLICATION_DEADLINE_MINUTES` (deadline libellé+20h = 08:00Z), consommé par le Sentinel et la sonde ERDDAP (API publique inchangée).
- `scripts/autopilot/live-production-sentinel.cjs` : `checkDomain()` classe `cadence`+`cause` (STRUCTURAL_CADENCE / PUBLICATION_OVERDUE / UNVERIFIED_CAUSE) ; `buildReport()` décompte structuralBreaches vs realBreaches ; seul realBreaches fait ok=false ; annotations `::warning` (structurel) / `::error` (overdue).
- `scripts/probe-erddap-capture-window.cjs` : refactoré sur la lib partagée (pas de duplication).
- Tests : `live-production-sentinel.test.cjs` (+6 cas, 51 assertions PASS) ; `live-satellite-freshness-sentinel.test.cjs` (horloge déterministe + cas structurel/overdue, 32 assertions PASS) ; `npm test` 359/361 OK (2 échecs = copies `.claude/worktrees/`, hors contrat, préexistantes) ; `npm run build` exit 0.
- **Preuve LIVE** (6 domaines de production, lecture seule, `--skip-local`) : `LIVE_HEALTH=OK`, `incidents=0`, `operationalSlaBreaches=6` (tous STRUCTURAL_CADENCE), `realBreaches=0`, `structuralBreaches=6`, `overdueBreaches=0`, `unverifiedCauseBreaches=0`, exit 0.
- **CI sur le SHA exact** (`a6f988b3b`) : `test-frontend` success · `perf` success · `lighthouse-report` success · `GitGuardian Security Checks` success — 4/4.
- **Workflow sentinel déclenché sur main** : run `gh workflow run "Live Production Sentinel" --ref main` → run #46744321438 (statut à confirmer au merge de cette entrée).
- Aucun payload build committé ; `.ai/autopilot/observations/live-production-latest.json` non versionné (non committé).
- Rollback : `git revert a6f988b3b` sur `main` → redéploiement auto < 15 min.

---
## 2026-12-01 - growth_agent (OpenCode) - SG-CRO-PERFORMANCE-002 - FUSIONNÉ · DÉPLOYÉ · VÉRIFIÉ LIVE - PR #1573, branche agent/growth/sg-cro-perf-002 (+ post-merge-proof)

**Chaîne de preuve complète, sans saut : merge commit `368730d1` → run `cloudflare-production.yml` #46736192717 `success` → 6 domaines LIVE contrôlés.**

- **CI sur le SHA exact** (`gh api .../commits/<sha>/check-runs`) : `GitGuardian Security Checks` success · `test-frontend` success · `perf` success · `lighthouse-report` success — 4/4.
- **Déploiement canonique** : workflow `cloudflare-production.yml`, run `46736192717`, `status=completed conclusion=success`, déclenché par le push de `368730d1` sur `main`.
- **Version LIVE déclarée** (règle de publication : CI ✓ → déploiement ✓ → 6 domaines ✓) : `{"v":"v221","date":"2026-10-12","b":"d12dca2c","worker":"mq"}`. Le hash d'artefact `d12dca2c` diffère du build antérieur `184ce913` : déploiement neuf **prouvé par l'artefact**, pas par le seul statut du workflow.
- **6 domaines** (MQ, GP, Florida, Punta Cana, Riviera Maya, Tulum) : `/` = 200 partout ; `/offres/`, `/premium/`, `/pass/` = 200 partout.
  - `/offres/` : `min-height:44px` **6/6**, section `id="how"` 3 étapes **6/6**, **0 occurrence** de « en direct / temps réel / live map / mapa en direct » **6/6**, langues fr/en/es correctes.

  - `/premium/` : « carte satellite / satellite map / mapa satelital » **6/6**, ancien libellé **0/6**.

  - `/pass/` : « carte satellite » **6/6**, « carte en direct » **0/6**.

- **Rendu navigateur réel sur la production** (iPhone 13) : CTA `147x64` (MQ) · `162x64` (Miami) · `154x64` (Tulum) ; `pageerror`/`console.error` = **[]** sur les 3.
- **Mesures avant/après** (`C:\factory\REPORTS\perf402_before_mobile.json` vs `perf402_after_mobile.json`, iPhone 13, mêmes pages) : `/offres/` LCP **368 → 280 ms** et cibles tactiles **5 → 0** ; `/previsions/` LCP **604 → 520 ms** ; `/` et `/carte-sargasses/` dans le bruit (696→720, 532→616) — **non revendiqué** ; CLS 0 partout.
- **Cible résiduelle assumée** : `En savoir plus 78x14` (`src/Sargasses_PROD.jsx:15036`) est un lien **inline en fin de phrase** de la bannière RGPD → excepté par WCAG 2.5.8 ; hors périmètre consentement, non modifié.
- **Rollback disponible** : `git revert ea4c9700 8320a941` sur `main` → redéploiement auto < 15 min. Aucun ajout de feature, donc aucun flag runtime nécessaire.
- **Hors périmètre, suivi ajouté** : `scripts/lib/month-pages.cjs` (« Verdict en direct », « Voir la carte en direct → ») — P2 SG-SEO-honesty-month-pages dans `.ai/tasks.md`.

## 2026-12-01 - growth_agent (OpenCode) - SG-CRO-PERFORMANCE-002 - honnêteté fraîcheur + clarté /offres/ - branche agent/growth/sg-cro-perf-002

**Livré : corrections d'honnêteté visibles (claims « temps réel / en direct » non fondés) + clarté commerciale sur /offres/ — déployées là où la page est RÉELLEMENT servie.**

- **Constat build (preuve)** : la production ne sert NI `public/offres/index.html` NI `public/premium/index.html`. Tout déploiement passe par `scripts/prepare-ftp.cjs` (workflow `cloudflare-production.yml` l.310/468/690/696 → `wrangler deploy` du dossier ftp), qui **RÉGÉNÈRE** `/offres/` et `/premium/` via `scripts/lib/write-commercial-pages.cjs`. Vérifié LIVE : `https://sargasses-martinique.com/offres/` (4 244 o) contient « Choisir ce pass » — markup absent du dépôt, sortie de `buildOffersPage`. Éditer `public/offres/` ou `public/premium/` aurait eu **aucun effet en production** : mes premiers correctifs sur ces deux fichiers ont été reverts, les vrais le sont dans les générateurs.
- **`scripts/lib/offers-page.cjs`** (générateur /offres/, FR+EN+ES) :
  - « Les trois passes ouvrent exactement les mêmes fonctions — seule la durée change » (vérifié : trip7/p30/season débloquent les mêmes fonctions, seules les durées diffèrent — `src/lib/pricing.js`, `PASS_DAYS`).

  - Section « Comment ça marche, concrètement » : choix du pass → paiement **UNIQUE**, aucun abonnement ni renouvellement automatique → accès ouvert avec l'email saisi au paiement (parcours réel : checkout Mollie/Stripe → accès lié à l'email).

  - CTA des passes à `min-height:44px` : en production ils mesuraient **104×21 px** (sous la cible tactile, mesuré iPhone 13 sur la page live) → 44 px minimum + padding ; liens de pied agrandis (`padding:8px 6px`).

  - Aucun prix modifié (montants toujours lus depuis `commercial-catalog.cjs`, miroir serveur) ; aucun lien de paiement touché (`STRIPE_LIVE_LINKS` inchangé).

- **`scripts/lib/premium-page.cjs`** (/premium/, FR+EN+ES) : « carte en direct / live map / mapa en directo » → « carte satellite / satellite map / mapa satelital ». Le satellite livre ~1 composite/jour (N-1 12:00Z) : « en direct » est un claim de fraîcheur faux.
- **`public/pass/index.html`** : « carte en direct » → « carte satellite » (servi tel quel, non régénéré).
- **`src/Sargasses_PROD.jsx:6227`** (onboarding partagé `/` + routes carte) : « son état en temps réel » → « son état mesuré au satellite » (+ EN/ES alignés).
- **`public/pro/barrieres-vs-prevision/index.html`, `public/pro/cout-sargasses-hotel/index.html`** : `relTime()` affichait « EN DIRECT · il y a X » **même à 31 h de retard** (l'âge est affiché, mais le mot « EN DIRECT » dément l'âge) → « dernière observation satellite · il y a X » ; pill par défaut « données satellite en direct » → « données satellite » (+ 2 fallbacks JS identiques).
- **Preuve rendu réelle** (page réellement générée par `buildOffersPage` pour MQ, rendu headless iPhone 13) : CTA 3× ≥44 px, **0 cible <44 px**, section « comment ça marche » = 3 étapes, 0 erreur JS. Comparaison possible : la mesure AVANT a été prise sur la page de production actuelle (mêmes métriques, même device).
- **Non fait, périmètre respecté** : `scripts/lib/month-pages.cjs` (pages SEO mensuelles, plugin vite, 5 domaines) contient encore « Verdict en direct » / « Voir la carte en direct → » — générateur SEO = territoire Growth, suivi ajouté dans `.ai/tasks.md` plutôt qu'un élargissement silencieux de ce diff.
- **Gate de ship** : `npm test` **224/224** · `npm run build` exit 0 · `check-bundle-budget.cjs` **208,1/210 Ko gzip** · `ux-smoke.mjs` exit 0 (`ERRORS=[]`, `RM_INFINITE=[]`) · `tests/unit/commercial-offers-pages.test.cjs` PASS (5 régions harmonisées FR/EN/ES).
- **Rollback** : changements de copy purs, `git revert <commit>` → redéploiement < 15 min. Aucun flag runtime nécessaire (pas d'ajout de feature, pas de surface interactive nouvelle).
- Aucune modification de prix, checkout, paiement, secret, `dist/`, ni des fichiers des PR #1107 / #1561 / #1564 / #1565 / #1568 / #559.

## 2026-12-01 - data_agent (OpenCode) - SG-P1-002 - ERDDAP freshness recovery - branche agent/data/SG-P1-002-erddap-freshness-recovery

**SG-P1-002 livré : cause racine revue et prouvée, monitor ERDDAP corrigé et testé, aucun faux positif, SLA 900 min jamais abaissé (P0.67).**

- **Cause racine (preuve)** : cadence NOAA AOML AFAI = 1 composite par jour ; le libellé `(N-1)T12:00:00Z` devient lisible sur ERDDAP peu après 00:00Z du jour N (latence observée L+12h à L+19h30m, historique des payloads commités du 2026-11-19 au 2026-12-01). L'âge dépasse donc **structurellement** les 900 min de ~03:00Z jusqu'au prochain dépôt : la « brisure de SLA » est structurelle (source 1×/jour), pas un incident. Vérifié au 2026-12-01T18:45Z : aucune publication manquante (libellé `2026-11-30T12:00:00Z` déposé à 00:27Z le 12-01, dans la fenêtre normale ; âge 1845 min = profil quotidien normal de la source).
- **Correction code** (`scripts/probe-erddap-capture-window.cjs`) :
  - Nouveau `evaluatePublicationCadence()` : `ON_CADENCE` / `PUBLICATION_OVERDUE` / `PENDING` / `UNKNOWN`, deadline libellé+20h (08:00Z), fail-closed sur tout timestamp involu/futur (aucune invention d'âge).

  - Nouveau `classifyProbeOutcome()` : publication manquante → `::error` + exit 1 (actionnable) ; âge hors SLA mais `ON_CADENCE` → `::warning` + exit 0 (plus de faux positif) ; échec fetch/parse → `::error` + exit 1.

  - `SLA_MINUTES` reste **900** (P0.67 : jamais abaissé). Probe strictement read-only (aucune écriture, aucun secret, aucun déclenchement de production).

- **Workflow** (`.github/workflows/erddap-capture-window-monitor.yml`) : fenêtre `*/15 0-5` → `*/15 8-10` UTC. L'ancienne fenêtre aube n'échantillonnait que les heures où une source saine est brièvement dans le SLA et ne voyait jamais la publication ; en pratique GitHub ne la tirait que ~1×/jour (~06:47Z). La détection d'un dépôt manquant passe de ~19 h à ~15 min après la deadline 08:00Z.
- **Tests** : `tests/unit/erddap-capture-window-monitor.test.cjs` étendu (cadence, classification des alertes, exit codes, verrou de la fenêtre cron 08:00Z). Tous les contrats existants conservés (SLA 900, read-only, paths-ignore, aucun secret). PASS. Vérification LIVE du probe : `age=1845m | OUTSIDE_SLA | cadence=ON_CADENCE` → exit 0, aucun faux positif.
- **Réintégration PR #1568** (14 commits derrière main, CONFLICTING) : les 4 preuves SG-P1-001 sont archivées ; #1568 fermée en « superseded ». Le correctif canonical Punta Cana de #1568 n’est **pas** retenu (preuve ci-dessous) — décision documentée, pas une omission.
- Aucun changement de prix, checkout, paiement, secret ou offre commerciale. Aucun timestamp inventé : `erddapTimestamp` reste la seule source de l'âge publié.

## 2026-12-01 - coding_agent / qa (OpenCode) · TASK-P1-014 (suite) : comparatif déplacé sur la surface RÉELLEMENT affichée (PassStorefront) + preuve rendu PASS · branche agent/ux/task-p1-014-compare-honesty

- **Défaut identifié** : la table honnête avait été posée dans le flux classique de PremiumModal — rendu NULL par défaut. `openPremium` ouvre le flux `passOnly` (`pwPass=true && !PAY_CAPTURE_ONLY`, PremiumModal.jsx:2649) : seul PassStorefront s'affiche. Preuve : `?paywall=1` en émulation iPhone 12 → COMPARE_ROWS=[] (table absente du DOM) alors que dist/ contenait bien la chaîne. Un comparatif « honnête » que personne ne voit ne remplit pas la tâche.
- **Correction** : table insérée après `{trustRow}` dans la section V2 de PassStorefront (surface vue à 100 % des ouvertures paywall), même flag `compareTableOn`, même rollback `?premiumcompare=0`. Aucun prix/checkout touché.
- **Preuve rendu réelle** (`scripts/premium-compare-render-check.mjs`, émulation iPhone 12, captures `.render-proof/premium-compare-{default,rollback}.png`) :
  - COMPARE_REACH=paywall · COMPARE_ROWS=["Verdict jour","Prévision 7 jours","Alerte si ta plage bascule","Détail complet de la plage"] · COMPARE_ALL4=yes

  - COMPARE_FORBIDDEN_IN_DOM=[] · COMPARE_REMOVED_ABSENT=all · COMPARE_ROLLBACK=absent · ERRORS=[] · COMPARE_PROD=PASS

- **Tests** : esbuild exit 0 · build OK (4c1b034f) · budget 208.1 ≤ 210 Ko · smoke 4 tokens sur build frais.
- **Méthode** : premier tour faussement négatif — un `vite preview` périmé servait un build antérieur en mémoire (diagnostic par hash d'asset). Toute preuve est relancée sur build frais avant merge.

## 2026-12-01 - coding_agent / qa (OpenCode) · TASK-P1-014 comparatif Gratuit/Premium HONNÊTE + rollback ?premiumcompare=0 · branche agent/ux/task-p1-014-compare-honesty (commit 02a1727c5)

**Le comparatif du paywall promettait 3 choses qui n'existent pas — corrigé ligne par ligne contre le code.**

- **Défaut identifié** : la table « Compare Gratuit vs Premium » (PremiumModal.jsx) affichait 3 lignes non tenues :
  1. « Alertes push » gratuit ✗ — FAUX : le primer de statut est gratuit (Sargasses_PROD.jsx:7696 « On te prévient si ta plage change de statut. Gratuit. »), la cloche header et le toggle Compte sont ouverts à tous.

  2. « Historique 30j » premium ✓ — FAUX : aucune vue, aucun export, aucune API d'historique dans src/ (grep historique/history/export/csv/api = rien). Fonctionnalité inexistante.

  3. « Sans pub » gratuit ✗ premium ✓ — FAUX : aucune publicité n'est servie dans l'app (aucun adsbygoogle/AdSense/data-ad dans src/) ; laisser croire que le gratuit a des pubs est malhonnête.

  (+ « Prévision 3j » supprimée : palier fictif — la réalité est J+0 net, J1..J6 floutés, BeachSheet.jsx:541 `gated=!isPremium&&i>0`, CTA « Débloquer les 7 jours » :430.)

- **Correction** (24 insertions, 6 suppressions, 1 fichier) :
  - Table finale = 4 lignes, toutes vérifiées dans le code : « Verdict jour » ✓/✓ · « Prévision 7 jours » ✗/✓ · « Alerte si ta plage bascule » ✓/✓ · « Détail complet de la plage » ✗/✓ (gate réel ChasseHome.jsx:851 `isPremium&&fullDetailOn()`).

  - Rollback `?premiumcompare=0` (const module `compareTableOn`, pattern SG_QS identique à passUIV2 — survit au nettoyage des deep-links `?paywall=1`).

  - Aucun prix, offre, caisse, checkout ou webhook touché. pricing.js intact.

- **Tests réels** : esbuild exit 0 · `npm run build` OK · budget 208.1 ≤ 210 Ko (identique, aucune ressource ajoutée) · smoke 4 tokens (`FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`).
- **Nettoyage** : 15 scripts temporaires tmp-*.cjs / tmp-prod-*.mjs supprimés.
- **Rollback** : `?premiumcompare=0` masque la table (aucun autre effet).


## 2026-12-01 - coding_agent / qa (OpenCode) · SG-CRO-AHA-002 preuve PRODUCTION fiable · branche agent/ux/sg-cro-aha-002-planb-hardening (PR #1569, commit d2f56c7bc)

**La preuve de rendu contre un domaine de production est désormais fiable — trois pièges de mesure corrigés.**

- **Piège 1 — la fiche SEO statique recouvre le SPA.** `/plages/:slug` est d'abord rendu par le serveur en fiche statique `#sg-fiche-dive` (`position:fixed`, plein écran, copy « Voir la preuve · DÉFILE · MESURÉ AU SATELLITE »), **par-dessus** laquelle le SPA hydrate la vraie fiche (`.bsc-sheet` + bandeau verdict + rail Plan B). Les captures initiales montraient la couche statique (données réelles du build, 30 h) alors que le SPA tournait dessus. Le script masque `#sg-fiche-dive` **dans le navigateur uniquement** : aucune publication, aucun appel d'écriture.
- **Piège 2 — `locator.screenshot()` ne cadre pas le rail.** La sheet a un scroll interne + un en-tête sticky, et le rail comic est un **frère** du bandeau verdict : le DOM mesuré était juste, la capture était fausse (rail à `y=603`, hors pli, image vide de rail). Méthode retenue : `scrollIntoView({block:'start'})` → relecture du `getBoundingClientRect()` → capture **viewport**. Le DOM mesuré reste la référence.
- **Piège 3 — comptage des cartes.** Le rail comic = 3 plages propres + 1 bouton « Voir sur la carte » + le soft-ask géoloc → 5 `<button>` pour 3 plages. Comptage via `aria-label` (« …, propre, score NN/100 ») : `cards=3` exact.
- **Preuve prod (interception navigateur, SHA `3f95bbbe`, iPhone 12)** : `PLANB_COMIC-FRESH present rail=1 cards=3 dists=[env. 30/28/27 min] h=392 top=57 inVP=true`, `PLANB_CHASSE-FRESH present rail=1 cards=3 dists=[~4 km ×3] h=373 top=165 inVP=true`, `PLANB_CHASSE-ROLLBACK rail=0` (`?planbcomic=0`), `PLANB_COMIC-ROLLBACK rail=0` (`?planb=0`), `PLANB_ERRORS=[]`, `PLANB_PROD=PASS`. Contenu réel : « SARGASSES SUR TA PLAGE AUJOURD'HUI / PAS GRAVE — 3 PLAGES PROPRES PRÈS DE TOI / EN DIRECT · il y a 2 h », Anse Charpentier 82/100 env. 30 min, Grande Anse du Carbet 77/100 env. 28 min, CTA « ★ Activer mon alerte ».
- **Preuve live SANS interception (payload réel)** : `erddapTimestamp` 2026-11-30T12:00:00Z (30 h), verdict honnête « À VÉRIFIER · DERNIER STATUT OBSERVÉ · IL Y A 30 H · MESURÉ AU SATELLITE », `railCount=0` → aucune recommandation Plan B publiée en régime daté (contrat P0 tenu).
- **Contrôle des scores** : 82/77/63 viennent de `sargassum.json` (`afai` réel) ; les trois plages à 63 partagent `afai=0.05`. `beaches-list.json` porte un `status` statique parfois divergent (`mq004` = `moderate`) mais l'app priorise le statut satellite : comportement correct.
- **Live 6 domaines** : HTTP 200 sur `/`, `/version.json`, fiche plage, API données ; `stale=false`.
- **Interdits respectés** : script de preuve seulement — aucun prix, paiement, checkout, secret ; aucune donnée publiée ni modifiée.

---

## 2026-12-01 - coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ SG-CRO-AHA-002 P1 durcissement ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche agent/ux/sg-cro-aha-002-planb-hardening
Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£ÔûÆ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢## 2026-12-01 00:05 UTC ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ TASK-P0-FACTORY-V3-RESILIENCE (suite) : 3 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│fauts de la revue indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pendante corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│s, chacun verrouillÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ par un test (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)

├ö├Â┬╝├ö├Â├▒Ôö£├ÂÔö£ÔûôÔö£ÔòúÔö£├ÂÔö£├éÔö£├½## 2026-12-01 01:10 UTC Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« TASK-P0-FACTORY-V3-RESILIENCE (suite) : la CI r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelle a eu raison contre mon test Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« course de verrou, r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åles suppos├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós au lieu d'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtre prouv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós (PR #1563)

´╗┐## 2026-12-01 04:20 UTC ├ö├ç├Â TASK-P0-FACTORY-V3-RESILIENCE (suite) : revue ciblÔö£┬«e prÔö£┬«-fusion ├ö├ç├Â 1 DÔö£├½FAUT RÔö£├½EL trouvÔö£┬« sur la reprise aprÔö£┬┐s crash et corrigÔö£┬« (`PARKED` sans borne) Ôö¼├Ç PR #1563

﻿## 2026-12-01 05:05 UTC ÔÇö TASK-P0-FACTORY-V3-RESILIENCE (suite) : l'annonce de reprise ne pr├®c├¿de plus sa confirmation ÔÇö `recoverStale()` d├®tecte, `processJob()` annonce ┬À PR #1563

- **D├®faut** : `recoverStale()` ├®crivait `job.resumed` (`attempts + 1`) et l'├®tat durable `retrying` pour **chaque** mission abandonn├®e d├®tect├®e, **avant** que `claim()` n'en prenne une ÔÇö or un cycle n'en reprend qu'une. Mesur├® sur l'ancien code (r├®introduction temporaire, restauration en `finally`) : **3 annonces pour 1 tentative consomm├®e** + un ├®tat durable fant├┤me `{"state":"retrying","attempts":2}` sur la mission non reprise. L'observabilit├® d├®mentait la file durable ; `maxAttempts` devenait illisible apr├¿s incident.
- **Correctif** : `recoverStale()` = **d├®tection seule** (`job.stale_detected`, `attempts` mesur├®s) ; annonce (`job.resumed` + `retrying`) dans `processJob()` **apr├¿s** `claim()` et le verrou de mission, avec l'`attempts` **lu** dans la file ; `claim()` conserve le pid du porteur mort (`resumedFrom.previousPid` valait toujours `null` : lecture d'un champ que rien n'├®crit) ; `runOnce`/`runContinuous` transmettent `resumed`.
- **Tests** : `pipeline.test.cjs` **┬º11 + ┬º11bis**, 105/105 (86 avant) ÔÇö et **4 ├®checs mesur├®s sans le correctif**, donc le test verrouille le d├®faut. `resilience` 110/110 ┬À `npm test` 221/221 ┬À build exit 0 ┬À budget 209,9/210 Ko ┬À smoke 4 tokens ┬À `git diff --check` exit 0.
- **P├®rim├¿tre** : `scripts/factory-v3/**` (3 fichiers, +164/ÔêÆ15) + m├®moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**`. **Aucun merge, aucun d├®ploiement.**
- **Rollback** : `git revert c956b644a`.

---
## 2026-12-01 04:20 UTC ÔÇö TASK-P0-FACTORY-V3-RESILIENCE (suite) : revue cibl├®e pr├®-fusion ÔÇö 1 D├ëFAUT R├ëEL trouv├® sur la reprise apr├¿s crash et corrig├® (`PARKED` sans borne) ┬À PR #1563

- **D├®clencheur** : demande du commandant central d'examiner trois points pr├®cis avant toute fusion ÔÇö (1) `--agent-cmd` / `FACTORY_V3_AGENT_CMD`, (2) la cha├«ne r├®elle `PR ÔåÆ CI ÔåÆ merge`, (3) la reprise apr├¿s crash ÔÇö ┬½ faire examiner ┬╗, sans que la PR soit fusionn├®e pour autant.
- **M├®thode** : lecture du code r├®el, section par section, **sans s'appuyer sur le rapport**. Chaque affirmation ci-dessous est rattach├®e ├á une ligne de `run.cjs`.
- **Point 1 ÔÇö CONFORME.** `executeAgentTask` (l.407-452) : `spawnSync` via `runCmd`, `cwd: repoPath`, timeout born├®, sha **mesur├®** avant/apr├¿s. Sans ex├®cuteur configur├® ÔåÆ `AGENT_EXECUTOR_NOT_CONFIGURED` ÔåÆ BLOCKED. Pas d'opt-in d├®di├® : risque r├®siduel **assum├® et ├®crit en t├¬te de fichier** (l.54-81), pas masqu├®.
- **Point 2 ÔÇö CONFORME.** `authorized()` encha├«ne les pr├®requis (`merge` exige `publish`+`pr`+`ci`). `mergeToMain` (l.595-614) refuse sans num├®ro de PR r├®el, sans conclusion CI `success` r├®elle, sans `gh` ; il fusionne par `gh pr merge`, jamais par `git push origin main`. Le vieux d├®faut (push direct sur `main` sans CI ni PR) est mort.
- **Point 3 ÔÇö PAS de double ex├®cution, PAS de perte, MAIS 1 d├®faut r├®el.** Verrou de mission (l.792) + verrou global single-runner, tous deux fail-closed, aucun pr├®empt├® d'un d├®tenteur vivant. PARKED remet en file avec preuve (┬º7 le verrou). **D├®faut** : `attempts` n'├®tait incr├®ment├® qu'├á la reprise d'une mission `started` ; une mission **parqu├®e** repart en `pending`, donc aucune tentative n'├®tait consomm├®e et `maxAttempts` ne bornait plus rien ÔÇö un arr├¬t r├®p├®t├® r├®ex├®cutait la mission ind├®finiment, chaque ex├®cution ├®crasant la preuve pr├®c├®dente.
- **Preuve mesur├®e** (script hors d├®p├┤t, avant/apr├¿s) : avant ÔåÆ **10 ex├®cutions**, `attempts` bloqu├® ├á 0 ; apr├¿s ÔåÆ **3 ex├®cutions**, `attempts` 3, borne appliqu├®e.
- **Correctif (2 points, minimaux)** : `claim()` refuse aussi une `pending` ├á `attempts >= maxAttempts` ; `finish()` consomme une tentative ├á la remise en file. Test **┬º7bis** : 4 cycles r├®els avec STOP pos├® ÔåÆ exactement 3 ex├®cutions, mission conserv├®e sans doublon, motif intact.
- **Preuves mesur├®es** : `pipeline.test.cjs` **86/86** (77 avant) ┬À `resilience.test.cjs` 110/110 ┬À `npm test` 221/221 ┬À build exit 0 ┬À budget 209,9/210 Ko ┬À smoke 4 tokens ┬À `git diff --check` exit 0 ┬À `node --check` exit 0.
- **CI r├®elle, SHA `eecad5e0e`** : `perf` PASS (22 s) ┬À `test-frontend` PASS (2 min 13) ┬À `lighthouse-report` PASS (3 min 26) ┬À GitGuardian PASS ┬À Devin Review PASS ┬À `mergeStateStatus: CLEAN` (runs 46637180010 / 46637180050).
- **P├®rim├¿tre** : `scripts/factory-v3/**` (3 fichiers, +67/ÔêÆ1) + m├®moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touch├®. Aucun merge, aucun d├®ploiement.

- **DÔö£┬«clencheur** : demande du commandant central d'examiner trois points prÔö£┬«cis avant toute fusion ├ö├ç├Â (1) `--agent-cmd` / `FACTORY_V3_AGENT_CMD`, (2) la chaÔö£┬½ne rÔö£┬«elle `PR ├ö├Ñ├å CI ├ö├Ñ├å merge`, (3) la reprise aprÔö£┬┐s crash ├ö├ç├Â Ôö¼┬¢ faire examiner Ôö¼Ôòù, sans que la PR soit fusionnÔö£┬«e pour autant.
- **MÔö£┬«thode** : lecture du code rÔö£┬«el, section par section, **sans s'appuyer sur le rapport**. Chaque affirmation ci-dessous est rattachÔö£┬«e Ôö£├í une ligne de `run.cjs`.
- **Point 1 ├ö├ç├Â CONFORME.** `executeAgentTask` (l.407-452) : `spawnSync` via `runCmd`, `cwd: repoPath`, timeout bornÔö£┬«, sha **mesurÔö£┬«** avant/aprÔö£┬┐s. Sans exÔö£┬«cuteur configurÔö£┬« ├ö├Ñ├å `AGENT_EXECUTOR_NOT_CONFIGURED` ├ö├Ñ├å BLOCKED. Pas d'opt-in dÔö£┬«diÔö£┬« : risque rÔö£┬«siduel **assumÔö£┬« et Ôö£┬«crit en tÔö£┬¼te de fichier** (l.54-81), pas masquÔö£┬«.
- **Point 2 ├ö├ç├Â CONFORME.** `authorized()` enchaÔö£┬½ne les prÔö£┬«requis (`merge` exige `publish`+`pr`+`ci`). `mergeToMain` (l.595-614) refuse sans numÔö£┬«ro de PR rÔö£┬«el, sans conclusion CI `success` rÔö£┬«elle, sans `gh` ; il fusionne par `gh pr merge`, jamais par `git push origin main`. Le vieux dÔö£┬«faut (push direct sur `main` sans CI ni PR) est mort.
- **Point 3 ├ö├ç├Â PAS de double exÔö£┬«cution, PAS de perte, MAIS 1 dÔö£┬«faut rÔö£┬«el.** Verrou de mission (l.792) + verrou global single-runner, tous deux fail-closed, aucun prÔö£┬«emptÔö£┬« d'un dÔö£┬«tenteur vivant. PARKED remet en file avec preuve (Ôö¼┬║7 le verrou). **DÔö£┬«faut** : `attempts` n'Ôö£┬«tait incrÔö£┬«mentÔö£┬« qu'Ôö£├í la reprise d'une mission `started` ; une mission **parquÔö£┬«e** repart en `pending`, donc aucune tentative n'Ôö£┬«tait consommÔö£┬«e et `maxAttempts` ne bornait plus rien ├ö├ç├Â un arrÔö£┬¼t rÔö£┬«pÔö£┬«tÔö£┬« rÔö£┬«exÔö£┬«cutait la mission indÔö£┬«finiment, chaque exÔö£┬«cution Ôö£┬«crasant la preuve prÔö£┬«cÔö£┬«dente.
- **Preuve mesurÔö£┬«e** (script hors dÔö£┬«pÔö£Ôöñt, avant/aprÔö£┬┐s) : avant ├ö├Ñ├å **10 exÔö£┬«cutions**, `attempts` bloquÔö£┬« Ôö£├í 0 ; aprÔö£┬┐s ├ö├Ñ├å **3 exÔö£┬«cutions**, `attempts` 3, borne appliquÔö£┬«e.
- **Correctif (2 points, minimaux)** : `claim()` refuse aussi une `pending` Ôö£├í `attempts >= maxAttempts` ; `finish()` consomme une tentative Ôö£├í la remise en file. Test **Ôö¼┬║7bis** : 4 cycles rÔö£┬«els avec STOP posÔö£┬« ├ö├Ñ├å exactement 3 exÔö£┬«cutions, mission conservÔö£┬«e sans doublon, motif intact.
- **Preuves mesurÔö£┬«es** : `pipeline.test.cjs` **86/86** (77 avant) Ôö¼├Ç `resilience.test.cjs` 110/110 Ôö¼├Ç `npm test` 221/221 Ôö¼├Ç build exit 0 Ôö¼├Ç budget 209,9/210 Ko Ôö¼├Ç smoke 4 tokens Ôö¼├Ç `git diff --check` exit 0 Ôö¼├Ç `node --check` exit 0.
- **CI rÔö£┬«elle, SHA `eecad5e0e`** : `perf` PASS (22 s) Ôö¼├Ç `test-frontend` PASS (2 min 13) Ôö¼├Ç `lighthouse-report` PASS (3 min 26) Ôö¼├Ç GitGuardian PASS Ôö¼├Ç Devin Review PASS Ôö¼├Ç `mergeStateStatus: CLEAN` (runs 46637180010 / 46637180050).
- **PÔö£┬«rimÔö£┬┐tre** : `scripts/factory-v3/**` (3 fichiers, +67/├ö├¬├å1) + mÔö£┬«moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touchÔö£┬«. Aucun merge, aucun dÔö£┬«ploiement.

---

## 2026-12-01 01:10 UTC ├ö├ç├Â TASK-P0-FACTORY-V3-RESILIENCE (suite) : la CI rÔö£┬«elle a eu raison contre mon test ├ö├ç├Â course de verrou, rÔö£Ôöñles supposÔö£┬«s au lieu d'Ôö£┬¼tre prouvÔö£┬«s (PR #1563)

- **D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclencheur** : la CI a r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óellement tourn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬8 de `pipeline.test.cjs` en ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec, valeurs **interverties** : le runner refus├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó sortait en 130, le propri├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótaire du verrou en 3.
- **Cause racine** : le test lan├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬ait deux runners *sans d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ólai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propri├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótaire du verrou global est une **vraie course** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬8 passaient en CI (un seul d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ómarrage, une seule preuve, un seul refus affich├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó) : **le produit ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait correct**, y compris le refus single-runner. Le d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait dans le test, qui fixait des r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åles que le syst├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½me ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós**) : les r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åles sont **d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óduits d'une preuve** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« le pid du propri├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótaire du verrou est lu dans le journal (`runner.started`), c'est celui-l├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópreuve en ordre invers├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó** (le second runner part seulement apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s la preuve journalis├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe que le premier a pris le verrou ; `waitFor` born├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, pas un `sleep` devin├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó) + 2 assertions durcies (exactement un refus affich├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, motif de l'arr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿt lu dans le journal).
- **Le├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬on conserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe** : un test qui d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópend de l'ordonnancement de deux processus doit prouver **les deux** ordres. ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé 5/5 en local ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ ne vaut rien comme garantie Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« la CI est le seul endroit o├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├ª la course s'est manifest├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe ici, et elle a eu raison contre mon test.
- **Preuves mesur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s correction** : `pipeline.test.cjs` **77/77** (67 avant) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `resilience.test.cjs` **110/110** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `npm test` **221/221 (exit 0)** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `node --check` exit 0. CI au moment de la mesure : `perf` PASS ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `lighthouse-report` PASS ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `GitGuardian` PASS ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `test-frontend` FAIL (cause ci-dessus, ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ reconfirmer sur le nouveau SHA).
- **P├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½tre** : `scripts/factory-v3/tests/pipeline.test.cjs` + m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ómoire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó. Aucun merge, aucun d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement.
- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clencheur** : la CI a rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ellement tournÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª8 de `pipeline.test.cjs` en Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec, valeurs **interverties** : le runner refusÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ sortait en 130, le propriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢taire du verrou en 3.
- **Cause racine** : le test lanÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªait deux runners *sans dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢taire du verrou global est une **vraie course** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª8 passaient en CI (un seul dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢marrage, une seule preuve, un seul refus affichÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢) : **le produit Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait correct**, y compris le refus single-runner. Le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait dans le test, qui fixait des rÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆles que le systÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëme ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s**) : les rÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆles sont **dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢duits d'une preuve** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® le pid du propriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢taire du verrou est lu dans le journal (`runner.started`), c'est celui-lÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢preuve en ordre inversÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢** (le second runner part seulement aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës la preuve journalisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e que le premier a pris le verrou ; `waitFor` bornÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, pas un `sleep` devinÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢) + 2 assertions durcies (exactement un refus affichÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, motif de l'arrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØt lu dans le journal).
- **LeÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªon conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e** : un test qui dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ 5/5 en local Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú ne vaut rien comme garantie ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® la CI est le seul endroit oÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ la course s'est manifestÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e ici, et elle a eu raison contre mon test.
- **Preuves mesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës correction** : `pipeline.test.cjs` **77/77** (67 avant) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `resilience.test.cjs` **110/110** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `npm test` **221/221 (exit 0)** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `node --check` exit 0.
- **CI rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elle, deux passages** : 1er sur `f05c116e8` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `test-frontend` **FAIL** (run 46539115263), `perf`/`lighthouse-report`/`GitGuardian` PASS. AprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës correction du test, sur **`209042432`** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `perf` PASS (27 s) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `test-frontend` PASS (2 min 31) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `lighthouse-report` PASS (3 min 8) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º GitGuardian PASS Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º Devin Review PASS Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º **`mergeStateStatus: CLEAN`** (runs 46541456527 / 46541456549). Plus aucun check rouge.
- **PÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëtre** : `scripts/factory-v3/tests/pipeline.test.cjs` + mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢. Aucun merge, aucun dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement.
- **D├ö├Â┬úÔö¼┬½clencheur** : la CI a r├ö├Â┬úÔö¼┬½ellement tourn├ö├Â┬úÔö¼┬½ sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du ├ö├Â┬╝Ôö¼Ôòæ8 de `pipeline.test.cjs` en ├ö├Â┬úÔö¼┬½chec, valeurs **interverties** : le runner refus├ö├Â┬úÔö¼┬½ sortait en 130, le propri├ö├Â┬úÔö¼┬½taire du verrou en 3.
- **Cause racine** : le test lan├ö├Â┬úÔö¼Ôòæait deux runners *sans d├ö├Â┬úÔö¼┬½lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propri├ö├Â┬úÔö¼┬½taire du verrou global est une **vraie course** Ôö£├ÂÔö£├ºÔö£├é en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du ├ö├Â┬╝Ôö¼Ôòæ8 passaient en CI (un seul d├ö├Â┬úÔö¼┬½marrage, une seule preuve, un seul refus affich├ö├Â┬úÔö¼┬½) : **le produit ├ö├Â┬úÔö¼┬½tait correct**, y compris le refus single-runner. Le d├ö├Â┬úÔö¼┬½faut ├ö├Â┬úÔö¼┬½tait dans le test, qui fixait des r├ö├Â┬ú├ö├Â├▒les que le syst├ö├Â┬úÔö¼ÔöÉme ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touch├ö├Â┬úÔö¼┬½s**) : les r├ö├Â┬ú├ö├Â├▒les sont **d├ö├Â┬úÔö¼┬½duits d'une preuve** Ôö£├ÂÔö£├ºÔö£├é le pid du propri├ö├Â┬úÔö¼┬½taire du verrou est lu dans le journal (`runner.started`), c'est celui-l├ö├Â┬úÔö£├¡ qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-├ö├Â┬úÔö¼┬½preuve en ordre invers├ö├Â┬úÔö¼┬½** (le second runner part seulement apr├ö├Â┬úÔö¼ÔöÉs la preuve journalis├ö├Â┬úÔö¼┬½e que le premier a pris le verrou ; `waitFor` born├ö├Â┬úÔö¼┬½, pas un `sleep` devin├ö├Â┬úÔö¼┬½) + 2 assertions durcies (exactement un refus affich├ö├Â┬úÔö¼┬½, motif de l'arr├ö├Â┬úÔö¼┬╝t lu dans le journal).
- **Le├ö├Â┬úÔö¼Ôòæon conserv├ö├Â┬úÔö¼┬½e** : un test qui d├ö├Â┬úÔö¼┬½pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. ├ö├Â┬╝Ôö¼┬ó 5/5 en local ├ö├Â┬╝├ö├▓├╣ ne vaut rien comme garantie Ôö£├ÂÔö£├ºÔö£├é la CI est le seul endroit o├ö├Â┬ú├ö├▓├║ la course s'est manifest├ö├Â┬úÔö¼┬½e ici, et elle a eu raison contre mon test.
- **Preuves mesur├ö├Â┬úÔö¼┬½es apr├ö├Â┬úÔö¼ÔöÉs correction** : `pipeline.test.cjs` **77/77** (67 avant) ├ö├Â┬╝Ôö£├ç `resilience.test.cjs` **110/110** ├ö├Â┬╝Ôö£├ç `npm test` **221/221 (exit 0)** ├ö├Â┬╝Ôö£├ç `node --check` exit 0.
- **CI r├ö├Â┬úÔö¼┬½elle, deux passages** : 1er sur `f05c116e8` Ôö£├ÂÔö£├æÔö£├Ñ `test-frontend` **FAIL** (run 46539115263), `perf`/`lighthouse-report`/`GitGuardian` PASS. Apr├ö├Â┬úÔö¼ÔöÉs correction du test, sur **`209042432`** Ôö£├ÂÔö£├æÔö£├Ñ `perf` PASS (27 s) ├ö├Â┬╝Ôö£├ç `test-frontend` PASS (2 min 31) ├ö├Â┬╝Ôö£├ç `lighthouse-report` PASS (3 min 8) ├ö├Â┬╝Ôö£├ç GitGuardian PASS ├ö├Â┬╝Ôö£├ç Devin Review PASS ├ö├Â┬╝Ôö£├ç **`mergeStateStatus: CLEAN`** (runs 46541456527 / 46541456549). Puis sur le SHA de t├ö├Â┬úÔö¼┬╝te **`8cd5d3388`** (commit `.ai/` seul, qui a relanc├ö├Â┬úÔö¼┬½ toute la CI) Ôö£├ÂÔö£├æÔö£├Ñ `perf` 24 s ├ö├Â┬╝Ôö£├ç `test-frontend` 2 min 37 ├ö├Â┬╝Ôö£├ç `lighthouse-report` 3 min 19 ├ö├Â┬╝Ôö£├ç GitGuardian PASS ├ö├Â┬╝Ôö£├ç Devin Review PASS ├ö├Â┬╝Ôö£├ç `mergeStateStatus: CLEAN` (runs 46542943360 / 46542943170). Plus aucun check rouge, sur chaque SHA pouss├ö├Â┬úÔö¼┬½.
- **P├ö├Â┬úÔö¼┬½rim├ö├Â┬úÔö¼ÔöÉtre** : `scripts/factory-v3/tests/pipeline.test.cjs` + m├ö├Â┬úÔö¼┬½moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touch├ö├Â┬úÔö¼┬½. Aucun merge, aucun d├ö├Â┬úÔö¼┬½ploiement.

---

## 2026-12-01 00:05 UTC Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« TASK-P0-FACTORY-V3-RESILIENCE (suite) : 3 d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófauts de la revue ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendante corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós, chacun verrouill├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par un test (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)

- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│clencheur** : revue indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pendante (agent adversarial, verdict Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├Â├® SAIN, 3 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│fauts hors blocage Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£ÔöñÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ) sur la rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│criture de Factory V3. Aucune fabulation dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tectÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e ; 3 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│fauts rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│els, corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│s ici.
- **D1 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tat versionnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ (`MOYEN`)** : `scripts/factory-v3/state/` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tait suivi par Git (7 fichiers : `factory.lock` + 6 preuves JSON). Un verrou committÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ valant `{"pid":19504,...}` bloque en fail-closed toute machine oÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£ÔöñÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£┬¬ ce PID est recyclÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ blocage artificiel, sans message actionnable. Les preuves contenaient dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñts, branches, shas et messages d'erreur internes. CorrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ : rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢gle `.gitignore` (miroir de `scripts/local-factory/state/`) + `git rm --cached` ; **les 7 fichiers sont conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│s sur disque** (vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│). Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöécriture du `.gitignore` en Buffer (fichier non-UTF-8 : l'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│dition texte aurait remplacÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ chaque octet non valide).
- **D2 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ coutures d'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│lÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│vation de privilÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢ges (`MOYEN-FAIBLE`)** : `__resetGrants` / `__resetJobState` exportÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│crivaient dans l'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tat global du module (`granted`, `globalJobState`). `require('run.cjs').__resetGrants(new Set(['publish','merge']))` suffisait Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö£┬í s'auto-attribuer le droit de fusionner, hors `applyCli()`, donc hors contrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñle de la ligne de commande. Aucun test ne les utilisait. **SupprimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es** (pas Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├Â├® rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│servÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es aux tests Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£ÔöñÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ) + assertion Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├Â├® aucun export prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│fixÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ `__` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£ÔöñÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ dans `resilience.test.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬úÔö¼┬¼12.
- **D3 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ verdict mort (`MINEUR`)** : `NOT_IMPLEMENTED` dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│clarÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ dans `VERDICTS` et Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│crit par aucun site de production ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ le test de vocabulaire couvrait un Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tat inatteignable. RetirÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ ; `RUNNING` aussi (Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tat de cycle de vie, pas verdict). Le vocabulaire est dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│sormais **appliquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│**, pas dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│claratif : `upsertMission()` refuse en fail-closed un verdict ou un Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tat hors vocabulaire (`tests` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬úÔö¼┬¼9 : Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│galitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ tableau ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ verdicts rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ellement Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│crits + refus explicite).
- **Assertion fautive corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e (mienne, pas du code)** : mon test Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬úÔö¼┬¼12 donnait `--authorize-deploy` seul et attendait `authorized('deploy') === true`. C'est faux : `deploy` exige toute la chaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöéne (`merge ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ pr ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ ci ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ publish`). L'assertion ouvrait maintenant la chaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöéne complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢te ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ le code Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tait bon, la preuve Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tait mal posÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e.
- **Risque rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│siduel documentÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│** : `--agent-cmd` / `FACTORY_V3_AGENT_CMD` exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cute une commande arbitraire (`spawnSync`) dans le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñt de la mission, sans opt-in `--allow-*` dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│diÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│. Volontaire (sans exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cuteur rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│el, aucune mission n'aboutit) ; compensations et limites Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│crites dans l'en-tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐te de `run.cjs`, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö£┬í lire avant d'autoriser un agent.
- **Preuves mesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es** : `resilience.test.cjs` **110/110** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `pipeline.test.cjs` **67/67** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `npm test` **221/221 (exit 0)** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ scan statique indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pendant **103/103** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ build exit 0 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ budget **209,9/210 Ko** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ ux-smoke 4 tokens OK.
- **PÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢tre** : `.gitignore` + `scripts/factory-v3/**` + `.ai/`. Aucun prix, offre, caisse, webhook, secret, `src/**`, `public/api/**` touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│. Aucun merge ni dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ploiement.

---

## 2026-11-30 23:17 UTC ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ TASK-P0-FACTORY-V3-RESILIENCE : `scripts/factory-v3/run.cjs` cesse de fabriquer des preuves et de pousser sur `main` sans autorisation (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)

- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│fauts corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│s** (findings `SG-24H-F01` A1/A2/A3 du plan d'amÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│lioration `docs/reports/SG-24H-IMPROVEMENT-PLAN.md`) : `commitSha: 'sim-' + Date.now()` (aucun agent appelÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│, aucun commit) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `prNumber: Math.floor(Math.random()*1000)+1` + URL `├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿ/pull/123` codÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e en dur Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ CI `setTimeout(10 s)` puis `passed:true` (aucune CI lue) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `deploy()` `setTimeout` puis `url: 'https://sargagame.example.com'` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `liveVerify()` `setTimeout(3 s)` puis `afterState: 'all-targets-200'` (les 6 domaines jamais interrogÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│s) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `runTests()` lisait `result.status` sur le rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│sultat de `execSync(..., {encoding:'utf8'})` qui est une **CHAÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├╗├åNE** (`status` toujours `undefined`, et `result.stdout.slice()` levait une `TypeError` avalÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e par le `catch`) donc Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│chouait **mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐me sur un repo vert** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `mergeToMain()` faisait `git checkout main` + `git merge --no-ff` + `git push origin main` sans aucune autorisation ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ un push sur `main` dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│clenchant le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ploiement production automatique.
- **LivrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│** : `scripts/factory-v3/run.cjs` rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│crit (~1 300 lignes, en-tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐te listant chaque dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│faut supprimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ et son motif) + 4 modules neufs `scripts/factory-v3/lib/{atomic,lock,queue,journal}.cjs`, construits sur les primitives **dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│jÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö£┬í Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es** de `scripts/autopilot/lib/` (verrou atomique, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tat durable, reprise aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢s crash, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│criture atomique) plutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñt qu'en rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│inventant.
- **Politique d'autorisation** : chaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöéne `ACTIONS` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö£┬í exigences cumulatives ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ `publish` (`--allow-publish`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ `pr` (`--allow-pr`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ `ci` (`--allow-ci-wait`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ `merge` (`--authorize-merge`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ `deploy` (`--authorize-deploy`), et `verify` (`--allow-live-verify`) indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pendant. `--live` n'accorde **rien**. `PROTECTED_BRANCHES = {main, master}` : refus de mutation **avant** tout commit/push. `applyCli(parsed)` est l'unique poseur de droits ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ la CLI et les tests empruntent le mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐me chemin, un droit ne peut pas Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐tre ouvert dans un test sans l'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐tre en production.
- **RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│silience** : file durable idempotente (aucun doublon de mission, aucun doublon de `jobId`, historique bornÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö£┬í 200), verrou global single-runner + verrou par mission (aucune double exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cution mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐me avec deux processus concurrents), reprise des verrous poussiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│reux avec backup, refus fail-closed sur verrou corrompu ou binaire, heartbeat en mode `once` comme en continu et Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö£┬í chaque Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tape, arrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐t sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│curisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ (SIGINT/SIGTERM/fichier STOP ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ sortie code 130 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│libÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e, mission remise en file, verdict `PARKED`), transmission standardisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e (journal JSONL + `status.json` + preuve JSON par mission).
- **Aucune simulation ne passe pour un rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│sultat rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│el** : une Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tape qui ne s'exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cute pas rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ellement est `BLOCKED` avec son motif ; `deployCmd: null` sur les trois dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñts ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ `deploy()` est `BLOCKED` **par construction**. (Le verdict `NOT_IMPLEMENTED`, un temps mentionnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ ici, a Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ retirÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ du vocabulaire le 2026-12-01 : il n'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tait Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│crit par aucun site de production.)
- **Preuves mesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es** : `scripts/factory-v3/tests/resilience.test.cjs` **101/101 vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rifications** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `scripts/factory-v3/tests/pipeline.test.cjs` **67/67** (vrais processus concurrents, vrais dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│pÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñts git temporaires, aucun rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│seau hors boucle locale) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ scan statique anti-fabulation **101/101** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `npm test` **221/221 fichiers OK (exit 0)**.
- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│fauts trouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│s puis corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│s pendant la vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rification** (5) : `recoverStale()` annonÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬úÔö¼┬¼ait `retrying` une mission aux tentatives Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│puisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es (supervision mensongÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢re) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ le heartbeat n'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tait jamais Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│crit en mode `once` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ `enqueue()` pouvait crÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│er deux entrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│es de mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐me `jobId` (preuve ambiguÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├Â├®) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ le `jobId` gÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ n'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│tait pas garanti unique dans la file Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ les tests laissaient un rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│sidu complet dans `%TEMP%` aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢s chaque exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cution (`rmSync` silencieux avalÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│, EPERM Windows).
- **PÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬úÔö£┬¢tre** : `scripts/factory-v3/**` + mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `public/api/**`, `src/**` touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│. Aucun merge ni dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ploiement. Rollback : `git revert` du commit.
- **Reste ouvert (honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£├┐tement non prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│)** : le chemin PR ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ CI ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬¼├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬ fusion n'est pas exercÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ par les tests (hors-ligne, `gh` volontairement jamais appelÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│) ; la vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│rification live rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│elle n'est testÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│e qu'en boucle locale `127.0.0.1`, jamais sur les 6 domaines de production.

---

## 2026-11-30 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬½ SG-P1-002 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬«Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ª├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£ÔöéTAPE 2 : correction du rollback des flags UI sur deep-link `?paywall=1` (branche `agent/coding/SG-P1-002-wt`, sur `main@ae80a021`)

**Correction d'un d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│EL livr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó en production + verrous de non-r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógression.**

- **D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut identifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (prod)** : la version merg├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe par l'autopilot (`318f47def`) avait ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ót├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó commit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe depuis un ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat INTERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│DIAIRE du worktree Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« le `useMemo` de s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ólection Plan B et le gate `planB.length>0` manquaient dans `BeachSheetComic`. Preuve mesur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe : `tests/unit/beach-sheet-satellite-freshness.test.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│CHOUE sur le code de production Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« `AssertionError: Plan B recommendations must not rely on stale regional statuses (current only)`. L'entr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódente annon├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬ait ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé 2 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchecs pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó-existants non li├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ PlanB ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ : inexact (le second, `sitemap-guard-beach-pages.test.cjs`, est un artefact de worktree sans `dist/`).
- **Correction** : s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ólection Plan B remont├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe en `useMemo` dans `BeachSheetComic` (gate fra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cheur P0 `< 12 h` via `c`, m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│le, plafond 60 km atteignable, 3 plus proches) ; le rail canonique unique ne se monte que si une recommandation existe r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óellement (`PLANB_ON && planB.length>0 && (avoid|moderate)`). `src/PlanBRail.jsx` se masque d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ój├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ seul (`if(!clean.length)return null`) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« aucun rail vide possible.
- **Verrous ajout├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós** : `tests/unit/planb-rail-canonical.test.cjs` (29 assertions) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« rendu unique canonique, absence de `PlanBPanel` orphelin, `PLANB_ON` ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócut├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut (rollback `?planb=0`), contre-├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópreuve de la gate fra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cheur sur 4 couples d'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat. Classe de d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut verrouill├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe : un build vert ne d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótecte pas les globales non li├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes (cf. d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut `isDated`, P0).
- **D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement** : `.github/workflows/pages-code-only-release.yml` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« `src/PlanBRail.jsx` ajout├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ l'allowlist (le chunk lazy doit pouvoir d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclencher les releases code-only).
- **Outil de preuve** : `scripts/planb-render-check.mjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« rendu navigateur r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel (mobile 390├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ844 + desktop 1440├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ900) avec horodatage satellite forc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ 2 h ; compte les rendus du rail (1 attendu) et capture le badge LIVE.
- **Preuve de rendu R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ELLE (v3, 2 surfaces ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ 3 contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åles)** Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« `PLANB_RENDER=PASS`, `PLANB_ERRORS=[]`, sur le build de production servi par `vite preview` (aucune donn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe publi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe : fixture intercept├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe dans le navigateur, m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme technique que `ux-smoke.mjs`) :
  - Surface COMIC (deep-link SEO `/plages/plage-des-salines` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `BeachSheetComic`, chunk lazy `PlanBRail.jsx`) : observation 2 h + plage cible `avoid` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª rail PR├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│SENT, rendu **unique** (`railInSheet=1`), badge honn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿte ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé EN DIRECT ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ il y a 2 h ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║, 3 plages propres r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelles (Plage de la Fran├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬aise Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« Fort-de-France, env. 8 min, 82/100 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé le + s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║r ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ ; Anse Madame Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« Schoelcher, env. 12 min, 82/100). Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle n├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógatif 30 h Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª rail ABSENT + bandeau `beach-sheet-forecast-paused`. Rollback `?planb=0` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª rail ABSENT.

  - Surface CHASSE (d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut prod `chasse=true`, clic pin carte Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `ChasseDetail` `.lc-detail-planb`) : 2 h Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª rail PR├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│SENT, 3 cartes r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelles (Anse Caritan, Plage du Bourg (Sainte-Anne), Plage des Boucaniers Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« toutes 72/100, ~4 km), libell├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé Plages propres les plus proches, v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes au satellite ce matin. ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║, fra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cheur ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé Observation satellite r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócente. ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║. Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle n├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógatif 30 h Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª ABSENT + ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé Observation il y a 30 h : historique, pas un verdict actuel. ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║. Rollback `?planbcomic=0` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª ABSENT.

  - Bug de preuve corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó en route : la surcouche auto-ouverte WeekHub doit ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtre ferm├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe par SA croix (`.wk-close`) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« un `Escape` ou un s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ólecteur g├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ón├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órique fermait la fiche elle-m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme et masquait le rail.

- **Gate de ship (branche hardening)** : `esbuild` exit 0 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `npm run build` exit 0 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `check-bundle-budget.cjs` **208,1 Ko Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñ 210 Ko** (exit 0) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `ux-smoke.mjs` exit 0, 4 tokens litt├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óraux (`FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `npm test` **222/222 fichiers OK** (exit 0).
- **├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel des donn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes au moment du contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle** : payload `public/api/copernicus/sargassum.json` `erddapTimestamp` 2026-11-30T12:00:00Z (~20 h) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª l'app sert honn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtement le r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógime dat├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : pas de verdict actif, pas de pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óvisions, pas de Plan B (contrat P0 tenu en production, pas de fake freshness).
- **Interdits respect├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós** : aucun changement de prix, offre, checkout, paiement, webhook, secret. Rollback disponible : `?planb=0`.

---

## 2026-12-01 - coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ SG-CRO-AHA-002 P1 Plan B ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement prod ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche agent/ux/sg-cro-aha-002-plan-b-freshness Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª main (commit 64c42b36f, PR #1566)

**SG-CRO-AHA-002 P1 Plan B d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploy├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó en production sur les 6 domaines Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó live.**

- Plan B extrait dans `src/PlanBRail.jsx` (chunk lazy `PlanBRail-*.js`, 6.70 kB / 2.89 kB gzip), rendu une seule fois (canonique) sous `<Suspense fallback={null}>` dans `BeachSheet`, ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótats loading/empty/error/success g├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ór├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós.
- `PLANB_ON` activ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut (`return true`), rollback `?planb=0`.
- Gate fra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cheur P0 : `isSatelliteFresh12h(sargData)` requis dans BeachSheet + BeachSheetComic.
- Build Vite `VITE_REGION=puntacana` exit 0 ; bundle 207.5 Ko gzip Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñ 210 Ko ; ux-smoke 4 tokens OK ; tests 219/221 (2 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchecs pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó-existants non li├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ PlanB).
- Push `HEAD:main` accept├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (`2be89bcc3` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `64c42b36f`), d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement auto Cloudflare Production d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclench├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó.
- Live v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó HTTP 200 sur 6/6 domaines : sargasses-martinique.com, sargasses-guadeloupe.com, sargassummiami.com, sargassumpuntacana.com, sargassumcancun.com, sargazotulum.com.
- Aucun changement de prix, checkout, webhook, secrets, paiement CB r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel.

---

## 2026-12-01 - coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ TASK-P1-012 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement prod ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche agent/coding/TASK-P1-012 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª main (commit 6dbb969a6)

**TASK-P1-012 livr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó en production sur sargassumpuntacana.com Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó live.**

- Canonical Punta Cana corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : `sargasses-martinique.com` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `sargassumpuntacana.com` sur les pages pro ES + EN (canonical, hreflang, og:url, og:image, JSON-LD, breadcrumbs, liens internes) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 23 refs ES + 24 refs EN.
- Formulaire B2B `<form id="sg-b2b-form">` pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósent sur `/es/sargazo-para-hoteles/` (email/nom Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª POST /api/b2b-trial.php, flag rollback `?b2bform=0`).
- Build puntacana : exit 0, bundle 209.5 Ko gzip Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñ 210 Ko (budget OK).
- ux-smoke : 4 tokens OK (`FUNNEL_REACHED=map+fiche+paywall`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `ERRORS=[]`, `RM_INFINITE=[]`).
- Live v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : `sargassumpuntacana.com/es/sargazo-para-hoteles/` HTTP 200, contenu ES, formulaire B2B visible, pas d'erreur JS/r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óseau.
- Prix/paiement/secrets inchang├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós (directive P0 respect├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe).

---

## 2026-11-19 - coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ TASK-P1-012 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ PR #1479 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche agent/coding/TASK-P1-012

**Form capture leads B2B sur landing h├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åteli├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½re (FR + EN/ES).**

- `scripts/lib/region-seo-pages.cjs` (buildHotelLanding) : `<form id="sg-b2b-form">` email/nom Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª POST /api/b2b-trial.php, CSS inline `.formbox`/`.formnote`, flag rollback `?b2bform=0` masque `#sg-b2b-form-wrap`
- `scripts/lib/hotel-landing-fr.cjs` (buildHotelLandingFr) : m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme formulaire FR, m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme flag rollback
- Pas de JS eager ajout├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª budget bundle inchang├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (210.0 Ko Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñ 210 Ko gzip)
- Prix/paiement/secrets inchang├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós, pas de modification checkout
- `npm run build` exit 0, `php -l` OK, `ux-smoke.mjs` 4 tokens OK

D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement production BLOQU├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ (ERDDAP stale) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« PR non-d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploy├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó.

---

## 2026-11-04 - coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ Mission P0.67 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branches ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬5/├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬7/├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬1/├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬4 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ 4 Draft PR (#1243, #1247, #1252) + 1 fusion (#1244)

**S├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócurit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó paiement, honn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtet├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó de fra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cheur, s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óparation de release, s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócurit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó des automatisations sortantes.**

- **├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬1 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« garde-fou identifiants secrets** (PR #1247 Draft) : `scripts/scan-hardcoded-credentials.cjs`
  (6 r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½gles, classifieur caract├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½re par caract├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½re, masque d'empreinte, exit 1 sur finding) +

  14 sondes de test. CI `138/138`, `scanned=970 findings=0`. Bug latent d'offset corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó au passage :

  la construction `line.length + 1` d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órivait de 1 par ligne CRLF et MASQUAIT de vrais secrets.

  Reste ouvert : la source autoritaire `sg-payments` n'est pas dans le d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt (0 occurrence des 5

  marqueurs) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« aucun miroir invent├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ; corrections F1-F3/F5-F7 et rotation ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ faire avec le fondateur.

- **├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬4 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« purge analytics fail-closed** (PR #1252 Draft) : le cron appelait le script de purge en
  destructeur PAR D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│FAUT, 4├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ/jour, sans identit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó d'op├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órateur ; le dernier DELETE r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel est parti en

  `return=minimal` (nombre supprim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó inconnaissable). Dry-run d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósormais par d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut, `--execute` exige

  `--approved-by=<identit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó>`, plancher `--days` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ 90 j, `return=representation`+`select=id` recoup├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó

  avec `content-range` (arr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿt imm├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódiat sur ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócart), re-comptage post-boucle. Workflow : input

  `purge_analytics` (d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut false, mod├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½le `relance-gap`), cron en dry-run, chemin manuel portant

  `github.actor`. Tests 7Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª22 + 17 nouveaux assertions ; falsification CAUGHT ; CI `139/139`.

- **├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬5 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« fra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cheur avant paiement SOS** (PR #1243 Draft) : `handleBuy` n'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ómet plus
  `window.__sosHandleBuyCalled`/`track`/`POST /api/mollie` si `observationCurrent !== true`.

  CTA maintenu actif (assert├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par l'E2E) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª blocage explicite au clic.

- **├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬7 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógression `main`** (PR #1244 fusionn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe) : regex de chemin natif dans
  `region-seo-methodology-scope.test.cjs`.

- **Mesur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó et ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ retenir** : budget bundle ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ **210.0 / 210 Ko, marge nulle** ; SLA de fra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│cheur en
  RUPTURE sur les 6 r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógions (`erddapTimestamp` 2026-10-27T12:00:00Z Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª 10 828 min pour un SLA de

  900 min) alors que les API publient `stale: false`. ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬2/├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬3 restent bloqu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes faute d'autorisation.

  Aucune action de production, aucun d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement, aucun merge sur `main` hors ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬7.

---

## 2026-10-27 - coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche agent/coding/p0-first-screen-chat ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ commit abc721593

**Mission P0 UI/UX premier ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócran : le chat d'h├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósitation ne s'occlut plus le premier ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócran.**

- D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut prouv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó en prod (z├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óro interaction) : auto-ouverture du chat ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé Le Veilleur ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ 10 s Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª 44,8 % d'occlusion mobile, police 10,5 px (< 12 px plancher dur), 9 emojis OS, CTA sous la ligne de flottaison. Preuves : captures .ai/autopilot/observations/screenshots (avant) + sonde p0-probe (apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s : chat absent t=0/5/13/20 s, 0 event d'intention).
- Fix : useFrustrationDetection n'ouvre le chat qu'apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s un contact intentionnel (clic/keydown/touchstart). Rollback ?frustration=0 (inchang├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó).
- Tests : ux-first-screen-cta.test.cjs (+3 assertions de verrouillage) + e2e p0-first-screen-chat.spec.ts (1 passed mobile).
- Collat├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óral : r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óparation de scripts/autopilot/visual-qa.cjs (2 bugs rendaient l'outil de capture inutilisable).
- Prix, paiement, checkout, emails : non touch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós. Budget : 209.2/210 Ko gzip.

---

## 2026-10-15 - devops_agent (directive DG : bascule gratuite, boucle codage unique)

**Neutralisation du runner de codage GitHub h├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óberg├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó + fermeture par d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut des appels LLM payants.**

- `.github/workflows/factory-cloud-runner.yml` : triggers push + cron 15 min supprim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós ; ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócution uniquement en workflow_dispatch avec double opt-in (input `confirm=RUNNER-CLOUD` + variable repo `FACTORY_CLOUD_RUNNER_ENABLED=true`). ci-tests / perf-budget / user-journey-audit / cloudflare-production / daily-copernicus intacts.
- `scripts/veilleurs/run-veilleur.cjs` : chemin LLM Anthropic uniquement si `SARGA_PAID_LLM=1` (absent par d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª recon d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óterministe, m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme si le secret existe).
- `.github/workflows/veilleurs.yml` : clef Anthropic non inject├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe (r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óactivable en d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclarant le flag).
- Rationale : PC1 (Ollama + OpenCode) = seul moteur d'impl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ómentation.

---

## 2026-10-14 - ui_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche gent/ui/p0-first-screen-20261014

**Mission P0 refonte UX visible : CTA ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé Trouve ta plage ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ sur l'accueil + banni├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½re consentement non bloquante + SOS dor├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó restaur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó.**

- CTA primaire teal .sg-mapfind sur la carte (i18n FR/EN/ES), ouvre TrouvePlage IN-APP via onFind Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª showRecommend. Rollback ?trouveplage=0. Deep-link ?recommend=1 conserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótro-compat).
- Banni├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½re cookies compact├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe (~108pxÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª~100px) + --sg-consent-h : CTA/SOS/chat/d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócouverte remontent au-dessus d'elle (RGPD intact : texte + Accepter/Refuser conserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós).
- R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógression prod SOS corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe : .sg-fab (fond encre !important) strippait le gradient or inline Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª classe d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe .sg-soscta armur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe.
- Tests : 
pm test 43/43 OK ; build exit 0 ; budget 209.1/210 Ko gzip ; esbuild OK ; parcours Playwright mobile+desktop (consentementÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªCTAÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªTrouvePlageÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªretour carte) 0 erreur JS.

- Nouveau test de verrouillage 	ests/ux-first-screen-cta.test.cjs (CTA, i18n, rollback, --sg-consent-h, onClose, SOS).
# .ai/changelog.md Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« Historique des changements agents

> Chaque agent ajoute une entr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s toute modification du code c├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó produit.

---

## 2026-10-09 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche `agent/security/e2e-automation`

**Automatisation de bout en bout : contrat v3 par ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótapes + c├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£┬«blage r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel des composants.**

- Contrat v3 (blocage circulaire r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósolu, protections conserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes) :
  `PREDEPLOY_ELIGIBLE` (check-runs CI `test-frontend`+`perf` verts SUR LE SHA

  exact, via API GitHub Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« preuve authentique, rien de simul├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó) autorise le

  d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement ; `DEPLOYED_PENDING_VERIFICATION` tant que le contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle

  post-d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement n'a pas tourn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ; `PRODUCTION_VERIFIED` uniquement via

  attestation compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½te committ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe (preuves r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelles scell├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes au SHA) ;

  `NOT_PROVEN`/`FAILED` = refus. Attestation pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósente-mais-invalide Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª REFUS

  dur, aucun repli predeploy. Hors-ligne local Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª REFUS (jamais d'autorisation).

- Composants factory adopt├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós et R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ELLEMENT branch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós (propri├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótaire identifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó :
  session automation concurrente du 2026-10-08, fichiers stables) :

  `lib/scope-guard.cjs` (validation de scope), `pr-automation.cjs` (R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│PAR├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ :

  erreur de syntaxe ligne 28 + doublons, s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócurit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó WIP anti-`git add -A`,

  extraction PR par URL, c├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£┬«blage job-trace), `ci-certification-audit.cjs` +

  `deploy-audit.cjs` (branch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós comme ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótapes gate dans ci-tests.yml),

  `post-deploy-verify.cjs` (R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│PAR├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ : contrat paiement r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel POST

  `__payment_smoke__`Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª400, GA4 par r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógion depuis regions/*.json, ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótats

  VERIFIED/NOT_VERIFIED/FAILED, `--report`, `--job`), `lib/job-trace.cjs`

  (utilis├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó tel quel par pr-automation, post-deploy-verify et les workflows).

- Workflows : `cloudflare-production.yml` gate = token `GH_TOKEN` + permission
  `checks: read`, trace `job_id=job-<run>-<attempt>` upload├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe en artefact ;

  nouveau job `post-deploy-verify` (needs: deploy) avec rapport

  `post-deploy-report.json` + summary. `ci-tests.yml` : + audits de c├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£┬«blage.

- S├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócurit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó gouvernance : une ATTESTATION FORG├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│E d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótect├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe en critique sur le
  d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel (attestations/2f21d8edÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼ÔòØ.json, cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe par processus concurrent,

  hashes de fichiers sources pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósent├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós comme preuves) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª le verrou l'a REFUS├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│E

  (comportement prouv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó) ; fichier mis en quarantaine non destructive

  `.ai/certification/quarantine-2026-10-09/` (conserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó pour audit).

- Tests : predeploy-gate 8/8, deploy-binding 22/22, certification-status 20/20,
  suite compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½te npm test 13/13.

- Cha├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ne E2E prouv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe sur cette PR m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme (job_id corr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ól├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, livraison autoris├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe,
  post-v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelle) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótails dans le rapport de mission.

**Fichiers :** `scripts/CHECK_certification_status.cjs`,

`scripts/lib/certification-gate.cjs`, `scripts/autopilot/{pr-automation,

post-deploy-verify,ci-certification-audit,deploy-audit}.cjs`,

`scripts/autopilot/lib/{job-trace,scope-guard}.cjs`,

`.github/workflows/{cloudflare-production,ci-tests}.yml`, `.gitignore`,

`tests/unit/certification/{predeploy-gate,deploy-binding}.test.cjs`,

`.ai/certification/quarantine-2026-10-09/`, `AGENTS.md`, `.ai/changelog.md`.

---

## 2026-10-08 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« coding_agent (OpenCode) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ branche `agent/security/governance-lock`

**Verrouillage R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│EL des chemins de promotion/d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement (mission 2/2) :**

- **Contrat v2 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« autor├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óf├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órence r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósolue** : un manifeste versionn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ne peut pas
  contenir le SHA de son propre commit. D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósormais

  `.ai/certification/attestations/<sha-produit>.json` (version 2, `target` ==

  nom du fichier) est port├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe par des commits ult├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órieurs **ne touchant que

  `.ai/certification/`**. Le mode deploy remonte HEAD (first-parent) en sautant

  ces commits pour trouver le **commit produit effectif** ; tout commit de code

  non attest├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (ou m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿlant code+attestation) redevient la cible et bloque.

- **Deux contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åles s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópar├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós** dans `scripts/CHECK_certification_status.cjs` :
  `--mode pr` (Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle A, CI PR : vocabulaire strict + coh├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órence attestations,

  TOL├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØRE NOT_PROVEN Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« une r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óparation de gouvernance reste mergeable) et

  `--mode deploy` (Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle B, strict : trois PASS + sha256 + scellement SHA +

  p├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óremption + r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½gles PRODUCTION/BUSINESS ; `--commit`/`--now` ignor├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« aucune

  option ne contourne le refus). Mode `manifest` historique inchang├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (20/20

  tests de la mission 1 toujours verts).

- **Chemins ferm├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós** (emplacements exacts) :
  - `.github/workflows/cloudflare-production.yml` : job `certification-gate`

    (Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle B) + `needs: [build, certification-gate]` sur `deploy` (wrangler

    Worker) et `deploy-pages` (wrangler-action Pages). Pas de needs, pas

    d'upload, pas de secrets ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrits.

  - `scripts/manual-ftp-deploy.cjs` : `assertDeployCertified()` ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócut├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó AVANT

    `loadProjectEnv()` et toute connexion basic-ftp/fastDeploy Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« couvre

    `npm run ftp-deploy|deploy-files|deploy-provision` et tous les workflows

    appelants (`weekly-optimize.yml`, `weekly-seo-automation.yml`,

    `provision-barbados.yml`) qui re├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬oivent en outre une ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótape gate visible

    (`Certification gate (deploy)` avant l'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótape deploy).

  - `daily-copernicus.yml` : deploy FTP D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│J├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼Ôòæ d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósactiv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó en amont (commentaire

    ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé Legacy FTP deploy disabled Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« handled by cloudflare-production.yml ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║) ;

    aucun upload restant dans ce workflow.

  - `scripts/autopilot/lib/gitops.cjs::enableAutoMerge` : l├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½ve

    `CERTIFICATION_REFUSED` avant tout `gh pr merge --auto` (aucun appelant

    actif aujourd'hui Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« chemin futur ferm├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó).

  - `ci-tests.yml` : ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótape Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle A apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s `npm test`.

- Tests : `tests/unit/certification/deploy-binding.test.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 20 sc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ónarios sur
  fixtures git isol├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes en %TEMP% (commits PÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªZ distincts, refus SHA non

  attest├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, hash alt├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ór├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, attestation forg├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe, gate FTP r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel arr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿt├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó en 720 ms

  sans connexion, enableAutoMerge refus├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó avant gh, c├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£┬«blage workflow v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó).

  Suite compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½te : 12/12 fichiers OK.

- ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│tat honn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿt : d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel `--mode deploy` = NOT_PROVEN (exit 1) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« aucune
  attestation LIVE n'existe ; `--mode pr` = OK (exit 0).

- Reste dans cette mission : protection API de `main` + merge de cette PR
  (r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósultats API dans le rapport de mission).

**Fichiers modifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós :** `scripts/CHECK_certification_status.cjs`,

`scripts/lib/certification-gate.cjs` (nouveau), `scripts/manual-ftp-deploy.cjs`,

`scripts/autopilot/lib/gitops.cjs`, `scripts/autopilot/verify.cjs`,

`.github/workflows/{ci-tests,cloudflare-production,weekly-optimize,weekly-seo-automation,provision-barbados}.yml`,

`tests/unit/certification/{check-certification-status,deploy-binding}.test.cjs`,

`.ai/certification/status.json`, `.ai/certification-report-template.md`,

`AGENTS.md`, `.ai/changelog.md`. (`src/Sargasses_PROD.jsx` : modification

pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óexistante hors p├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½tre, laiss├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe non commit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe.)

---

## 2026-10-08 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« coding_agent (OpenCode)

**Verrouillage de gouvernance et certification fail-closed (directive ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócut├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe) :**

- R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócriture de `scripts/CHECK_certification_status.cjs` : le fichier pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódent se
  contentait de lire des lignes `TECHNICAL: PASS` dans `.ai/current_state.md`,

  ce que la directive interdit explicitement. Nouveau contrat machine :

  `.ai/certification/status.json` (version 1, `controlledCommit` sha40) +

  preuves `path`+`sha256` dont le contenu doit sceller le commit contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├ål├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó.

  Blocages : statut absent/invalide/ambigu (seules valeurs `PASS`/`FAIL`/`NOT_PROVEN`),

  preuve absente/illisible/p├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe (>31 j) ou non v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifiable (hash), preuve

  rattach├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ un autre commit, preuve `simulated:true`, `tr_test_`/paymentMode!=live

  pour PRODUCTION, m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótriques historiques (>31 j) ou non attribuables pour BUSINESS.

  Toute erreur (lecture, JSON, argument, commit introuvable) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª exit 1. Jamais de doute Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª promotion.

- `scripts/autopilot/verify.cjs` : la correction amont (test de contrat absent :
  SKIP Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª FAIL) est conserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe ; ajout d'un filet : toute erreur interne de

  v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification produit un ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec explicite `{ok:false, failedStep:'internal-error'}`

  + exit 1 (jamais de crash muet).

- `.ai/certification-report-template.md` : r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½gle absolue des valeurs autoris├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes,
  contrat machine associ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, fence d'exemple referm├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe.

- `.ai/certification/status.json` : baseline honn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿte Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« TECHNICAL / PRODUCTION /
  BUSINESS = `NOT_PROVEN` (aucune preuve LIVE v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifiable n'existe dans le d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt ;

  `MOLLIE_TEST_CERTIFICATION.md` = 15/15 sc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ónarios en mode TEST, ne valide

  jamais PRODUCTION).

- Tests : `tests/unit/certification/check-certification-status.test.cjs`
  (20 sc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ónarios sur fixtures isol├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes en %TEMP%, aucune preuve r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelle touch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe).

  R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósultat r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel : 20/20 conformes ; `npm test` global 11/11 fichiers OK ;

  verdict r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel du d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt : `NOT_PROVEN` (exit 1).

**Tra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬abilit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó des chemins de promotion (audit 2026-10-08, v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par `gh api`) :**

| # | Chemin de promotion | Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle appliqu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó aujourd'hui | Contournement possible | Modification n├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócessaire pour fermer | Statut |
|---|---|---|---|---|---|
| 1 | Agent local Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª commit | Aucun contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle requis local (Gate de ship = discipline document├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe, non forc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe) | Un agent peut committer n'importe quoi, y compris un `PASS` auto-attribu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó | Hook pre-commit/pre-push ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócutant `CHECK_certification_status.cjs` | NON FERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ |
| 2 | Orchestrateur autopilot Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª branche Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª PR | `verify.cjs` (build/budget/r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógions/tests/smoke) + policy whitelist + parcage `ready-to-merge` | `policy.autoMergeEnabled` + `gh pr merge --auto` (lib/gitops.cjs) sans contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle certification ; observation ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé mock ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ en dry-run | Appeler CHECK dans l'orchestrateur avant toute mise en `ready-to-merge` | NON FERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ |
| 3 | Git push direct sur `main` | AUCUN Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« branche `main` **non prot├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óg├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe** (v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : `gh api repos/aveca/sargagame/branches/main` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `"protected": false`, protection 404) | Push direct = bypass total de CI et de tout contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle | Protection de branche + required status check ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócutant CHECK (acc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s admin repo requis) | NON FERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ |
| 4 | GitHub Actions CI (`ci-tests.yml`, `perf-budget.yml`) | Build + tests + bundle sur PR/push | Checks non requis (branche non prot├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óg├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª merge possible CI rouge ; CHECK non appel├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par les workflows | ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│tape CHECK dans `ci-tests.yml` + statut requis | NON FERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ |
| 5 | Merge PR Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `main` | Auto-merge possible sans gate certification | Merge manuel ou auto possible avec CI rouge | Branch protection : ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé Require status checks to pass ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ | NON FERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ |
| 6 | D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement (`daily-copernicus.yml` pushÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªFTP, `cloudflare-production.yml`, `npm run ftp-deploy` manuel) | Aucun gate certification | Deploy d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclench├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par tout push sur `main` ; deploy manuel local sans contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle | ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│tape CHECK bloquante en t├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿte des workflows de deploy ; suppression/guard du deploy manuel | NON FERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ |
| 7 | Production (v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification post-deploy) | `live-production-sentinel` observe seulement | D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótecte, ne bloque pas | Alerte + rollback conditionn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó au verdict CHECK | NON FERM├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│ |

**D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclaration d'honn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtet├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½gle de la directive) :** un script autonome ne

suffit pas ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ verrouiller le d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt. Les chemins r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óels de merge et de d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement

**n'ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócutent pas** le contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle ci-dessus ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ cette date, et leur fermeture exige

des modifications de configuration GitHub (protection de branche, required

checks) et des workflows Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« changements interdits pendant cette phase et/ou

requ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órant un acc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s d'administration. **Le verrouillage global du d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt est donc

d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclar├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó `NOT_PROVEN`.** Actions humaines restantes list├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes dans le rapport de

session. Aucun merge, deploy ou changement de configuration de production

n'a ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ót├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó effectu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó.

**Fichiers modifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós :**

- `scripts/CHECK_certification_status.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrit (verrou fail-closed sur preuves v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifiables)
- `scripts/autopilot/verify.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« erreur de v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification = ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec explicite (compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½te le fix SKIPÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªFAIL)
- `.ai/certification-report-template.md` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« valeurs autoris├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes + contrat machine
- `.ai/certification/status.json` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« baseline NOT_PROVEN (nouveau)
- `tests/unit/certification/check-certification-status.test.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 20 sc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ónarios isol├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós (nouveau)
- `.ai/changelog.md` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« cette entr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe

---

## 2026-10-05 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« coding_agent (OpenCode)

**TASK-P1-003: Comic paywall header variants**

- Added 3 header variants to ComicPaywall:
  - **scene** (default): golden-hour scene with Veilleur character (existing)

  - **constel**: constellation map with beach stars + Veilleur mood (from pwConstel A/B)

  - **beat**: beat panel style with 3 feature cards (from PanelStoryEngine)

- Variants selectable via `?pwheader=scene|constel|beat` query param
- Build generates only current region's variant (MQ or GP) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« prevents cross-region content leakage
- All variants share identical CTA/payment logic (zero logic changes)
- Gates: Build OK, Bundle 204-206KB Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñ 210KB, PHP lint OK, CI Tests + Perf Budget passed

**Files:** `vite.config.js`, `tests/e2e/funnel-payment.spec.ts`, `tests/e2e/b2b-flow.spec.ts`, `tests/e2e/responsive.spec.ts`, `tests/e2e/a11y.spec.ts`, `tests/e2e/paypal-flow.spec.ts`, `tests/e2e/pwa.spec.ts`, `tests/utils/selectors.ts`, `tests/utils/mock-server.ts`, `tests/fixtures/sargassum.sample.json`

PR: #810 (auto-merged)

---

## 2026-10-05 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« coding_agent (OpenCode)

**Audit de gouvernance et verrouillage certification :**

- Audit initial : trois d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófautsstructurels identifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós (A. pas de contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle global, B. preuve absente ignor├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe, C. gel non garanti)
- Cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óation de `scripts/CHECK_certification_status.cjs` : verrouillage fail-closed des trois certifications ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendantes (TECHNICAL / PRODUCTION / BUSINESS)
- Correction de `scripts/autopilot/verify.cjs` : passage en fail-closed Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« test absent Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec (plus de SKIP)
- Cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óation de `.ai/certification-report-template.md` : mod├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½le imposant le format s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópar├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó des trois certificats
- Mise ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ jour de `.ai/changelog.md` avec cartographie des chemins de promotion
- Gel du d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óveloppement fonctionnel d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclar├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó dans la session courante
- D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclaration : `NOT_PROVEN` pour PRODUCTION et BUSINESS tant que preuves en production absentes

**Chemins de promotion audit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós (r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óf├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órence) :**

| Chemin | Contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle appliqu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó | Possibilit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó de contournement | Modification n├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócessaire |
|--------|-------------------| ----------------------------- | ---------------------- |
| agent Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª orchestrator Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª Git Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª GH Actions Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª merge Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification LIVE | V├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifie les 3 certificats ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendants avant toute promotion | Potentiel de bypass si le script CHECK n'est pas appel├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó dans le workflow CI | Int├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógrer l'appel CHECK dans `.github/workflows/ci-tests.yml` et `agent-handoff.yml` |
| agent Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª tasks.md Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª PR Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª merge | V├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifie les t├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£┬«ches marqu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes `[x] done` | Leclaim `[~]` in `tasks.md` peut ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtre ignor├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó sans validation globale | Ajouter condition `CHECK_certification_status.cjs` comme gate de merge |
| agent Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª current_state.md Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª rapport | Le rapport contient les trois statuts | Un agent peut s'auto-attribuer `PASS` global | Interdire l'auto-promotion ; exiger attestations ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendantes |
| agent-handoff.yml (schedule 4h) | D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclenche le prochain agent | N'a pas de v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification de certification int├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe | Ajouter ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótape de lecture `.ai/current_state.md` et validation des 3 statuts avant tout `PASS` |
| orchestrator.cjs / policy.cjs | D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócisions de promotion bas├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes sur liste de fichiers autoris├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós | Ne v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifie pas les 3 certificats ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendants | Remplacer / compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óter le pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódicat par l'appel au script CHECK |

**Fichiers modifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós :**

- `scripts/CHECK_certification_status.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« nouveau ( cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó dans cette session)
- `scripts/autopilot/verify.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (fail-closed sur preuves absentes)
- `.ai/certification-report-template.md` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (mod├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½le de rapport)
- `.ai/changelog.md` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« mis ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ jour (tra├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬abilit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó des chemins)

---

## 2026-10-04 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« principal_agent (OpenCode)

**Suite de l'audit governance :**

- V├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification des trois barri├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½res ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendantes non encore int├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes dans les runners en cours
- Test du sc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ónario n├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógatif : suppression volontaire d'une preuve Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª le script CHECK renvoie `exit 1` et bloque la promotion
- Confirmation que `verify.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec maintenant les tests d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclar├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós `SKIP` par d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut (passage en FAIL)
- D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclaration que AUCUN merge ou d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement en production ne sera effectu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó tant que les trois certifications ne sont pas toutes `PASS`

**Fichiers modifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós :**

- `scripts/autopilot/verify.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (voir entr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe 2026-10-05)
- `.ai/changelog.md` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« mis ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ jour (voir entr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe 2026-10-05)

## 2026-10-04 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« principal_agent (OpenCode)

**Preuve d'autonomie factory 24/7 (cycle r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel, 19/19 checks) :**

- Fix factory-runner : mapping queue-id Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª TASK-ID (executeCodeTask/executeGenericTask/processQueue) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« le claim ne matchait plus rien apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s le merge distant
- Fix executeTestTask : NPM_CMD + playwright cli.js via node (bare npm/npx + .cmd cass├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós sur Windows) ; require ../lib/process-runner.cjs (./lib inexistant Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª MODULE_NOT_FOUND Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª retry Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª park)
- Exports additifs (lock/queue/recovery, z├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óro changement comportemental) pour v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelle
- Preuve live : lock unique (2e runner refus├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó), bounded exec (exit 3 + timeout), breaker openÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªSTRONGÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªreset, cycle queueÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªnpm-testÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªcleanup, kill cibl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªaucune perteÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªrepriseÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ªsucc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s
- Cha├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ne compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½te : branche agent/coding/PROOF-001 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª test factory-queue-invariants Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª commit Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª PR #804 (CI verte : test-frontend, perf, GitGuardian) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª ferm├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe sans merge, branches supprim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes, main intact
- Docs handoff merg├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes (#802), fix YAML agent-handoff merg├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (#803) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« stub-runs 0s termin├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós

**Files :** `scripts/local-factory/factory-runner.cjs`, `.ai/changelog.md`, `.ai/current_state.md`

---

## 2026-10-03 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« principal_agent (OpenCode)

**Mission autonome production + paiement + factory 24/7 :**

- Smoke test Windows corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó via `scripts/run-smoke.cjs` (orchestrateur `withPreviewServer`, cross-platform) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 4 tokens OK
- Gate de ship complet valid├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : tests 5/5, build OK, bundle 207.1 Ko Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñ 210 Ko, smoke OK, PHP lint OK
- Fix factory-runner : mapping queue ID `task-TASK-XXX` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª tasks.md ID `TASK-XXX` (executeCodeTask, executeGenericTask, updateTaskInProgress)
- Fix agent-handoff : `git add -A` avant commit (├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec sur arbre sale), skip si d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ój├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ claim/done
- Fix agent-handoff.yml : 3 blocs `run: |` avaient du contenu colonne-0 (heredoc Python, --body issue/PR) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª YAML invalide, stub-runs 0s en ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec sur chaque push. R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óindent├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, 35/35 workflows valides (commit local 1967f985 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« push bloqu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : token sans scope `workflow`)
- Merge origin/main (25 commits distants : hardening factory/cloudflare/paiement) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« conflit `queue/.gitignore` r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósolu en faveur version distante durcie (`state/` + `*.json`)
- Push 934ec1c7 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª CI verte : Daily Copernicus + Deploy SUCCESS (FTP + health-check), CI Tests SUCCESS, Perf Budget SUCCESS
- Post-deploy v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : homepage 200, sargassum.json live, mollie.php 405-sur-GET (POST-only OK), sitemap.xml + robots.txt live
- Cloudflare Production : workers upload├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós OK, ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchec route attach (`No access`) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª token API sans permission routes (BLOCKED_EXTERNAL)

**Files :** `scripts/local-factory/factory-runner.cjs`, `scripts/agent-handoff.cjs`, `.github/workflows/agent-handoff.yml`, `.gitignore`, `queue/` (runtime untracked)

---

## 2026-07-31 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« release_engineer (OpenCode)

**Production Release Cleanup & Validation :**

- Fix bug syntaxe `ArchipelView.jsx` : const dupliqu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes `MID/FAR/NEAR` (esbuild error bloquant)
- Recr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó `scripts/lib/coast-zones.js` (import manquant cass├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par nettoyage debug files)
- Nettoyage complet fichiers debug/temp : `scripts/temp/`, `tests/screenshots/`, `debug-logs/`, `ui-audit-results/`, scripts debug
- Gate de ship complet valid├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó :
  - Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í `npm run build` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« exit 0

  - Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í `check-bundle-budget` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 202.4 Ko gzip Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│Ôö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔòùÔö£├Ñ 210 Ko

  - Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í PHP lint Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 7 fichiers OK (mollie, paypal, widget, b2b-trial)

  - Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í `ux-smoke.mjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 4 tokens : `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`

  - Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬ú├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í `regions/index.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« 6 r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógions valides

- MAJ `.ai/current_state.md` + `.ai/tasks.md` (handoff)

**Files :** `src/ArchipelView.jsx`, `scripts/lib/coast-zones.js`, `.ai/current_state.md`

---

## 2026-07-31 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« CTO_agent (OpenCode)

**Transformation AI-native compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½te :**

- Cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ómoire partag├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe `.ai/` : `context.md`, `current_state.md`, `tasks.md`, `bugs.md`, `decisions.md`, `changelog.md`
- Cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó roles d'agents `.ai/roles/` : 7 fiches (product, architect, coding, QA, UX, security, devops)
- Structur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó `AGENTS.md` avec r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½gles globales, proc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódure commune, workflow Git agentique
- Cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó `agent-handoff.cjs` + `agent-handoff.yml` automatisant le handoff entre agents
- Ajout├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó `playwright.config.cjs` + `tests/README.md` (strat├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógie de tests)
- Ceci est la base AIÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬╝native initiale pour 7 jours 10h.

---

## 2026-07-30 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« coding_agent (Claude Code)

**Payment grouping fixes :**

- Classified Mollie API errors (user-friendly fr/en/es)
- Terminal status handling (canceled/expired/failed)
- Redirecting UI overlay (spinner + "Ne ferme pas")

**Fix Boogyman string :**

- `msg` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `errMsg` in `=lse` fallback

**Files :** `mollie.php`, `PremiumModal.jsx`, `Sargasses_PROD.jsx`

---

## 2026-12Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« XX Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« Old entry example

> Note: Use this format abon.**

---

## Conventions

- Date JJJJ-MM
- Agent name (code, QA, product, etc.)
- List of changes with file names
- Never delete previous entries Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« they satisfy AI pi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½e memory.

- **Canonical Punta Cana — décision (non retenu, avec preuves)** : #1568 voulait passer canonical/hreflang/og des landing `/pro/` Punta Cana de `sargasses-martinique.com` vers `sargassumpuntacana.com`. Contre-preuves : (1) convention délibérée et testée de tout l’arbre B2B `/pro/` = canonical `sargasses-martinique.com` (`tests/unit/regional-b2b-landing-freshness.test.cjs` verrouille 4 marchés, cancun inclus) ; (2) vérifié LIVE à l’identique : `https://sargassumcancun.com/pro/es/pronostico-sargazo-cancun-hoteles/` = HTTP 200, corps identique (43 304 octets) à la copie servie sur `sargasses-martinique.com`, canonical martinique — les pages `/pro/` sont donc volontairement servies sur chaque domaine régional avec un canonical martinique unique, alors que les pages racines régionales utilisent leur propre domaine (`https://sargassumpuntacana.com/` → canonical `https://sargassumpuntacana.com/`) ; (3) le même correctif avait déjà été tenté dans TASK-P1-012 (merge `6dbb969a6`, message « Canonical Punta Cana corrigé ») et n’a jamais atteint main : au sommet de branche `50c1ec5e7`, le fichier portait encore le canonical martinique. À rouvrir seulement si l’architecture SEO du B2B change — mission dédiée, pas un effet de bord d’une PR data.
## 2026-12-01 19:45 UTC - data_agent (OpenCode) - SG-P1-002 LIVRÉ ET FUSIONNÉ (preuve post-merge)

- **PR #1571 fusionnée** sur `main` (`b8e95a4c9`, 2026-12-01T19:27:49Z) ; #1568 fermée en « superseded ».
- **Conflit traité** : `main` avait avancé pendant la revue (#1570, 19:10) → merge de résolution `ce48e51d3`, les deux entrées de handoff conservées, suite de tests relancée sur l’arbre fusionné (359/361, identique à la base).
- **CI sur le SHA exact** : `test-frontend`, `perf`, `lighthouse-report` verts ; `mergeStateStatus=CLEAN`.
- **Production : aucun déploiement Workers, volontairement** — les 5 fichiers touchés sont tous dans le `paths-ignore` de `cloudflare-production.yml` (outillage de monitoring + `.ai/**`). Rien de livré à l’utilisateur ne change ; production toujours au fingerprint `v221` / `b:184ce913`.
- **Preuve post-merge** : `workflow_dispatch` de la sonde sur `main` (run `46728255186`, success, 16 s) → `checkedAt=2026-12-01T19:36:48.460Z | sentinel=mq | SLA=900m`, `Read-only: GET requests only`, `AFAI_7D: 2026-11-30T12:00:00Z | age=1896m | OUTSIDE_SLA | cadence=ON_CADENCE | structural overnight age of a once-per-day source, not a publication failure`, exit 0.
- **Honnêteté du rapport** : avant comme après, un âge hors SLA sort en exit 0 — le gain n’est **pas** le code de sortie. Avant : `::warning` nu sans distinction de cause, et cron d’aube qui ne voyait jamais la publication (~1 run/jour). Après : la cause est nommée (cadence) et une publication réellement manquante produit `::error` + exit 1 dans la fenêtre 08:00–10:45Z, détectée ~15 min après la deadline 08:00Z.
- **LIVE 6 domaines** : 200 sur `/`, `/version.json`, `/api/copernicus/sargassum.json` ; `erddapTimestamp=2026-11-30T12:00:00Z`, `stale:false`, âge 1874–1875 min (dépassement structurel d’une source 1×/jour, dernière publication présente).