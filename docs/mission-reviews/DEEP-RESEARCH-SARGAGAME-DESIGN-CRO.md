# DEEP RESEARCH — « SARGAGAME » : design, UX & CRO des 6 domaines

| | |
|---|---|
| **Date** | 2026-11-29 |
| **Branche** | `docs/deep-research-sargagame-design-cro` (depuis `origin/main`) |
| **Objet** | Recherche amont (design / UX / CRO / conversion, millésime 2026) pour transformer les 6 sites Sargasses en **produits touristiques premium** |
| **Périmètre code** | **Aucune ligne de code, aucun déploiement, aucun paiement, aucune modification de prix / secret / checkout / config de production** |
| **Livrables liés** | Ce document. La mission SG-P1-004 (registre + PHASE5B) est close séparément sur `docs/mission-sg-p1-004-registry` → PR #1555. Un sujet par PR. |

---

## 1. Executive summary

**Constat central (FAIT OBSERVÉ).** Sargasses possède déjà l'actif le plus rare du marché : une **donnée honnête, plage par plage, avec une heure de satellite affichée** — là où tous les concurrents observés publient soit une carte régionale (Seaweed Radar, SargazoWatch), soit un indice satellitaire global par destination (Sargasso Check). Le produit n'a pas un problème de donnée. **Il a un problème de mise en scène, de hiérarchie et de confiance à l'entrée.**

**Ce qui bloque la conversion aujourd'hui (FAIT OBSERVÉ, produit LIVE + code source) :**

1. **La page d'entrée dit « Donnée satellite non actualisée »** et affiche une carte « ⏳ MESURE SATELLITE — verdicts et prévisions suspendus ». Le premier écran vend l'indisponibilité, pas la valeur. C'est le défaut n°1 en termes d'impact.
2. **Le paywall contredit l'offre officielle.** La source de vérité (`src/lib/pricing.js`, validée 2026-11-09) dit « Offre B2C : **AUCUN abonnement** », alors que le LIVE vend un abonnement 4,99 €/mois « Ton Veilleur personnel » qui **renvoie 503 fail-closed** (finding F-P5-04) dans le même écran que la phrase « Pas d'abonnement, rien qui se renouvelle ».
3. **L'UI annonce « 🔒 Mollie » alors que le code livre `provider: "stripe_link"` / `buy.stripe.com`** (F-P3-05) : incohérence de confiance au moment exact où l'utilisateur hésite.
4. **Le style est un cartoon illustré jaune/vert** : le code lui-même porte l'antidote (« JAMAIS visage cartoon (= antidote au rejet "Adibou enfantin") »), mais l'écart entre l'ambition Premium et le rendu perçu est le principal risque de positionnement.
5. **Aucune instrumentation de conversion identifiable** pour un produit dont l'ensemble du modèle repose sur 3 passes à 7,99 / 14,99 / 24,99 €.

**Recommandation (RECOMMANDATION).** Adopter la **direction B « CARIBBEAN INTELLIGENCE »** comme châssis (écran sombre navy, données en avant, barre de provenance, numériques monospace), y injecter **la photographie réelle de la direction A** (hero et cartes de plage — l'actif existe déjà : 747 fichiers image, ~72 Mo) et **la boucle de partage de la direction C** (carte de partage spoiler-free déjà codée en canvas). Un seul système, trois usages : *la photographie rassure, l'instrument décide, le partage recrute*.

**Impact attendu : HYPOTHÈSE.** Aucun taux de conversion n'est connu pour ce produit (pas d'accès aux analytics dans cette mission). Toute valeur chiffrée serait inventée : elle ne l'est pas. Les hypothèses sont listées en §8.4 et l'instrumentation qui permettra de les vérifier en §15.3.

**Effort recommandé (HYPOTHÈSE, à valider par le propriétaire).** ~32,5 à 34 jours-homme sur 3 vagues (P0 7-7,5 j, P1 15,5-16,5 j, P2 10 j), **sans dépendance externe nouvelle** et **sans dépasser le budget gzip de 210 KiB** (actuellement mesuré à 214 967 / 215 040 octets, soit **73 octets de marge**).

---

## 2. Méthode, statuts de preuve et périmètre

### 2.1 Convention de labellisation (employée dans tout le document)

| Étiquette | Signification | Exemple d'usage |
|---|---|---|
| **FAIT OBSERVÉ** | Vérifié par nous, aujourd'hui, sur le produit LIVE ou sur le code source du dépôt | « l'entrée affiche "Donnée satellite non actualisée" » |
| **PREUVE DOCUMENTÉE** | Source externe publique consultée et datée (page web, capture, fichier) | prix et fonctionnalités d'un concurrent |
| **HYPOTHÈSE** | Déduction argumentée, **non mesurée**, explicitement fragile | « afficher la fraîcheur rassurera » |
| **RECOMMANDATION** | Propositon d'action, soumise à validation propriétaire | « déplacer la carte mesure en écran secondaire » |

Aucun chiffre de performance (taux de conversion, panier, trafic) n'est attribué à un concurrent : **aucune source publique fiable n'a été trouvée pour cela** et en inventer serait une faute.

### 2.2 Ce qui a été fait

- **Lecture du produit LIVE** (pages d'accueil des 6 domaines, onboarding 4 slides, paywall 3 passes + abonnement) — captures et texte.
- **Lecture du code source** : `src/Sargasses_PROD.jsx` (`SCENE_TOKENS`, `TY`, `RAD`, `SPRING`, `VEILLEUR_MOOD`, `verdictMeta`), `src/lib/pricing.js`, `index.html` (CSP, `--sg-*`, `fonts.css`).
- **Inventaire des assets** : `public/` (747 fichiers image ≈ 72 Mo, 8 vidéos, polices auto-hébergées OFL, 136 visuels OG, photos `public/beaches/*.jpg`).
- **Mesure du budget** : `node scripts/check-bundle-budget.cjs` → 214 967 / 215 040 octets gzip (eager).
- **Benchmark concurrentiel documenté** : SargazoWatch, Seaweed Radar, Sargasso Check, ShoreWatch (contenus FETCH + captures d'écran), + repérage DDG (sargassummonitoring.com, sargassumreport.com, sargassum.today, sargolico.app, sargatrack.com, bookedandbarefoot.com).
- **Benchmarks design documentés** : Ventusky (instrument météo/carte), Surfline (média + abonnement premium), Aman Amanyara (resort luxe Caraïbe).
- **Analyse locale du referrentiel** : tokens, typographies, composants existants.

### 2.3 Ce qui n'a **pas** été fait (garde-fous)

- Aucun POST de paiement, aucun clic « Payer », aucun webhook rejoué ou forgé.
- Aucune modification de prix, de secret, de checkout, de config prod, de CSP.
- Aucun déploiement, aucun merge, aucun contournement de CI.
- Aucune promesse de gain chiffré.

### 2.4 Limites connues de cette recherche

- `seaweedfree.com` est rendu en JS : contenu inaccessible par FETCH textuel (non analysé finement).
- Les domaines US/EN/ES n'ont pas été parcourus page par page : l'analyse se fonde sur le produit régional documenté + la cohérence inter-domaines vérifiée par ailleurs.
- Pas d'accès aux analytics réels (GA4/Clarity) dans cette mission : **tous les enjeux de mesure sont des RECOMMANDATIONS à instrumenter**, pas des constats.

---

## 3. État des lieux du produit actuel — FAIT OBSERVÉ

### 3.1 Architecture technique (rappel de mission)

React 18 + Vite, Supabase, back PHP, paiements Mollie / Stripe Link existants, données satellite Copernicus / ERDDAP. 6 domaines en production (Cloudflare), dont `sargasses-martinique.com` et `sargasses-guadeloupe.com` documentés ici. Budget de performance dur : **gzip eager JS ≤ 210 KiB**.

### 3.2 Le parcours d'entrée (ce que voit un visiteur froid)

D'après les pages LIVE consultées le 2026-11-29 :

1. **Bandeau cookies** en premier écran.
2. **Carte d'entrée « ⏳ MESURE SATELLITE — verdicts et prévisions suspendus »** : l'information de fraîcheur de la donnée est traitée comme un **blocant visuel de niveau 1**, avant toute promesse de valeur.
3. Le texte de page indique explicitement « **Donnée satellite non actualisée** » avec l'horodatage UTC, puis « Le verdict du jour est gratuit quand l'observation est valide. Les jours suivants sont un pass à paiement unique (14,99 € / 30 jours). »
4. **Deux entrées commerciales en concurrence** sur le même écran : « Pro 79 €/mois ou 690 €/an » et « Pass voyageur 14,99 € ».
5. **Onboarding 4 slides** (« UNE MOYENNE D'ÎLE / FLOU » vs « NOUS, PLAGE PAR PLAGE / NET », dernier slide QR « SCANNEZ »).
6. **Badge B2B** « Vous gérez un hôtel ? » existant.

**Diagnostic.** Le produit explique sa méthode avant de délivrer sa valeur, et affiche ses pannes de données au premier plan. Pour un touriste qui cherche « est-ce qu'il y a des sargasses sur ma plage ce week-end ? », c'est l'inverse de ce qu'il attend.

### 3.3 L'offre commerciale et ses contradictions

| Élément | Valeur | Statut |
|---|---|---|
| Pass 7 jours | 7,99 € / 8,99 $ | FAIT OBSERVÉ — parité affichage / `pricing.js` / worker confirmée |
| Pass 30 jours | 14,99 € / 16,99 $ | FAIT OBSERVÉ — produit mis en avant |
| Pass saison (210 j) | 24,99 € / 27,99 $ | FAIT OBSERVÉ |
| Abonnement « Ton Veilleur personnel » | 4,99 €/mois | **Contredit `src/lib/pricing.js` (« AUCUN abonnement ») et renvoie 503** (F-P5-04) |
| Offre Pro (B2B) | 79 €/mois ou 690 €/an | FAIT OBSERVÉ (affichage LIVE) |
| Phrase « Pas d'abonnement, rien qui se renouvelle » | Présentée **dans le même écran** que l'abonnement récurrent | FAIT OBSERVÉ — contradiction interne |
| Badge « 🔒 Mollie » | Alors que le code renvoie `stripe_link` / `buy.stripe.com` | FAIT OBSERVÉ (F-P3-05) |

**Ce que cette recherche ne fait pas** : elle ne propose **aucun** changement de prix, aucun ajout de plan, aucune modification de paiement. Elle analyse l'offre **telle qu'elle est** (y compris ses incohérences) et préconise de les **trancher côté propriétaire** avant toute refonte d'écran.

### 3.4 Le design actuel (inventaire factuel)

**Système de couleur (`SCENE_TOKENS`, source unique, partagée app + 136 pages SEO via `--sg-*`)** — FAIT OBSERVÉ :

- 4 phases « golden-hour » : `dawn` (#141B33→#F2A968), `day` (#1A6FA8→#AEE0E6), `golden` (#0B2230, #155A5A, #C97E3A, #F2B05E), `night` (#040B16→#16424A).
- Satellite / accent or : `#C9971F`, `#FFC72C`. Sable `#C9A86A`. Sargasse `#7a5c14 → #a8862a`.
- Statuts : propre `#22C55E`, modéré `#F59E0B` (dans `verdictMeta`) **mais** `#B87A00` (dans `VEILLEUR_MOOD.vigilant`), à éviter `#E8522A`.
- **Incohérence détectée** : **deux ambres différents pour un même statut** (#F59E0B vs #B87A00). À unifier en P0 (coût quasi nul, gain de crédibilité immédiat).

**Typographie (FAIT OBSERVÉ)** — auto-hébergée, licence OFL, `display:swap`, chargée via un `fonts.css` qui ne contient **que** des `@font-face` (non bloquant, choix explicite et documenté dans `index.html`) :

- **Anton** — display, uppercase, titres (wordmark + verdicts).
- **Bricolage Grotesque** (variable) — UI, corps.
- **JetBrains Mono** (latin 500) — numériques / horodatages.

**Formes & mouvement (FAIT OBSERVÉ)** : rayons `RAD {sm:10, md:14, lg:16, xl:18, pill:999}` ; ressorts `SPRING {pop, snap, sheet}` (`cubic-bezier`), un blob-squircle partagé (score 0-100), mascotte **« Le Veilleur »** = satellite à un objectif, 4 humeurs (**serein / vigilant / alerte / scan**) pilotées par la donnée.

**Accessibilité (FAIT OBSERVÉ)** : verdict « doublé texte + couleur + forme + emoji, jamais la couleur seule » — bonne pratique déjà en place, à conserver comme règle dure.

**Assets (FAIT OBSERVÉ)** : 747 fichiers image (~72 Mo) dont **photos réelles par plage** (`public/beaches/*.jpg`) et **136 visuels OG** (`public/images/og/`) + 8 vidéos. **C'est un capital sous-exploité.**

### 3.5 Inventaire des forces à NE PAS casser

1. **Donnée plage par plage + heure satellite affichée** — différenciant vs tous les concurrents observés.
2. **Score 0-100 à 7 facteurs publiés** — objet de confiance explicable.
3. **Carte de partage spoiler-free** (canvas 1080×1350, dégradé golden-hour, sans lien) — moteur viral déjà codé, coût nul.
4. **SEO exceptionnel** : 136 pages statiques, JSON-LD, hreflang, contenu noscript, sitemaps par région.
5. **Design tokens centralisés et partagés** app/SEO — la refonte est *faisable* sans réécriture.
6. **CSP stricte** intégrant Stripe/Mollie/GTM/Clarity : l'instrumentation existe déjà.
7. **B2B déjà embryonnaire** (badge hôtel, offre Pro 79 €/mois).

---

## 4. Marché, concurrents et positionnement — PREUVE DOCUMENTÉE (consultés le 2026-11-29)

### 4.1 Tableau comparatif

| Produit | Donnée | Granularité | Modèle | Prix documentés | Langues | Ce qu'il fait de mieux |
|---|---|---|---|---|---|---|
| **Sargasses** (nous) | Copernicus / ERDDAP | **Plage** + heure satellite | Pass unique 3 durées + Pro | 7,99 / 14,99 / 24,99 € ; Pro 79 €/mois ou 690 €/an | FR/EN/ES | **La plage exacte + la fraîcheur de la donnée** |
| **SargazoWatch** | Satellite USF/NOAA + communauté + 170 cams + drones | Région / plage, 250+ plages | Freemium web | non documenté | EN (+ ES partiel) | Couverture médiatique massive, promesse « Where to swim today » |
| **Seaweed Radar** | NOAA/AOML/USF, retard 1-2 j assumé | 399 plages | **Abonnement + PDF** | 19,99 $/mois (quotidien) · 9,99 $/mois (hebdo) · 4,99 $ week-end unique (Gumroad) | EN/ES | **Rapport e-mail quotidien 7h** + TRIP Brief PDF ; transparence « pas une prévision » |
| **Sargasso Check** | Indice satellite AFAI (USF) | Destination (52-60) / hôtel (974-1082) / 305 plages | Gratuit + page agents de voyage | non documenté | FR/EN | **« Avant de réserver »** : 974 hôtels, onglet pro du voyage |
| **ShoreWatch** | Temps réel Caraïbes + communauté | Plage (FL/MX/RD) | Gratuit + signalements | non documenté | EN | **Signalement photo crédité** → score 1-5 publié sur la fiche plage, daté |
| **Surfline** (benchmark) | Buoys + modèles + cams | Spot | **Abonnement premium** | non documenté | EN | Récit éditorial + abonnement accepté depuis 20 ans |
| **Ventusky** (benchmark) | ECMWF/GFS/ICON/GEM + animation | Globale, multi-couches | Premium | non documenté | Multi | L'animation météo comme produit |
| **Aman Amanyara** (benchmark) | Aucune (resort) | — | Réservation | non documenté | 8 langues | Photographie plein cadre + prose éditoriale + logistique « getting here » |

### 4.2 Lecture stratégique

**FAIT OBSERVÉ (marché).** Aucun concurrent ne combine « plage exacte + honnêteté sur la fraîcheur + langue française + marché MQ/GP ». Les concurrents se battent sur la **couverture** (plus de plages, plus de cams, plus de destinations) ; Sargasses peut se battre sur la **décision** (quelle plage aujourd'hui, et pourquoi).

**FAIT OBSERVÉ (pricing).** Le prix unitaire le plus élevé du marché est Seaweed Radar à 19,99 $/mois. Nos 3 passes (7,99 / 14,99 / 24,99 €) se comparent avantageusement **au mois**, mais un « pass week-end à 4,99 $ » existe déjà chez un concurrent : notre **prix d'entrée psychologique est absent**.

**HYPOTHÈSE.** Notre vrai risque n'est pas le prix : c'est qu'un visiteur froid ne comprenne pas, en 5 secondes, ce que le produit fait pour lui. Tous les concurrents réussissent mieux ce premier écran.

### 4.3 Positionnement proposé (HYPOTHÈSE — à valider)

> **« La seule météo des sargasses qui vous dit, plage par plage, si vous pouvez vous baigner aujourd'hui — et qui vous montre l'heure du satellite qui le prouve. »**

Deux arguments que personne ne peut copier sans notre actif : la granularité plage et l'affichage de l'heure d'observation.

### 4.4 Les opportunités que personne n'occupe (HYPOTHÈSE)

1. **Le moment « avant de réserver »** : Sargasso Check l'a compris côté hôtel (« before you book »). Nous pouvons le faire côté **plage/spot**, en français, et le dire explicitement dans le titre de page.
2. **La preuve horodatée** comme argument de vente premium (« mesure du 28/11 à 12:00 UTC » → « savoir quand la donnée a été prise »).
3. **Le binaire rassurant** : aucun concurrent n'annonce « 0 plage à éviter sur votre itinéraire demain » — une **promesse positive** plutôt qu'une carte d'alerte.
4. **Le couplage plage ↔ hôtel** en France ( marché MQ/GP), là où les concurrents sont anglophones.

---

## 5. Utilisateurs cibles, jobs-to-be-done et parcours cible

### 5.1 Personas (HYPOTHÈSE, à valider par entretiens — non mesuré)

| Persona | Contexte | Question réelle | Déclencheur d'achat |
|---|---|---|---|
| **P1 — Le vacancier prépareur** | 2-4 semaines avant le départ, mobile, en soirée | « On part 10 jours, quelles plages éviter ? » | Un itinéraire lisible + un prix d'entrée bas |
| **P2 — Le sur-place** | À l'hôtel, soleil, réseau faible, 30 s | « Aujourd'hui, ma plage ou une autre ? » | Gratuité du verdict du jour + rapidité |
| **P3 — Le voyageur itinérant** | Plusieurs îles, plusieurs jours | « Quelle plage demain, sur ma route ? » | Pass court (7 j) + part de malice |
| **P4 — Le pro (hôtel/club/conciergerie)** | Avant d'accueillir un client | « Que dire à mes clients cette semaine ? » | Offre Pro, fiabilité, support, facture |

### 5.2 Jobs-to-be-done (formulation, HYPOTHÈSE)

- « Quand je choisis une plage, je veux **savoir en 5 secondes** si l'eau est praticable, **afin de** ne pas gâcher une journée de vacances. »
- « Quand je prépare un séjour, je veux **un itinéraire** de plages sûres, **afin de** rassurer mon conjoint/mes enfants. »
- « Quand je vois une alerte, je veux **savoir quand elle a été mesurée**, **afin de** décider si je peux encore y aller aujourd'hui. »
- « Quand je partage, je veux **aider mes proches** sans spoiler ni paraître alarmiste. »

### 5.3 Parcours cible (architecture d'information)

```
DÉCOUVRIR        RÉGION / PLAGE        VERDICT          PRÉVISIONS        PREMIUM          ACHAT         ACCÈS
─────────        ───────────────        ───────          ─────────         ───────          ─────         ─────
Promesse         Carte + liste          Aujourd'hui        Demain / 7 j      Ce que le       Checkout     Reçu +
en 5 s    ──▶    filtrable,      ──▶    PROPRE /      ──▶  tendance,   ──▶   pass débloque ──▶  Stripe  ──▶  verdict
+ photo          triée par score        MODÉRÉ /          heure de          (pas de dang     Link/Mollie   quotidien
réelle                                 À ÉVITER          passage           d'abonnement)                  + e-mail
                                       + heure satellite  satellite
```

**Règle d'architecture** : le **verdict du jour est gratuit et lisible sans compte**. Le pass débloque les jours suivants et l'itinéraire. Le B2B part d'une porte séparée (`/for-hotels/`), jamais concurrente de l'entrée B2C.

### 5.4 Moments de vérité (HYPOTHÈSE, classés par levier estimé)

1. **T+0 → 5 s** : la promesse comprise (photo + verdict + heure satellite).
2. **T+5 s → 20 s** : la plage trouvée (recherche, carte, liste triée).
3. **T+20 s** : le verdict décidable (3 statuts, une action « Aller-y / Attendre »).
4. **Premier contact paywall** : ce que le pass ajoute, en une ligne, prix visible, sans friction.
5. **Post-achat** : l'accès immédiat et la récurrence de valeur (verdict du lendemain).

---

## 6. Références visuelles et benchmarks design — PREUVE DOCUMENTÉE

### 6.1 Sources capturées / consultées le 2026-11-29

| Référence | Catégorie | Ce que nous en retenons |
|---|---|---|
| **Sargasso Check** (`sargassum-check.com`) | Concurrent — instrument | Fond crème, **serif éditorial**, **barre de provenance des données** (source + date), statuts en 5 niveaux + « Data unavailable » |
| **Seaweed Radar** (`seaweedradar.com`) | Concurrent — produit payant | **Maquette d'e-mail en hero** (le produit *est* le message quotidien), prix lisibles, EN/ES |
| **Ventusky** (`ventusky.com`) | Instrument carte/météo | Barre de couches verticale, animation, **Premium en entête**, login discret |
| **Surfline** (`surfline.com`) | Média + abonnement | « Cams. Forecasts. Reports. Travel. Stories. » — le média nourrit l'abonnement, éditorial en flux continu |
| **Aman Amanyara** (`aman.com`) | Resort luxe Caraïbe | **Photo plein cadre**, prose éditoriale (« A Remote Island Enclave »), CTA unique « Check availability », bloc logistique « Getting here », 8 langues |
| **ShoreWatch** (`shorewatch.net`) | Communautaire | « Cleanest right now », « Best time to visit », navigation par destinations |

### 6.2 Les trois patterns transférables (synthèse)

**Pattern 1 — « L'instrument » (Ventusky, Sargasso Check).** Une surface sombre ou crème, une couche de données dominante, une **barre de provenance** (source, heure, satellite), des commandes visibles mais discrètes. Apporte la confiance. Transférable : **notre carte**.

**Pattern 2 — « L'éditorial » (Aman, Surfline).** Photo plein cadre + une phrase forte + un seul CTA. Apporte l'envie. Transférable : **notre hero et nos fiches plages** (photos réelles disponibles).

**Pattern 3 — « Le livrable récurrent » (Seaweed Radar).** Montrer le produit comme un **objet qui revient** (un e-mail, un PDF, une carte de partage). Apporte la raison de payer. Transférable : **notre carte de partage + le verdict quotidien**.

**Ce qu'il faut éviter (FAIT OBSERVÉ, produit actuel)** : traiter la panne de donnée comme un bandeau d'entrée ; vendre deux offres en compétition sur un même écran ; annoncer un prestataire de paiement différent du code.

---

---

## 7. Diagnostic design & UX

### 7.1 Forces (à conserver, à amplifier)

| # | Force | Preuve | Amplification proposée |
|---|---|---|---|
| S1 | Fraîcheur de donnée **horodatée** et visible | Affichage UTC en entrée | La rendre **argument de vente** : « Mesuré le 28/11 à 12:00 UTC » dans chaque verdict |
| S2 | Verdict en 3 états, texte + couleur + forme + emoji | `verdictMeta` | L'ériger en **composant unique** réutilisé partout (carte, liste, partage) |
| S3 | Mascotte sobre « Le Veilleur » (4 humeurs pilotées par la donnée) | `VEILLEUR_MOOD` | L'utiliser comme **état système** (scan / serein / vigilant / alerte), pas comme décoration |
| S4 | Score 0-100 à 7 facteurs publiés | Produit LIVE | Le rendre **dépliable** (« pourquoi ce score ? ») : c'est le meilleur argument anti-« boîte noire » |
| S5 | Design tokens centralisés (app + 136 pages SEO) | `SCENE_TOKENS` / `--sg-*` | Toute refonte se fait **dans les tokens**, pas dans 200 fichiers |
| S6 | Carte de partage spoiler-free en canvas | `shareBeachCard` | En faire un **canal d'acquisition** mesuré |
| S7 | Photographies réelles par plage | `public/beaches/*.jpg` | **Activer** ces photos dans l'UI (voir §14) |
| S8 | SEO riche + multilingue | JSON-LD, hreflang, noscript | Protéger : aucun changement de structure d'URL |

### 7.2 Faiblesses, classées par levier estimé (HYPOTHÈSE)

| # | Faiblesse | Effet supposé | Sévérité | Correctif |
|---|---|---|---|---|
| W1 | L'entrée affiche une **carte de panne** (« MESURE SATELLITE — verdicts suspendus ») avant toute valeur | Le visiteur froid conclut « produit en panne » et part | **Critique** | Déplacer l'état de fraîcheur en **badge discret** + écran « fraîcheur » dédié ; garder la promesse en hero |
| W2 | **Deux ambres** pour le statut MODÉRÉ (#F59E0B vs #B87A00) | Doute sur le sérieux de l'échelle | Moyenne | Unifier (P0, coût ~0) |
| W3 | Hero sans **photographie réelle** (assumé : le rendu dominant est illustré) | Manque d'envie, comparaison défavorable vs sites d'hôtels | Haute | Hero photo plein cadre + verdict superposé |
| W4 | **Deux offres commerciales en compétition** sur un écran (Pro 79 €/mois vs Pass 14,99 €) | Dilution, décision reportée | Haute | Une seule offre visible par persona |
| W5 | **Contradiction d'offre** (abonnement 503 vs « aucun abonnement ») | Risque de confiance maximal au moment du paiement | **Critique** | Tranche propriétaire (F-P5-04) avant toute refonte |
| W6 | **Badge prestataire faux** (« 🔒 Mollie » vs `stripe_link`) | Même effet que W5, coût perçu | Haute | Aligner l'étiquette sur le code (F-P3-05) |
| W7 | Aucun **état de reprise** évident : quoi faire quand une plage est « À ÉVITER » | Le verdict est une condamnation, pas une aide | Haute | Ajouter **l'alternative** : « Les 3 plages propres à moins de 20 min » |
| W8 | Lecture en plein soleil (écrans sombres très denses) | Lisibilité en situation réelle | Moyenne | Contraste renforcé, tailles mobiles ≥ 16 px, tests extérieur |
| W9 | Onboarding 4 slides **avant** la première valeur | Abandon précoce | Moyenne | 1 écran de valeur → onboarding contextuel plus tard |
| W10 | Bandeau cookies en premier écran | Coût d'attention sur les 3 premières secondes | Moyenne | Différer le bandeau au premier geste non essentiel (si conforme) |
| W11 | Parcours B2B invisible depuis l'entrée B2C | Fuite du segment le plus rentable | Moyenne | Porte dédiée `/for-hotels/` + badge discret, jamais en concurrence |

### 7.3 Diagnostic UX par surface

- **Entrée** : surchargée (cookies + état donnée + double offre). Manque : promesse, photo, action.
- **Région / carte** : l'atout différenciant. Manque : la **provenance** en évidence et un **tri par verdict** (« voir les plages propres »).
- **Fiche plage** : l'endroit où se joue la valeur. Manque : le détail des 7 facteurs, l'heure de passage satellite, la photo, l'alternative si verdict négatif.
- **Prévisions / premium** : l'endroit où se joue l'argent. Manque : la ligne « ce que le pass ajoute », la preuve, la garantie de remboursement.
- **Paiement** : fragile (W5/W6). Aucune action de design ne remplace une décision propriétaire.
- **Accès / post-achat** : manque la **récursion** (« demain aussi »), levier de rétention le moins coûteux.

---

## 8. Diagnostic CRO, tarification et psychologie d'achat

### 8.1 Les 6 leviers de confiance (état actuel)

| Levier | Attente | État | Action |
|---|---|---|---|
| **Provenance** | « D'où vient cette donnée ? » | Partiel (UTC brut) | Afficher **source + satellite + retard** en langage clair |
| **Fraîcheur** | « C'est d'aujourd'hui ? » | Affiché mais anxiogène | Badge positif si valide, neutre sinon |
| **Précision** | « C'est ma plage ou la région ? » | Fort (plage par plage) | Le marteler dans le titre et la balise title |
| **Transparence** | « Vous me dites quand vous ne savez pas ? » | Fort (assumé) | Le **vendre** comme différenciant |
| **Réversibilité** | « Je peux me faire rembourser ? » | Page remboursement existe (`remboursement.html`) | L'afficher **sous le CTA d'achat** |
| **Consistance** | « Vos prix/offres sont cohérents ? » | **Non** (W5) | Bloquant — propriétaire |

### 8.2 Structure de paywall recommandée (RECOMMANDATION, sans toucher aux prix)

Ordre d'information, pas de prix modifiés :

1. **Ce que le pass ajoute** (une ligne) : « Les jours suivants, toutes les plages de votre itinéraire. »
2. **La preuve** : extrait d'un verdict complet (aperçu flouté / valeurs réelles, jamais inventé).
3. **Les 3 durées**, le produit du milieu mis en avant (déjà le cas), avec le **prix par jour** calculé (7,99 €/7 j = 1,14 €/jour ; 14,99 €/30 j = 0,50 €/jour ; 24,99 €/210 j = 0,12 €/jour) — **calcul arithmétique, pas un changement d'offre**.
4. **Le réducteur de risque** : « Paiement unique. Aucun renouvellement. » — **à condition que l'abonnement 4,99 €/mois soit tranché** (sinon la phrase est fausse).
5. **Le prestataire exact**, aligné sur le code (F-P3-05).
6. **Remboursement** en petit lien texte sous le CTA.

**Interdit** : ajouter un plan, modifier un montant, activer un abonnement, afficher un taux (« 97 % de satisfaction ») sans source.

### 8.3 Psychologie d'achat appliquée (HYPOTHÈSE — chacune doit être testée)

| Biais | Application | Risque éthique | Test |
|---|---|---|---|
| **Aversion à la perte** | « Votre journée à la plage est en jeu » | Faible | A/B du titre de hero |
| **Preuve sociale douce** | « 12 plages propres sur votre itinéraire » (chiffre réel) | Faible si réel | A/B de la pastille de compteur |
| **Ancrage** | Prix/jour affiché à côté du prix total | Faible | A/B sur la ligne de prix |
| **Transparence = confiance** | « Donnée du 28/11, retard 6 h » | Nul | A/B du badge de provenance |
| **Urgence factice** | Compte à rebours inventé | **À éviter** | Non retenu |

### 8.4 Hypothèses de conversion — explicitées, non chiffrées (HYPOTHÈSE)

- **H-CRO-1** : retirer la carte de panne de l'entrée augmente le taux d'entrée → première page vue.
- **H-CRO-2** : afficher une photo réelle de plage + un verdict en hero augmente l'engagement (scroll, clic fiche).
- **H-CRO-3** : ajouter l'alternative « plages propres à proximité » augmente la valeur perçue et la retour sur site.
- **H-CRO-4** : le prix par jour affiché change la répartition des durées achetées (vers le 30 j) sans changer le revenu moyen par utilisateur de façon certaine.
- **H-CRO-5** : la carte de partage mesurée comme canal d'acquisition (installs par lien de partage).

**Aucune de ces hypothèses n'est validée.** Le §15.3 définit l'instrumentation qui permet de les trancher.

---

---

## 9. Direction A — « A TROPICAL PREMIUM » (l'île d'abord)

> **Promesse** : « Vos plus belles plages, et la vérité sur l'eau. » L'émotion avant l'instrument. Référence : Aman Amanyara + Surfline.

### 9.1 Palette

| Rôle | HEX | Usage |
|---|---|---|
| Fond principal | `#F7F2E8` (ivoire sable) | Body, cartes |
| Surface | `#FFFDF7` | Cartes, feuilles |
| Encre | `#16241F` | Texte principal |
| Encre douce | `#4C5F58` | Texte secondaire |
| Lagon profond | `#0B3B3C` | Hero scrim, sections fortes |
| Turquoise | `#17A398` | Accents, liens |
| Or premium | `#C9971F` | CTA primaire, chiffres clés |
| Or clair | `#FFD884` | Survol, halo |
| Sable | `#C9A86A` | Filets, badges secondaires |
| Sargasse | `#7A5C14` | Couleur « donnée sargasse » |
| **Propre** | `#22C55E` | Statut (inchangé) |
| **Modéré** | `#B87A00` | Statut (unifié) |
| **À éviter** | `#E8522A` | Statut (inchangé) |

### 9.2 Typographie (sans nouvelle police — contrainte budget)

- **Anton** : titres en capitales, `letter-spacing .01em`, corps 28-56 px desktop / 22-32 px mobile.
- **Bricolage Grotesque** : corps 16-18 px, `line-height 1.5`.
- **JetBrains Mono** : horodatages, prix, scores (chiffres alignés).

### 9.3 Boutons & formes

- CTA primaire : fond `#C9971F`, texte `#16241F`, `height 48px`, `border-radius 999px`, ombre douce `0 6px 20px rgba(201,151,31,.28)`, état focus visible 2 px `#0B3B3C`.
- CTA secondaire : fond transparent, bordure 1,5 px `#0B3B3C`.
- Cartes : `radius 18px`, fond `#FFFDF7`, ombre `0 1px 2px rgba(22,36,31,.06), 0 12px 32px rgba(22,36,31,.08)`.
- Réutilise `RAD` et `SPRING` existants (pas de nouvelle échelle).

### 9.4 Hero

Photo plein cadre (plage réelle, golden-hour), scrim dégradé bas (#0B3B3C → transparent), **une** ligne de titre Anton, **un** sous-titre d'une phrase, **un** CTA « Voir ma plage », et **un** chip verdict discret en haut à droite.

### 9.5 Mobile / desktop

- Mobile : photo 60 vh, CTA fixe bas, safe-area respectée (`viewport-fit=cover` déjà en place).
- Desktop : hero 78 vh avec photo + colonne droite « verdict du jour » (carte flottante), grille de plages en 3 colonnes.

### 9.6 Avantages / inconvénients

**Avantages** : actif photo existant (747 fichiers) ; aligné sur l'intention touristique ; contraste fort avec les concurrents « outils » ; montée en gamme perçue immédiate ; fonctionne bien en mobile plein écran.
**Inconvénients** : le fond ivoire **dégrade** la lisibilité des cartes de données denses (heatmaps) ; rapproche du style « site d'hôtel » donc banalise le différentiel ; coût de sélection/compression des photos à arbitrer ; l'émotion ne prouve rien si la donnée est en panne (W1 non réglé).

### 9.7 Impact estimé — HYPOTHÈSE

Engagement (scroll, clic fiche) vraisemblablement supérieur à l'état actuel. **Aucun chiffre.** Confiance perçue dépendante de la résolution de W1/W5.

---

## 10. Direction B — « CARIBBEAN INTELLIGENCE » (l'instrument)

> **Promesse** : « La vérité sur l'eau, plage par plage, avec l'heure de la mesure. » La donnée avant l'émotion. Référence : Ventusky + Sargasso Check.

### 10.1 Palette

| Rôle | HEX | Usage |
|---|---|---|
| Fond | `#0B2230` (déjà dans `SCENE_TOKENS.golden.sky[0]`) | Body, carte |
| Surface | `#0F2C3B` | Cartes |
| Surface élevée | `#15384A` | Modales, feuilles |
| Filet | `#1D4453` | Séparateurs 1 px |
| Encre | `#EAF2F4` | Texte principal |
| Encre douce | `#9DB4BC` | Texte secondaire |
| Teal actif | `#1EC8B0` | Accent, états « scan » |
| Or donnée | `#C9971F` | Scores, provenance |
| Or clair | `#FFC72C` | Chiffres clés |
| **Propre** | `#22C55E` | Statut |
| **Modéré** | `#B87A00` | Statut (unifié) |
| **À éviter** | `#E8522A` | Statut |
| Alerte fond | `rgba(232,82,42,.14)` | Fonds d'état |

### 10.2 Typographie

- **JetBrains Mono** pour tout chiffre, horodatage, distance, score (`font-variant-numeric: tabular-nums`).
- **Anton** pour les titres de section et le verdict ( capitales, contraste max).
- **Bricolage Grotesque** pour le corps, 16-17 px.

### 10.3 Boutons & formes

- CTA primaire : fond `#FFC72C`, texte `#08251F`, `radius 999`, focus `#1EC8B0` 2 px.
- Bouton secondaire : bordure `#1D4453`, texte `#EAF2F4`.
- Cartes : fond `#0F2C3B`, filet `#1D4453`, `radius 16`.
- **Barre de provenance** (composant signature) : ligne unique en haut de chaque écran de verdict — icône satellite `#C9971F` + « Source · Satellite · heure UTC · retard ».

### 10.4 Hero

Carte plein écran navy + **une carte verdict flottante** (plage, statut, score 0-100, heure) + barre de provenance + barre de couches verticale (plages, hôtels, courants). Pas de photo obligatoire : la **carte est** le hero.

### 10.5 Mobile / desktop

- Mobile : carte plein écran, carte verdict en bottom-sheet (ressort `SPRING.sheet` existant), onglets « Aujourd'hui / Demain / 7 jours ».
- Desktop : carte 70 % + rail droit de verdict (7 facteurs dépliables), barre de provenance persistante en en-tête.

### 10.6 Avantages / inconvénients

**Avantages** : crédibilité maximale sur une donnée scientifique ; se distingue radicalement des sites d'hôtels ; la provenance devient un argument de vente ; compatible avec les tokens existants (`golden`/`night`) donc **coût de refonte le plus faible** ; la carte plein écran est le format naturel du mobile.
**Inconvénients** : froid pour un public vacances ; **lisibilité en plein soleil** à travailler (contraste, taille) ; demande une vrai discipline de densité (risque de surcharge) ; moins « désirable » en partage sociale.

### 10.7 Impact estimé — HYPOTHÈSE

Meilleure confiance perçue sur la donnée, donc meilleure efficacité du paywall ; engagement émotionnel plus faible que A. À trancher par test A/B (H-CRO-1/2).

---

## 11. Direction C — « BEACH LIFESTYLE » (le copain qui sait)

> **Promesse** : « La plage qu'il vous faut aujourd'hui. » léger, partageable, souriant — sans jamais devenir enfantin (le code porte déjà cette interdiction).

### 11.1 Palette

| Rôle | HEX | Usage |
|---|---|---|
| Fond | `#FFFFFF` | Body |
| Ciel | `#BEE9F2` | Hero, dégradés |
| Soleil | `#FFF3D6` | Fonds chauds |
| Corail | `#FF6B4A` | CTA primaire |
| Aqua | `#14B8C4` | Accents secondaires |
| Or | `#FFC72C` | Badges, stickers |
| Encre | `#0F2B33` | Texte |
| **Propre** | `#22C55E` | Statut |
| **Modéré** | `#B87A00` | Statut (unifié) |
| **À éviter** | `#E8522A` | Statut |

### 11.2 Typographie & formes

- **Anton** très grand (32-64 px) + emojis des statuts déjà présents (`😎 😐 🚫`) ; **Bricolage** pour le corps.
- Rayons généreux (`RAD.xl` / `pill`), cartes « sticker » à bordure 2 px, micro-rotations `-1deg/1deg`.

### 11.3 Composants signature

- **Carte de partage** (existante) promue en bouton permanent.
- **Compteur réel** : « X plages propres aujourd'hui sur votre île » (chiffre calculé depuis la donnée, **jamais décoratif**).
- **Série quotidienne** : « 7 jours de veille » (badge de retour, non monétisé).
- **« Plan du jour »** : itinéraire de 2-3 plages propres, généré depuis la donnée.

### 11.4 Hero

Dégradé ciel (`#BEE9F2 → #FFF3D6`), titre Anton énorme, **une** carte de partage réelle affichée en maquette (effet Seaweed Radar : montrer le livrable).

### 11.5 Mobile / desktop

- Mobile : vertical, stickers, partage en premier geste, « Plan du jour » en carte collante.
- Desktop : deux colonnes (plan du jour + mur de cartes de partage).

### 11.6 Avantages / inconvénients

**Avantages** : potentiel viral le plus élevé (le partage est déjà codé) ; ton chaleureux adapté aux vacances ; différenciation par la personnalité ; faible coût (réutilise l'existant).
**Inconvénients** : **risque majeur** de tomber dans le rejet « enfantin » déjà identifié dans le code ; confiance plus faible pour le B2B hôtelier ; le blanc pur fatigue en plein soleil ; un style « fun » vieillit plus vite.

### 11.7 Impact estimé — HYPOTHÈSE

Meilleur taux de partage, rétention supérieure, revenu par utilisateur incertain. **Aucun chiffre.**

---

## 12. Direction recommandée (RECOMMANDATION)

**Recommandation : direction B « CARIBBEAN INTELLIGENCE » comme châssis, avec deux greffons documentés.**

| Greffon | Source | Justification | Coût |
|---|---|---|---|
| **Hero photo réelle + cartes plages photo** | Direction A | Nous possédons déjà 747 fichiers image et des photos par plage inexploitées ; l'envie est un levier d'entrée, pas un argument de données | Faible (compression + `<picture>`) |
| **Partage + « plan du jour »** | Direction C | Le partage est codé ; c'est le seul canal d'acquisition qui ne coûte rien en budget JS | Faible |

**Pourquoi B et non A.** Le produit vend une **décision** (« je me baigne ou pas »), pas un rêve. Sur une décision, la crédibilité bat l'émotion : c'est exactement le choix de Sargasso Check et de Ventusky, qui sont les références où la confiance se lit en 3 secondes. A laisse le produit comparé aux sites d'hôtels — une comparaison que nous ne gagnerons pas sur la photographie, et que nous n'avons pas besoin de gagner.

**Pourquoi B et non C.** Le produit a un segment B2B (offre Pro 79 €/mois, badge hôtel). Un registre « fun » fragilise ce segment et réintroduit le risque « enfantin » que la base de code elle-même a pris soin d'exclure. C reste **un levier d'acquisition** (le partage) et non **une identité**.

**Pourquoi B est le choix le moins risqué.** Ses couleurs (`#0B2230`, `#155A5A`, `#C97E3A`, `#F2B05E`) sont **déjà** dans `SCENE_TOKENS.golden` et déjà émises en variables CSS `--sg-*` consommées par les 136 pages SEO. La refonte se fait donc **au niveau des tokens et de quelques composants**, sans réécriture, et sans enfreindre le budget gzip.

**Règles dures de la direction retenue (RECOMMANDATION)**

1. **Trois familles de polices, pas une de plus** (Anton, Bricolage Grotesque, JetBrains Mono) — protection du budget 210 KiB.
2. **Aucune dépendance externe nouvelle** sans justification écrite et mesure du budget avant/après.
3. **La provenance est obligatoire** sur tout écran affichant un verdict (source, satellite, heure, retard).
4. **Le verdict n'est jamais une condamnation** : toujours accompagné d'une alternative (« 3 plages propres à moins de 20 min »).
5. **Jamais la couleur seule** pour un statut (déjà en place, à conserver).
6. **Contraste ≥ 4,5:1** pour tout texte, y compris en thème sombre, et test en plein soleil.
7. **Un seul statut ambre** : `#B87A00` partout (corrige W2).
8. **Aucun chiffre décoratif** : tout nombre affiché vient de la donnée.

---

---

## 13. Architecture UX cible et wireframes

### 13.1 Arborescence cible (RECOMMANDATION — aucune URL existante supprimée)

```
/                        Entrée : promesse + verdict du jour (région détectée) + photo
  ├─ /sargasses-aujourdhui/   Liste régionale : toutes les plages, tri par verdict
  ├─ /sargasses-pres-de-moi/  Géoloc → plages à < 20 min
  ├─ /plage/<slug>/           Fiche plage : verdict, photo, 7 facteurs, heure satellite
  ├─ /previsions/             Demain / 7 jours (paywall)
  ├─ /premium/                Paywall (3 passes) — inchangé en prix
  ├─ /for-hotels/             Porte B2B (offre Pro) — entrée dédiée, jamais en concurrence
  ├─ /fiabilite/              Comment ça marche + provenance + limites (confiance)
  ├─ /a-propos/               Le projet, la méthode, l'équipe
  └─ [en] / [es] …            Miroirs (hreflang existant)
```

Principe : **une seule offre visible par persona**, **un seul CTA par écran**, **la vérité sur la donnée toujours à un coup d'œil**.

### 13.2 Wireframe — Entrée (desktop)

```
┌──────────────────────────────────────────────────────────────────────┐
│ SARGASSES                 Région ▾   EN/ES   [Vous gérez un hôtel ?] │  ← header discret, B2B en retrait
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│   [ PHOTO PLEIN CADRE — PLAGE RÉELLE, GOLDEN-HOUR ]                  │
│                                                                      │
│   MARTINIQUE, CE MARDI                                    ┌────────┐ │
│   ══════════════                                          │ 😎     │ │
│   12 plages propres                                       │ PROPRE │ │
│   3 à éviter                                              │ 8.4/10 │ │
│                                                           │ 12:00  │ │
│   « Le verdict du jour est gratuit. »                     │ UTC    │ │
│                                                           └────────┘ │
│   [ VOIR MA PLAGE ]   [ Les 12 plages propres → ]        provenance │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
   Règle : AUCUNE carte de fraîcheur en premier écran. Badge discret dans la carte verdict.
   Règle : un seul CTA primaire ; un seul lien secondaire.
```

### 13.3 Wireframe — Entrée (mobile)

```
┌─────────────────────────┐
│ SARGASSES        Région ▾│
├─────────────────────────┤
│ ████████████████████████ │
│ ██ PHOTO 55vh + scrim ██ │
│ ████████████████████████ │
│                         │
│ MARTINIQUE, CE MARDI    │
│ 12 plages propres       │
│ ┌─────────────────────┐ │
│ │ 😎 PROPRE  8.4/10   │ │  ← carte verdict, ombre, radius 16
│ │ Mesuré 12:00 UTC    │ │
│ └─────────────────────┘ │
│ [ VOIR MA PLAGE ]       │
│ [ Les 12 plages → ]     │
├─────────────────────────┤
│ ▸ Carte   ▸ Aujourd'hui ▸│  ← bottom nav 3 onglets, safe-area
└─────────────────────────┘
```

### 13.4 Wireframe — Carte / liste régionale

```
┌───────────────────────────────────────────────────────────┐
│ ◀ Retour    MARTINIQUE                    [Aujourd'hui ▾] │
├───────────────────────────────────────────────────────────┤
│ [TOUTES] [PROPRES 12] [MODÉRÉ 3] [À ÉVITER 3]            │  ← filtres = verdict (défaut : TOUTES)
├───────────────────────────────┬───────────────────────────┤
│                               │  CARTE PLEIN ÉCRAN        │
│  ┌─────────────────────────┐  │  (navy #0B2230)           │
│  │ 📷 PLAGE DES SALINES    │  │                           │
│  │ 😎 PROPRE · 12:00 UTC   │  │   ●   ●  ●   ●            │
│  │ 8.4/10   1,2 km         │  │   ●   ●  ●   ●            │
│  └─────────────────────────┘  │                           │
│  ┌─────────────────────────┐  │  [couches] [ma position]  │
│  │ 📷 GRANDE ANSE          │  │                           │
│  │ 😐 PRUDENCE · 12:00 UTC │  │                           │
│  │ 5.1/10   3,4 km         │  │                           │
│  └─────────────────────────┘  │                           │
│           …                   │                           │
├───────────────────────────────┴───────────────────────────┤
│  ⌖ satellite 28/11 12:00 UTC · retard 6 h · Copernicus    │  ← barre de provenance
└───────────────────────────────────────────────────────────┘
```

### 13.5 Wireframe — Fiche plage (mobile)

```
┌─────────────────────────┐
│ ◀  📷 PLAGE DES SALINES │  ← photo réelle en hero 40vh
│    Sainte-Anne · 1,2 km │
├─────────────────────────┤
│ ┌─────────────────────┐ │
│ │ 😎 PROPRE   8.4/10  │ │  ← gros, 1 seul regard
│ │ Mesuré 12:00 UTC    │ │
│ │ Baillez-y 💡        │ │
│ └─────────────────────┘ │
│ ▾ Pourquoi ce score ?(7)│  ← facteurs dépliables
│   Sargasse          2/10│  ████░░░░░░
│   Vagues           4/10 │  █████░░░░░
│   Vent             3/10 │  ███░░░░░░░
│   …                        │
│ ─────────────────────── │
│ 📅 Demain  😐 5,1/10    │  ← aperçu, puis paywall
│ 🔓 Les 6 jours suivants │
│    avec le pass 14,99 € │  ← 0,50 €/jour, sans renouvellement
│ [ DÉBLOQUER 14,99 € ]   │
│ ─────────────────────── │
│ 🔗 Partager ma journée  │  ← carte spoiler-free
├─────────────────────────┤
│ ⌖ 28/11 12:00 UTC · Copernicus/ERDDAP · retard 6 h        │
└─────────────────────────┘
```

### 13.6 Wireframe — Paywall (les 3 passes, prix inchangés)

```
┌─────────────────────────────────┐
│ ✕  DÉBLOQUER LES PRÉVISIONS    │
├─────────────────────────────────┤
│ Le verdict du jour est gratuit. │
│ Les jours suivants, toutes les  │
│ plages de votre itinéraire.     │
│                                 │
│ ┌───────────┐ ┌───────────┐ ┌───────────┐
│ │ 7 jours   │ │ 30 JOURS  │ │ 210 jours │
│ │ 7,99 €    │ │ 14,99 € ★ │ │ 24,99 €   │
│ │ 1,14 €/j  │ │ 0,50 €/j  │ │ 0,12 €/j  │
│ └───────────┘ └───────────┘ └───────────┘
│                                 │
│ • Paiement unique               │
│ • Aucun renouvellement          │
│ • Remboursement 14 j ›          │
│                                 │
│ [ PAYER 14,99 € ]               │
│  🔒 Stripe Link (aligné code)   │  ← étiquette = réalité (F-P3-05)
│                                 │
│ 💼 Vous gérez un hôtel ? ›      │
└─────────────────────────────────┘
   ⚠️ La ligne « aucun renouvellement » n'est affichable QU'APRÈS
      tranche propriétaire sur l'abonnement 4,99 €/mois (F-P5-04).
```

---

## 14. Design system et bibliothèque de composants React

### 14.1 Tokens à créer / compléter (RÉSUMÉ opérationnel)

Tout est exprimé pour vivre dans `SCENE_TOKENS` / `--sg-*` (déjà partagés app + pages SEO) :

| Catégorie | Tokens | Valeurs |
|---|---|---|
| Couleur fond | `bg`, `surface`, `surface-2` | `#0B2230`, `#0F2C3B`, `#15384A` |
| Filet | `border` | `#1D4453` |
| Encre | `ink`, `ink-2` | `#EAF2F4`, `#9DB4BC` |
| Accent | `accent`, `accent-strong` | `#1EC8B0`, `#FFC72C` |
| Or donnée | `data` | `#C9971F` |
| Statut | `status-clean/moderate/avoid` | `#22C55E`, **`#B87A00` (unique)**, `#E8522A` |
| Rayon | existants `RAD` | 10/14/16/18/999 — **ne pas en ajouter** |
| Ressort | existants `SPRING` | `pop`, `snap`, `sheet` |
| Taille | `text-hero/h1/h2/body/caption/mono` | 56/40/28/16-17/13/mono 14-20 |
| Espacement | échelle 4 pt | 4, 8, 12, 16, 24, 32, 48 |
| A11y | `focus-ring` | 2 px `#1EC8B0`, offset 2 |

### 14.2 Composants à créer ou améliorer (liste priorisée)

| # | Composant | État | Rôle | Priorité |
|---|---|---|---|---|
| C1 | `<ProvenanceBar />` | **à créer** | Source + satellite + heure UTC + retard, en une ligne | **P0** |
| C2 | `<VerdictCard />` | à créer (factoriser `verdictMeta`) | Statut + score 0-100 + heure + action | **P0** |
| C3 | `<StatusChip />` | à créer | 3 statuts, texte+couleur+forme+emoji | **P0** |
| C4 | `<ScoreDial />` | existant (`SG_BLOB_*`) | Score 0-100 réutilisable (fiche, liste, partage) | P1 |
| C5 | `<FreshnessBadge />` | **à créer** | Remplace la carte de panne : « Donnée du jour » / « Donnée d'hier » / « En attente » | **P0** |
| C6 | `<BeachCard />` | à créer | Photo réelle + nom + statut + score + distance | **P0** |
| C7 | `<NearbyAlternative />` | **à créer** | « 3 plages propres à moins de 20 min » | **P0** |
| C8 | `<FactorBreakdown />` | à créer | Les 7 facteurs en barres + phrase explicative | P1 |
| C9 | `<PassPaywall />` | existant (`PremiumModal`) | Réordonner selon §8.2 ; aligner prestataire (F-P3-05) | **P0 (léger)** |
| C10 | `<ShareBeachCard />` | existant | Promouvoir en CTA permanent + ajouter un paramètre de suivi | P1 |
| C11 | `<PlanOfDay />` | **à créer** | Itinéraire de 2-3 plages propres (le viral doux) | P2 |
| C12 | `<LayerSwitcher />` | à créer | Couches carte (plages / hôtels / courants / météo) | P1 |
| C13 | `<B2BDoorBadge />` | existant | Rendre discret mais présent (`/for-hotels/`), jamais en concurrence avec le CTA B2C | P1 |
| C14 | `<OnboardingValue />` | existant (4 slides) | Réduire à 1 écran de valeur + onboarding contextuel | P1 |

**Règle d'implémentation** : aucun composant n'introduit de dépendance externe ; les photos passent par `<picture>` + AVIF/WebP déjà produits (747 fichiers en stock) ; les surfaces animées restent dans `SPRING`.

### 14.3 Accessibilité — checklist à verrouiller en CI visuelle

- Contraste ≥ 4,5:1 (texte) et ≥ 3:1 (composants) sur **les deux** fonds (`#0B2230`, `#FFFDF7`).
- Statut **jamais** par la couleur seule (déjà respecté : à étendre aux graphiques).
- Cible tactile ≥ 44×44 px ; espacement ≥ 8 px.
- Focus visible sur tous les interactifs (`#1EC8B0`, 2 px).
- `prefers-reduced-motion` : neutraliser `SPRING` et animations de carte.
- Nav clavier complète sur la carte et la bottom-sheet.

---

## 15. Roadmap P0/P1/P2, effort et KPIs

### 15.1 P0 — « La confiance d'abord » (RECOMMANDATION)

| Lot | Contenu | Effort (j/h) | Dépend de |
|---|---|---|---|
| P0-1 | **Trancher F-P5-04** (abonnement 4,99 €/mois : activer proprement ou retirer) | 0,5 (décision propriétaire + correctif zone paiement) | **Autorisation propriétaire** |
| P0-2 | **Aligner l'étiquette prestataire** (F-P3-05) | 0,25 | P0-1 |
| P0-3 | **Unifier l'ambre MODÉRÉ** sur `#B87A00` (W2) | 0,25 | — |
| P0-4 | **Retirer la carte « MESURE SATELLITE » de l'entrée** → `<FreshnessBadge/>` (W1) | 1 | — |
| P0-5 | **`<VerdictCard/>` + `<StatusChip/>`** factorisés et déployés (C2, C3) | 1,5 | P0-3 |
| P0-6 | **`<ProvenanceBar/>`** sur entrée / fiche / carte (C1) | 1 | — |
| P0-7 | **Une seule offre visible par persona** à l'entrée (W4) | 1 | P0-1 |
| P0-8 | **Baseline d'instrumentation** (événements §15.3) | 1 | — |
| P0-9 | Tests visuels + contrôle budget gzip | 0,5 | tous |
| | **Sous-total P0** | **7 - 7,5 j** | |

### 15.2 P1 — « Le produit premium »

| Lot | Contenu | Effort |
|---|---|---|
| P1-1 | `<BeachCard/>` avec **photo réelle** (compression, `<picture>`, lazy) (C6) | 2,5 |
| P1-2 | Fiche plage : `<FactorBreakdown/>` + heure de passage satellite (C8) | 2 |
| P1-3 | `<NearbyAlternative/>` — l'anti-condamnation (C7) | 1,5 |
| P1-4 | Paywall réordonné (§8.2), prix/jour, remboursement, prestataire réel (C9) | 2 |
| P1-5 | Carte : `<LayerSwitcher/>` + tri par verdict (C12) | 3 |
| P1-6 | Réduction de l'onboarding à 1 écran + contextuel (C14) | 1,5 |
| P1-7 | Porte B2B `/for-hotels/` visible mais en retrait (C13) | 1 |
| P1-8 | Thème sombre + contraste + tests plein soleil + `prefers-reduced-motion` | 2 |
| | **Sous-total P1** | **15,5 - 16,5 j** | |

### 15.3 P2 — « L'acquisition et la récurrence »

| Lot | Contenu | Effet visé | Effort |
|---|---|---|---|
| P2-1 | `<ShareBeachCard/>` comme CTA permanent + paramètre de suivi (C10) | Acquisition | 2 |
| P2-2 | `<PlanOfDay/>` (itinéraire du jour) (C11) | Récurrence, valeur perçue | 3 |
| P2-3 | Page `/fiabilite/` enrichie (méthode, limites, provenance) | Confiance, SEO | 2 |
| P2-4 | Série « N jours de veille » (badge de retour, non monétisé) | Rétention | 1 |
| P2-5 | A/B sur 3 hypothèses (§8.4) avec instrumentation | Décision data | 2 |
| | **Sous-total P2** | | **10 j** |

**Total : ~32,5 à 34 j-h (estimation HYPOTHÈSE, hors revue, hors QA mobile réelle sur device).**

### 15.4 Garde-fous de livraison (à chaque PR)

1. `node scripts/check-bundle-budget.cjs` → **≤ 215 040 octets gzip** (marge actuelle : 73 octets).
2. Aucune dépendance npm nouvelle sans note de justification + mesure delta.
3. Tests unitaires existants verts (parité des prix incluse).
4. Aucune modification de prix / secret / config prod / CSP.
5. Capture avant/après desktop + mobile jointe à la PR.

### 15.5 KPIs à instrumenter (RECOMMANDATION — aucun baseline connue)

| KPI | Définition | Pourquoi |
|---|---|---|
| **Taux d'entrée** | vues avec ≥ 1 clic sortant / vues d'entrée | Mesure H-CRO-1 (retrait de la carte de panne) |
| **Taux de consultation fiche** | vues fiche / vues entrée | Qualité de l'architecture |
| **Taux de verdict compris** | clic « Pourquoi ce score ? » / vues fiche | Confiance, transparence |
| **Taux d'usageAlternative** | clics `<NearbyAlternative/>` / verdicts « À ÉVITER » | H-CRO-3 |
| **Taux vue paywall** | vues paywall / vues fiche | Frottement d'achat |
| **Taux de conversion pass** | achats / vues paywall | KPI business principal |
| **Répartition des durées** | % 7 j / 30 j / 210 j | H-CRO-4 (effet du prix/jour) |
| **Taux de part par fiche** | partages / vues fiche | Canal d'acquisition |
| **Exposition à la donnée périmée** | vues avec badge « En attente » / total | Pilote la promesse de fraîcheur |
| **Taux de retour J+1 / J+7** | cohorte | Rétention, valeur du pass |
| **Leads B2B** | formulaires `/for-hotels/` | Segment Pro |

Moyens déjà disponibles : Google Analytics (GTM présent dans la CSP) et Microsoft Clarity (scripts autorisés) — donc **aucune dépendance nouvelle** pour instrumenter.

---

## 16. Risques, décisions attendues, sources

### 16.1 Risques de cette refonte (HYPOTHÈSE)

| Risque | Probabilité | Mitigation |
|---|---|---|
| Budget gzip dépassé (73 o de marge) | Moyenne | Mesure à chaque PR ; aucune dépendance ; images hors bundle JS |
| Régression SEO (136 pages, hreflang) | Faible si tokens préservés | Changements limités aux tokens + composants ; URLs inchangées |
| Réjection « enfantin » si dérive vers C | Faible (règle dure §12) | Revue obligatoire contre la règle 8 |
| Refonte d'écrans paywall avant tranche F-P5-04 | **Élevée** | **Séquence imposée : P0-1 avant P0-7 et P1-4** |
| Lisibilité du thème sombre en plein soleil | Moyenne | P1-8 dédié |

### 16.2 Décisions attendues du propriétaire (aucune action possible sans elles)

1. **F-P5-04** : l'abonnement 4,99 €/mois est-il (a) activé avec un lien de paiement valide, ou (b) retiré de l'affichage ? *(bloque P0-1, P0-7, P1-4)*
2. **F-P3-05** : l'étiquette « 🔒 Mollie » doit-elle refléter `stripe_link` ? *(bloque P0-2)*
3. **F-01 / F-02** (findings antérieurs zone paiement) : même zone, même prudence.
4. **Séquence des PRs** : ce document ne code rien ; sa mise en œuvre fera l'objet de PRs dédiées, une par lot, avec revue.
5. **Validation des 3 hypothèses de test** avant tout A/B.

### 16.3 Journal de recherche (daté 2026-11-29)

| Heure | Action | Résultat |
|---|---|---|
| — | FETCH `sargasses-martinique.com` | Entrée LIVE : carte « MESURE SATELLITE », « Donnée satellite non actualisée », offres Pro/Voyageur |
| — | FETCH + capture `sargazowatch.com` | 170+ cams, 250+ plages, USF/NOAA, « Where to swim today » |
| — | FETCH + capture `seaweedradar.com` | 399 plages, 19,99 $/9,99 $/4,99 $, Gumroad, e-mail 7 h, retard 1-2 j |
| — | FETCH + capture `sargassum-check.com/en/` | 974 hôtels / 52 destinations, AFAI, 5 statuts, 305 plages, page agents de voyage |
| — | FETCH + capture `shorewatch.net` | Signalements communautaires crédités → score 1-5, « Cleanest right now » |
| — | FETCH `surfline.com` | Média + abonnement premium, éditorial continu |
| — | FETCH + capture `ventusky.com` | Carte multi-couches animée, Premium en entête |
| — | FETCH `aman.com/resorts/amanyara` | Resort luxe : photo plein cadre, prose éditoriale, « Check availability », 8 langues |
| — | DDG `html.duckduckgo.com` | Pistes : sargassummonitoring.com (44 pays), sargassumreport.com, sargassum.today, sargolico.app, sargatrack.com, bookedandbarefoot.com |
| — | Lecture code `SCENE_TOKENS`, `TY`, `RAD`, `SPRING`, `VEILLEUR_MOOD`, `verdictMeta`, `pricing.js`, `index.html` | Tokens, polices OFL auto-hébergées, 3 familles ; offre 3 passes ; « AUCUN abonnement » dans la source de vérité |
| — | Inventaire `public/` | 747 images ≈ 72 Mo, 8 vidéos, 136 OG, photos `public/beaches/*.jpg` |
| — | `node scripts/check-bundle-budget.cjs` | 214 967 / 215 040 octets gzip (marge 73 o) |

### 16.4 Sources externes (toutes consultées le 2026-11-29)

1. `https://sargazowatch.com/`
2. `https://www.seaweedradar.com/`
3. `https://sargassum-check.com/en/`
4. `https://shorewatch.net/`
5. `https://www.surfline.com/`
6. `https://www.ventusky.com/`
7. `https://www.aman.com/resorts/amanyara`
8. `https://sargasses-martinique.com/`
9. `https://html.duckduckgo.com/html/?q=sargassum+beach+forecast` (moteur de repérage)

### 16.5 Limites de ce document (à relire avant toute décision)

- Aucune donnée d'analytics réelle consultée → tous les impacts chiffrés sont absents par conception.
- Aucun test utilisateur réalisé → les personas et JTBD sont des hypothèses de travail.
- `seaweedfree.com` (rendu JS) non analysé finement.
- Les prix et fonctionnalités concurrents sont ceux publiés le 2026-11-29 : ils peuvent évoluer.
- Ce document **ne code rien** et **ne déploie rien** : il prépare des PRs qui seront soumises à validation.

---

*Fin du document — 16 sections. Rédigé le 2026-11-29 dans le cadre de la mission DEEP RESEARCH SARGAGAME. Aucune action en zone paiement, aucun déploiement, aucun merge.*
