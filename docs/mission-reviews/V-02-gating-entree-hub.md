# V-02 — Gating de l'entrée du hub « Ma semaine » : peut-on l'ouvrir aux gratuits ?

| Champ | Valeur |
|---|---|
| Mission | SG-P1-002 (cycle FACTORY V3) — suite de V-01 |
| Question | Le chemin d'entrée du hub `WeekHub` peut-il être ouvert aux utilisateurs gratuits sans risque ? |
| Branche | `feat/cro-weekhub-price-20261129` (worktree `C:\worktrees\sargagame-cro-v01-weekhub-price`) |
| Mode | **lecture seule stricte** — 0 modification de fichier existant, 0 commit, 0 push, 0 déploiement, 0 serveur, 0 commande git |
| Livrable | ce fichier unique (`docs/mission-reviews/V-02-gating-entree-hub.md`) |
| Date | 2026-11-29 |

---

## Verdict (réponse courte)

**(b) Ouvrir l'entrée est SÛR À CONDITIONS PRÉCISES de gating.** Ni (a) « sûr tel quel », ni (c) « ne pas ouvrir ».

Trois preuves structurantes :

1. **Aucune fuite de donnée premium réelle.** La série J+2..J+6 mesurée est verrouillée côté serveur : `public/api/copernicus/forecast.php:61` renvoie 403 sans credential, `public/api/copernicus/_private/forecast-full.json` est en `Require all denied` + garde Worker 404 (`workers/sargagame/index.js:549-556`). Ouvrir l'entrée ne déverrouille rien de mesuré.
2. **Ce n'est pas sûr tel quel.** `showWhCta` (`src/WeekHub.jsx:205`) est la SEULE condition `isPremium` du hub : le contenu prévision (hero, « Où aller », ruban 6 jours, « Où ne pas aller » + plan B) rend **sans aucun test premium**. Un gratuit y verrait des jours J+2..J+5 **reportés par persistance** depuis J+1, cliquables, sans cadenas.
3. **Effet de bord immédiat.** La carte CTA du hub (avec le prix V-01) est aujourd'hui **inatteignable en prod** : `weekDigest` exige `mapPremium` = `isPremium` (`src/WorldMapView.jsx:1247`, `:235`). L'ouvrir aux gratuits rendrait le correctif V-01 enfin vivant.

Conditions détaillées au §5.

---

## 1. Inventaire des entrées + code exact de la pastille digest

### 1.1 Un seul chemin d'entrée, premium-only

| # | Entrée | Fichier:ligne | Condition de visibilité | Accessible gratuit ? |
|---|---|---|---|---|
| 1 | Pastille digest « Ta semaine » (résumé 1 ligne) | `src/WorldMapView.jsx:2177-2209` | `{weekDigest && !selected && ...}` (L2177) | **Non** — dépend de (2) |
| 2 | `weekDigest` non nul | `src/WorldMapView.jsx:1246-1281` | `if(mapDecideOff\|\|!mapPremium\|\|!beachList.length) return null` (L1247) | **Non** |
| 3 | `mapPremium` | `src/WorldMapView.jsx:235` | `!!isPremium && !mapForecastOff && wmDecisionAvailable` | **Non** — `isPremium` obligatoire |
| 4 | `showHub` (ouverture effective) | `src/WorldMapView.jsx:345` | `setShowHub(true)` uniquement au tap/clavier de la pastille (L2194-2195) | **Non** |
| 5 | Portail rendant `LazyWeekHub` | `src/WorldMapView.jsx:2426-2439` (lazy L20) | `showHub && !weekhubOff` | **Non** |

**Aucune autre entrée.** Scan `WeekHub` sur `src/` : seules occurrences hors `WeekHub.jsx` = `WorldMapView.jsx:20`/`:2428` + commentaires (`Sargasses_PROD.jsx:2326`, `WhatsNewJournal.jsx:10`, `WelcomePoste.jsx:7/19/24`). Aucun paramètre d'URL ne force l'ouverture (`?weekhub=1` n'existe pas), aucun onglet de nav, aucun deep-link.

### 1.2 Code exact de la pastille digest

Condition de rendu (une ligne) :

```
2177:  {weekDigest&&!selected&&(()=>{
```

Verrou amont (le digest lui-même est premium) :

```
235:   const mapPremium = !!isPremium && !mapForecastOff && wmDecisionAvailable
1246:  const weekDigest = useMemo(()=>{
1247:    if(mapDecideOff||!mapPremium||!beachList.length) return null
```

Comportement au tap (L2194-2195) — `role=button`, `tabIndex=0`, `aria-haspopup=dialog`, Entrée/Espace :

```
2194:  onClick={weekhubOff?undefined:()=>{setShowHub(true);try{track&&track("sg_weekhub_open_cta",{island})}catch(_){}}}
2195:  onKeyDown={weekhubOff?undefined:(e)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setShowHub(true);try{track&&track("sg_weekhub_open_cta",{island})}catch(_){}}}}
```

Props passées au hub (L2429-2435) : `lang, beachList, weekDigest, updatedAt, reliableHorizon={3}, pos=null, seasonOff, seasonOutlook, island, track, onPremium, isPremium, whctaOff, onClose, onSelectBeach, onPickDay, onPlannerOptin`.

### 1.3 Flags de rollback existants (aucun déploiement nécessaire)

| Flag | Ligne | Effet |
|---|---|---|
| `?weekhub=0` | `src/WorldMapView.jsx:342` | la pastille reste affichée mais **non cliquable** (L2191-2195 désactivées, chevron `›` masqué L2206) |
| `?weekhubseason=0` | `src/WorldMapView.jsx:343` | masque le seul BLOC 5 planner saisonnier |
| `?mapdecide=0` | `src/WorldMapView.jsx:267` | supprime `weekDigest` → la pastille disparaît totalement |
| `?mapforecast=0` | `src/WorldMapView.jsx:234` | coupe `mapPremium` → pastille disparue pour tous |
| `?whcta=0` | `src/WorldMapView.jsx:344` | masque la carte CTA premium **dans** le hub |
| `?forecastgate=0` | `src/Sargasses_PROD.jsx:3382` | rend le graphe prévision de la fiche aux non-premium (repli) |
| `?gating=0` | `src/Sargasses_PROD.jsx:2252` | n'appelle plus `forecast.php` (le front se contente du public) |

---

## 2. Ce que rend le hub pour `isPremium === false`

### 2.1 Une seule vraie condition premium dans tout le fichier

```
205:   const showWhCta = !!onPremium && !isPremium && !whctaOff
599:   {showWhCta && ( ... carte « Ton Veilleur personnel » + prix ... )}
```

Tout le reste rend **inconditionnellement** :

| Bloc | Lignes | Calcul | Test `isPremium` ? |
|---|---|---|---|
| Hero « coup sûr » | `src/WeekHub.jsx:463-494` (memo `:217-227`) | `weekDigest.safe` + `safe.days[]` | non |
| « Où aller » (top 3 plages propres) | `:497-526` (memo `:230-238`) | `beachList.filter(b=>b.days[activeDay]==="clean")` | non |
| Ruban 6 jours | `:528-555` (memo `:253-259`) | `beachList[].days[d]`, tier de confiance | non |
| « Où ne pas aller » + plan B | `:557-587` (memo `:242-250`) | `days[0]==="avoid"`, `firstHit`, plan B haversine | non |
| État calme (réassurance) | `:589-594` | — | non |
| Séparateur honnêteté | `:623-628` | — | non |
| Planner saisonnier | `:633-…` | `seasonOutlook`/climatologie | non (masqué par `seasonOff`) |
| **Carte CTA premium** | `:599-620` | — | **oui** (`showWhCta`, L205) |

### 2.2 Ce que le gratuit verrait réellement sur les jours J+2..J+5

La donnée affichée n'est **pas** la prévision mesurée premium — elle est **reportée par persistance** depuis J+1 :

1. Public JSON : 2 jours seulement par plage (`public/api/copernicus/sargassum.json` → `weekly.grande-anse.forecast` = 2 entrées : `Auj.` observation + `Dem.` tendance).
2. `fetchFullForecast()` renvoie `null` sans credential (`src/Sargasses_PROD.jsx:2256-2284`).
3. Le merge n'a lieu que si `fcFull` (`src/Sargasses_PROD.jsx:13048-13057`).
4. `padForecast(...,7)` complète ensuite la série en **reportant le dernier jour mesuré** (`src/Sargasses_PROD.jsx:13062-13069`, définition `:2663-2668` : afai réutilisé, statut dérivé, confiance ×0.78/jour plancher 8, `type:'horizon'`, `_persisted:true`).
5. `mapForecastByBeach` tronque à 6 jours (`src/Sargasses_PROD.jsx:12459`).
6. La carte recalcule `days[1..5]` avec un **second** report en cascade (`src/WorldMapView.jsx:511-518`, commentaire `:488-492`).

Conséquence UX précise : `REL = 3` (`src/WeekHub.jsx:145`) et `activeIsHorizon = activeDay>REL` (`:239`) → **J+2 et J+3 sont considérés « actionnables »** : les cartes « Où aller » sont cliquables (`:506`), les bascules J+2/J+3 affichent plan B (`:247`, `:573-579`). Or ces deux jours sont, pour un gratuit, la répulsion honnête de J+1 — visuellement identiques à la prévision réelle du premium, avec pour seule distinction la légende de confiance (`:552` : « plein = mesuré, demi = tendance, pointillé = horizon ») et la mention « Au-delà de J+3 : des pistes à reconfirmer » (`:504`, qui ne couvre donc pas J+2/J+3).

### 2.3 La donnée du digest est-elle déjà publique ailleurs ?

| Surface | État pour un gratuit | Preuve |
|---|---|---|
| JSON public `sargassum.json` | Verdict **J+0/J+1** par plage (levels, scores) — gratuit | `forecast.php:14` (« Le verdict (J0/J1, levels, scores) reste 100 % gratuit ») |
| Carte — pins | J+0 seulement ; jours futurs « ne sont LUS que par un Premium ayant déverrouillé le scrub » | `src/WorldMapView.jsx:488-492` |
| Carte — frise/bannières prévision | premium only | `src/WorldMapView.jsx:2213` (`mapPremium&&mapFriseOff&&day>=1`) |
| Fiche plage `/plages/<slug>/` — graphe | **aucune prévision** : early-return sur un CTA premium depuis le gate du 2026-11-27 | `src/Sargasses_PROD.jsx:3383-3397` (rollback `?forecastgate=0`, `:3382`) |
| **Agrégat digest** (« N plages propres samedi », coup sûr de la semaine, plan B) | **publié nulle part aujourd'hui** — il vit uniquement derrière la pastille premium | §1.1 |

Conclusion : l'agrégat n'est pas un secret — il est **entièrement calculable côté client depuis le J+0/J+1 public** (§2.2). Ce n'est donc pas un risque d'intégrité, c'est une **décision de valeur produit**. Réserve : le copy SEO public promet déjà « prévisions 7 jours » (`vite.config.js:569, 570, 584, 587, 590, 593, 594`) — l'écart d'attente existe déjà et deviendrait plus visible.

---

## 3. Ce que rend le hub pour `isPremium === true`

| Élément | État premium | Preuve |
|---|---|---|
| Carte CTA « Ton Veilleur personnel » | **absente** (`showWhCta` faux) | `src/WeekHub.jsx:205` |
| Hero / Où aller / ruban / Où ne pas aller / planner | identiques au gratuit, mais alimentés par la **vraie** série J+2..J+6 | `src/Sargasses_PROD.jsx:13050-13054` (merge `fcFull`) |
| Pastille digest + scrub 7j sur la carte | déverrouillés | `src/WorldMapView.jsx:235`, `:2213` |
| Preuve d'honnêteté (`track-record.json`) | fetch public, identique | `src/WeekHub.jsx:152-159` |
| Premium **sans** credential serveur (rare : pass local sans email) | même repli persistance que le gratuit, sans rien inventer | `src/Sargasses_PROD.jsx:13058-13069`, `:2663-2668` |
| Essai 24 h `sg_sample_until` | `isPremium=true` local, **sans** credential → pas de `fcFull` | `src/Sargasses_PROD.jsx:11748-11749` |

Point notable : **un utilisateur déjà traité comme premium peut aujourd'hui voir le hub avec la donnée dégradée** (essai 24 h, ou payeur sans `sg_email`). « Premium ≠ J+2-6 réelles » est donc déjà un état réel du produit — l'ouverture aux gratuits ne crée pas une classe d'états inédite, elle l'élargit.

---

## 4. Risque de fuite : gating client vs serveur

### 4.1 Le gating de la donnée réellement payante est serveur

| Assurance | Fichier:ligne |
|---|---|
| `forecast.php` renvoie 403 sans token widget HMAC (`?k=`) ni email à accès vérifié (payeur/pass/abo/comp) | `public/api/copernicus/forecast.php:37-41`, `:44-59`, `:61` |
| Fichier privé `_private/forecast-full.json` (7 jours/plage) | `:64-70`, protégé par `Require all denied` (`public/api/copernicus/_private/.htaccess`) |
| Garde Worker fail-closed : `/_private/`, dotfiles, `.php`, `.htaccess`, `.env` → 404 neutre | `workers/sargagame/index.js:549-556` |
| Test de non-régression de cette garde | `tests/unit/worker-private-guard.test.cjs:30-36` |
| Rate-limit + CORS allowlist sur l'endpoint | `forecast.php:19-27`, `:31` |
| Un email gratuit (inscription newsletter) reste gaté côté serveur — aucune fuite | `src/Sargasses_PROD.jsx:2274-2276` |
| Rollback d'appel de l'endpoint | `src/Sargasses_PROD.jsx:2252` (`?gating=0`) |

**Conclusion : ouvrir l'entrée du hub ne déverrouille aucune donnée J+2..J+6 mesurée.** La seule chose « offerte » serait la forme du produit (ruban 6 jours, agrégats) remplie de persistance — calculable hors ligne par quiconque depuis le JSON public.

### 4.2 `src/PremiumModal.jsx` est-il un paywall câblé ? Oui.

| Élément | Preuve |
|---|---|
| Chargé en lazy (hors first paint) | `src/Sargasses_PROD.jsx:7580` |
| Rendu à la demande | `src/Sargasses_PROD.jsx:14696` (`{showPremium&& ... <PremiumModal ...>}`) |
| Ouverture par `openPremium(src)` → `setShowPremium(true)` + 3 tracks | `src/Sargasses_PROD.jsx:13697-13705` |
| Props d'entrée réelles depuis `WorldMapView` | `src/Sargasses_PROD.jsx:14949` (`onPremium={openPremium} isPremium={isPremium}`) |
| Vrai chemin de paiement (Mollie/Stripe/PayPal, `PAYWALL_READY`, `PassStorefront`) | `src/PremiumModal.jsx:11-27`, `:2012`, cf. `docs/mission-reviews/REV-3-cro.md` |
| Relance après échec de paiement (custom event) + exit-nudge sobre | `src/Sargasses_PROD.jsx:13707-…`, `:14703-14715` |
| Source émise par le hub | `src/WeekHub.jsx:204` → `onPremium("weekhub_alert")` |

Nuance : `"weekhub_alert"` n'est **pas** dans `FORECAST_GATE_SRCS` (`src/Sargasses_PROD.jsx:13696`) → le capture-gate email n'intercepte pas, l'utilisateur va droit au paywall. C'est cohérent avec le fait que l'entrée hub est aujourd'hui premium-only (public déjà engagé).

### 4.3 Angle mort instrumentation

`sg_weekhub_open` est émis avec un payload vide (`src/WeekHub.jsx:180` : `track("sg_weekhub_open", {})`) et `sg_weekhub_open_cta` ne porte que `{island}` (`src/WorldMapView.jsx:2194`). **Aucun de ces événements ne distingue gratuit/premium.** Aujourd'hui c'est sans conséquence (seuls des premiums peuvent ouvrir le hub) ; si l'entrée est ouverte, un A/B serait **illisible** sans ajouter cette dimension.

---

## 5. Recommandation argumentée

### 5.1 Verdict : (b) ouvrir, sous conditions précises

- **(a) « sûr tel quel » est exclu** : les jours J+2/J+3 reportés par persistance seraient cliquables et sans cadenas, indiscernables au premier regard du produit premium (§2.2). Le hub est exactement la surface où le premium doit se voir — y compris dans ce qu'il ne donne pas.
- **(c) « ne pas ouvrir » est exclu aussi** : aucune fuite de donnée mesurée (§4.1), et le hub est conçu depuis l'origine comme surface de conversion (commentaire `src/WeekHub.jsx:199-203` : « WeekHub DÉMONTRE la prévision que le paywall vend »). Le garder fermé laisse le levier CRO n°1 du hub — et le correctif prix V-01 (`src/WeekHub.jsx:614-616`, verrou `tests/unit/weekhub-premium-price.test.cjs`) — **sans aucun effet en production**. Corroboration documentaire existante : `docs/mission-registry/SG-P1-002.md:102` (« Carte inatteignable en prod (chemin mort depuis `b6211883b`) »).

### 5.2 Conditions à respecter (précises, vérifiables)

| # | Condition | Ancrée sur |
|---|---|---|
| **C1** | Pour `isPremium===false`, les jours J+2..J+5 du hub doivent être **neutralisés ou cadenassés explicitement** : `days[2..5]=null` (ou cellules « à déverrouiller »), jamais le report de persistance. **Ne pas** s'appuyer sur la seule légende de confiance (`src/WeekHub.jsx:552`) ni sur la mention J+3 (`:504`), qui ne couvrent pas J+2/J+3 actionnables (`:239`, `:506`, `:247`). | `src/WeekHub.jsx:239/247/506/552` ; motif existant dans le repo : barres cadenas neutres `_loading` de `src/Sargasses_PROD.jsx:3410-3419` |
| **C2** | Un seul flag dédié à l'ouverture (doctrine « pas de flag = pas de merge ») ; `?weekhub=0` (L342) reste le rollback instantané, `?mapdecide=0` (L267) la coupure totale de la pastille. | `src/WorldMapView.jsx:267/342` |
| **C3** | Le CTA premium doit rester **la porte unique et sobre**, porter le prix dérivé de `src/lib/pricing.js` (déjà fait, V-01) et nommer explicitement le contenu payant (libellé « alerte premium » — constat REV-3 W1). | `src/WeekHub.jsx:205/599-620` ; `docs/mission-reviews/REV-3-cro.md:22` |
| **C4** | Instrumenter **avant** ouverture : ajouter `premium:isPremium` à `sg_weekhub_open` (payload vide aujourd'hui) et `sg_weekhub_open_cta`. Sans ça, aucune lecture d'A/B ni de conversion hub→paywall pour les gratuits. | `src/WeekHub.jsx:180` ; `src/WorldMapView.jsx:2194` |
| **C5** | Décider explicitement le sort des **essais 24 h** (`sg_sample_until`) : traités premium (`src/Sargasses_PROD.jsx:11748-11749`) mais sans credential serveur → ils verraient le hub **dégradé** tout en étant privés de CTA. Définir s'ils basculent en « contenu gratuit + CTA » ou gardent le hub complet. | `src/Sargasses_PROD.jsx:11739-11751` |
| **C6** | Garder la **porte serveur fermée** : `forecast.php` (403), `_private` (deny + garde Worker), et le test `worker-private-guard`. L'ouverture de l'entrée ne doit jamais s'accompagner d'un assouplissement de ces gardes. | `forecast.php:61` ; `_private/.htaccess` ; `workers/sargagame/index.js:549-556` ; `tests/unit/worker-private-guard.test.cjs` |
| **C7** | Trancher l'écart d'attente SEO : les pages publiques promettent « prévisions 7 jours » alors que le gratuit n'en voit aucune (§2.3). Ouvrir le hub sans traiter ce point augmente le risque de déception au point de conversion. | `vite.config.js:569/570/584/587/590/593/594` |

### 5.3 Ce qui ferait basculer le verdict

- Vers **(a) sûr tel quel** : si le hub est rendu aux gratuits **avec les J+2..J+5 cadenassés/neutralisés** (C1) — alors il ne reste qu'une surface de démonstration honnête, sans fuite ni surpromesse.
- Vers **(c) ne pas ouvrir** : si la décision fondateur est que le hub reste **l'expérience exclusive du premium** (le « waouh » qui retire les cadenas, `src/WorldMapView.jsx:230-233`). Dans ce cas, ne pas ouvrir, et corriger autrement le problème V-01 : exposer le prix sur une surface réellement atteignable par les gratuits.

---

## 6. Méthode et limites de la preuve

- Lecture seule stricte : aucun fichier existant modifié, aucun commit/push/déploiement/serveur, aucune commande git. Seule écriture : ce rapport.
- Aucun build, aucun `npm test`, aucun `playwright` exécuté : les préuves sont des lectures de code et de données statiques.
- Les lignes citées ont toutes été relues une à une dans ce worktree ; aucune ligne n'est déduite de mémoire.
- Données statiques inspectées : `public/api/copernicus/sargassum.json` (2 jours/plage), `public/api/copernicus/_private/forecast-full.json` (7 jours/plage), `public/api/copernicus/_private/.htaccess` (`Require all denied`), `public/api/copernicus/forecast.php`.
- Les deux surfaces de preuve actuelles du hub (dev-only, hors bundle) : `tests/harness/weekhub-premium-harness.jsx|html` et `tests/e2e/weekhub-premium-price.spec.ts` — c'est aujourd'hui la **seule** façon de voir la carte CTA du hub, puisqu'elle est inatteignable en production.