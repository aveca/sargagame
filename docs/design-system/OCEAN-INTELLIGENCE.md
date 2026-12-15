# Ocean Intelligence — design system partagé (D1)

> Sargagame · Premium Experience 2027 · Phase D, cycle D1
> Statut : **SARGAGAME_PREMIUM_EXPERIENCE_2027_IN_PROGRESS**
> Décisions validées : Dark = identité principale · Light = surfaces commerciales adaptées ·
> Dark par défaut · bascule Clair/Sombre accessible · **un** design system partagé ·
> **une** identité sur les 6 domaines.

## 1. Ce que D1 livre

| Livrable | Fichier |
|---|---|
| Tokens + primitives (source unique) | `src/design-system/ocean-intelligence.css` |
| Moteur de thème (sombre par défaut, clair, auto, bascule accessible) | `src/design-system/theme.js` |
| Consommation par l'app | `src/main.jsx` (import du CSS + `initTheme()`) |
| Aperçu QA de tous les composants (2 thèmes, bascule) | `design/oi-preview.html` |
| Verrous testés (thèmes, contrastes, tokens, responsive, périmètre) | `tests/unit/oi-design-system.test.cjs`, `tests/unit/oi-theme-engine.test.cjs` |
| Captures 390 / 768 / 1440, sombre et clair | `docs/reports/assets/oi-design-system/*.webp` |

**Aucune modification** du paywall (`PremiumModal.jsx`), de la carte (`WorldMapView.jsx`) ni de
l'écran principal (`Sargasses_PROD.jsx`) : ces fichiers sont tenus par des PR ouvertes. D1 est une
couche additive : zéro changement visuel de l'app tant qu'un écran n'est pas migré sous `.oi`.

## 2. Architecture

```
tokens (couleur, typo, espace, rayons, ombres, z, mouvement)
  └─ primitives .oi-* (bouton, carte, pastille, nav, alerte, chargement, modale, champs)
       └─ écrans migrés plus tard (D2+) : <div class="oi"> + data-oi-theme
```

- **Un seul fichier de tokens** : aucun `--oi-*` n'est défini ailleurs dans `src/` (verrouillé par test).
- **Une seule identité sur les 6 domaines** : le fichier est importé par l'entrée Vite commune
  (`src/main.jsx`), donc tous les builds régionaux (MQ, GP, Florida, Punta Cana, Riviera Maya, Tulum)
  consomment la même source. Aucune duplication par région.
- **Scoping strict** : tout composant vit sous `.oi`. Aucun sélecteur global d'élément n'est posé,
  donc aucun écran non migré ne change.
- Les classes historiques `--sg-*` / `.sg-*` ne sont **jamais** repeintes : la migration se fera
  écran par écran (D2+).

## 3. Thèmes

| Préférence | `data-oi-theme` sur `<html>` | Rendu |
|---|---|---|
| `dark` (défaut) | absent | Sombre — identité principale |
| `light` | `light` | Clair — surfaces commerciales |
| `auto` | thème **résolu** (`light` si l'OS préfère le clair) | suit `prefers-color-scheme` |

- Sans JavaScript : sombre (le défaut produit n'est jamais inversé implicitement).
- `data-oi-theme-pref` garde la préférence brute (`dark` / `light` / `auto`) pour l'UI.
- Persistance : `localStorage['oi-theme']`, lecture/écriture fail-safe (mode privé inclus).
- `bindThemeToggle(button)` câble une bascule accessible :
  `<button type="button" aria-pressed="false" aria-label="Thème clair">` ;
  `aria-pressed` = thème clair actif, libellé stable, `data-oi-resolved` pour l'icône.
- `color-scheme` natif est posé sur `.oi` uniquement (jamais sur `:root`), pour ne pas repeindre
  les contrôles natifs du reste de l'app.

## 4. Tokens

Groupes : fonds/surfaces, filets, texte, marque & actions, or premium, statuts scientifiques,
focus, ombres/lueurs, typographie, espacements (grille 4), rayons, registre z-index, mouvement,
cibles tactiles. Extrait des valeurs :

| Token | Sombre (défaut) | Clair |
|---|---|---|
| `--oi-bg` | `#06131B` | `#FAF8F1` |
| `--oi-surface` | `#0D2733` | `#FFFFFF` |
| `--oi-surface-2` | `#123441` | `#F7F4EC` |
| `--oi-ink` | `#EAF7F4` | `#0E2430` |
| `--oi-ink-2` | `#B9D2D6` | `#3E5863` |
| `--oi-ink-3` | `#93B3B9` | `#556D76` |
| `--oi-accent` | `#3BD9C5` | `#0E7C74` |
| `--oi-action` | `#35D6C2` | `#0B4A66` |
| `--oi-on-action` | `#031C1A` | `#FFFFFF` |
| `--oi-gold-bg` / `--oi-gold-ink` | `#FFC72C` / `#241900` | `#F2C94C` / `#6B4A00` |
| `--oi-ok` / `--oi-warn` / `--oi-bad` / `--oi-dated` | `#3DDC84` / `#F5B942` / `#FF7A5C` / `#F0C674` | `#1D7A44` / `#8A5A00` / `#A63A1E` / `#7A5B00` |
| `--oi-control-line` | `#5E7F8A` | `#8F856C` |
| `--oi-focus` | `#3BD9C5` | `#0B4A66` |
| `--oi-target` | `44px` | `44px` (partagé) |

Le clair surcharge **tous** les tokens de couleur (parité vérifiée par test) et adapte les tokens
de rayon, de typographie et d'ombre de la direction B. Espacements, z-index, mouvement et cibles
tactiles restent partagés : une seule géométrie de composants.

## 5. Composants couverts

| Famille | Classes | Contrat |
|---|---|---|
| Boutons | `.oi-btn` `--primary` `--gold` `--ghost` `--quiet` `--sm` `--block` | min 48 px (44 px en petit/quiet), `:active` 1 px, `[disabled]` |
| Cartes | `.oi-card` `--flat` `--hero`, `.oi-metric`, `.oi-metrics` | rayon token, ombre token |
| Badges | `.oi-pill` `--ok` `--warn` `--bad` `--dated` `--neutral` + `.oi-pill__glyph` | couleur + forme + mot (jamais la couleur seule) |
| Navigation | `.oi-header`, `.oi-brand`, `.oi-region-switch`, `.oi-icon-btn`, `.oi-tabbar`, `.oi-tab` | sticky, 44 px, `aria-current`, tabbar masquée en desktop |
| Alertes scientifiques | `.oi-alert` `--dated` `--info` `--gold` `--bad` + `.oi-alert__dot` | `role="status"`, sens porté par le texte, bordure gauche de statut |
| Chargement | `.oi-loading`, `.oi-skeleton` `--text` `--title` `--card` | `aria-busy`, texte sr-only, pas de saut de layout, réduit sous reduced-motion |
| Modales | `.oi-modal-backdrop`, `.oi-modal`, `__handle`, `__head`, `__title`, `__close`, `__body`, `__foot` | `role="dialog"`, `aria-modal`, feuille mobile → panneau 760 px desktop |
| Champs & recherche | `.oi-field`, `.oi-input`, `.oi-search`, `.oi-search__go` | 16 px (pas de zoom iOS), cible 44 px, focus visible |
| Segmented | `.oi-segmented` | `aria-pressed`, cible 44 px |

Typographie : `.oi-display` `.oi-h1` `.oi-h2` `.oi-h3` `.oi-lead` `.oi-text` `.oi-small`
`.oi-micro` `.oi-mono` `.oi-muted` `.oi-eyebrow`. Mise en page : `.oi-page` `.oi-stack`
`.oi-grid` `.oi-row` `.oi-divider`. A11y : `.oi-sr-only` `.oi-skip`.

## 6. Contrastes WCAG AA (calculés sur les tokens réels)

Ratios recalculés par le test à chaque run (28 paires × 2 thèmes). Texte ≥ 4,5:1 ; bordure de
contrôle et anneau de focus ≥ 3:1 (WCAG 1.4.11 / 2.4.11).

| Paire | Texte | Fond | Sombre | Clair | Seuil |
|---|---|---|---|---|---|
| Texte principal sur carte | `--oi-ink` | `--oi-surface` | **14,10:1** | **15,99:1** | 4,5:1 |
| Texte principal sur fond de page | `--oi-ink` | `--oi-bg` | **17,11:1** | **15,04:1** | 4,5:1 |
| Texte secondaire sur carte | `--oi-ink-2` | `--oi-surface` | **9,78:1** | **7,55:1** | 4,5:1 |
| Texte secondaire sur fond | `--oi-ink-2` | `--oi-bg` | **11,87:1** | **7,11:1** | 4,5:1 |
| Méta sur carte | `--oi-ink-3` | `--oi-surface` | **6,93:1** | **5,48:1** | 4,5:1 |
| Méta sur fond | `--oi-ink-3` | `--oi-bg` | **8,41:1** | **5,15:1** | 4,5:1 |
| Méta sur carte surélevée | `--oi-ink-3` | `--oi-surface-2` | **5,89:1** | **4,98:1** | 4,5:1 |
| Lien / accent sur carte | `--oi-accent` | `--oi-surface` | **8,79:1** | **5,06:1** | 4,5:1 |
| Lien / accent sur fond | `--oi-accent` | `--oi-bg` | **10,67:1** | **4,76:1** | 4,5:1 |
| Texte du CTA principal | `--oi-on-action` | `--oi-action` | **9,75:1** | **9,61:1** | 4,5:1 |
| Texte du CTA or | `--oi-gold-ink` | `--oi-gold-bg` | **11,08:1** | **5,08:1** | 4,5:1 |
| Texte sur accent | `--oi-ink-invert` | `--oi-accent` | **10,41:1** | **5,06:1** | 4,5:1 |
| Statut propre sur carte | `--oi-ok` | `--oi-surface` | **8,68:1** | **5,36:1** | 4,5:1 |
| Statut modéré sur carte | `--oi-warn` | `--oi-surface` | **8,78:1** | **5,93:1** | 4,5:1 |
| Statut à éviter sur carte | `--oi-bad` | `--oi-surface` | **6,04:1** | **6,47:1** | 4,5:1 |
| Statut daté sur carte | `--oi-dated` | `--oi-surface` | **9,62:1** | **6,32:1** | 4,5:1 |
| Propre sur pastille | `--oi-ok` | `--oi-ok-bg` | **6,39:1** | **4,69:1** | 4,5:1 |
| Modéré sur pastille | `--oi-warn` | `--oi-warn-bg` | **6,61:1** | **5,25:1** | 4,5:1 |
| À éviter sur pastille | `--oi-bad` | `--oi-bad-bg` | **4,90:1** | **5,40:1** | 4,5:1 |
| Daté sur pastille | `--oi-dated` | `--oi-dated-bg` | **7,22:1** | **5,45:1** | 4,5:1 |
| Texte info sur encart | `--oi-ink-2` | `--oi-accent-dim` | **6,81:1** | **6,45:1** | 4,5:1 |
| Texte sur encart daté | `--oi-ink-2` | `--oi-dated-bg` | **7,35:1** | **6,52:1** | 4,5:1 |
| Texte sur encart erreur | `--oi-ink-2` | `--oi-bad-bg` | **7,92:1** | **6,30:1** | 4,5:1 |
| Texte sur encart premium | `--oi-ink-2` | `--oi-gold-soft` | **8,49:1** | **6,47:1** | 4,5:1 |
| Titre sur encart daté | `--oi-ink` | `--oi-dated-bg` | **10,59:1** | **13,80:1** | 4,5:1 |
| Ambre sur encart daté | `--oi-dated` | `--oi-dated-bg` | **7,22:1** | **5,45:1** | 4,5:1 |
| Bordure de contrôle | `--oi-control-line` | `--oi-surface` | **3,60:1** | **3,66:1** | 3:1 |
| Anneau de focus | `--oi-focus` | `--oi-bg` | **10,67:1** | **9,04:1** | 3:1 |

Minimums : **sombre 4,90:1** (statut « à éviter » sur pastille), **clair 4,69:1** (statut
« propre » sur pastille) pour le texte ; aucun texte sous AA.

## 7. Responsive

Références testées : **390×844** (mobile), **768×1024** (tablette), **1440×900** (desktop).

- Base mobile une colonne, gouttière 16 px ; `@media (min-width:768px)` grilles 2 colonnes et
  métriques 4 ; `@media (min-width:920px)` gouttière 32 px, grilles 2/3 colonnes, tabbar masquée,
  modale centrée bornée à 760 px.
- Cibles tactiles : `--oi-target: 44px` (boutons 48 px, champs 52 px, recherche 54 px, onglets 52 px).
- `prefers-reduced-motion: reduce` neutralise animations et transitions (shimmer compris).

## 8. Verrous et mutation

`npm test` exécute les deux verrous :

- `oi-design-system.test.cjs` : source unique, parité des thèmes, 56 ratios AA calculés,
  zéro `var()` non défini, zéro couleur brute hors tokens, rayon/ombre/police/z-index tokenisés,
  sélecteurs scopés `.oi`, breakpoints 768/920, cibles 44 px, reduced-motion, périmètre paywall.
- `oi-theme-engine.test.cjs` : 10 groupes d'assertions sur le moteur (défaut sombre, choix
  explicite prioritaire, auto via média, persistance, bascule accessible, stockage cassé).

**Mutation-testé : 9/9 mutations tuées** (contraste dégradé, token de parité retiré, couleur brute
injectée, `var()` inconnu, sélecteur global, thème clair en défaut, défaut de thème inversé, choix
explicite ignoré, bascule cassée) — chaque mutation fait échouer le verrou, puis est restaurée.

## 9. Budget mesuré

| Mesure | Valeur |
|---|---|
| JS eager (budget officiel du gate) | **204,8 Ko gzip** / plafond mission 210 Ko · garde-fou 1024 Ko |
| CSS du design system | 22,7 Ko brut · **5,85 Ko gzip** |
| CSS total du build | 13,3 Ko gzip (design system inclus) |
| JS ajouté (moteur de thème) | ~0,6 Ko gzip |

## 10. Captures

`docs/reports/assets/oi-design-system/` : `oi-preview-{390x844,768x1024,1440x900}-{dark,light}.webp`
(6 captures, aperçu complet des composants dans les deux thèmes).

## 11. Risques et rollback

| Risque | Parade |
|---|---|
| Croissance du CSS eager | +5,85 Ko gzip ; JS eager inchangé sous 210 Ko ; réversible par suppression de l'import |
| Collision de tokens | Préfixe `--oi-*` + scope `.oi` : aucun sélecteur existant touché |
| Bascule de thème qui affecte les écrans non migrés | Impossible en D1 : seuls les tokens `--oi-*` changent |
| Dérive de contraste lors d'ajouts | Verrou AA calculé sur les tokens réels, mutation-testé |
| Paywall / paiement | Fichiers non touchés ; test interdisant toute référence Mollie/Stripe/PayPal/checkout dans le design system |

**Rollback** : `git revert <sha>` (couche additive) ou retirer l'import de `main.jsx` ; aucun flag
n'est nécessaire puisque rien n'est appliqué aux écrans existants.

## 12. Prochain cycle recommandé

**D2 · recherche plage** : migrer la recherche « Trouve ta plage » et ses résultats sous `.oi`
(bloc en flux, jamais recouvert, résultats activables), puis le hub régional. Le paywall reste pour
la fin (revenu protégé, A/B requis). La bascule Clair/Sombre sera posée dans le chrome de l'app
quand `Sargasses_PROD.jsx` sera libre, avec `bindThemeToggle`.
