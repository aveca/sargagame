# Gamification honnête du Veilleur — proposition (cycle suivant)

Statut : **proposition documentée, non implémentée** (mission
SARG-GAMIFICATION-MASCOT-20261216-01). Rien de ceci n'est branché dans le code.

Principe : récompenser des **actions utiles réelles** par des **marques
symboliques** (badges, rangs, titres). Jamais de points achetables, jamais de
monnaie, jamais de contenu de prévision caché derrière une boucle de jeu.

## 1. Ce qui existe déjà (inventaire vérifié dans le code)

| Brique | Fichier | État réel |
|---|---|---|
| Jeu quotidien « devine le verdict » | `src/ChasseHome.jsx` | Série (`streak`), record (`best`), collection de plages, partage carte |
| Badges | `src/ChasseHome.jsx` (BadgesSheet, `sg_unlocks`) | Conditions branchées sur l'état réel : série 5/10/20, collection, email |
| Rangs « Veilleur » | `src/ChasseHome.jsx` (TIERS) | Paliers de collection (5, 45…) avec titre et skin d'iris |
| Jeu arcade `/jeu/` | `public/jeu/` (Neptunes Fury) | Page autonome, iframe dans l'app, events `sg_game_*` |
| Récompense de parrainage | referral existant | Pass 30 jours offert — **mécanique commerciale existante, hors périmètre : ne pas toucher** |
| Persistance | `localStorage` | `sg_chasse`, `sg_unlocks`, `sg_fav`, `sg_visit_count`, `sg_rel_seen`, `sg_island` |

Événements déjà émis (`track(...)`, GA4 sous consentement) réutilisables :
`sg_chasse_guess`, `sg_chasse_share`, `sg_chasse_shown`, `sg_chasse_streak7_shown`,
`sg_chasse_levelup`, `sg_badge_unlock`, `sg_beach_open`, `sg_verdict_reveal`,
`sg_verdict_guess`, `sg_share`, `sg_map_share`, `sg_referral_share`,
`sg_afai_learn`, `sg_score_learn`, `sg_weekhub_*`, `sg_push_accept`,
`sg_email_submit`, `sg_cookie_accept` / `sg_cookie_deny`.
Côté serveur (Supabase) : abonnements alertes / leads uniquement.

## 2. Mécaniques proposées — « Le Carnet du Veilleur »

Un seul carnet, local d'abord, qui consigne des **faits vérifiables** :

| Badge | Condition honnête (vérifiable) | Où |
|---|---|---|
| Sentinelle | suivre 3 plages (favoris) | `sg_fav` |
| Fidèle au poste | revenir 3 jours différents (compteur de visites, pas de clic) | `sg_visit_count` |
| Œil exercé | consulter 10 verdicts de plages distinctes | `sg_beach_open` |
| Apprenti | jouer la carte du jour 5 fois | `sg_chasse.played` |
| Voix de la côte | partager une carte de verdict une fois | `sg_chasse_share` / `sg_share` |
| Veilleur de saison | consulter la carte 7 jours différents | visites + vue carte |

- **Rangs** : réutiliser l'échelle TIERS existante (collection), pas de
  nouvelle monnaie.
- **Série de retour** : jours consécutifs de visite, avec jour de grâce, copie
  « série en pause » (jamais « tu perds tout »).
- **Récompense** : un sceau + une ligne de récit du Veilleur. Pas de pouvoir,
  pas de remise, pas de contenu premium offert.
- **Résiliation** : bouton « remettre mon carnet à zéro », flag `?gamif=0`.

## 3. Anti-dark-patterns (règles dures)

1. Aucun achat de points, de badges ou de « relance ».
2. Aucun badge ne récompense un paiement, un déblocage premium ou une capture d'email commerciale.
3. Aucune perte punitive : pas de série qui « brûle », pas de compte à rebours.
4. Aucune notification dédiée aux badges (contrôle passif à la visite).
5. Aucun classement public, aucune comparaison entre personnes.
6. Chaque badge affiche **pourquoi** on l'a (`2/3 plages suivies`) : conditions inspectables.
7. Local-first, zéro PII ; si un jour côté serveur, uniquement des compteurs agrégés.

## 4. Ce qui serait mesurable (plan de mesure)

Instrumentation minimale : `sg_gamif_view`, `sg_badge_unlock {id}` (existe),
`sg_gamif_reset`, cohort via flag `?gamif=0` (holdout 20 %).

| Métrique | Source | Critère de succès |
|---|---|---|
| % utilisateurs avec ≥ 1 badge | GA4 (consentement) | > 25 % à 30 j |
| Taux d'unlock par badge | GA4 | chaque badge > 1 % |
| Rétention J7/J30 détenteurs vs holdout | GA4 cohortes | delta > +5 % |
| Taux de partage | `sg_share` | pas de baisse |
| Conversion premium | Supabase / GA4 | garde-fou : ne doit PAS baisser |
| Opt-out (`?gamif=0`, reset) | GA4 | < 10 % |
| Plaintes / friction | `sg_friction`, support | zéro signal de pression |

Décision : si J7 n'augmente pas ou si la conversion premium baisse → rollback
`?gamif=0` (une ligne).

## 5. Découpage du cycle suivant

1. `src/lib/logbook.mjs` pur (ledger versionné, migration `sg_chasse`/`sg_unlocks`) + tests unitaires mutation-testés.
2. Définitions de badges déclaratives (data, conditions lisibles).
3. UI : carnet dans « Mon espace » + toast d'unlock (réutiliser BadgesSheet de ChasseHome).
4. A/B `?gamif=0` holdout, mesure 30 j avant décision.
