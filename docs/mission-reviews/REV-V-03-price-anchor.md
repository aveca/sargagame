# REV-V-03 — Ancrer le prix ANNONCÉ du hub sur le paywall

**Mission** : FACTORY V3 — boucle autonome design/CRO (panel SG-P1-002, registre `docs/mission-registry/SG-P1-002.md`).
**Date** : 2026-11-29 · **Rôle** : Principal (conduite en direct, cf. journal #20).
**Statut** : livré en PR ouverte, **CI verte, NON mergée** (merge = auto-deploy).
**Prérequis** : V-01 (PR #1550) et V-02 (PR #1551), toutes deux ouvertes et non mergées.

---

## 1. Le constat livré

Le hub « Ma semaine » ANNONCE un prix d'entrée. V-01 a rendu cette ligne **dérivée à
l'exécution** de `src/lib/pricing.js` (parité verrouillée par
`tests/unit/weekhub-premium-price.test.cjs`) : **trip7 = 7,99 € / $8,99**, devise
région (`mq`/`gp` → EUR, sinon USD).

À l'ouverture, le paywall (`PremiumModal`, `PassStorefront`) met en vedette
**p30 = 14,99 € / $16,99** (`featuredKey="p30"`, `src/PremiumModal.jsx` L70 —
offre validée 2026-11-09). Le clic sur « Ton Veilleur personnel » faisait donc
sauter le prix de **7,99 à 14,99 sans l'avoir annoncé**.

Sur le chemin de l'argent, c'est le moat d'honnêteté qui saute : l'utilisateur
clique sur un prix et en découvre un autre. C'est exactement le défaut que
`/fiabilite/` existe pour ne pas avoir.

**Défaut adjacent constaté, hors périmètre** : une règle CSS globale
(`Themes.css:74-78`) aplatit le fond de TOUS les boutons du paywall en blanc
opaque — y compris le CTA de la carte en vedette. Le signal visuel fidèle de
l'état `highlighted` est donc la **carte** (`div[data-pass]`, L279-280), pas le
bouton. Documenté, non corrigé (BUG-2026-017 existant, hors périmètre V-03).

---

## 2. Verdicts du panel SG-P1-002

| Persona | Verdict |
|---|---|
| Product / PM | **CORRIGER.** L'écart annoncé/affiché est un défaut de confiance mesurable sur le funnel, pas une préférence de design. |
| Adversarial | **CORRIGER, MAIS sous 4 garde-fous** : (a) aucun prix non débitable affiché — trip7 doit être vendu dans les DEUX devises ; (b) `PremiumModal.jsx` NON touché (zone interdite) ; (c) p30 reste la vedette (on surligne, on ne déloge pas) ; (d) rollback dédié qui neutralise l'ancre seule. |
| UX critic | **CORRIGER.** L'utilisateur doit retrouver au clic le prix qu'on lui a annoncé. Le prix ne doit jamais être une surprise après l'engagement. |

**Panel adverse exécuté** (sous-agent lecture seule, session rejouée après un
échec HTTP 429 — pattern des journaux #20/#31) — verdict : **GO avec réserves,
aucun P0, aucun P1**.

| Sévérité | Constat | Statut |
|---|---|---|
| **P2.1** | Affirmation fausse commitée en production : « `PassOffer.jsx` L33 consomme aussi `?pass=` ». Faux — `passKey` est une prop et le composant n'est rendu nulle part | **corrigé** (commit de suivi) + §4 |
| **P2.2** | « effacé au prochain chargement ». Faux — l'ancre est collante, aucun nettoyage inconditionnel | **corrigé** (commit de suivi) + §8.2 |
| **P2.3** | La seule preuve côté LECTEUR (e2e `weekhub-pass-anchor.spec.ts`) n'est pas un gate de merge : `ci-tests.yml` L36 ne lance que `npm test` ; `playwright` n'apparaît que dans `agent-handoff.yml` L218/L226, **avec `|| true`** | non retenu → arbitrage fondateur (toucher à la CI partagée sort du mandat, cf. journal #34) |
| **P2.4** | Parité devise hub/paywall latente : `WeekHub` L265 (mq/gp → eur, sinon usd) vs `Sargasses_PROD` L1815 (`REGION.currency==="USD"`). Cohérent sur les régions livrées ; `regions/_schema.json` L15 autorise EUR et USD | documenté, résidu signalé |
| **P2.5** | Le correctif `prepare-ftp-region.test.cjs` est hors périmètre V-03 (30 lignes) | assumé au §11 ; commit dédié recommandé |
| **P3** | ancre visuellement faible face au saut 7,99 → 14,99 ; contrôles négatifs non reproductibles par un tiers ; en-tête du spec annonce 6 points pour 3 tests | signalés, non corrigés |

---

## 3. Les garde-fous retenus

| # | Garde-fou | Pourquoi |
|---|---|---|
| G1 | trip7 vendu dans les **deux** devises → `resolvePass` (pricing.js L116-119) ne rétrograde JAMAIS vers p30 | un prix non débitable affiché serait un défaut d'honnêteté PIRE que le défaut d'origine |
| G2 | `PremiumModal.jsx` **non touché** | zone interdite SG-P1-002 ; on consomme le mécanisme existant (`_passFromUrl`) |
| G3 | p30 **reste la vedette**, trip7 est **surligné** | on ne déloge pas l'offre recommandée ; les 3 passes restent listées |
| G4 | rollback dédié `?whanchor=0` qui neutralise l'**ancre seule** | la porte (`onClose` + `onPremium("weekhub_alert")`) reste ouverte — on ne coupe jamais la conversion pour annuler une surbrillance |

---

## 4. Le code livré

Un seul fichier de production : **`src/WeekHub.jsx`** (chunk LAZY, hors budget eager).

### `goPremium` — la pose de l'ancre

```
goPremium :
  1. track("sg_weekhub_premium_cta")            (inchangé, existant)
  2. whAnchorOff = [?&]whanchor=0 dans (__SG_INITIAL_QS || location.search)
  3. si !whAnchorOff : URL.searchParams.set("pass","trip7") + history.replaceState
  4. onClose()  →  setTimeout(onPremium("weekhub_alert"), 60)   (inchangé)
```

Points vérifiés un par un :

- **`replaceState`, pas `pushState`** : dans un modal de paiement, le back doit
  fermer, pas créer une entrée d'historique.
- **Ordre** : la pose précède `onPremium` — `_passFromUrl`
  (`PremiumModal` L1935-1941) lit `window.location.search` **en direct**, au
  render du montage du paywall. Une pose tardive serait ignorée.
- **Lecture du flag** `__SG_INITIAL_QS || location.search` : pattern du dépôt pour
  les chunks LAZY (`src/main.jsx` L14, `PremiumModal.jsx` L81). Le snapshot
  d'entrée survit au `replaceState` de nettoyage des deep-links au boot, alors que
  `location.search` seul serait déjà vidé pour un pays de campagne.
- **Aucun effet de bord sur l'onboarding** : `Sargasses_PROD` L11744 arme
  l'accueil onboarding sur `trip` ou `^p\d{1,3}$` — « trip7 » ne matche aucun des
  deux (vérifié sur la source).
- **Correction d'une affirmation initiale fausse** (P2.1, panel adverse
  2026-11-29) : `PassOffer.jsx` ne consomme **pas** `?pass=`. `passKey` est une
  **prop** (L20, défaut `"p30"`), L36 fait `resolvePass(passKey, cur)` sans
  aucune lecture d'URL, et le composant n'est rendu nulle part en JSX : les 2
  occurrences de `<PassOffer` dans `src/` sont des commentaires, et
  `Sargasses_PROD` L16-19 documente l'import mort retiré (il tirait PassOffer +
  `src/lib/pricing.js` dans le chunk EAGER, +0,6 Ko gzip au-dessus du budget
  210 Ko). Le commentaire L33-35 de `PassOffer.jsx` est donc obsolète (il décrit
  un comportement que le code n'implémente pas) : **signalé, non corrigé** —
  fichier hors périmètre V-03. Le **seul** lecteur de `?pass=` est `_passFromUrl`
  (`PremiumModal` L1935) → `highlightedKey`.

---

## 5. Gate de ship — résultats réels

| Gate | Commande | Résultat |
|---|---|---|
| Build | `npm run build` | **exit 0** |
| Budget | `node scripts/check-bundle-budget.cjs` | **exit 0** — `Exact: 215018 / 215040 bytes`, gzip **210,0 Ko ≤ 210 Ko** |
| Tests | `npm test` | **221/221 fichiers OK**, exit 0 |
| Smoke | `node scripts/ux-smoke.mjs` (preview 4174) | **exit 0** — `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`, `RAW_CSS_TEXT=[]` |
| E2E critique | `npx playwright test tests/e2e/funnel-payment.spec.ts` | **4/4 passed** |
| E2E V-03 | `npx playwright test tests/e2e/weekhub-pass-anchor.spec.ts` | **3/3 passed** |
| Régions | `node -e "require('./regions/index.cjs').assertAllRegionsValid()"` | **exit 0** |
| Verrou unitaire | `node tests/unit/weekhub-pass-anchor.test.cjs` | **OK (exit 0)** |
| Contrôle négatif | 5 régressions injectées (script local) | **5/5 détectées + contre-épreuve verte** |
| Syntaxe | `npx esbuild tests/e2e/weekhub-pass-anchor.spec.ts --bundle=false` | exit 0 |

Budget détaillé : `215018 / 215040` octets exacts → **marge 22 octets** sur le
plafond dur, gzip au plafond autorisé (210,0 Ko). `WeekHub` est un chunk LAZY :
la modification n'entre pas dans le bundle eager ; le delta mesuré vient du hash
du chunk (215004 → 215018 o, +14 o), pas de code eager ajouté.

---

## 6. Preuves avant / après (styles COMPUTÉS + captures)

Aucune capture headless n'est utilisée comme ASSERTION : les preuves de couleur
sont des `getComputedStyle()` (doctrine repo). Les captures servent d'illustration.

| Vue | AVANT (`?whanchor=0`) | APRÈS (défaut) |
|---|---|---|
| URL après clic | `pass` **absent** | `pass=trip7` |
| carte trip7 | `rgba(255,255,255,.04)` — ordinaire | `rgba(255,199,44,.09)` + bordure `rgba(255,199,44,.5)` — surlignée |
| carte season | ordinaire (inchangé) | ordinaire (le surlignage est spécifique) |
| carte p30 | dégradé or + bordure `#FFC72C` | **identique** — vedette conservée |
| dialogue | 1 seul | 1 seul (hub fermé avant paywall) |
| pageerror | `[]` | `[]` |

Captures (artefacts locaux, non commités — convention repo pour les PNG) :
`C:\Users\user\AppData\Local\Temp\opencode\v03-shots\`
`apres-paywall-mobile.png` / `whanchor0-paywall-mobile.png` (390×844),
`apres-paywall-desktop.png` / `whanchor0-paywall-desktop.png` (1280×720),
plus focus carte trip7 et hub pour chaque état.

---

## 7. Preuve exécutable : verrou source + contrôle négatif

`tests/unit/weekhub-pass-anchor.test.cjs` (auto-découvert par
`scripts/run-tests.cjs`) verrouille **11 points** : présence de la pose avant
`onPremium`, valeur `trip7` (pas `p30`), `replaceState` (pas `pushState`),
lecture du flag via `__SG_INITIAL_QS || location.search`, garde
`if(!whAnchorOff)`, porte intacte, et non-régression de `resolvePass`
(jamais de prix non débitable).

**Contrôle négatif** (5 régressions injectées sur la source, chacune doit faire
tomber le verrou avec le bon message) : **5/5** — R1 `searchParams.set` retiré ·
R2 valeur ramenée à `p30` · R3 `pushState` à la place de `replaceState` · R4 pose
déplacée APRÈS `onPremium` · R5 garde `if(!whAnchorOff)` retirée.
Contre-épreuve : la source intacte passe le verrou.

**Contrôle négatif RÉEL dans le navigateur** (test 2 du spec) : `?paywall=1` sans
`pass` → carte trip7 en fond ordinaire. C'est donc bien le paramètre qui produit
le surlignage.

---

## 8. Limites honnêtes — ce qui n'est PAS prouvé

1. **Le deep-link de campagne `/?paywall=1&pass=trip7` n'ancre PAS le prix.**
   L'app nettoie les paramètres de deep-link au boot (`Sargasses_PROD`
   L11762-11764 puis effet L13811-13817 : `replaceState` sur le `pathname` seul →
   toute la querystring est effacée) AVANT que le paywall (chunk LAZY) ne lise
   l'URL en direct. Corriger demanderait de toucher `PremiumModal.jsx` (zone
   interdite SG-P1-002) ou le nettoyage de boot : **non retenu, verrouillé par un
   test** (le 3e test du spec échoue si le comportement change).
2. **Le paramètre reste dans l'URL et n'est effacé par AUCUN chemin de boot**
   (correction d'affirmation, P2.2 panel adverse 2026-11-29 — une première
   rédaction disait à tort « effacé au prochain chargement »). Vérifié sur la
   source : tous les nettoyages de query sont conditionnés (`paywall=1` /
   `paywall=cancel` → `Sargasses_PROD` L11762-11764 et L13811-13817 ; `pro=1` →
   L13818) et il n'existe aucun `searchParams.delete("pass")` dans `src/`.
   L'ancre est donc **collante** — conséquences assumées : (i) toute réouverture
   du paywall depuis un autre point d'entrée (Header, exit-cap, WorldMapView)
   resurligne trip7, l'ancre déborde du hub ; (ii) une URL copiée-collée transmet
   l'ancre — le paywall ne s'auto-ouvre jamais sans `paywall=1`, donc **aucune
   fausse promesse** ; (iii) un reload fait porter `pass=trip7` dans le
   `page_location` GA4. Nettoyer après l'ouverture ferait reperdre le highlight
   au render suivant (`_passFromUrl` est une IIFE au render, pas un état) :
   compromis assumé — une ancre visible vaut mieux qu'un prix annoncé non
   rappelé.
3. **Aucune mesure de conversion** : aucune donnée d'A/B, aucun taux de clic
   mesuré avant/après. Le lien affiché = lien annoncé, c'est une correction
   d'honnêteté, pas une optimisation chiffrée. **Aucun nombre de conversion
   inventé.**
4. **Console** : l'erreur `[sg] referral_claim` (artefact `vite preview` :
   `/api/mollie.php` servi en texte, `r.json()` échoue) et les beacons
   `clarity.ms` (hôte tournant, `sendBeacon` non routable) sont exclus et
   documentés dans le spec. Reproduits sur chargement NU, sans clic et sans
   `?pass=` → préexistants, indépendants de V-03.
5. **Aucun paiement initié** pendant les tests : on ne clique JAMAIS « Débloquer ».

---

## 9. Protections et interdits — vérification explicite

| Interdit | État |
|---|---|
| `src/PremiumModal.jsx` | **NON touché** (0 ligne) |
| `workers/sg-payments/*` | **NON touché** |
| `src/Sargasses_PROD.jsx` | **NON touché** (lecture seule pour vérification) |
| `scripts/automation/*` | **NON touché** |
| `.ai/*` | **NON touché** (zone interdite — la mémoire de mission passe par ce registre) |
| `src/lib/pricing.js` | **NON touché** — la source de vérité des prix est intacte |
| Prix / paiements / secrets | **Aucun montant figé, aucune logique de paiement, aucun secret** |
| A/B gelés | **NON touchés** |
| Donnée scientifique | **NON touchée** |
| Merge / déploiement | **AUCUN** (verrou SG-P1-001 `NOT_PROVEN`) |

---

## 10. Livraison

- **Branche** : `feat/cro-weekhub-price-anchor-20261129` (créée depuis le head
  courant `bbd8a541a`, stacked sur #1551 comme #1551 l'est sur #1550).
- **Commit initial** : SÉLECTIF —
  `7c578a4eb38db0d44451badcc8d56ffdefd36be5`
  (`src/WeekHub.jsx`, `tests/e2e/weekhub-pass-anchor.spec.ts`,
  `tests/unit/weekhub-pass-anchor.test.cjs`,
  `tests/unit/prepare-ftp-region.test.cjs` — correctif de gate, cf. §11,
  `docs/mission-reviews/REV-V-03-price-anchor.md`,
  `docs/mission-registry/SG-P1-002.md`).
  **Exclus du commit** (artefacts d'un autre agent, non suivis/modifiés dans la
  working tree) : `public/api/b2b-partners.json`,
  `public/api/copernicus/sargassum.json`, `public/data/b2b-partners.json`,
  `public/version.json`.
- **Commit de suivi** (panel adverse P2.1 / P2.2) : corrections d'affirmations
  fausses dans `src/WeekHub.jsx` (commentaire `goPremium`) et dans ce fichier
  (§2, §4, §8.2). Aucun comportement fonctionnel changé — le verrou unitaire
  stripant les commentaires, aucune assertion n'est affectée.
- **PR** : ouverte vers `main`, **NON mergée** — n° **#1552**
  (`https://github.com/aveca/sargagame/pull/1552`), `mergeable=MERGEABLE`,
  `mergeStateStatus=CLEAN`.
- **CI sur `7c578a4eb`** : `CI Tests` **success**
  (`https://github.com/aveca/sargagame/actions/runs/46291939089`) et
  `Perf Budget + Lighthouse` **success**
  (`https://github.com/aveca/sargagame/actions/runs/46291939051`, jobs `perf` et
  `lighthouse-report` verts).
- **Ordre de merge recommandé** : #1550 (V-01) → #1551 (V-02) → #1552 (V-03).
  (Une première rédaction de cette revue indiquait « #1553 » : erreur factuelle
  corrigée — la PR ouverte est bien #1552, vérifiée via `gh pr view`.)

---

## 11. Rollback

`?whanchor=0` — neutralise l'ancre seule. Le paywall reprend son comportement
d'avant V-03 (p30 en vedette, aucune carte surlignée) et **la porte reste
ouverte** : le hub reste entrable, le paywall reste achetable, p30 reste proposé.
Aucune autre surface n'est affectée. Prouvé par le test 2 du spec e2e
(l'URL ne porte plus `pass`, la carte trip7 repasse en fond ordinaire, p30
reste vedette, un seul dialogue).

Correctif de gate livré au passage (hors périmètre fonctionnel V-03) :
`tests/unit/prepare-ftp-region.test.cjs` remplaçait le `dist/` réel du dépôt par
un `dist/` factice et le restaurait via un handler `'exit'` + `renameSync`, ce qui
échoue systématiquement sur Windows (EPERM après `rmSync` récursif) → le build
réel restait bloqué en backup, la preview servait du 404 et les gates suivants
tournaient dans le vide (constaté 2 fois le 2026-11-29, cf. journal #32 pour le
premier constat). Restauration désormais par **copie**, inline et idempotente.
Vérifié : `node tests/unit/prepare-ftp-region.test.cjs` → 14/14 assertions,
`dist/` préservé (166 entrées, `b:1ba3661f`), `npm test` → 221/221 avec `dist/`
intact.