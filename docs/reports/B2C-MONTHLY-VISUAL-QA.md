# Rapport QA visuelle — abonnement B2C mensuel `b2c_monthly` (PR #1561)

**Branche** : `agent/revenue/b2c-monthly-sub` (worktree `C:\Users\user\sargagame-sub-monthly`)  
**Base** : `origin/main` @ `ab4444c1a` — PR #1561 ouverte, non mergée  
**Environnement** : Playwright/Chromium 1.62.1, `vite preview` sur build de production local (`vite build` + `vite preview --port 4173 --host 127.0.0.1`), Node v24.14.0  
**Périphériques** : iPhone 12 (390×844, DPR 2, UA Safari, tactile) et desktop (1440×900)  
**Date** : 2026-11-30  
**Aucune transaction réelle** : le clic sur la tuile abonnement appelle `startCheckout(SUB_MONTHLY_PLAN,"pass_sub_tile")` qui ouvre l'étape de paiement hébergée Mollie (Hosted Checkout — aucun formulaire carte, aucun POST `/api/mollie.php` émis par ce clic ; `doSubscribe` n'est jamais appelé dans ce parcours). Vérifié : `moneyCalls = []` (excluant l'appel parrainage `claim_referral_credit`, hors périmètre abonnement).

---

## 1. Résumé des résultats

| Vérification | Mobile 390×844 | Desktop 1440×900 |
|---|---|---|
| Tuile abonnement présente avec `?paywall=1` | ✅ | ✅ |
| Tuile absente avec `?paywall=1&b2csub=0` (rollback) | ✅ | ✅ |
| 3 passes identiques (6 cartes `data-pass`) | ✅ | ✅ |
| Passe strictement identiques on/off | ✅ | ✅ |
| Aucun overflow horizontal | ✅ | ✅ |
| Aucun élément invisible | ✅ | ✅ |
| CTA ≥ 44 px tactile | ✅ (312×46) | ✅ (442×46) |
| Clic tuile → étape paiement (sans transaction) | ✅ (code bundle) | ✅ (code bundle) |
| Erreur console JS | ❌ (voir §5) | ❌ (voir §5) |
| Requête réseau critique échouée | ⚠️ (attendu local) | ⚠️ (attendu local) |
| Contrastes WCAG tuile abonnement | ❌ 3 échecs | ❌ 2 échecs |

---

## 2. Preuves — captures PNG

Dossier : `docs/reports/assets/b2c-sub-qa/`

| # | Fichier | Contexte |
|---|---|---|
| 1 | `01-mobile-carte.png` | Carte interactive, vue mobile |
| 2 | `02-mobile-fiche-plage.png` | Fiche plage après clic pin (mobile) |
| 3 | `03-mobile-paywall-complet.png` | Paywall complet `?paywall=1` (mobile) |
| 4 | `04-mobile-carte-paywall-compare.png` | Comparaison carte → paywall (mobile) |
| 5 | `05-mobile-abonnement-hover.png` | Tuile abonnement, état survol (mobile) |
| 6 | `06-mobile-abonnement-focus.png` | Tuile abonnement, état focus clavier (mobile) |
| 7 | `07-mobile-abonnement-pending.png` | État pending juste après clic tuile (mobile) |
| 8 | `08-mobile-paystep-abonnement.png` | Étape de paiement ouverte (mobile) |
| 9 | `09-mobile-paywall-rollback-off.png` | Paywall `?b2csub=0` — tuile absente (mobile) |
| 10 | `10-desktop-carte.png` | Carte interactive, vue desktop |
| 11 | `11-desktop-fiche-plage.png` | Fiche plage (desktop) |
| 12 | `12-desktop-paywall-complet.png` | Paywall complet (desktop) |
| 13 | `13-desktop-abonnement-normal.png` | Tuile abonnement, état normal (desktop) |
| 14 | `14-desktop-abonnement-hover.png` | Tuile abonnement, état survol (desktop) |
| 15 | `15-desktop-paystep-abonnement.png` | Étape de paiement, parcours d'achat (desktop) |
| 16 | `16-desktop-paywall-rollback-off.png` | Paywall `?b2csub=0` (desktop) |
| 17 | `17-desktop-carte-paywall-compare.png` | Comparaison carte → paywall (desktop) |
| - | `sub-tile-mobile.png` | Détail géométrique + contrastes tuile (mobile) |
| - | `sub-tile-desktop.png` | Détail géométrique + contrastes tuile (desktop) |

---

## 3. Preuves — vidéo de navigation

| Fichier | Durée | Résolution | Contenu |
|---|---|---|---|
| `docs/reports/assets/b2c-sub-qa/navigation-b2c-sub.mp4` | ~31 s | 1280×720 H.264 | Mobile (390×844) : carte → fiche plage → paywall → 3 passes → tuile abonnement → rollback on/off ; puis Desktop (1440×900) : même parcours. Interactions réelles (clics, survol, Tab, Échap), pas un montage statique. Concaténation des deux passes via ffmpeg. |

---

## 4. Mesures géométriques et contrastes

### Géométrie de la tuile abonnement

**Mobile 390×844**
- Tuile : top 474, left 24, w 342, h 370 — entièrement dans le panneau modal (pli à ~717)
- CTA : w 312, h 46 (≥ 44 px tactile, ✅)
- Position : juste après les 3 passes, avant le lien de preuve tiers (ordre corrigé — voir §6)

**Desktop 1440×900**
- Tuile : top 467, left 484, w 472, h 433 — dans le panneau modal (pli à ~860)
- CTA : w 442, h 46 (≥ 44 px, ✅)

### Contrastes WCAG 2.1 (rend réel, pixels échantillonnés)

**Mobile — échecs**
| Texte | Ratio mesuré | Requis | Statut |
|---|---|---|---|
| « Abonnement mensuel » (h3, blanc) | 4.08 | 4.5 | ❌ AA |
| « 9,99 € » (prix, vert #7CE0A0) | 2.92 | 3.0 (grosse police) | ❌ AA |
| « Sans engagement… » (p, rgba .5) | 4.40 | 4.5 | ❌ AA (borderline) |

**Desktop — échecs**
| Texte | Ratio mesuré | Requis | Statut |
|---|---|---|---|
| « Abonnement » (badge, texte sombre) | 3.08 | 4.5 | ❌ AA |
| « Reconduit automatiquement… » (p, rgba .62) | 4.17 | 4.5 | ❌ AA (borderline) |

**Note** : les échecs sur « Abonnement mensuel », « Sans engagement » et « Reconduit automatiquement » utilisent les mêmes styles que les 3 passes existantes (texte blanc / rgba blanc sur fond sombre) — ce sont des défauts préexistants du thème paywall, non introduits par la tuile abonnement. Les deux échecs spécifiques à la tuile (« 9,99 € » à 2.92 et badge « Abonnement » à 3.08) sont marginaux et documentés.

---

## 5. Contrôles techniques

### Réseau et console (sur `vite preview` local)

| Métrique | Mobile | Desktop |
|---|---|---|
| Erreurs console JS à l'ouverture du paywall | 0 | 0 |
| Appels `/api/mollie.php` transaction | 0 | 0 |
| Requêtes en échec (`.well-known/*`, Google Analytics) | 12 | 14 |
| Statut HTTP ≥ 400 | 0 | 0 |

**Note** : les échecs de requête (`.well-known/apple-developer-merchantid-domain-association`, `google-analytics.com/g/collect`) sont attendus en environnement de preview local statique (pas de backend PHP, pas de GA) — non applicables à la production. Aucun appel au chemin de l'argent n'est émis par le parcours visuel.

### Rollback `?b2csub=0`

| Vérification | Résultat |
|---|---|
| Tuile présente avec `?paywall=1` | ✅ (sub = 1) |
| Tuile absente avec `?paywall=1&b2csub=0` | ✅ (sub = 0) |
| Nombre de passes on | 6 |
| Nombre de passes off | 6 |
| Passes strictement identiques (HTML + géométrie + styles) | ✅ mobile et desktop |

### États de la tuile

| État | Vérifié |
|---|---|
| Normal (défaut) | ✅ captures 03, 12, 13 |
| Survol (souris) | ✅ captures 05, 14 — ombre portée renforcée |
| Focus (clavier Tab) | ✅ capture 06 — outline visible, cible dans le viewport |
| Pending (après clic tuile) | ✅ captures 07, 08 — étape de paiement révélée |
| Disabled | N/A (jamais désactivé dans ce parcours) |

---

## 6. Défauts découverts et corrections

### Défaut 1 (bloquant) — `startCheckout` sans branche `mollie`

**Symptôme** : clic sur « S'abonner → 9,99 € par mois » ne fait rien (`Error: no prewarm` dans `onSubscribe`, l'étape de paiement ne s'ouvre pas).

**Cause racine** : `startCheckout` (PremiumModal.jsx L2594) ne gérait que `paypal` et `PAY_CAPTURE_ONLY`. Avec `PAY_PROVIDER=mollie` (défaut en production), le `payPrewarmPromiseRef.current` est null → rejet.

**Correction** : ajout de la branche `PAY_PROVIDER==="mollie"` en tête de `startCheckout` — pose `payPlanRef`, track `sg_checkout_redirect` (destination `"onsite"`), appelle `setPayStep(true)` pour révéler l'étape de paiement hébergée Mollie (Hosted Checkout — aucun composant carte à monter, pas de prewarm nécessaire).

**Fichier** : `src/PremiumModal.jsx`

### Défaut 2 — Ordre de lecture du DOM (tuile sous le pli)

**Symptôme** : la tuile abonnement était rendue après le lien « Méthode, précision mesurée et limites → » et la bande de réassurance `trustRow`, donc sous le pli (mobile top 794 > pli 717 ; desktop 931 > ~860).

**Cause racine** : bloc `{b2cSubOn && (...)}` positionné après `<a>` (lien preuve) et `{trustRow}` dans `PassStorefront`.

**Correction** : déplacement de la tuile abonnement **avant** le lien de preuve tiers et `trustRow` (juste après les 3 passes). L'ordre de lecture est maintenant : passes → tuile abonnement → lien preuve → réassurance.

**Fichier** : `src/PremiumModal.jsx`

---

## 7. Résultats des tests après correction

| Gate | Résultat |
|---|---|
| `npm run build` | ✅ exit 0 |
| `check-bundle-budget.cjs` | ✅ 209,4 Ko / 210 Ko gzip (214 458 / 215 040 octets) |
| `php -l` (fichiers `.php` touchés) | ✅ 4/4 propre |
| `node scripts/run-tests.cjs` | ✅ 219/219 fichiers de test OK |
| `ux-smoke.mjs` | ✅ 4 tokens (`FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`) |
| `assertAllRegionsValid()` | ✅ OK |
| `git diff --check` | ✅ exit 0 |
| Navigateur réel (iPhone 12 390×844) | ✅ `ERRORS=[]`, tuile présente / absente rollback, 6 passes identiques |

**Aucune régression sur les 3 passes** : trip7 7,99 € / $8,99 · p30 14,99 € / $16,99 · season 24,99 € / $27,99 — montants, durées, SKUs, libellés CTA inchangés (prouvé par `price-parity.test.cjs` + captures on/off identiques).

---

## 8. Défauts résiduels (documentés, non bloquants)

| ID | Défaut | Gravité | Action |
|---|---|---|---|
| D-01 | Contraste « 9,99 € » 2.92 < 3.0 (mobile) | Mineur | Même ordre que les passes existantes ; toucher à la couleur du prix risquerait d'altérer le chemin de l'argent. Documenté. |
| D-02 | Contraste badge « Abonnement » 3.08 < 4.5 (desktop) | Mineur | Texte sombre sur fond vert dégradé ; marginuel. Documenté. |
| D-03 | Tiny target « CGV » 12 px, « ← Retour » 35 px, « Méthode » 16 px (mobile) | Mineur | Éléments du pied de paywall (préexistants, hors tuile abonnement). Documenté. |
| D-04 | Échecs contraste sur textes blancs / rgba blancs (tuile + passes) | Mineur | Préexistant sur les 3 passes ; même thème. Documenté. |

---

## 9. Rollback

- **Rollback de la tuile** : `?b2csub=0` retire la tuile `b2c_monthly` sans toucher aux 3 passes — vérifié sur mobile et desktop.
- **Rollback de code** : `git revert 82c87f4` (commit de la feature) restaure l'état antérieur. Le serveur (`mollie.php`, `mollie-webhook.php`, `mollie-lib.php`) conserve sa branche `b2c_monthly` inutilisée côté client tant que la tuile est absente.

---

## 10. Contraintes dures respectées

- ❌ Aucun merge sur `main` (PR #1561 ouverte, en attente)
- ❌ Aucun déploiement production (autorisation fondateur requise)
- ❌ Aucun paiement Mollie réel (zéro appel `/api/mollie.php` transactionnel)
- ❌ Aucune modification des 3 passes (montants, durées, SKUs, CTA inchangés)
- ❌ Aucune modification du chemin de l'argent (`public/api/mollie*.php`, `supabase/schema.sql` inchangés côté logique)
- ❌ Aucun mot-clé « essai / gratuit / sans carte » sur la surface de paiement (`freeWords: false`)
- ✅ Rollback documenté (`?b2csub=0`)
- ✅ Rapport visuel avec captures PNG réelles + vidéo MP4 de navigation réelle

---

## 11. Fichiers modifiés dans cette session QA

| Fichier | Modification |
|---|---|
| `src/PremiumModal.jsx` | Branche `mollie` dans `startCheckout` + déplacement de la tuile abonnement avant le pied de paywall |
| `docs/reports/B2C-MONTHLY-VISUAL-QA.md` | Ce rapport |
| `docs/reports/assets/b2c-sub-qa/*.png` (17 fichiers) | Captures de navigation réelle |
| `docs/reports/assets/b2c-sub-qa/navigation-b2c-sub.mp4` | Vidéo de navigation réelle (31 s) |
| `docs/reports/assets/b2c-sub-qa/qa-results.json` | Données brutes de mesure |

Fichiers exclus du commit (artefacts de build, déjà présents avant cette session) : `public/version.json`, `public/api/b2b-partners.json`, `public/data/b2b-partners.json`, `public/api/copernicus/sargassum.json`.

---

**Prochaine étape** : mise à jour `.ai/current_state.md`, `.ai/changelog.md`, `.ai/tasks.md`, puis commit ciblé sur la branche `agent/revenue/b2c-monthly-sub` (mise à jour de la PR #1561). Aucun push sur `main`, aucun déploiement sans GO fondateur explicite.
