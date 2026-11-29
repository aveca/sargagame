# REV-3 — Revue CRO du parcours de conversion (lecture seule)

Date : 2026-11-29 · mission SG-P1-002 · agent REV-3 · dépôt `aveca/sargagame`.
État audité : branche `fix/bundle-budget-worldmap-css`, HEAD `5b31f4f14` (identique sur le point audité à `origin/main` `2a53d3fa2`).

**Périmètre.** Zone d'audit : `src/WeekHub.jsx` (739 l.) et `src/PassOffer.jsx` (186 l.), lecture seule — aucune modification, aucun commit, aucune branche. Références autorisées en lecture : `src/lib/pricing.js` (vérité des montants), `src/lib/legal-links.js`. Lecture de contexte hors audit (aucun constat porté contre ces fichiers) : `src/PremiumModal.jsx` (rendu `<PassStorefront>`, L2853/L2883), `src/WorldMapView.jsx` (montage `<LazyWeekHub>` L2428), `tests/unit/dormant-paywall-defects.test.cjs`. Aucune zone interdite n'a été ouverte en audit.

**Échelle de sévérité.** P0 = bloque l'achat ou fausse le prix débité · P1 = perte de conversion majeure ou risque au point de paiement · P2 = friction modérée / écart d'attente / risque de confiance · P3 = friction faible ou incohérence · P4 = préférence rédactionnelle ou esthétique, sans impact mesurable. Un constat est étiqueté `(bug)` ou `(préférence)`.

---

## Synthèse

Le parcours réel audité est carte (`WorldMapView.jsx` L2428) → WeekHub → `onPremium` (L195) → paywall (`PremiumModal`, hors zone) → paiement Mollie on-site ; **`PassOffer.jsx` est démonté** (0 import dans les 63 fichiers `src`, remplacé par `PassStorefront`, commit `802368834`) donc ses 7 constats sont dormants — 0 impact aujourd'hui. Sur la surface live, 1 P2 (porte premium L582-592 sans prix ni mention « premium » → écart d'attente au paywall) et 3 P3 (transition hub→paywall en 2 temps, échecs `fetch` silencieux, cible du lien `/fiabilite/` incohérente) ; les montants affichés sont justes (affiché = débité). Palette conforme : 0 résidu violets, trio statut et or respectés ; seules 4 teintes hors liste à trancher en charte (P4). Verdict : **NEEDS FIXES** — aucun P0/P1 bloquant le paiement, mais 2 défauts passeraient P1 si `PassOffer.jsx` était recâblé (« Sans carte » faux au point de décision, absence d'état busy/double-paiement).

---

## 1. `src/WeekHub.jsx` — surface LIVE (montée par `WorldMapView.jsx:2428`)

| # | Ligne | Fichier | Constat (preuve) | Sévérité | Impact conversion | Correctif |
|---|---|---|---|---|---|---|
| W1 | 582-592 | `src/WeekHub.jsx` | (bug) **Porte premium sans prix ni mention d'un contenu payant** avant le paywall. La carte dit « Ton Veilleur personnel » (L587) + puce « Activer mon alerte → » (L592) ; grep `premium/payant/€/abonne` sur le fichier = 0 occurrence visible. Le tap ouvre un paywall à 14,99 € (p30, `pricing.js:52`) ou 7,99 € (trip7). L'utilisateur croit activer une fonction gratuite. | P2 | Écart d'attente à l'étape prix → rebond supplémentaire ; perception de dark pattern (confiance). Le hub est pourtant bien le meilleur endroit pour ancrer le prix (l'utilisateur y a déjà vu la valeur). | Afficher le prix et la durée sur la carte (`Activer mon alerte · 7,99 € / 7 jours` via `passBaseCents`/`formatCents` de `src/lib/pricing.js`) ou libeller explicitement « alerte premium ». Repli existant : `?whcta=0`. |
| W2 | 195 | `src/WeekHub.jsx` | (bug) `goPremium` ferme le hub puis ouvre le paywall après 60 ms : `onClose(); if(onPremium) setTimeout(()=>{ try{ onPremium("weekhub_alert") }catch(_){} }, 60)` → la carte réapparaît entre les deux modales, transition en 2 temps. Choix assumé (ne pas empiler deux modales) mais visible. | P3 | Faible : un intermédiaire visuel + latence perçue avant l'offre, sur le levier CRO n°1 du hub. | Ouvrir le paywall sans démonter le hub (pile gérée par l'appelant) ou enchaîner en cross-fade ; garder `?whcta=0` comme repli. |
| W3 | 144, 158 | `src/WeekHub.jsx` | (bug) Deux `fetch` de preuve en échec **silencieux** : `}).catch(()=>{})` (L148 track-record.json, L158 climatology.json). Si l'une échoue (région en panne, cache froid), la preuve d'honnêteté (L462, L573) et le planner saisonnier disparaissent sans état vide : l'utilisateur ne distingue pas « pas de données » de « pas de preuve », et le pied statique L731 (« 76 à 79 % de justesse ») reste affiché quoi qu'il arrive. | P3 | Perte de confiance silencieuse sur le contenu qui justifie l'achat ; aucune remontée d'erreur. | État vide explicite (« Données de suivi momentanément indisponibles — on ne devine pas ») + instrumentation d'échec. |
| W4 | 730 | `src/WeekHub.jsx` | (bug) Le lien de pied « Va voir ce qu'on vaut vraiment → » (L730, `<a href="/fiabilite/">`) navigue dans le **même onglet** (pas de `target`) : sortie du hub = rechargement complet de l'app et perte du contexte de décision. `PassOffer.jsx:148` ouvre le même lien en `target="_blank" rel="noopener"` — les deux surfaces de la marque se comportent à l'opposé. | P3 | Retour au hub impossible sans rechargement ; friction sur un lien de réassurance situé juste au-dessus de la porte premium. | Aligner sur `target="_blank" rel="noopener"` (comme `PassOffer.jsx:148`). |

### P4 — sans impact conversion (préférences, à traiter en charte, pas en correctif d'urgence)

- **`WeekHub.jsx:21`** — `STATUS_LBL` déclaré, jamais utilisé (les pastilles `DayCell` n'affichent aucun libellé texte) : code mort à supprimer.
- **`WeekHub.jsx:26`** — `#D9920A` (phase « approche-saison ») : 4e couleur hors trio statut, mais domaine sémantique distinct (saison, pas statut) — à trancher en charte (conserver + documenter, ou aligner sur `#B87A00`).
- **`WeekHub.jsx:39/43/49`** — `#009E8E` (mer des cellules mois) : vert hors trio, décoratif et redondé par la forme (commentaire L29-31) — à documenter comme couleur « illustration ».
- **`WeekHub.jsx:90/93`** — antenne/iris de la mascotte en `#ffd23f` alors que l'or officiel est `#FFC72C` (L57) : quasi-doublon d'or sur un élément non-CTA, harmonisation cosmétique.
- **`WeekHub.jsx:563/601/724`** — `#3a3548` : gris hors de la liste autorisée (`#4a4458`, `#5a5468`, `#6a6478`, `#6b6478`, `#7a7488`, `#8a8498`, `#9a93a8`) ; même famille plus foncée — à ajouter à la charte ou à remplacer par `#6b6478`.
- **`WeekHub.jsx:730` (emplacement du lien `/fiabilite/`)** — en WeekHub, le lien d'honnêteté est **sous** la porte premium (L730 vs L581) : cohérent avec l'ordre valeur → action. Aucune action ; noté pour tracer la comparaison avec `PassOffer.jsx:148`.

---

## 2. `src/PassOffer.jsx` — surface DORMANTE (démontée, 0 impact live)

**Preuve du démontage.** (a) scan des 63 fichiers `src` : 0 import de `./PassOffer` / `./PassOffer.jsx`, 0 `require`, 0 `<PassOffer` rendu (les occurrences sont des commentaires) ; (b) `Sargasses_PROD.jsx:16-18` : « NE PAS réimporter PassOffer ici : l'import était MORT » ; (c) commit `802368834` (#1516, 2026-11-27, « Replace the single-pass PassOffer storefront … with a PassStorefront ») est ancêtre de HEAD **et** de `origin/main` ; (d) `PremiumModal.jsx:2853/2883` rend `<PassStorefront>` à la place ; (e) `tests/unit/dormant-paywall-defects.test.cjs` verrouille déjà la non-réintroduction (props mortes). **Tous les constats ci-dessous ont un impact live nul** ; la sévérité indiquée est la gravité du défaut, suivie entre parenthèses de la gravité si le composant était recâblé.

| # | Ligne | Fichier | Constat (preuve) | Sévérité | Impact conversion | Correctif |
|---|---|---|---|---|---|---|
| D0 | 186 | `src/PassOffer.jsx` | (bug) `export default PassOffer` n'est consommé par **aucun** import (preuves a-e ci-dessus) : le fichier est mort, mais la doc interne le présente encore comme l'offre live — `CLAUDE.md:155` « `src/PassOffer.jsx` (offre) » et `.cursor/rules/frontend.mdc:59` annonce un prix **périmé** « 14,99 € / 11,99 $ » (le USD est 16,99 $, `pricing.js:52`). | P2 | 0 aujourd'hui. Risque : un agent recâble le fichier en croyant la doc, ou bride une correction live sur une vérité périmée. | Bannière « DORMANT — ne pas recâbler » en tête de fichier + corriger le prix dans `.cursor/CLAUDE.md`, ou suppression décidée par le propriétaire. |
| D1 | 177 | `src/PassOffer.jsx` | (bug / **fausse déclaration**) La barre collante affiche « 💳 Sans carte / No card / Sin tarjeta » alors que le commentaire L52 du même fichier constate : « `method` reste "card" : PassOffer n'expose aucun bouton wallet, **le paiement carte est le seul chemin réel** ». L'allégation est contraire au parcours, au point de décision. | P2 (P1 si recâblé) | 0 live. Si recâblé : promesse fausse → abandon au formulaire carte + risque de pratique commerciale trompeuse. | Remplacer par « Carte bancaire · Mollie » ; n'annoncer « sans carte » que si un wallet est réellement proposé. `aria-hidden` sur l'emoji au passage. |
| D2 | 42-58 (boutons 79, 172) | `src/PassOffer.jsx` | (bug) `buy()` n'a **aucun état de garde** : `useState` est importé (L1) mais le fichier ne contient 0 occurrence de `disabled`/`busy`/`isPending` (scan) ; les 2 boutons (héros L79, collant L172) appellent `buy` sans protection double-tap → double appel `onBuy({c:baseCents,…})` (L57) → 2 créations de paiement possibles. Aucun état d'erreur/refus n'est rendu par le fichier. Doublon avec l'entrée MASTER_AUDIT E14 (« CTA busy state »), non corrigée. | P2 (P1 si recâblé) | 0 live. Si recâblé : double paiement potentiel, aucune récupération d'échec côté offre. | État `busy` + `disabled`/`aria-busy` sur les 2 boutons, verrou jusqu'au retour de l'écran de paiement ; état d'échec explicite. |
| D3 | 173 | `src/PassOffer.jsx` | (bug copy) Le CTA collant est libellé « Voir le prix →` » alors que le prix **est déjà affiché** au-dessus (L95, `money(effCents)`) et que le clic déclenche l'achat (`onClick={buy}`, L172). Déjà documenté : `.ai/changelog.md:184` « barre collante "Voir le prix →" qui déclenche le paiement ». | P2 | 0 live. Si recâblé : clic obtenu par un libellé qui ne décrit pas l'action (confusion + friction au retour). | Reprendre le libellé du héros (« Débloquer la prévision 7 jours → ») ou « Activer maintenant ». |
| D4 | 170, 178 | `src/PassOffer.jsx` | (bug copy) « Mollie · Sans engagement · 2 clics » (L170) et « ⚡ 2 clics » (L178) : le parcours réel carte → hub → CTA → offre → écran de paiement → saisie carte dépasse 2 clics. Promesse non vérifiable. | P3 | 0 live. Si recâblé : crédibilité entamée au moment de l'achat. | Remplacer par un bénéfice mesurable (« accès immédiat après paiement ») ou publier le vrai décompte. |
| D5 | 159-164 | `src/PassOffer.jsx` | (bug légal) **Aucun lien vers CGV / mentions / politique de remboursement** sur la surface de paiement (grep `cgv/mentions/siret/rembours` sur les 2 fichiers de zone = 0 occurrence). Le paywall live en expose un (`PremiumModal.jsx:3863` `_legalHref("terms")`, source unique `src/lib/legal-links.js`) — seules les surfaces live sont couvertes. | P2 | 0 live. Si recâblé : mentions légales absentes au point de décision (information précontractuelle). | Réutiliser `legalHref("terms")` de `src/lib/legal-links.js`, comme `PremiumModal.jsx:3863`. |
| D6 | 55 | `src/PassOffer.jsx` | (bug) `localStorage.setItem('sg_checkout_started_at', Date.now())` : la clé n'est **lue nulle part** (grep repo : 2 écritures — ici et `public/pass/pass.js:72` —, 0 lecture) et le fichier n'écrit jamais `sg_checkout_abandoned` (lu par `Sargasses_PROD.jsx:12361-12376`, écrit par les chemins trip du paywall). | P3 | 0 live. Si recâblé : abandons de checkout pass non récupérables + marqueur mort. | Écrire `sg_checkout_abandoned{ts,pass,cents}` (schéma existant) et retirer la clé morte, ou dédupliquer les deux écritures. |

### P4 — sans impact conversion

- **`PassOffer.jsx:59`** — `const lost = cur === "usd" ? "$200" : lang === "en" ? "€200" : "200 €"` : variable morte (scan : déclaration non utilisée) — suppression.
- **`PassOffer.jsx:7-8`** — URL d'un endpoint Google Apps Script codée en dur + `mode:"no-cors"` : pas de secret, beacon secondaire (`sg_pass_seg`) doublé par `track` → pas d'angle mort de mesure ; à déplacer en constante de config par hygiène.
- **`PassOffer.jsx:148` (lien « voyez nos erreurs » au-dessus du CTA)** — conserve l'entrée MASTER_AUDIT A9 (« above CTA = doubt ») ; c'est un choix de doctrine assumé (honnêteté au point de décision, `CLAUDE.md:166`) : non recommandé de retirer, maintenu en P4 pour traçabilité.

---

## 3. Palette et conformité visuelle (scan programmé des 2 fichiers)

| Contrôle | Résultat |
|---|---|
| Violet (liste interdite ~44 valeurs, ex. `#7c3aed`, `#a855f7`, `#efe2ff`) | **0 occurrence** dans les 2 fichiers |
| Trio statut | conforme : `WeekHub.jsx:20` (`#22C55E` / `#B87A00` / `#E8522A`) ; `PassOffer.jsx:68,143` (`#22C55E` pastilles « live ») |
| Or `#FFC72C` (accent premium) | présent et correctement cantonné (`WeekHub.jsx:57,413,414,423` ; `PassOffer.jsx:18,67,72,95,114`) |
| Texte sur or | conforme : `#0D0D0D` (`PassOffer.jsx:96,115,172`), `#0d0b14` (`WeekHub.jsx:57` INK) |
| CTA teal `#1A5852` | absent des 2 fichiers (les CTA sont en dégradé or) — aucune violation |
| Gris slate | tous dans la liste autorisée, **hormis `#3a3548`** (P4, § WeekHub) |
| Teintes hors liste | `#D9920A`, `#009E8E`, `#ffd23f` (P4, § WeekHub) |

---

## 4. Vérifications négatives (constats historiques NON reproductibles — ne pas les rouvrir)

Contrôles faits contre `MASTER_AUDIT.md` et le `30DAY_BATTLE_PLAN.md` pour éviter les faux positifs :

- **E1** (copy générique du CTA) — corrigé : L119 « Débloquer la prévision 7 jours → » (variante benefit, 85 %).
- **E4 / E12** (durée et nom du produit absents) — présents via `passCopy` : L88 `copy.title` = « Pass 30 jours », L91 `copy.sub` = « Toutes les plages · Prévision 7 j » (`pricing.js:72-75`).
- **E11** (trust row absente) — présente : L121-127 « Paiement sécurisé · Accès immédiat » + cadenas.
- **E15** (prix trop bas) — le prix est dans la carte héros (L95), au-dessus du CTA.
- **E3** (surcharge USD masquée) — supprimée partout (`pricing.js:60-67`) : l'affiché = le débité, vérifié PassOffer L95 (`effCents` affiché) vs L57 (`c: baseCents` envoyé).
- **Cohérence prix/montant débité** — conforme : `passEffectiveCents` = `passBaseCents` (plus de surcharge), `resolvePass` empêche d'afficher un prix non débitable dans la devise. Aucun montant en dur dans les 2 fichiers de zone.

---

## Conclusion

**NEEDS FIXES.**

- Surface live (`WeekHub.jsx`) : **0 P0 / 0 P1**, 1 P2 (W1, prix occulté à la porte de conversion), 3 P3 (W2 transition, W3 échecs silencieux, W4 cible du lien `/fiabilite/`).
- Surface dormante (`PassOffer.jsx`) : **0 impact aujourd'hui** ; 6 P2/P3 dont **2 passeraient P1 si le fichier était recâblé** (D1 fausse mention « Sans carte » au point de décision, D2 absence d'état busy/double-paiement), + 1 P2 structurel (D0 doc trompeuse et prix périmé).
- P4 : 9 entrées, sans impact conversion, à traiter en charte (dont 4 teintes hors liste et 2 codes morts).
- Rien de bloquant pour le paiement : aucun montant faux, aucune divergence affiché/débité, logique checkout non touchée (verrou production SG-P1-001 respecté — aucun merge, aucun déploiement, aucune modification).
- Lecture seule respectée : 0 modification de code source, 0 commit, 0 branche. Seul ajout : ce rapport (`docs/mission-reviews/`, dossier non suivi par Git). La modification de `docs/mission-registry/SG-P1-002.md` au moment de la revue est l'orchestration du Principal (entrées 15-20), pas une action REV-3.