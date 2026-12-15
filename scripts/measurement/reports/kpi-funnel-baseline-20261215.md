# Snapshot KPI funnel Sargagame — baseline 2026-12-15

- Fenêtre : **7 jours glissants**, fin `2026-12-15T17:15Z` (données Supabase `analytics_events`)
- Source : Supabase (SQL SELECT via MCP), résumés de session `sg_session`
- Version script : `scripts/measurement/kpi-funnel-snapshot.cjs` v1 (arithmétique identique, verrouillée par `tests/unit/kpi-funnel-snapshot.test.cjs`)
- Méthode : comptages par **SESSION** (sid distinct), flushs cumulatifs dédupliqués, bots/démos exclus, étapes **chaînées**.

> Lecture seule. Aucune PII. Aucune conclusion de causalité.
>
> **Note d'exécution** : ce snapshot a été calculé via Supabase (MCP) ; le script n'a pas été exécuté
> en réseau dans cet environnement (aucun `SUPABASE_ACCESS_TOKEN` dans l'environnement du shell).
> Les compteurs de qualité qui n'ont pas été recalculés à la main sont signalés `n/a (script)`.

## Qualité des données

| Contrôle | Valeur |
|---|---|
| Résumés de session lus | 2 430 |
| Sessions (sid distincts) | 2 430 |
| Sessions éligibles (hors bot/démo) | **1 261** |
| Sessions bot exclues | 1 169 (48,1 %) |
| Sessions démo exclues | 0 |
| Région inconnue / conflit | 0 / 0 |
| Flushs dupliqués / sessions au cap | n/a (script) |
| sid top-level (consentis) | n/a (script) |

Les bots représentent presque la moitié des résumés : tout taux calculé sur les événements bruts sans
exclusion est faux par construction. Les nombres ci-dessous ne portent que sur les 1 261 sessions humaines.

## Funnel par étape (sessions)

| Étape | Sessions (chaînées) | Présence brute | Taux / étape préc. | Taux / A | IC 95 % (/ préc.) | Statut |
|---|---|---|---|---|---|---|
| A · Sessions éligibles | 1 261 | n/a | n/a | 100 % | n/a | OK |
| B · Carte atteinte | 556 | 556 | **44,1 %** | 44,1 % | [41,4 ; 46,8] | OK |
| C · Fiche plage ouverte | 193 | 328 | **34,7 %** | 15,3 % | [30,9 ; 38,8] | OK |
| D · Verdict vu | 192 | 326 | 99,5 % | 15,2 % | [97,1 ; 99,9] | OK |
| E · Alternative / comparaison (branche) | 3 | 4 | **1,6 %** | 0,2 % | [0,5 ; 4,5] | OK |
| F · Paywall ouvert (depuis une fiche) | 38 | 118 | **19,7 %** | 3,0 % | [14,7 ; 25,9] | OK |
| G · CTA cliqué | 8 | 30 | **21,1 %** | 0,6 % | [11,1 ; 36,3] | OK |
| H · Checkout commencé | 2 | 12 | 25,0 % | 0,2 % | [7,1 ; 59,1] | OK |
| I · Paiement confirmé (déclaré client) | 0 | 0 | 0 % | 0 % | [0 ; 69,3] | OK |
| J · Premium activé (preuve serveur) | n/a | n/a | NOT_VERIFIED | NOT_VERIFIED | n/a | NOT_VERIFIED — aucune source serveur joinable à une session ; `sg_conversion` est une déclaration client |

- Ouvertures de paywall par session : moyenne 0,31 · p50 0 · p90 0 · p99 3 · **max 9** · 0 session > 20 · 1 147/1 265 sans aucune ouverture.
- E est une **branche** : F (paywall) exige la fiche (C), pas E. Les étapes tardives chaînées sont des
  planchers (elles exigent la fiche), la présence brute est le plafond.

## Indicateurs de passage

| # | Indicateur | Num | Dén | Valeur | IC 95 % |
|---|---|---|---|---|---|
| I1 | Carte atteinte / sessions | 556 | 1 261 | 44,1 % | [41,4 ; 46,8] |
| I2 | Fiche ouverte / carte atteinte | 193 | 556 | 34,7 % | [30,9 ; 38,8] |
| I3 | Verdict vu / fiche ouverte | 192 | 193 | 99,5 % | [97,1 ; 99,9] |
| I4 | Alternative-comparaison / verdict (branche) | 3 | 192 | 1,6 % | [0,5 ; 4,5] |
| I5 | Paywall ouvert / fiche ouverte | 38 | 193 | 19,7 % | [14,7 ; 25,9] |
| I6 | CTA cliqué / paywall ouvert (chaîné) | 8 | 38 | 21,1 % | [11,1 ; 36,3] |
| I6b | CTA cliqué / paywall ouvert (présence) | 30 | 118 | 25,4 % | [18,4 ; 34,0] |
| I7 | Checkout / CTA (présence) | 12 | 30 | 40,0 % | [24,6 ; 57,7] |
| I8 | Conversion déclarée / checkout (pas une preuve) | 0 | 12 | 0 % | [0 ; 24,3] |

## Par région (présence brute par session)

| Région | Sessions | Fiche | Paywall | CTA | Checkout |
|---|---|---|---|---|---|
| mq | 514 | 160 | 59 | 19 | 4 |
| gp | 363 | 104 | 25 | 4 | 0 |
| puntacana | 233 | 48 | 11 | 4 | 0 |
| florida | 66 | 7 | 3 | 1 | 0 |
| rivieramaya | 58 | 7 | 7 | 2 | 0 |
| tulum | 27 | 2 | 13 | 0 | 8 |

Tulum : 27 sessions, 13 paywall, 8 checkout, 0 CTA et 0 conversion déclarée — le checkout y dépasse le CTA
déclaré (événements perdus ou ordre non capturé). À traiter comme un signal de mesure, pas comme une vente.
Les volumes par région hors MQ/GP sont trop faibles pour conclure (IC très larges).

## Point de perte principal mesuré

- **Plus forte perte relative sur le chemin monétaire : fiche → paywall** (I5) : 193 → 38 sessions,
  **−80,3 %**, **−155 sessions**. C'est le goulot principal du funnel après l'ouverture d'une fiche.
- **Plus forte perte absolue : arrivée → carte** (I1) : 1 261 → 556, **−705 sessions** (−55,9 %), mais
  44 % de clic carte depuis l'accueil est un niveau de départ normal pour une landing.
- **Deuxième goulot relatif : paywall → CTA** (I6) : 118 → 30 sessions en présence (−74,6 %, −88 sessions) ;
  38 → 8 en chaîné. 62 sessions sur 119 ferment le paywall, dont 48 sans cliquer aucun CTA.
- L'étape « alternative/comparaison » (I4, 1,6 %) est une branche quasi inutilisée : ce n'est pas une
  perte au sens strict, c'est une fonctionnalité sans usage mesurable.

## Limites

- `sg_conversion` est une déclaration client (retour Mollie) : ce n'est PAS une preuve de paiement ni
  d'accès Premium. « Premium activé » reste NOT_VERIFIED.
- Aucune dimension appareil/UA dans `analytics_events` : la segmentation mobile est NOT_VERIFIED (GA4 non lu).
- Le résumé de session est un buffer cumulatif plafonné à 120 événements : une session longue peut perdre
  un événement tardif.
- Le sid top-level n'existe qu'après consentement ; le résumé n'a pas ce biais, les volumes des deux
  univers ne sont pas comparables.
- GA4 : NOT_VERIFIED dans cette mission.
- La fenêtre glisse : deux exécutions à quelques minutes d'intervalle peuvent différer de quelques sessions.

## Variation naturelle (pour calibrer les seuils d'alerte)

Même méthode, fenêtre précédente (2026-12-01 → 2026-12-08, 1 209 sessions éligibles) :

| Indicateur | Semaine préc. | Semaine courante | Δ points |
|---|---|---|---|
| I2 fiche/carte | 43,6 % [39,4 ; 47,8] | 34,7 % [30,9 ; 38,8] | **−8,9** |
| I5 paywall/fiche | 10,4 % [7,1 ; 15,0] | 19,7 % [14,7 ; 25,9] | **+9,3** |
| I6 CTA/paywall | 12,5 % [4,3 ; 31,0] | 21,1 % [11,1 ; 36,3] | +8,6 |

Sans aucune correction livrée, deux indicateurs bougent de ~9 points d'une semaine à l'autre. Conclure
sur une seule semaine de données serait du bruit déguisé : lire l'IC, pas seulement le Δ.
