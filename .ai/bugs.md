# .ai/bugs.md — Bugs connus avec reproduction

> Les agents QA et Coding se réfèrent à ce fichier.
> Format : ID-YYYY-NNN (année + num auto). Bug fixé → [x] et reste en mémoire.

---

## 🟥 Non résolus

### BUG-2026-019 — L'alerte « ta plage bascule » est vendue comme bénéfice Premium mais **aucun job planifié ne l'envoie** : le bénéfice le plus vendeur du paywall n'est pas câblé (P0, décision fondateur)

- **Date** : 2026-12-01 · **Sévérité** : **P0 (honnêteté de l'offre)** — pas de perte d'argent (Mollie intact), mais **la copie du paywall promet un bénéfice que la machine ne délivre à personne**, gratuit comme premium. C'est le seul type de défaut qui peut détruire le moat (confiance) — et le seul que la mission interdit de masquer.
- **Fichiers** : `scripts/automation/send-notifications.cjs:560-600` (`sendFavoriteAlert`, commentaire l.588-594 : *« alerte personnalisée = bénéfice Premium réservé au tag `sg_premium` »*) · `scripts/automation/send-notifications.cjs:1009-1026` (`--morning-brief` : `return` **l.1025 AVANT** `detectChanges` l.1031) · `scripts/automation/send-notifications.cjs:1108` (`sendAllFavoriteAlerts`, jamais atteint par le cron) · `.github/workflows/morning-brief.yml` (cron 11:57 UTC, passe `--morning-brief` **uniquement**) · `scripts/automation/send-notifications.cjs:381-395` (`sendPushNotification` → `included_segments:['Subscribed Users']` = **broadcast à tous, premium ET gratuits**) · `.github/workflows/push-debug.yml` (`workflow_dispatch` manuel, `--test-fav-alert`) · `scripts/automation/data/notifications-sent.json` (journal **figé au 2026-08-05**, git log `4759ef67d`)
- **Description (mesurée, ligne par ligne)** :
  1. La copie vend du ciblé : `PremiumModal.jsx:3182` (commentaire d'audit funnel) — *« on vend ce que le free n'a PAS : l'alerte AVANT que la plage tourne »* ; `:1682-1683` *« Sois prévenu avant que ta plage tourne »* ; `PushPrimer` vivant (`Sargasses_PROD.jsx:14488-14489`, copie `:6432`) — *« Sois prévenu si tes plages favorites changent. »*
  2. Le code **confirme** la réservation premium : `sendFavoriteAlert` l.560-600 cible le tag `fav_<id>=1`, commentaire l.588-594 « réservé au tag `sg_premium` ».
  3. **Aucun automatisme ne l'appelle** : le seul cron existant (`morning-brief.yml`) exécute `send-notifications.cjs --morning-brief`, qui fait `return` en l.1025 — soit **6 lignes avant** `detectChanges` (l.1031) et **83 lignes avant** `sendAllFavoriteAlerts` (l.1108). Ces deux chemins ne sont **jamais** atteints en production.
  4. Le journal des envois monitoré par git (`scripts/automation/data/notifications-sent.json`) est **figé au 2026-08-05 02:47 UTC** (dernier commit du fichier `4759ef67d`) → ~4 mois sans alerte ciblée observée.
  5. **CORRECTION D'UN FAIT AVANCÉ PAR ERREUR PUIS VÉRIFIÉ (2026-12-01, lecture du code vivant)** : le segment Premium **EXISTE et FONCTIONNE** — contrairement à une note intermédiaire de ce fichier qui affirmait que le tag `sg_premium` n'était jamais posé (elle cherchait `sendTag`/`sendTags` ; l'API réelle est `O.User.addTag`). Preuves : `src/Sargasses_PROD.jsx:12205` `if(isPremium)O.User.addTag("sg_premium","1")` (et `removeTag` sinon, l.12206) — effet de bord l.12218 `[isPremium,island,favorites]` ; `scripts/automation/send-notifications.cjs:595-597` filtre `sg_premium=1` (échappatoire `ALERT_PREMIUM_GATE=0`). Le **broadcast** quotidien, lui, reste volontairement non segmenté (`sendPushNotification` l.381-395 → `['Subscribed Users']`) : c'est le bénéfice gratuit (« ça bouge en MQ »), le Premium reçoit **en plus** le ciblé. **Le seul trou est donc l'ordonnanceur**, pas le ciblage. (Détail mis de côté : la détection tourne sur les ids SATELLITE mais le front tague les ids plage → `sendFavoriteAlert` l.577-582 cible les deux tags en OR depuis le fix du 2026-06-10 ; à revalider si ce fix est déployé côté régions.)
  6. **Tulum = 0 alerte quelle que soit la correction** : `ONESIGNAL_API_KEY_TULUM` est **absent** de `gh secret list` (5 clés seulement : FLORIDA, GP, MQ, PUNTACANA, RIVIERAMAYA) et `morning-brief.yml` ne l'expose pas → `getNotifiableRegions()` exclut Tulum par absence de clé.
- **Conséquence mesurée** : le comparatif honnête (TASK-P1-014) affiche donc « Alerte si ta plage bascule : gratuit ✗ / Premium ✓ ». La case `✗` est **certaine** (prouvée : `ALERT_PREMIUM_GATE` actif par défaut). La case `✓` correspond à du code **existant, complet et correctement segmenté** — mais **jamais déclenché automatiquement** : aujourd'hui, aucun premium ne reçoit cette alerte sans une action manuelle sur `push-debug.yml`. C'est une **promesse non tenue au sens strict**, écart entre « livré en code » et « livré en production ».
- **Reproduction** : (1) `git log -1 --format=%ci -- scripts/automation/data/notifications-sent.json` → 2026-08-05 ; (2) lire `send-notifications.cjs:1025` → `return` avant `:1031` ; (3) `gh secret list -R aveca/sargagame | Select-String ONESIGNAL` → 5 clés, pas de TULUM ; (4) `send-notifications.cjs:390` → `included_segments:['Subscribed Users']`.
- **Correction appliquée DANS cette PR (honnêteté de l'affichage, pas livraison)** : `PremiumModal.jsx` `CompareTable` — la ligne « Alerte si ta plage bascule » est passée de gratuit **✓** à gratuit **✗**, et les 3 commentaires de preuve du fichier ont été recâblés sur le code vivant (les preuves d'origine citaient `BeachSheet.jsx:541` — fichier **mort, importé nulle part** — et `Sargasses_PROD.jsx:7696` = `InlinePushCTA`, **supprimé**). La ligne « Détail complet de la plage » est passée de gratuit **✗** à gratuit **✓** (le bouton « Fiche complète → » `ChasseHome.jsx:873-875` n'a **aucune** condition premium). ⇒ **le tableau dit maintenant l'exactitude** ; il ne prétend plus qu'un gratuit reçoit une alerte que personne ne reçoit.
- **Plan / décision fondateur requise (livraison réelle, hors périmètre de cette PR)** — deux voies, à trancher :
  1. **Câbler la livraison** : (a) faire atteindre la détection par le cron — soit déplacer le `return` de `--morning-brief` (l.1025) après `detectChanges`/`sendAllFavoriteAlerts`, soit ajouter un mode `--favorite-alerts` à `morning-brief.yml` ; (c) provisionner `ONESIGNAL_API_KEY_TULUM` (secret + `onesignalAppId` région) ou assumer Tulum hors périmètre alerte et l'écrire dans la copie. Le **ciblage premium est déjà en place** (point 5) — rien à faire de ce côté. Complexité : **faite-moyenne**, touche le workflow quotidien = risque sur le pipeline data → tâche dédiée avec re-jeu manuel via `push-debug.yml --test-fav-alert` (qui, lui, fonctionne déjà : envoi segmenté `fav_*` AND `sg_premium`).
  2. **Retirer la promesse** : supprimer l'alerte de la liste des bénéfices premium et remplacer par un bénéfice **déjà livré** (ex. la prévision 7 jours détaillée, le brief quotidien) — copie honnête immédiate, 0 risque pipeline.
  - **Ce qui est INTERDIT ici** : laisser la ligne « Premium ✓ » sans livraison (c'est la définition d'une fausse promesse) — c'est exactement pourquoi le merge était suspendu.
  - **Critère de recette (voie 1)** : un run planifié envoie ≥ 1 push segmenté `sg_premium` lors d'une bascule réelle ; journal `notifications-sent.json` mis à jour ; test manuel `push-debug.yml --test-fav-alert` réussi sur les régions câblées.
  - **Critère de recette (voie 2)** : le comparatif et la copie `PremiumModal.jsx:1682/3182` ne mentionnent plus l'alerte comme bénéfice premium ; `premium-compare-render-check.mjs` (I18N `expected`/`forbidden` l.54-60) mis à jour en conséquence.
   7. **RECENSEMENT COMPLET DE LA PROMESSE (2026-12-02, grep `src/**/*.jsx`)** — la promesse « alerte le jour où ça bascule » n'est PAS cantonnée au paywall : elle est portée par **9 fichiers / ~25 libellés** : `PremiumModal.jsx` (comparatif l.131 + `:1287`, `:1334`, `:1628`, `:1712-1718`, `:1726-1729`, `:2886`) · `PassOffer.jsx:75,103` · `BeachSheet.jsx:476,575` (fiche de secours, réellement rendue en ErrBound) · `ChasseHome.jsx:792,794,796,1110,1114,1325` · `HomeAZ.jsx:96,295` · `HomeHeroV2.jsx:131,173` · `PaidOnboarding.jsx:126,127,138` · `BriefMatin.jsx:52` · `Sargasses_PROD.jsx:3` — **la tagline de l'app elle-même** (« Cette fois, tu seras prévenu. »).
   8. **Ce que le recensement change pour l'arbitrage** : la voie 2 (« retirer la promesse ») n'est pas un correctif de copie de 3 lignes mais une **chirurgie de 9 fichiers** qui viderait la proposition de valeur du produit — y compris sa tagline et son écran d'onboarding payant (`PaidOnboarding`). La voie 1 (« câbler ») est un correctif **ponctuel et testable** : le ciblage premium existe déjà (point 5), la cible `sendAllFavoriteAlerts` existe (l.1108), seul le `return` de `--morning-brief` (l.1025) la rend inatteignable. **Recommandation de l'agent : voie 1 (câbler)** — avec la voie 2 comme repli partiel uniquement pour Tulum (région sans clé OneSignal, point 6).
   9. **Distinction à ne pas mélanger dans la copie future** : le **broadcast** quotidien (« ça bouge en MQ ») est, lui, **réellement livré** chaque matin (`sendMorningBriefPush` l.1011 via `--morning-brief`) et va à **tout le monde**, premium comme gratuit (`sendPushNotification` l.381-395 → `['Subscribed Users']`). Seul le **ciblé par plage** manque. Toute correction de copie doit garder le brief matinal comme bénéfice livré et ne promouvoir le ciblé qu'après câblage.

### BUG-2026-020 — Le paywall contient une SECONDE surface de paiement legacy ABONNEMENT (4,99 €/mois · « Active ta reco du jour ») à cote du funnel PASS-ONLY (7,99/14,99/24,99) — RENDU et visible dans le preview de la branche, atteignabilité prod NON VÉRIFIÉE (P1 honnêteté de l'offre, à démontrer)

- **Date** : 2026-12-02 (tour visuel navigateur, branche `agent/ux/task-p1-014-compare-honesty`) · **Sévérité provisoire** : **P1** si l'atteignabilité prod est prouvée (deux surfaces de prix différentes dans le même paywall = incohérence d'offre + risque de paiement au prix legacy), **P3** si la surface est effectivement inatteignable. **Aucune falsification : les deux cas sont documentés.**
- **Fait CODE (vérifié, lignes exactes)** : `src/PremiumModal.jsx` porte, EN PLUS du pas de paiement PASS (l.3723-3724 « Active ton pass N jours » + `fmtPassPrice` = prix de `src/lib/pricing.js` : 7,99/14,99/24,99), un pas de paiement **abonnement** complet : titre `NO_TRIAL` l.3725-3726 (« Active ta reco du jour » / « Activa tu playa del día »), copie prix l.3737-3742 (`${PRICE_MO}/mois · facturé aujourd'hui · annule en 2 clics`, `PRICE_MO` = legacy `4,99 €` hors `REGION_PAY`, `Sargasses_PROD.jsx:1848`), CTA de paiement construite sur `payPlanRef` (défaut `"monthly"` l.2102), et checkout `create_subscription` l.2603 (`{action:"create_subscription",…,plan:payPlanRef.current}`).
- **Fait RENDU (mesuré dans le preview local de la branche, `?paywall=1`)** : CTA **visible** — `display:flex`, `visibility:visible`, `opacity:1`, `360×55 px` — libellé **« Payer 4,99 € — activer maintenant** », sous le titre « ACTIVE TA RECO DU JOUR », DANS l'arbre d'accessibilité du navigateur (ref @e150010, bouton interactif réel, pas un texte mort).
- **NON VÉRIFIÉ (limite explicite)** : (1) le flux exact qui rend cette surface (quel appelant de `startCheckout` passe `plan="monthly"` — grep fait : assignments l.2635/2636/2644, appelants non tracés) ; (2) l'atteignabilité en PROD : la mesure sur `sargasses-martinique.com` a **timeouté** (page lourde, onglet prod figé) ; sur la racine nue du preview la surface n'était PAS dans le DOM. Donc : **pas de preuve d'exposition aux utilisateurs, pas de preuve d'inexistence non plus.**
- **Reproduction (preview branche)** : `cd C:\Users\user\sg-cro-aha-002 && npx vite preview --port 4199` → ouvrir `http://localhost:4199/?paywall=1` → snapshot interactif → bouton « Payer 4,99 € — activer maintenant » ; `document.querySelectorAll('button')` + filtre `/Payer\s*4[,.]99/` → `getComputedStyle` = flex/visible/opacity 1.
- **Vérification prod requise (prochaine étape, AVANT toute correction)** : (a) tracer les appelants de `startCheckout(plan,…)` et confirmer si `"monthly"`/`"annual"` sont encore choisis par un composant rendu ; (b) mesurer sur les 6 domaines (via `planb-render-check-prod.mjs` étendu, pas à la main) si la surface abonnement est atteignable ; (c) si OUI : décision fondateur (= fusionner les deux surfaces sur les passes, PRIX money-path = approbation requise) ; si NON : supprimer la surface morte ou la verrouiller derrière un flag.
- **Lien avec la dette connue** : BUG-2026-018 (copy morte `premiumFeatures` `Sargasses_PROD.jsx:1508/1574/1640` = « 4,99 €/mois » JAMAIS rendue) est un TROISIÈME reliquat de prix legacy. Trois couches de « 4,99 » : cette surface vivante (BUG-2026-020), la clé morte (BUG-2026-018), et les fallbacks `PRICE_MO`/`PRICE_YR` l.3362/3403/3465 (rendus uniquement hors `REGION_PAY`).
- **Constat pour le fondateur** : le produit VEND aujourd'hui des passes ponctuelles (7,99 € · 14,99 € · 24,99 € — captures prod et branche) ; le code garde en réserve un abonnement 4,99 €/mois avec son checkout serveur. Aucun prix n'a été touché par la mission (interdit) — ce constat est un audit, pas une correction.

### BUG-2026-018 — Copy marketing morte `premiumFeatures` : « Sans pub » / prix legacy « 4,99 €/mois » encore présents dans le bundle (jamais rendus, dette à purger)

- **Date** : 2026-12-01 · **Sévérité** : **P3** — **aucun utilisateur ne voit cette copie** (clé non consommée), mais c'est exactement le type de promesse non tenue que la mission SG-CRO-AHA-002 retire du comparatif, et elle est **toujours servie dans le bundle de production** sur les 6 domaines.
- **Fichiers** : `src/Sargasses_PROD.jsx:1508` (fr), `:1574` (en), `:1640` (es) — tableau `premiumFeatures` contenant « Accès complet immédiat — 4,99 €/mois, annulable en 2 clics », « Sans pub · Sans engagement · Paiement unique » / « No ads · One-time payment · Instant access » / « Sin anuncios · Pago único · Acceso inmediato » · `design/STORY/10-ROLLOUT-AND-COHERENCE.md:63` et `:93` (dette déjà recensée, priorité « Critical / Ship-now »)
- **Description (mesurée)** : `grep -r premiumFeatures` sur tout le dépôt → **3 occurrences, 0 lecture** : la clé n'est consommée par aucun composant, aucun rendu, aucune API. La preuve bundle confirme la présence des chaînes dans l'asset de production (ex. `sargassumpuntacana.com` → bundle contient « Sin anuncios ») alors que **la preuve navigateur de la même page ne les affiche pas** (`COMPARE_FORBIDDEN_IN_DOM=[]`). Diagnostic : **chaîne morte embarquée**, pas reliquat de table rendue. Par ailleurs « 4,99 €/mois » est un prix **périmé** (les prix réels sont historiques/plage : cf. `paywall` actuel) — un prix de stockage dormant dans un bundle livré est un risque d'alignement commercial s'il est un jour rendu par erreur.
- **Reproduction** : (1) `grep -rn premiumFeatures .` → 3 lignes, aucune consommation ; (2) `grep -c "Sans pub"` dans le bundle servi par `https://sargasses-martinique.com/api/...` → présent ; (3) sonde navigateur sur le paywall → jamais affiché.
- **Plan / décision fondateur requise (AUCUN correctif produit dans cette PR)** : supprimer la clé morte (ou la rebrancher sur des bénéfices réels) dans une PR **dédiée**, car `Sargasses_PROD.jsx` est un fichier **money-path** touché en fin de mission sans besoin produit. Justification de ne PAS le faire ici : le correctif n'a **aucun effet utilisateur** (0 rendu), le risque d'un contact sur le fichier money-path à quelques minutes de la livraison est supérieur au gain, et la dette est déjà tracée dans le doc de cohérence. **Critère de recette** : grep bundle prod → `Sans pub|No ads|Sin anuncios|4,99 €/mois` absents ; `premiumFeatures` absente de `src/`.

### BUG-2026-017 — le skin comic écrase TOUT style inline des boutons (`!important`) : les styles inline du paywall sont morts en thème par défaut

- **Date** : 2026-11-29 — **Sévérité** : **P2** (pas de casse, mais deux « correctifs » inline déjà écrits dans le code ne font RIEN)
- **Fichiers** : `src/Themes.css:74-78` (`.theme-comic button, .theme-comic [role="button"]` — `background:var(--sg-card) !important; border:3px solid var(--sg-ink) !important; color:var(--sg-ink) !important; border-radius:11px !important; box-shadow:3px 3px 0 var(--sg-ink) !important`) · `src/Themes.css:81-84` (`.theme-comic .sg-cta, [class*="cta"], button[type="submit"]` → dégradé doré, **que le paywall n'atteint pas** : ses CTA n'ont ni classe `*cta*` ni `type="submit"`) · `src/PremiumModal.jsx` (pastille de fermeture l. 2844+, CTA du storefront)
- **Description (mesurée, pas déduite)** : le `body` est en `theme-comic` par défaut. Sur `/?paywall=1`, `getComputedStyle` de la pastille « Fermer » ET des 3 CTA « Débloquer » renvoie `background: rgb(255,255,255)`, `border: 3px solid rgb(0,0,0)`, `color: rgb(0,0,0)`, `border-radius: 11px` — **aucune** des valeurs inline du JSX (`background:"rgba(255,255,255,.08)"`, `border:"none"`, `borderRadius:"50%"`, dégradé doré des CTA) ne survit. La feuille `.theme-comic button` gagne sur l'inline à cause de `!important`.
- **Conséquence** : la pastille de fermeture est un carré blanc à coins 11 px avec bordure et ombre dure « sticker », **pas** la pastille ronde prévue ; les CTA du paywall sont blancs, pas dorés. Un agent qui « améliore » ces styles inline travaille dans le vide.
- **Reproduction** : ouvrir `/?paywall=1`, puis `getComputedStyle(document.querySelector('.sg-modal-panel button')).backgroundColor` → `rgb(255, 255, 255)` quelle que soit la valeur inline.
- **Contre-épreuve execécutée** : un polish inline de la pastille (fond `.10`, bordure 1 px, `backdrop-filter: blur(6px)`) a été écrit, mesuré (le blur s'applique bien, le fond non), puis **retiré du diff** : livrer du code invisible serait du bruit.
- **Plan / décision fondateur** : soit le skin comic est le look voulu (alors il faut le dire et arriver d'écrire des styles inline concurrents), soit le paywall doit sortir du skin (classe dédiée sur le panneau + sélecteur de plus haute spécificité, ou retrait du `!important` sur les boutons du modal). **Hors périmètre du correctif polonais actuel** : `src/Themes.css` n'est pas dans l'allowlist de release Pages.

### BUG-2026-018 — `post-deploy-verify` échoue sur `satellite_freshness` alors que le déploiement est complet et vérifié (run 46210671158, merge `debadf9ff`)

- **Date** : 2026-11-29 — **Sévérité** : **P3 procédural** (aucun impact produit ; le contrôle porte sur une donnée externe, pas sur le code livré)
- **Fichiers** : `scripts/autopilot/post-deploy-verify.cjs` (contrôle `satellite_freshness`, seuil 2160 min) · `scripts/cursor-session-startup.cjs:25` (`SAT_STALE_H = 36` — commentaire existant : *« âge du composite satellite (erddapTimestamp) — re-run ne corrige PAS (ERDDAP en retard) »*) · `scripts/autopilot/check-predeploy-satellite-freshness.cjs`
- **Description** : le merge de PR #1539 (polish paywall) s'est déployé sur les 6 domaines avec **tous les jobs verts** (`scope`, les 6 `build`, `mollie-live-gate`, `certification-gate`, `deploy-sg-payments`, les 6 `deploy` Workers, les 6 `deploy-pages`, `verify-fleet`). Seul `post-deploy-verify` a échoué, sur **un seul** contrôle : `satellite_freshness` → *« observation satellite périmée (2244min >= 2160min) »*. **Les 12 autres contrôles par domaine étaient verts**, dont `artifact_identity OK — v=v221 b=3658807b == build`, `live_html_integrity OK`, `http_accessible HTTP 200`, `payment_api OK (400 attendu)`, `data_freshness OK (âge 1,9 h / seuil 26 h)`.
- **Preuve de non-causalité (arithmétique, pas d'opinion)** : l'observation ERDDAP est `2026-11-27T12:00:00Z` (NOAA publie 1×/24 h, cf. BUG-2026-015). Le déploiement **précédent** sur `main` (run 46202713077, SHA `8f3836248a`, 2026-11-28T23:40:18Z) est passé à **35,67 h** < 36 h. Le nôtre (2026-11-29T01:19:56Z) a été contrôlé à **37,33 h** ≥ 36 h. **1 h 40 min d'horloge** séparent les deux verdicts, pour un contenu de code dont la seule variable est du JSX de paywall — qui ne peut pas influencer la publication ERDDAP. Le contrôle franchit son seuil avec le temps, indépendamment du contenu déployé.
- **Vérification indépendante de la production (lecture seule, faite par l'agent, hors CI)** : les 6 domaines servent HTTP 200 et leur chunk lazy `PremiumModal-*.js` contient les marqueurs exacts du polish livré — l'espace insécable `U+00A0` du helper `nbUnit` (**1 occurrence**, pas plus), l'expression régulière `(\d)\s+(j|d|jours?|days?|d[ií]as?)\b`, les marqueurs V2 `Le moins cher par jour` et `passui=0` (rollback classique vivant), le libellé d'argent `Débloquer`, les beacons `sg_pass_offer_view` / `stage:"view"`, 22 `aria-label`, et **0 occurrence de `sheet-handle`** (preuve que le correctif de poignée est bien en production).
- **Conséquence** : l'état du run est `DEPLOYED_PENDING_VERIFICATION` et non `PRODUCTION_VERIFIED` — **pas parce que le déploiement est douteux**, mais parce qu'un contrôle de fraîcheur d'une donnée tierce est hors délai. Tout merge ultérieur qui arrivera dans la même fenêtre (> 36 h sans publication ERDDAP) reproduira l'échec.
- **Reproduction** : lire `https://<domaine>/api/copernicus/sargassum.json` et calculer `now - new Date(erddapTimestamp)` ; si ≥ 2160 min, le job `post-deploy-verify` échouera quels que soient les fichiers du merge.
- **Plan / décision fondateur** : (1) court terme — accepter que ce contrôle soit `NOT_VERIFIED` avec motivation « donnée externe en retard » quand **tous** les autres contrôles sont verts, pour ne pas confondre « donnée amont périmée » et « déploiement douteux » ; (2) moyen terme — le worklfow `daily-copernicus` (tourné avec succès sur ce SHA) doit alerter quand ERDDAP n'a rien publié de nouveau depuis > 36 h, car c'est **lui** le vrai signal ; (3) ce seuil de 36 h est structurellement franchi tous les jours entre 00:00Z et 03:00Z (cf. BUG-2026-015) — un déploiement dans cette fenêtre échouera toujours.

### BUG-2026-016 — la « poignée » de feuille modale est un bloc noir de 48×44 (CSS global)

- **Date** : 2026-11-29 — **Sévérité** : **P2** (défaut cosmétique, mais visible en haut de CHAQUE feuille modale)
- **Fichiers** : `src/app-runtime.css:95` (`.sheet-handle` — `min-height` + padding, et `background-clip:borderbox` peint le padding comme du fond) · `src/Themes.css:89` (`.theme-comic .sheet-handle{background:var(--sg-ink) !important;opacity:.85}` — force le noir) · `src/PremiumModal.jsx` l. 2833 (corrigé localement) · `src/Sargasses_PROD.jsx:5095` et `:8777` (deux autres feuilles encore touchées)
- **Description** : `.sheet-handle` est dimensionné pourUne barre de 48×5, mais le CSS global lui ajoute un `min-height` et du padding, et le fond est peint sur **toute** la boîte (padding inclu) → l'élément réel mesure **48×44**, soit un pavé gris de 44 px de haut au sommet du panneau. En thème comic (défaut), `Themes.css:89` le force en noir quasi opaque → « bloc noir » signalé par le fondateur.
- **Reproduction** : `/?paywall=1` en 390×844 ; mesurer le premier enfant `aria-hidden` du panneau : **avant** `48×44`, **après** `48×5`.
- **Correctif appliqué (périmètre paywall uniquement)** : dans `src/PremiumModal.jsx`, la classe a été **retirée** au profit d'une div inline `width:48;height:5;borderRadius:3;margin:"0 auto 12px"` + `aria-hidden`. Pourquoi pas surcharger la classe : son `background` est en `!important` (`Themes.css:89`), donc **aucun** style inline ne peut la combattre — seul le retrait de la classe marche. La couleur suit le thème (`rgba(13,11,20,.85)` en comic non-paywall, `rgba(255,255,255,.28)` sinon). Marge compensée pour que le contenu ne descende pas sous le pli.
- **Pourquoi pas de correctif global ici** : `src/app-runtime.css` et `src/Themes.css` ne sont pas dans l'allowlist de release Pages (`scripts/automation/verify-pages-code-only-change.cjs`) ; un correctif global aurait fait refuser la release, comme en #1537. À faire dans une tâche UI dédiée, pour les 3 feuilles.

### BUG-2026-015 — Conversion B2C fermée hors fenêtre satellite : le CTA d'entrée paywall disparaît (6 domaines)

- **Date** : 2026-11-10 · **Sévérité** : **P0** (la vente B2C est structurellement fermée pendant ~12 h sur 24 ; **aucun paiement n'est en cause**, c'est l'accès à l'offre qui manque)
- **Fichiers** : `src/ChasseHome.jsx:522` (`satelliteDecisionCurrent`) · `src/ChasseHome.jsx:667` et `:764` (CTA verrouillé « VOIR LES 7 PROCHAINS JOURS → » = **entrée du paywall**) · `src/lib/format-freshness.mjs:14` (`isSatelliteFresh12h`, seuil 12 h) · `src/lib/world-map-freshness.mjs:11-19` (seuil 12 h côté carte)
- **Description (cause prouvée dans le code ET mesurée en production)** : le CTA qui ouvre le paywall n'est rendu que si `satelliteDecisionCurrent` est vrai, ce qui exige **source `erddap-live` + `stale === false` + observation de moins de 12 h + statut connu**. Or **NOAA ne publie qu'une fois par jour (12:00Z)** : entre 12:00Z et 03:00Z l'observation ERDDAP a entre 12 h et 36 h. Dans cet intervalle, `isSatelliteFresh12h` = false → `satelliteDecisionCurrent` = false → **le CTA verrouillé n'est pas rendu** → **0 CTA paywall dans la fiche**, sur les 6 domaines. Le paywall reste atteignable **uniquement par deep-link `?paywall=1`** (copie et prix p30 14,99 € corrects). C'est un produit **honnête** (on ne fabrique pas de verdict), mais le **point d'entrée de l'offre** est conditionné à la même variable que le verdict.
- **Mesures live (2026-11-10 ~23:00Z)** : `https://sargasses-martinique.com/api/copernicus/sargassum.json` → `erddapTimestamp = 2026-11-09T12:00:00Z`, âge **2101 min (35 h)**, `source = erddap-live`, `stale = false` → `isSatelliteFresh12h` = **false** → `satelliteDecisionCurrent` = **false**. Sonde navigateur (iPhone 12, 390×844, lecture seule) sur les 6 domaines : `labels = 0` (aucun nom de plage affiché), `lockCtaCount = 0` (aucun CTA paywall dans la fiche), **0 CTA Premium sur l'accueil** ; la fiche s'ouvre bien par le pin (`ficheOpen = true`) et le paywall s'ouvre par `?paywall=1` avec le bon prix.
- **Corroboration indépendante** : l'audit E2E planifié sur `main` (run [42909506789](https://github.com/aveca/sargagame/actions/runs/42909506789), SHA `800667b0`) échoue avec **16 défauts bloquants**, tous de type `pick-beach` / `nav-broken` (« aucune plage cliquable/fiche non ouverte ») sur les **6 domaines** — **une seule cause racine** : la même fenêtre satellite.
- **Incohérence de seuil à trancher** : le **SLA de déploiement** satellite est de **900 min (15 h)** (`check-predeploy-satellite-freshness.cjs`) alors que le **seuil UI** est de **720 min (12 h)** — l'interface est plus stricte que le contrat de déploiement, sur une cadence NOAA de 1 publication / 24 h. Le SLA de déploiement autorise donc des états que l'UI traite comme « pas de verdict ».
- **Reproduction** : (1) lire `erddapTimestamp` du JSON live et calculer l'âge ; (2) `age >= 720 min` ⇒ `satelliteDecisionCurrent = false` ; (3) ouvrir une fiche plage en production : **aucun** bouton `VOIR LES 7 PROCHAINS JOURS` dans le DOM ; (4) `/?paywall=1` → le paywall s'ouvre (offre non bloquée par le gate).
- **Plan / décision fondateur requise (AUCUN correctif produit dans ce PR)** — deux voies, toutes deux à valider :
  1. **Découpler l'entrée paywall du verdict satellite** : la prévision 7 jours vient du pipeline de *forecast*, pas de l'observation ERDDAP ; le gate de 12 h protège le **verdict affiché**, pas l'**offre**. Afficher le CTA avec une mention honnête de fraîcheur (« prévision du 09/11 · satellite daté »).
  2. **Aligner le seuil UI sur le SLA** (900 min) et/ou sur la cadence NOAA (1×/jour) : sinon le produit s'auto-bloque 12 h sur 24.
  - **Pourquoi pas de correctif ici** : le moat du produit est l'honnêteté de la donnée ; on ne fabrique aucun verdict. Mais **conditionner l'accès à l'offre à la fraîcheur du verdict** est une décision **produit**, pas une correction technique. Le PR « chemin argent » (#1406) reste hors de ce périmètre.
  - **Critère de recette** (une fois la décision prise) : sur les 6 domaines, le CTA paywall doit exister **quelle que soit l'âge de l'observation**, avec une mention de fraîcheur exacte ; l'audit E2E planifié doit repasser à 0 défaut bloquant.

### BUG-2026-014 — « Around me » : la carte recouvre le panneau, « Me localiser » est incliquable (mobile)

- **Date** : 2026-11-10 · **Sévérité** : MEDIUM (fonctionnalité **flaggée** `?world_around_me=1`, donc hors funnel par défaut — mais **inutilisable** quand le flag est actif)
- **Fichiers** : `src/world/AroundMeController.jsx:96-108` (racine du panneau : `position:"relative"`, `zIndex:20`) · `src/WorldMapView.jsx:1355-1367` (racine de la carte : `position:"fixed"`, `zIndex:1020`, `inset:0`)
- **Description** : dans la vue « carte monde », le panneau « Around me » est rendu **avant** `<LazyWorldMapView>` (cf. `src/Sargasses_PROD.jsx:14813-14824`). La carte est un overlay `position:fixed; inset:0; z-index:1020` : elle **peint par-dessus** le panneau (`z-index:20`) et **intercepte le clic**. Conséquence réelle : le bouton « Me localiser » n'est pas cliquable sur mobile — la fonctionnalité ne peut pas être utilisée. Le `toBeVisible()` de Playwright passe pourtant (il vérifie la boîte, pas la superposition), d'où une fausse impression de couverture.
- **Reproduction** : `npx playwright test tests/e2e/around-me.spec.ts` → **7 échecs**, tous avec la même cause : `<svg role="img" data-sg-live="1" …> from <div data-sg-live="1" class="sg-onink-scope"> subtree intercepts pointer events`. Sonde directe (iPhone 12, 390×844) : `document.elementFromPoint(cx, cy)` au centre du bouton → renvoie le `<svg>` de la carte, **pas** le bouton.
- **Preuve** : capture `test-results/around-me-probe.png` + mesures de la sonde (bouton à `top:186px`, dans le viewport ; contrôleur `z-index:20` ; wrapper carte `z-index:1020`).
- **Plan** : sortir le contrôleur du flux normal et le poser **au-dessus** de la carte (`position:fixed`/`absolute`, `z-index ≥ 1021`, `pointer-events:auto`), puis rejouer les 10 tests `around-me`. **HORS périmètre du PR « chemin argent »** (fonctionnalité flaggée, domaine UI) → tâche UI dédiée. Correctif harnais déjà appliqué dans le PR courant : la spec vise le bon serveur, le bon gate (`?world_around_me=1`) et referme le bandeau cookies — elle échoue désormais sur le **vrai** bug au lieu d'une illusion de test.

### BUG-2026-013 — Boucle Factory : le modèle local corrompt les chemins et écrit à côté de la cible

- **Date** : 2026-11-08 · **Sévérité** : HIGH (bloque la production de PR par l'agent)
- **Fichier** : `.ai/ux-agent/opencode-auto.cjs` (modèle sélectionné par `scripts/autopilot/local-model-router.cjs`)
- **Description** : le modèle local installé sur le PC du fondateur (`tripolskypetr/qwen3.5-uncensored-aggressive:9b`) **corrompt les chemins de fichiers** à la tokenisation. Preuve par sonde contrôlée : l'agent appelle bien son outil d'écriture (« Wrote file successfully »), mais écrit dans `tests/u nit/.agent-probe.txt` au lieu de `tests/unit/.agent-probe.txt`. L'écriture part donc à côté de la cible : le diff du worktree reste vide et le scope-guard refuse le no-op — **correctement**, mais la boucle ne produit aucune PR.
- **Reproduction** : `node .ai/ux-agent/opencode-auto.cjs run "Cree le fichier tests/unit/.agent-probe.txt avec le contenu PROBE-OK-1234"` (avec les credentials cloud retirés) → le fichier est créé sous `tests/u nit/`.
- **Correctif APPLIQUÉ dans le dépôt** : le harness ne perd plus l'information — `implement.cjs` conserve stdout **et** stderr (le CLI écrit les appels d'outils sur stderr) et le motif de parcage porte un extrait de la trace de l'agent. Le scope-guard reste inchangé : **ce qu'il refuse reste refusé**.
- **Plan** : installer sur le PC un modèle `*-coder` (par ex. `qwen2.5-coder:7b`) — le routeur local préfère **déjà** `qwen3-coder:30b` > `qwen2.5-coder:32b` > `*-coder` > premier modèle, donc **aucune modification de code** n'est nécessaire. À défaut, passer le runner sur un modèle cloud dédié. Le modèle « uncensored aggressive » n'est pas adapté à l'édition de fichiers.

### BUG-2026-010 — Boucle Factory : l'agent local n'a pas de provider `ollama` dans OpenCode

- **Date** : 2026-11-08 · **Sévérité** : HIGH (bloque toute implémentation autonome)
- **Fichier** : `.ai/ux-agent/opencode-auto.cjs`, `~/.config/opencode/opencode.json` (config **globale du fondateur**)
- **Description** : OpenCode 1.18.34 n'expose **aucun** provider `ollama` intégré sur cette machine. `opencode models ollama` → `Provider not found: ollama`, et l'agent échouait avec une erreur opaque (`Unexpected server error`) alors que le modèle local répondait parfaitement (Ollama sert une API compatible OpenAI sur `/v1`). **Cause exacte** : la config globale déclare `provider.ollama` **sans `npm`** et avec `models: {}` → le provider n'est pas enregistré. Retirer l'override ne suffit pas (testé) : il faut le **déclarer** avec `npm: "@ai-sdk/openai-compatible"`.
- **Reproduction** : `opencode models ollama` → `Provider not found: ollama` ; `opencode run --model ollama/tripolskypetr/qwen3.5-uncensored-aggressive:9b "ping"` → `ProviderModelNotFoundError`.
- **Correctif APPLIÉ dans le dépôt** : l'adaptateur écrit une déclaration de provider à l'exécution et l'exporte via `OPENCODE_CONFIG` — **fusionnée** avec la config globale (permissions `edit`/`bash: allow` conservées), **jamais** écrasée. **Vérifié** : `exit 0`, le modèle local répond.
- **Plan** : la config globale du fondateur reste inchangée (c'est son outil quotidien). Si une config **projet** (`opencode.json` à la racine du dépôt) est souhaitée, elle doit être validée à part : elle s'applique à toutes les sessions opencode du dépôt.

### BUG-2026-011 — Boucle Factory : le garde-fou visuel compare toujours « match »

- **Date** : 2026-11-08 · **Sévérité** : MEDIUM (un gate de non-régression ne surveille plus rien)
- **Fichier** : `scripts/autopilot/visual-qa.cjs`, `package.json`
- **Description** : `visual-qa.cjs` lance un script fils (`cwd = racine du dépôt`) qui fait `require('pngjs')` et `require('pixelmatch')`. Ces deux paquets **ne sont pas** dans `package.json` ni `package-lock.json` → sur un `npm ci` propre, la comparaison échoue en silence et le gate visuel devient un **toujours-pass**.
- **Reproduction** : `npm ci` dans un checkout propre puis `node -e "require.resolve('pngjs')"` → `MODULE_NOT_FOUND`.
- **Contournement local** : `npm install pngjs pixelmatch --no-save` dans `C:\Users\user\sargagame-runner` (package.json / lock **intouchés**).
- **Plan** : PR **dédiée** pour ajouter les dépendances — les ajouter déclencherait `cloudflare-production.yml` au merge, donc hors périmètre d'une PR d'outillage.

### BUG-2026-012 — Boucle Factory : missions AUTOPILOT parquées « Scope fichiers manquant »

- **Date** : 2026-11-08 · **Sévérité** : MEDIUM
- **Fichier** : `scripts/autopilot/multi-repo-bridge.cjs` (contrat), `scripts/autopilot/ux-hypothesis.cjs` (validation)
- **Description** : les missions #1345, #1338, #1337, #1336 ne déclarent pas `filesToModify` → l'hypothèse UX est rejetée (« Scope fichiers manquant ») et la mission est parquée. **Comportement VOLONTAIRE** : le pont n'invente pas de périmètre, car c'est la base de la `denyGlobs` et du scope-guard. Mais une mission sans périmètre n'est pas exécutable.
- **Reproduction** : commentaire `blocked` « UX hypothesis invalid: Scope fichiers manquant » sur l'issue correspondante.
- **Plan** : soit compléter les missions (côté ChatGPT), soit définir une inférence de périmètre **prudente** par type d'opportunité, validée par le scope-guard existant.

### BUG-2026-001 Webhook secret Mollie pas configuré

- **Date** : 2026-07-30 · **Sévérité** : HIGH
- **Fichier** : `public/api/mollie-config.php`
- **Description** : `webhook_secret` est commenté/absent → `mollie-webhook.php` accepte n'importe quel appel sans vérifier le hash. À configurer manuellement sur chaque serveur FTP.
- **Reproduction** : Envoyer un POST à `/api/mollie-webhook.php` avec un `id` aléatoire → accepté.
- **Plan** : Ajouter le secret dans le flux de déploiement FTP (`prepare-ftp.cjs`).
- **Statut** : [ ] En attente provisioning serveur

### BUG-2026-002 — Florida + US builds incomplets unique

- **Date** : 2026-07-17 **Sévérité** : MEDIUM
- **Fichier** : `prepare-ftp.cjs`
- **Description** : Les US (Florida, Punta Cana, Riviera Maya) ne sont pas buildés comme région fullavant ; leur FTO-na schedule une route shallow.
- **Reproduction** : lancer `prepare-ftp.cjs` with `--regions florida` — plusieurs pages manquants.
- **Statut** : [ ] Dans le pipe

### BUG-2026-003 — Trop de flags A/B (>50) — dilue significativité

- **Date** : 2026-07-31 · **Sévérité** : LOW (pas visible/ser propose)
- **Fichier** : `src/Sargasses_PROD.jsx`
- **Description** : 50+ `abVariant()` dans la source créént un montage Statistical à mesure, à remettre UTILE que version pour obtenir un signal dans une évaluation valide; cela ralentit also les nouveaux
- **Plan** : `à résoudre comme partie` du Nettle P1 purge précnom.

---

## 🟩 Résolus

### BUG-2026-021 — Boucle Factory : heartbeat muet pendant les cycles longs + échec d'agent non diagnostiquable

- **Date** : 2026-11-08 · **Fix** : PR #1364 (@coding_agent) — défauts #11 et #12, reproduits sur le PC réel.
- **Détail** :
  1. **Heartbeat muet** : heartbeat du lock, instantané `status.json` et ping healthchecks n'étaient rafraîchis qu'aux frontières de cycle. Un cycle exécutant l'agent dure jusqu'à 25 min → `status.json` affichait un `lastHeartbeat` vieux de **674 s** (mesuré) et le dead-man's switch ne recevait aucun ping. Un opérateur pouvait arrêter le runner au moment où il produisait du travail. Le lock n'était jamais en danger (`lib/lock.cjs` fail-closed sur pid vivant) : le défaut était dans le signal. Correctif : `writeStatusSnapshot()` factorisé + gardien de vie par cycle (60 s), arrêté en `finally`.
  2. **Échec d'agent non diagnostiquable** : le parcage ne disait que `FAIL_TARGET_UNCHANGED: no files modified by agent`. `implement.cjs` ne conservait que stdout, alors que le CLI OpenCode écrit les appels d'outils sur **stderr** ; et le motif de parcage ne mentionnait jamais l'agent. Correctif : `agentLog` conserve stdout **et** stderr, et le motif de parcage porte un extrait de la trace. Le scope-guard reste inchangé.
- **Garde-fous** : 6 assertions sur l'invariant « le heartbeat bat pendant le cycle » (`autopilot-clean-checkout-runnable.test.cjs`), 3 sur l'invariant « un agent sans changement reste diagnostiquable » (`autopilot-local-agent-contract.test.cjs`). Le garde du heartbeat a été **prouvé** capable de détecter sa régression.

### BUG-2026-020 — Boucle Factory : 10 défauts d'exécution découverts le 2026-11-08

- **Date** : 2026-11-08 · **Fix** : PR #1364 (@coding_agent) — tous reproduits sur le PC réel, corrigés **et** verrouillés par des garde-fous.
- **Détail** :
  1. `lib/notify.cjs` **jamais commité** (`require` ajouté par `efdcde9da` sans le fichier) → `MODULE_NOT_FOUND` avant le premier cycle sur tout checkout propre.
  2. Trace du runner **perdue** : `cmd.exe` tient `runner.log` en mode exclusif → `EBUSY` sur chaque append, avalé par un `catch` vide → la factory tournait sans trace observable.
  3. `C.paths.statusFile` **inexistant** → l'instantané d'état n'était jamais écrit (erreur avalée par un `catch` vide).
  4. `manualOpencodeSessionActive()` **appelée mais jamais exportée** → `TypeError` à chaque cycle.
  5. Contrat de mission **non normalisé** (pas de `type`) → toutes les missions importées parquées avant dispatch.
  6. `expectedImpact: 'n/a'` (3 caractères, minimum 20) → missions parquées « AHA insuffisamment défini ».
  7. Instantané d'état **mensonger** : `autoMergeEnabled` codé en dur à `true` (config : `false`) ; `cycleSuccess` **structurellement toujours `false`**.
  8. Code de sortie non nul de l'orchestrateur **non compté** → ni alerte Discord, ni pause de sécurité (boucle infinie silencieuse possible).
  9. **Boucle infinie** : opportunités d'analyse/découverte jamais persistées → `parkTask()` NO-OP → même candidat re-sélectionné toutes les 30 s, **0 travail produit**.
  10. **Agent local jamais démarré** (`exit 3`) : credentials cloud hérités dans l'env du spawn + provider `ollama` absent d'OpenCode 1.18.34.
- **Garde-fous** : `tests/unit/autopilot-clean-checkout-runnable.test.cjs`, `tests/unit/autopilot-queue-persistence-loop.test.cjs`, `tests/unit/autopilot-local-agent-contract.test.cjs` (+ extension du test de câblage, 44 assertions).

### BUG-2026-004 Paiement Mollie monte fail (nothing"

- **Date** : 2026-07-29 done · **Fix** : soft via l'effet `preaurer

### BUG-2026-005 Error : msg nul; en bloc frib(La protection!)

- **Date** : 2026-07-31 done : réparé → `errMsg` au lieu de `msg` qui était undefined.    

### BUG-2026-006. terminé en regrouper: Mol duplicates et status.

- **Date** : 2026-07-30 done → and field to web.

---

## Flux agent

1. Bug détecté → ajouter au plan (haut faite)
2. Assigner → [coding_agent] or relevant
3. Fix → lien PR / commit → @move to résolu().

---

> ***Début de session : toujours scanner ce fichier.***