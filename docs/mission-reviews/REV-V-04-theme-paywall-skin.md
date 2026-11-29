# REV-V-04 — Le skin thème n'écrase plus le paywall (BUG-2026-017)

**Mission** : FACTORY V3 — boucle autonome design/CRO (panel SG-P1-002, registre `docs/mission-registry/SG-P1-002.md`).
**Date** : 2026-11-29 · **Rôle** : Principal.
**Statut** : livré en PR #1553 ouverte, **NON mergée** (merge = auto-deploy → en attente du résidu allowlist, §7).
**Dépendance** : V-03 (PR #1552). Ce correctif **répare** V-03 : sans lui, l'ancre prix restait invisible sous thème.

---

## 1. Le constat

`Themes.css` portait un catch-all :

```css
.theme-comic button,.theme-comic [role="button"]{ … background:#fff !important; … }
```

`!important` bat les styles **inline**. Or les CTA du paywall sont stylés en
inline (`src/PremiumModal.jsx` L231-238) : dégradé or pour la carte en vedette,
`borderRadius:12`, `minHeight:44`.

**Mesuré** (sonde `getComputedStyle`, `?paywall=1&pass=trip7`, build réel,
iPhone 12 390×844 + desktop 1440×900) :

| Élément | AVANT (comic) | AVANT (soft) |
|---|---|---|
| CTA p30 (vedette) | `rgb(255,255,255)`, r=11px, bordure noire 3px | `rgb(255,255,255)`, r=14px, bordure #cfeae3 |
| CTA trip7 / season | idem, aplati | idem, aplati |
| Pastille « Fermer » | carrée blanche r=11px | carrée blanche r=14px |

Deux conséquences, toutes deux sur le chemin de l'argent :

1. **Le paywall perd son identité visuelle** sous les deux thèmes — tous les
   boutons ressortent en papier blanc encré, y compris la pastille ronde.
2. **L'ancre prix de V-03 est invisible** : la carte trip7 surlignée par
   `?pass=trip7`porte un dégradé or écrasé en blanc. L'utilisateur qui a cliqué
   sur « 7,99 € » dans le hub ne voit plus le prix annoncé se refléter sur le
   bouton.

L'invariant était pourtant **déjà écrit 4×** dans le dépôt : `Themes.css`
L52-53, L62, L109, et « Skin paywall = phase port vérifiée »
(`Sargasses_PROD.jsx` L12529). `.sg-modal-panel` est *volontairement* exclu du
thème — le catch-all bouton le contredisait sans que personne ne le remarque,
parce que la règle est générique et que le panneau vit dans un portail.

---

## 2. Verdicts du panel SG-P1-002

| Persona | Verdict |
|---|---|
| Product / PM | **CORRIGER.** Bout de 3 lignes de CSS qui protègent le tunnel de revenu et rendent V-03 visible. Le ROI est le plus élevé de la boucle. |
| Adversarial | **CORRIGER, MAIS sous 4 garde-fous** : (a) ne pas casser le skin hors panneau — un `:not(` nu passerait en (0,2,1) et rebattrait `html body .sg-paygold` (0,1,2), livrant les CTA premium en blanc ; (b) garder un fallback pour les navigateurs qui n'évaluent pas `:not(:where())`, sinon le skin disparaît totalement ; (c) bras `comic` **et** `soft` — un seul côté corrigé laisserait l'A/B boiteux ; (d) ne pas prétendre couvrir l'overlay de paiement (`PremiumModal` L3581, rendu hors panneau) s'il ne l'est pas. |
| UX critic | **CORRIGER.** Le blanc aplati détruit la hiérarchie : la vedette ne se distingue plus des deux autres cartes, et le rayon rond de la pastille devient un carré. |
| Architect | **CORRIGER par exclusion de sélecteur, pas par surcharge.** Ajouter un `html body .sg-modal-panel button` aurait été une 6ᵉ échappatoire de spécificité sur un fichier qui en compte déjà 6 (§4 de `Themes.css`) — la dette montait. Exclure à la source respecte l'invariant existant. |

Les 4 garde-fous adversariaux sont **tous satisfaits** (§4).

---

## 3. Ce qui a été fait

`src/Themes.css` — pour les bras `comic` et `soft`, les 3 règles de skin bouton
(générique, CTA `[class*="cta"]`, état `:active`) passent sous une porte :

```css
@supports selector(:not(:where(.sg-modal-panel *))){
  .theme-comic button:not(:where(.sg-modal-panel *)),…
}
@supports not selector(:not(:where(.sg-modal-panel *))){
  …skin d'origine…
}
```

`tests/unit/paywall-pass-storefront-v2.test.cjs` — section 7 : **12 assertions
taguées BUG-2026-017** (fichier passé de 23 à 32 `check()`, 35 `OK` à
l'exécution, `PAYWALL_V2_TESTS PASS`, exit 0) qui interdisent de réintroduire un
`.theme-X button{` sans exclusion, un `:not(` nu, ou de retirer le fallback.

**Pourquoi les verrous sont dans un fichier existant et pas dans un nouveau
`tests/unit/*.test.cjs`** : seuls quelques fichiers de test sont allowlistés par
`scripts/automation/verify-pages-code-only-change.cjs` (`ALLOWED_PAGES_ONLY_PATHS`).
Un nouveau fichier de test serait rejeté par le gate de la release Pages —
un correctif bloqué hors prod, comme #1537.

---

## 4. Garde-fous adversariaux — vérification

| Garde-fou | Vérification |
|---|---|
| (a) spécificité | `:where()` pèse 0 → (0,1,1) inchangé. `.sg-seg-home` mesuré **identique** avant/après (blanc r=11px comic, r=14px soft). Test : 0 `:not(` nu dans `Themes.css`. |
| (b) fallback | Les 2 portes `@supports` sont présentes et vérifiées par test ; le fallback redéclare la règle d'origine à l'identique. |
| (c) les 2 bras | `comic` ET `soft` corrigés ; mesuré sur les deux. |
| (d) overlay hors panneau | **Non couvert, documenté** (§6). Comportement inchangé par construction. |

---

## 5. Preuves

- **Sonde finale sur build réel** (deux `vite preview`, AVANT = build sans
  correctif, APRÈS = build avec) : 
  - APRÈS comic : CTA p30 = `linear-gradient(135deg,#FFE47A,#FFC72C)` r=12px
    `#0d0d0d` ; trip7/season = dégradé vert inline restauré r=12px ; pastille
    = r=50%, `rgba(255,255,255,.08)`, sans bordure.
  - APRÈS soft : identique (même restauration inline).
  - **Contrôle hors panneau identique** dans les deux thèmes → zéro régression.
  - 8 captures avant/après (mobile + desktop) × comic + soft.
- **CSS buildé** : 20 occurrences de `:not(:where(.sg-modal-panel` + les 4
  portes `@supports` dans `dist/assets/index-*.css`.
- `npm run build` exit 0 · `check-bundle-budget.cjs` **209,9 / 210 Ko** gzip
  eager (le patch est en CSS ; le JS critique est intact) · `npm test`
  **218/218** · smoke 4 tokens (`FUNNEL_REACHED`, `ERRORS=[]`,
  `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`) ·
  `funnel-payment.spec.ts` **4/4 passed**.

**Note de méthode** : un `npm test`initial a rendu 217/218. Le fautif était
`tests/unit/prepare-ftp-region.test.cjs`, en `EPERM` sur
`rename dist → .dist-…-backup` — **mon serveur `vite preview` verrouillait
`dist`** (verrou Windows), pas une régression. Arrêt du serveur → 14/14,
et la suite complète repasse à 218/218. Aucune falsification du résultat.

---

## 6. Limites assumées

- **Overlay de paiement on-site non couvert** (`PremiumModal.jsx` L3581,
  `position:fixed;zIndex:1300`, rendu **hors** du panneau). L'exclusion porte
  sur l'ancêtre `.sg-modal-panel`, donc cet overlay n'en hérite pas. Son
  comportement est **inchangé par ce patch** (spécificité identique avant et
  après) et il est déjà protégé par les échappatoires `html body .sg-wbtn` /
  `.sg-payplain` / `.sg-paygold` (fin de `Themes.css`). Pourquoi ne pas
  l'élargir : ouvrir l'écran de paiement exige un clic CTA qui amorce un
  paiement réel — interdit par le mandat. La preuve est donc **par
  construction** (spécificité inchangée) plutôt que par mesure, et c'est écrit.
- **Navigation directe `?paywall=1&pass=trip7`** : `_passFromUrl`
  (`PremiumModal` L1935) lit bien `pass` et le résout, mais `highlightedKey`
  est une prop du parent → en URL directe la carte n'est pas surlignée.
  L'ancre prix s'allume dans le flux réel hub → paywall. Pré-existant, hors
  périmètre (V-03 l'avait déjà documenté).

---

## 7. Résidu décision fondateur — AVANT MERGE

`src/Themes.css` **n'est pas** dans `ALLOWED_PAGES_ONLY_PATHS`
(`scripts/automation/verify-pages-code-only-change.cjs`, L5-39).

Conséquence mesurable : un push sur `main` contenant ce fichier fait échouer le
job `pages-code-only-release` / le gate de certification (« changed files
outside the allowlist ») → **le correctif resterait sur `main` sans jamais
sortir sur les 6 domaines**. C'est exactement le mécanisme qui a bloqué #1537.

`scripts/automation/` est **zone interdite** (SG-P1-002) → l'ajout de
`'src/Themes.css'` à l'allowlist n'est pas de mon ressort.

**→ PR #1553 à ne pas merger avant que l'allowlist autorise `src/Themes.css`.**
Ordre de merge recommandé si décision favorable : #1550 → #1551 → #1552 → #1553
(le V-04 répare une conséquence du V-03, mais ne dépend pas de son code).

---

## 8. Rollback

`?theme=golden` = aucune classe `body` = app d'origine (`comic` est le skin à
100 % par décision fondateur, plus d'A/B skin — `Sargasses_PROD.jsx`
L1245-1249). Aucun flag à retirer, aucun prix touché, aucune donnée
scientifique modifiée, aucun paiement initié.